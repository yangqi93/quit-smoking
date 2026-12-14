package models

import (
	"database/sql"
	"fmt"
	"time"

	_ "github.com/go-sql-driver/mysql"
)

var DB *sql.DB

// InitDB 初始化数据库，接收 MySQL DSN 连接字符串
func InitDB(dsn string) error {
	var err error
	DB, err = sql.Open("mysql", dsn)
	if err != nil {
		return fmt.Errorf("打开数据库失败: %w", err)
	}

	// 验证数据库连接
	if err = DB.Ping(); err != nil {
		return fmt.Errorf("连接数据库失败: %w", err)
	}

	// MySQL 连接池配置
	DB.SetMaxOpenConns(25)
	DB.SetMaxIdleConns(10)
	DB.SetConnMaxLifetime(5 * time.Minute)

	if err = createTables(); err != nil {
		return fmt.Errorf("创建表失败: %w", err)
	}

	return nil
}

func createTables() error {
	stmts := []string{
		`CREATE TABLE IF NOT EXISTS users (
			id INT PRIMARY KEY AUTO_INCREMENT,
			open_id VARCHAR(128) NOT NULL UNIQUE,
			nickname VARCHAR(128) DEFAULT '',
			avatar_url VARCHAR(512) DEFAULT '',
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
		`CREATE TABLE IF NOT EXISTS quit_records (
			id INT PRIMARY KEY AUTO_INCREMENT,
			user_id INT NOT NULL,
			quit_date DATETIME NOT NULL,
			cigarettes_per_day INT DEFAULT 20,
			price_per_pack DOUBLE DEFAULT 20.0,
			cigarettes_per_pack INT DEFAULT 20,
			years_smoked DOUBLE DEFAULT 5.0,
			reason TEXT,
			is_active TINYINT(1) DEFAULT 1,
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			FOREIGN KEY (user_id) REFERENCES users(id),
			INDEX idx_quit_records_user (user_id),
			INDEX idx_quit_records_active (user_id, is_active)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
		`CREATE TABLE IF NOT EXISTS check_ins (
			id INT PRIMARY KEY AUTO_INCREMENT,
			user_id INT NOT NULL,
			record_id INT NOT NULL,
			date VARCHAR(32) NOT NULL,
			is_success TINYINT(1) DEFAULT 1,
			mood VARCHAR(64) DEFAULT 'normal',
			note TEXT,
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (user_id) REFERENCES users(id),
			FOREIGN KEY (record_id) REFERENCES quit_records(id),
			UNIQUE(user_id, record_id, date),
			INDEX idx_check_ins_user_date (user_id, date)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
		`CREATE TABLE IF NOT EXISTS cravings (
			id INT PRIMARY KEY AUTO_INCREMENT,
			user_id INT NOT NULL,
			record_id INT NOT NULL,
			trigger_val VARCHAR(255) DEFAULT '',
			intensity INT DEFAULT 5,
			resolved TINYINT(1) DEFAULT 0,
			method VARCHAR(255) DEFAULT '',
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (user_id) REFERENCES users(id),
			FOREIGN KEY (record_id) REFERENCES quit_records(id),
			INDEX idx_cravings_user (user_id, record_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
		// 圣诞留言树：树表。id 即 6 位分享码，作为主键，跨设备靠它定位同一棵树。
		`CREATE TABLE IF NOT EXISTS christmas_trees (
			id VARCHAR(16) NOT NULL PRIMARY KEY,
			owner_key VARCHAR(64) NOT NULL DEFAULT '',
			owner_name VARCHAR(64) DEFAULT '神秘朋友',
			title VARCHAR(128) DEFAULT '我的圣诞树',
			style VARCHAR(32) DEFAULT 'classic',
			kind VARCHAR(16) DEFAULT 'personal',
			created_at BIGINT NOT NULL,
			reveal_at BIGINT NOT NULL,
			INDEX idx_christmas_trees_kind (kind),
			INDEX idx_christmas_trees_owner (owner_key, kind)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
		// 圣诞留言树：礼物表。一棵树下挂多件礼物，sender 支持群友多人署名。
		// giver_key 记录挂礼物人的设备标识，用于聚合「我参与过的集体树」。
		`CREATE TABLE IF NOT EXISTS christmas_gifts (
			id VARCHAR(64) NOT NULL PRIMARY KEY,
			tree_id VARCHAR(16) NOT NULL,
			type VARCHAR(32) DEFAULT 'ball-red',
			emoji VARCHAR(16) DEFAULT '🎁',
			color VARCHAR(16) DEFAULT '#e5484d',
			message VARCHAR(512) DEFAULT '',
			sender VARCHAR(64) DEFAULT '神秘朋友',
			giver_key VARCHAR(64) NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			INDEX idx_christmas_gifts_tree (tree_id, created_at),
			INDEX idx_christmas_gifts_giver (giver_key, tree_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	}

	for _, stmt := range stmts {
		if _, err := DB.Exec(stmt); err != nil {
			preview := stmt
			if len(preview) > 80 {
				preview = preview[:80] + "..."
			}
			return fmt.Errorf("执行SQL失败 [%s]: %w", preview, err)
		}
	}
	// 幂等迁移：已存在的旧礼物表没有 giver_key / 对应索引，这里按需补齐。
	if err := migrateChristmasGifts(); err != nil {
		return fmt.Errorf("圣诞礼物表迁移失败: %w", err)
	}
	// 仅在首次建库时写入演示数据，便于开箱体验裂变闭环。
	SeedChristmasData()
	return nil
}

// migrateChristmasGifts 为历史遗留的 christmas_gifts 表补齐 giver_key 列与索引。
// 用 information_schema 判断，重复执行安全（MySQL 早期版本不支持 ADD COLUMN IF NOT EXISTS）。
func migrateChristmasGifts() error {
	var colCount int
	err := DB.QueryRow(
		`SELECT COUNT(*) FROM information_schema.COLUMNS
		 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'christmas_gifts' AND COLUMN_NAME = 'giver_key'`,
	).Scan(&colCount)
	if err != nil {
		return fmt.Errorf("检查 giver_key 列失败: %w", err)
	}
	if colCount == 0 {
		if _, err = DB.Exec(`ALTER TABLE christmas_gifts ADD COLUMN giver_key VARCHAR(64) NOT NULL DEFAULT ''`); err != nil {
			return fmt.Errorf("添加 giver_key 列失败: %w", err)
		}
	}
	var idxCount int
	err = DB.QueryRow(
		`SELECT COUNT(*) FROM information_schema.STATISTICS
		 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'christmas_gifts' AND INDEX_NAME = 'idx_christmas_gifts_giver'`,
	).Scan(&idxCount)
	if err != nil {
		return fmt.Errorf("检查 giver_key 索引失败: %w", err)
	}
	if idxCount == 0 {
		if _, err = DB.Exec(`CREATE INDEX idx_christmas_gifts_giver ON christmas_gifts (giver_key, tree_id)`); err != nil {
			return fmt.Errorf("添加 giver_key 索引失败: %w", err)
		}
	}
	return nil
}

// CloseDB 关闭数据库
func CloseDB() {
	if DB != nil {
		DB.Close()
	}
}
