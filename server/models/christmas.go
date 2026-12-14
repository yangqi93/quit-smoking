package models

import (
	"fmt"
	"time"
)

// ChristmasTree 圣诞留言树（个人树 / 集体树共用一张表）
// 时间字段使用毫秒时间戳，与小程序端 Date.now() 直接对齐，避免 DATETIME 转换歧义。
type ChristmasTree struct {
	ID        string `json:"id"`
	OwnerKey  string `json:"ownerKey,omitempty"`
	OwnerName string `json:"ownerName"`
	Title     string `json:"title"`
	Style     string `json:"style"`
	Kind      string `json:"kind"` // personal / group
	CreatedAt int64  `json:"createdAt"`
	RevealAt  int64  `json:"revealAt"`
}

// ChristmasGift 挂在树上的礼物留言
// GiverKey 记录挂礼物人的设备标识，用于聚合「我参与过的集体树」（我挂过礼物的那些树）。
type ChristmasGift struct {
	ID        string `json:"id"`
	TreeID    string `json:"treeId"`
	Type      string `json:"type"`
	Emoji     string `json:"emoji"`
	Color     string `json:"color"`
	Message   string `json:"message"`
	Sender    string `json:"sender"`
	GiverKey  string `json:"giverKey,omitempty"`
	CreatedAt int64  `json:"createdAt"`
}

// DefaultChristmasRevealAt 返回今年（若已过 12-25 则为明年）圣诞节 0 点的毫秒时间戳。
func DefaultChristmasRevealAt() int64 {
	loc, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		loc = time.Local
	}
	now := time.Now().In(loc)
	year := now.Year()
	if now.Month() == time.December && now.Day() > 25 {
		year++
	}
	return time.Date(year, time.December, 25, 0, 0, 0, 0, loc).UnixMilli()
}

// SeedChristmasData 幂等写入演示树与祝福。
// 仅当 christmas_trees 表为空时写入，保证正式数据不会被覆盖。
func SeedChristmasData() {
	var count int
	if err := DB.QueryRow("SELECT COUNT(*) FROM christmas_trees").Scan(&count); err != nil || count > 0 {
		return
	}

	now := time.Now().UnixMilli()
	revealAt := DefaultChristmasRevealAt()

	tx, err := DB.Begin()
	if err != nil {
		return
	}
	defer tx.Rollback()

	trees := []ChristmasTree{
		{ID: "DEMO01", OwnerKey: "__demo__", OwnerName: "小雪", Title: "小雪的圣诞树", Style: "classic", Kind: "personal", CreatedAt: now, RevealAt: revealAt},
		{ID: "GROUP01", OwnerKey: "__demo__", OwnerName: "大家", Title: "伙伴们的圣诞树", Style: "snow", Kind: "group", CreatedAt: now, RevealAt: revealAt},
	}
	for _, t := range trees {
		if _, err = tx.Exec(
			`INSERT IGNORE INTO christmas_trees (id, owner_key, owner_name, title, style, kind, created_at, reveal_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			t.ID, t.OwnerKey, t.OwnerName, t.Title, t.Style, t.Kind, t.CreatedAt, t.RevealAt,
		); err != nil {
			return
		}
	}

	gifts := []ChristmasGift{
		{ID: "seed-demo-1", TreeID: "DEMO01", Type: "star", Emoji: "⭐", Color: "#e2a825", Message: "愿你今年所有的好运，都在圣诞这天如期而至。", Sender: "阿哲", CreatedAt: now + 1},
		{ID: "seed-demo-2", TreeID: "DEMO01", Type: "ball-red", Emoji: "🔴", Color: "#e5484d", Message: "谢谢你一直都在，圣诞快乐！", Sender: "妈妈", CreatedAt: now + 2},
		{ID: "seed-demo-3", TreeID: "DEMO01", Type: "snow", Emoji: "❄️", Color: "#8ecae6", Message: "希望新的一年，少一点加班，多一点睡眠。", Sender: "大壮", CreatedAt: now + 3},
		{ID: "seed-group-1", TreeID: "GROUP01", Type: "ball-gold", Emoji: "🟡", Color: "#e2a825", Message: "团队今年辛苦了，明年继续一起冲！", Sender: "组长", CreatedAt: now + 4},
		{ID: "seed-group-2", TreeID: "GROUP01", Type: "bell", Emoji: "🔔", Color: "#d9a441", Message: "愿我们的项目都顺顺利利，按期上线 🎉", Sender: "产品小林", CreatedAt: now + 5},
		{ID: "seed-group-3", TreeID: "GROUP01", Type: "candy", Emoji: "🍬", Color: "#e07a9b", Message: "感谢大家的照顾，圣诞快乐呀～", Sender: "实习生小周", CreatedAt: now + 6},
		{ID: "seed-group-4", TreeID: "GROUP01", Type: "heart", Emoji: "💖", Color: "#e07a9b", Message: "认识你们真好，这就是最好的圣诞礼物。", Sender: "设计阿May", CreatedAt: now + 7},
		{ID: "seed-group-5", TreeID: "GROUP01", Type: "snow", Emoji: "❄️", Color: "#8ecae6", Message: "希望明年团队再添新成员！", Sender: "HR 姐姐", CreatedAt: now + 8},
	}
	for _, g := range gifts {
		if _, err = tx.Exec(
			`INSERT IGNORE INTO christmas_gifts (id, tree_id, type, emoji, color, message, sender, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			g.ID, g.TreeID, g.Type, g.Emoji, g.Color, g.Message, g.Sender, g.CreatedAt,
		); err != nil {
			fmt.Println("[ERROR] 圣诞演示数据写入失败:", err)
			return
		}
	}

	if err = tx.Commit(); err != nil {
		fmt.Println("[ERROR] 圣诞演示数据提交失败:", err)
	}
}
