package handlers

import (
	"crypto/rand"
	"database/sql"
	"math/big"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/yangqi93/quit-smoking/server/models"
)

// 本文件实现圣诞留言树的公开接口（无需微信登录）。
// 所有响应用统一信封 { data, error }，与小程序 utils/tree-store.js 的方法返回值对齐，
// 这样小程序端只需把本地存储调用换成 wx.request，页面代码不用改。

type apiEnvelope struct {
	Data  interface{} `json:"data"`
	Error interface{} `json:"error"`
}

func apiOK(c *gin.Context, data interface{}) {
	c.JSON(http.StatusOK, apiEnvelope{Data: data, Error: nil})
}

func apiErr(c *gin.Context, status int, code, message string) {
	c.JSON(status, apiEnvelope{Data: nil, Error: gin.H{"code": code, "message": message}})
}

// newShareCode 生成 6 位分享码，去掉易混淆的 O/0/I/1。
func newShareCode() string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	code := ""
	for i := 0; i < 6; i++ {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(chars))))
		if err != nil {
			// 极端情况下回退到时间戳字符，保证可用。
			code += string(chars[(time.Now().UnixNano()+int64(i))%int64(len(chars))])
			continue
		}
		code += string(chars[n.Int64()])
	}
	return code
}

// codeExists 判断分享码是否已被占用。
func codeExists(code string) bool {
	var n int
	err := models.DB.QueryRow("SELECT COUNT(*) FROM christmas_trees WHERE id = ?", code).Scan(&n)
	return err == nil && n > 0
}

// createUniqueCode 生成未被占用的分享码。
func createUniqueCode() string {
	for i := 0; i < 20; i++ {
		code := newShareCode()
		if !codeExists(code) {
			return code
		}
	}
	// 兜底：附加时间戳，避免死循环。
	return newShareCode() + string(rune('A'+time.Now().UnixNano()%26))
}

// CreateTree POST /api/christmas/trees
func CreateTree(c *gin.Context) {
	var req struct {
		ID        string `json:"id"`
		OwnerKey  string `json:"ownerKey"`
		OwnerName string `json:"ownerName"`
		Title     string `json:"title"`
		Style     string `json:"style"`
		Kind      string `json:"kind"`
		RevealAt  int64  `json:"revealAt"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		apiErr(c, http.StatusBadRequest, "BAD_REQUEST", "参数错误")
		return
	}

	// 分享码：优先用客户端指定（如演示码），否则自动生成不重复的码。
	code := req.ID
	if code == "" {
		code = createUniqueCode()
	} else if codeExists(code) {
		apiErr(c, http.StatusConflict, "CODE_EXISTS", "这个分享码已存在")
		return
	}
	if code == "" {
		code = createUniqueCode()
	}
	if req.Kind != "group" {
		req.Kind = "personal"
	}
	if req.Title == "" {
		req.Title = "我的圣诞树"
	}
	if req.OwnerName == "" {
		req.OwnerName = "神秘朋友"
	}
	if req.Style == "" {
		req.Style = "classic"
	}
	if req.RevealAt <= 0 {
		req.RevealAt = models.DefaultChristmasRevealAt()
	}

	if req.OwnerKey == "" {
		req.OwnerKey = "anonymous"
	}
	tree := models.ChristmasTree{
		ID: code, OwnerKey: req.OwnerKey, OwnerName: req.OwnerName, Title: req.Title,
		Style: req.Style, Kind: req.Kind, CreatedAt: time.Now().UnixMilli(), RevealAt: req.RevealAt,
	}
	_, err := models.DB.Exec(
		`INSERT INTO christmas_trees (id, owner_key, owner_name, title, style, kind, created_at, reveal_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		tree.ID, tree.OwnerKey, tree.OwnerName, tree.Title, tree.Style, tree.Kind, tree.CreatedAt, tree.RevealAt,
	)
	if err != nil {
		apiErr(c, http.StatusInternalServerError, "DB_ERROR", "建树失败")
		return
	}
	apiOK(c, tree)
}

// ListTrees GET /api/christmas/trees
//   - ?scope=mygroups&ownerKey=xxx → 与该设备相关的集体树：我创建的 ∪ 我挂过礼物的
//   - ?kind=group                 → 全部集体树（全局共享，任何人都可见）
//   - ?ownerKey=xxx               → 该设备的个人树 + 全部集体树
//   - 都不传                       → 全部（调试用）
func ListTrees(c *gin.Context) {
	scope := c.Query("scope")
	kind := c.Query("kind")
	ownerKey := c.Query("ownerKey")
	query := `SELECT id, owner_key, owner_name, title, style, kind, created_at, reveal_at FROM christmas_trees`
	var rows *sql.Rows
	var err error
	switch {
	case scope == "mygroups" && ownerKey != "":
		// 集体树是全局共享的，但首页只展示「我相关的」：我建的 + 我给别的群挂过礼物的。
		rows, err = models.DB.Query(
			`SELECT DISTINCT t.id, t.owner_key, t.owner_name, t.title, t.style, t.kind, t.created_at, t.reveal_at
			 FROM christmas_trees t
			 LEFT JOIN christmas_gifts g ON g.tree_id = t.id
			 WHERE t.kind = 'group' AND (t.owner_key = ? OR g.giver_key = ?)
			 ORDER BY t.created_at DESC LIMIT 200`, ownerKey, ownerKey)
	case kind == "group":
		rows, err = models.DB.Query(query + ` WHERE kind = 'group' ORDER BY created_at DESC LIMIT 200`)
	case ownerKey != "":
		rows, err = models.DB.Query(query+` WHERE kind = 'group' OR owner_key = ? ORDER BY created_at DESC LIMIT 200`, ownerKey)
	default:
		rows, err = models.DB.Query(query + ` ORDER BY created_at DESC LIMIT 200`)
	}
	if err != nil {
		apiErr(c, http.StatusInternalServerError, "DB_ERROR", "查询失败")
		return
	}
	defer rows.Close()

	list := make([]models.ChristmasTree, 0)
	for rows.Next() {
		var t models.ChristmasTree
		if err = rows.Scan(&t.ID, &t.OwnerKey, &t.OwnerName, &t.Title, &t.Style, &t.Kind, &t.CreatedAt, &t.RevealAt); err == nil {
			list = append(list, t)
		}
	}
	apiOK(c, list)
}

// GetTree GET /api/christmas/trees/:id
func GetTree(c *gin.Context) {
	id := c.Param("id")
	var t models.ChristmasTree
	err := models.DB.QueryRow(
		`SELECT id, owner_key, owner_name, title, style, kind, created_at, reveal_at FROM christmas_trees WHERE id = ?`, id,
	).Scan(&t.ID, &t.OwnerKey, &t.OwnerName, &t.Title, &t.Style, &t.Kind, &t.CreatedAt, &t.RevealAt)
	if err != nil {
		apiErr(c, http.StatusNotFound, "NOT_FOUND_OR_FORBIDDEN", "未找到这棵树")
		return
	}
	apiOK(c, t)
}

// UpdateTree PUT /api/christmas/trees/:id —— 支持改名（title / ownerName）。
// 公开接口不做鉴权：分享码即凭证，拿到码的人才能定位到树。
func UpdateTree(c *gin.Context) {
	id := c.Param("id")
	var req map[string]interface{}
	if err := c.ShouldBindJSON(&req); err != nil {
		apiErr(c, http.StatusBadRequest, "BAD_REQUEST", "参数错误")
		return
	}

	// 归属校验：带 ownerKey 时，只允许改自己的树（演示树例外，供体验改名）。
	if ownerKey, ok := req["ownerKey"].(string); ok && ownerKey != "" {
		var realOwner string
		if err := models.DB.QueryRow("SELECT owner_key FROM christmas_trees WHERE id = ?", id).Scan(&realOwner); err == nil {
			if realOwner != "__demo__" && realOwner != ownerKey {
				apiErr(c, http.StatusForbidden, "FORBIDDEN", "无权修改这棵树")
				return
			}
		}
	}

	// 用有序切片而非 map，保证 SET 子句顺序稳定、可预测。
	type assignment struct {
		col string
		val interface{}
	}
	assignments := make([]assignment, 0)
	if v, ok := req["title"]; ok {
		assignments = append(assignments, assignment{"title", v})
	}
	if v, ok := req["ownerName"]; ok {
		assignments = append(assignments, assignment{"owner_name", v})
	}
	if v, ok := req["style"]; ok {
		assignments = append(assignments, assignment{"style", v})
	}
	if len(assignments) == 0 {
		apiErr(c, http.StatusBadRequest, "BAD_REQUEST", "没有可更新的字段")
		return
	}
	sets := ""
	args := make([]interface{}, 0, len(assignments)+1)
	for _, a := range assignments {
		if sets != "" {
			sets += ", "
		}
		sets += a.col + " = ?"
		args = append(args, a.val)
	}
	args = append(args, id)
	if _, err := models.DB.Exec(`UPDATE christmas_trees SET `+sets+` WHERE id = ?`, args...); err != nil {
		apiErr(c, http.StatusInternalServerError, "DB_ERROR", "更新失败")
		return
	}
	var t models.ChristmasTree
	err := models.DB.QueryRow(
		`SELECT id, owner_key, owner_name, title, style, kind, created_at, reveal_at FROM christmas_trees WHERE id = ?`, id,
	).Scan(&t.ID, &t.OwnerKey, &t.OwnerName, &t.Title, &t.Style, &t.Kind, &t.CreatedAt, &t.RevealAt)
	if err != nil {
		apiErr(c, http.StatusNotFound, "NOT_FOUND_OR_FORBIDDEN", "未找到这棵树")
		return
	}
	apiOK(c, t)
}

// ListGifts GET /api/christmas/trees/:id/gifts
func ListGifts(c *gin.Context) {
	id := c.Param("id")
	rows, err := models.DB.Query(
		`SELECT id, tree_id, type, emoji, color, message, sender, giver_key, created_at
		 FROM christmas_gifts WHERE tree_id = ? ORDER BY created_at ASC LIMIT 500`, id,
	)
	if err != nil {
		apiErr(c, http.StatusInternalServerError, "DB_ERROR", "查询失败")
		return
	}
	defer rows.Close()

	list := make([]models.ChristmasGift, 0)
	for rows.Next() {
		var g models.ChristmasGift
		if err = rows.Scan(&g.ID, &g.TreeID, &g.Type, &g.Emoji, &g.Color, &g.Message, &g.Sender, &g.GiverKey, &g.CreatedAt); err == nil {
			list = append(list, g)
		}
	}
	apiOK(c, list)
}

// CreateGift POST /api/christmas/trees/:id/gifts
func CreateGift(c *gin.Context) {
	treeID := c.Param("id")
	// 树不存在时不允许挂礼物，避免出现孤儿数据。
	var exists int
	if err := models.DB.QueryRow("SELECT COUNT(*) FROM christmas_trees WHERE id = ?", treeID).Scan(&exists); err != nil || exists == 0 {
		apiErr(c, http.StatusNotFound, "NOT_FOUND_OR_FORBIDDEN", "未找到这棵树")
		return
	}

	var req struct {
		ID       string `json:"id"`
		Type     string `json:"type"`
		Emoji    string `json:"emoji"`
		Color    string `json:"color"`
		Message  string `json:"message"`
		Sender   string `json:"sender"`
		GiverKey string `json:"giverKey"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		apiErr(c, http.StatusBadRequest, "BAD_REQUEST", "参数错误")
		return
	}
	id := req.ID
	if id == "" {
		id = "g" + time.Now().Format("20060102150405") + newShareCode()
	}
	if req.Type == "" {
		req.Type = "ball-red"
	}
	if req.Emoji == "" {
		req.Emoji = "🎁"
	}
	if req.Color == "" {
		req.Color = "#e5484d"
	}
	if req.Sender == "" {
		req.Sender = "神秘朋友"
	}

	gift := models.ChristmasGift{
		ID: id, TreeID: treeID, Type: req.Type, Emoji: req.Emoji, Color: req.Color,
		Message: req.Message, Sender: req.Sender, GiverKey: req.GiverKey, CreatedAt: time.Now().UnixMilli(),
	}
	_, err := models.DB.Exec(
		`INSERT INTO christmas_gifts (id, tree_id, type, emoji, color, message, sender, giver_key, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		gift.ID, gift.TreeID, gift.Type, gift.Emoji, gift.Color, gift.Message, gift.Sender, gift.GiverKey, gift.CreatedAt,
	)
	if err != nil {
		apiErr(c, http.StatusInternalServerError, "DB_ERROR", "挂礼物失败")
		return
	}
	apiOK(c, gift)
}

// RemoveGift DELETE /api/christmas/gifts/:id
func RemoveGift(c *gin.Context) {
	id := c.Param("id")
	var g models.ChristmasGift
	err := models.DB.QueryRow(
		`SELECT id, tree_id, type, emoji, color, message, sender, giver_key, created_at FROM christmas_gifts WHERE id = ?`, id,
	).Scan(&g.ID, &g.TreeID, &g.Type, &g.Emoji, &g.Color, &g.Message, &g.Sender, &g.GiverKey, &g.CreatedAt)
	if err != nil {
		apiErr(c, http.StatusNotFound, "NOT_FOUND_OR_FORBIDDEN", "未找到该礼物")
		return
	}
	if _, err = models.DB.Exec(`DELETE FROM christmas_gifts WHERE id = ?`, id); err != nil {
		apiErr(c, http.StatusInternalServerError, "DB_ERROR", "删除失败")
		return
	}
	apiOK(c, g)
}

// CountGifts GET /api/christmas/trees/:id/gifts/count
func CountGifts(c *gin.Context) {
	id := c.Param("id")
	var n int
	if err := models.DB.QueryRow("SELECT COUNT(*) FROM christmas_gifts WHERE tree_id = ?", id).Scan(&n); err != nil {
		apiErr(c, http.StatusInternalServerError, "DB_ERROR", "查询失败")
		return
	}
	apiOK(c, n)
}
