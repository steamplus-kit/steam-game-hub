// Schema V2 - 统一的数据库 Schema 设计
// 参考 skills-manage 的优秀实践

use serde::{Deserialize, Serialize};
use sqlx::FromRow;

// ─────────────────────────────────────────────────────────────────────────────
// 数据模型定义
// ─────────────────────────────────────────────────────────────────────────────

/// 游戏记录 - 核心数据模型
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Game {
    pub app_id: i64,
    pub platform: String,
    pub user_id: String,
    pub name_cn: Option<String>,
    pub name_en: Option<String>,
    pub app_type: Option<String>,
    pub genres: Option<String>,
    pub publisher: Option<String>,
    pub developer: Option<String>,
    pub release_date: Option<i64>,
    pub playtime_forever: i64,
    pub playtime_two_weeks: i64,
    pub rating: Option<f64>,
    pub is_favorite: bool,
    pub is_delisted: bool,
    pub source: String,
    pub tags: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// 游戏操作历史 - 状态观察表
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct GameOperation {
    pub id: i64,
    pub app_id: i64,
    pub platform: String,
    pub user_id: String,
    pub operation: String,        // 'import', 'update', 'favorite', 'delete'
    pub old_value: Option<String>, // JSON 格式的旧值
    pub new_value: Option<String>, // JSON 格式的新值
    pub operated_at: String,
    pub operated_by: Option<String>,
    pub details: Option<String>,
}

/// 同步历史表 - 记录每次同步操作
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct SyncHistory {
    pub id: i64,
    pub platform: String,
    pub user_id: String,
    pub sync_type: String,         // 'full', 'incremental', 'manual'
    pub status: String,             // 'started', 'completed', 'failed'
    pub started_at: String,
    pub completed_at: Option<String>,
    pub error_message: Option<String>,
    pub records_processed: i64,
    pub records_added: i64,
    pub records_updated: i64,
    pub records_deleted: i64,
}

/// 游戏详情缓存 - 包含完整的缓存控制字段
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct GameDetailsCache {
    pub app_id: i64,
    pub app_type: Option<String>,
    pub genres: Option<String>,
    pub developers: Option<String>,
    pub publishers: Option<String>,
    pub release_date: Option<i64>,
    pub short_description: Option<String>,
    pub header_image: Option<String>,
    pub capsule_image: Option<String>,
    pub review_score: Option<i64>,
    pub review_count: Option<i64>,
    pub recommendations: Option<i64>,
    pub price_current: Option<String>,
    pub price_free: bool,
    pub platforms: Option<String>,
    pub metacritic_score: Option<i64>,

    // 缓存控制字段
    pub cache_updated_at: Option<String>,
    pub cache_expires_at: Option<String>,
    pub last_fetch_status: Option<String>,
    pub last_fetch_error: Option<String>,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
    pub retry_count: i64,
}

/// AI 分析缓存
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct AIAnalysisCache {
    pub cache_key: String,
    pub analysis_type: String,      // 'personality', 'spending', 'recommendation'
    pub game_ids: String,            // JSON array of game IDs
    pub options: Option<String>,     // JSON object of options
    pub result: String,              // JSON result
    pub provider: String,            // 'openai' or 'gemini'
    pub model: Option<String>,
    pub tokens_used: Option<i64>,
    pub created_at: String,
    pub expires_at: String,
}

/// 交易记录
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Transaction {
    pub id: i64,
    pub platform: String,
    pub user_id: String,
    pub uid: Option<String>,
    pub date: Option<String>,
    pub date_pkg: Option<String>,
    pub wallet: Option<String>,
    pub type_: String,
    pub category: Option<String>,
    pub item: Option<String>,
    pub name: Option<String>,
    pub app_id: Option<i64>,
    pub app_name: Option<String>,
    pub transaction_id: Option<String>,
    pub amount: Option<f64>,
    pub change: Option<String>,
    pub rate: Option<f64>,
    pub rate_pkg: Option<f64>,
    pub source: String,
    pub created_at: String,
    pub updated_at: String,
}

/// 游戏时长记录
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct PlaytimeRecord {
    pub id: i64,
    pub platform: String,
    pub user_id: String,
    pub app_id: i64,
    pub playtime: i64,
    pub recorded_date: String,
    pub created_at: String,
}

/// 成就记录
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Achievement {
    pub id: i64,
    pub platform: String,
    pub user_id: String,
    pub app_id: i64,
    pub achievement_id: String,
    pub name: Option<String>,
    pub description: Option<String>,
    pub unlocked: bool,
    pub unlocked_at: Option<String>,
    pub icon: Option<String>,
    pub rarity: Option<f64>,
    pub created_at: String,
    pub updated_at: String,
}

/// 好友记录
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Friend {
    pub id: i64,
    pub platform: String,
    pub user_id: String,
    pub friend_id: String,
    pub friend_name: Option<String>,
    pub friend_avatar: Option<String>,
    pub relationship: Option<String>,
    pub friend_since: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

/// 收藏分组
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Collection {
    pub id: String,
    pub platform: String,
    pub user_id: String,
    pub name: String,
    pub description: Option<String>,
    pub icon: Option<String>,
    pub color: Option<String>,
    pub is_builtin: bool,
    pub created_at: String,
    pub updated_at: String,
}

/// 收藏分组-游戏关系表
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct CollectionGame {
    pub collection_id: String,
    pub app_id: i64,
    pub added_at: String,
}

/// 用户设置 - 统一的配置管理
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct UserSetting {
    pub platform: String,
    pub user_id: String,
    pub key: String,
    pub value: String,
    pub is_encrypted: bool,
    pub updated_at: String,
}

// ─────────────────────────────────────────────────────────────────────────────
// Schema V2 SQL 定义
// ─────────────────────────────────────────────────────────────────────────────

pub const SCHEMA_V2: &str = r#"
-- ─────────────────────────────────────────────────────────────────────────────
-- 核心数据表
-- ─────────────────────────────────────────────────────────────────────────────

-- 游戏记录表 (统一多平台数据)
CREATE TABLE IF NOT EXISTS games (
    app_id           INTEGER NOT NULL,
    platform         TEXT NOT NULL,
    user_id          TEXT NOT NULL,
    name_cn          TEXT,
    name_en          TEXT,
    app_type         TEXT,
    genres           TEXT,
    publisher        TEXT,
    developer        TEXT,
    release_date     INTEGER,
    playtime_forever INTEGER NOT NULL DEFAULT 0,
    playtime_two_weeks INTEGER NOT NULL DEFAULT 0,
    rating           REAL,
    is_favorite      BOOLEAN NOT NULL DEFAULT 0,
    is_delisted      BOOLEAN NOT NULL DEFAULT 0,
    source           TEXT NOT NULL DEFAULT 'unknown',
    tags             TEXT,
    created_at       TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at       TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (platform, user_id, app_id)
);

-- 创建索引以优化查询性能
CREATE INDEX IF NOT EXISTS idx_games_platform_user ON games(platform, user_id);
CREATE INDEX IF NOT EXISTS idx_games_playtime ON games(playtime_forever DESC);
CREATE INDEX IF NOT EXISTS idx_games_favorite ON games(is_favorite) WHERE is_favorite = 1;

-- ─────────────────────────────────────────────────────────────────────────────
-- 状态观察表 - 操作历史记录
-- ─────────────────────────────────────────────────────────────────────────────

-- 游戏操作历史表
CREATE TABLE IF NOT EXISTS game_operations (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id        INTEGER NOT NULL,
    platform      TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    operation     TEXT NOT NULL,
    old_value     TEXT,
    new_value     TEXT,
    operated_at   TEXT NOT NULL DEFAULT (datetime('now')),
    operated_by   TEXT,
    details       TEXT
);

CREATE INDEX IF NOT EXISTS idx_game_operations_app ON game_operations(platform, user_id, app_id);
CREATE INDEX IF NOT EXISTS idx_game_operations_time ON game_operations(operated_at DESC);

-- 同步历史表
CREATE TABLE IF NOT EXISTS sync_history (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    platform          TEXT NOT NULL,
    user_id           TEXT NOT NULL,
    sync_type         TEXT NOT NULL,
    status            TEXT NOT NULL,
    started_at        TEXT NOT NULL,
    completed_at      TEXT,
    error_message     TEXT,
    records_processed INTEGER NOT NULL DEFAULT 0,
    records_added     INTEGER NOT NULL DEFAULT 0,
    records_updated   INTEGER NOT NULL DEFAULT 0,
    records_deleted   INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sync_history_platform_user ON sync_history(platform, user_id);
CREATE INDEX IF NOT EXISTS idx_sync_history_time ON sync_history(started_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 缓存表 - 包含完整的缓存控制字段
-- ─────────────────────────────────────────────────────────────────────────────

-- 游戏详情缓存表
CREATE TABLE IF NOT EXISTS game_details_cache (
    app_id             INTEGER PRIMARY KEY,
    app_type           TEXT,
    genres             TEXT,
    developers         TEXT,
    publishers         TEXT,
    release_date       INTEGER,
    short_description  TEXT,
    header_image       TEXT,
    capsule_image      TEXT,
    review_score       INTEGER,
    review_count       INTEGER,
    recommendations    INTEGER,
    price_current      TEXT,
    price_free         INTEGER NOT NULL DEFAULT 0,
    platforms          TEXT,
    metacritic_score   INTEGER,

    -- 缓存控制字段 (参考 skills-manage)
    cache_updated_at   TEXT,
    cache_expires_at   TEXT,
    last_fetch_status  TEXT,
    last_fetch_error   TEXT,
    etag               TEXT,
    last_modified      TEXT,
    retry_count        INTEGER NOT NULL DEFAULT 0
);

-- AI 分析缓存表
CREATE TABLE IF NOT EXISTS ai_analysis_cache (
    cache_key      TEXT PRIMARY KEY,
    analysis_type  TEXT NOT NULL,
    game_ids       TEXT NOT NULL,
    options        TEXT,
    result         TEXT NOT NULL,
    provider       TEXT NOT NULL,
    model          TEXT,
    tokens_used    INTEGER,
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_cache_type ON ai_analysis_cache(analysis_type);
CREATE INDEX IF NOT EXISTS idx_ai_cache_expires ON ai_analysis_cache(expires_at);

-- ─────────────────────────────────────────────────────────────────────────────
-- 业务数据表
-- ─────────────────────────────────────────────────────────────────────────────

-- 交易记录表
CREATE TABLE IF NOT EXISTS transactions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    platform      TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    uid           TEXT,
    date          TEXT,
    date_pkg      TEXT,
    wallet        TEXT,
    type          TEXT NOT NULL,
    category      TEXT,
    item          TEXT,
    name          TEXT,
    app_id        INTEGER,
    app_name      TEXT,
    transaction_id TEXT,
    amount        REAL,
    change        TEXT,
    rate          REAL,
    rate_pkg      REAL,
    source        TEXT NOT NULL DEFAULT 'unknown',
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_transactions_platform_user ON transactions(platform, user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_app ON transactions(app_id);

-- 游戏时长记录表
CREATE TABLE IF NOT EXISTS playtime_records (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    platform      TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    app_id        INTEGER NOT NULL,
    playtime      INTEGER NOT NULL DEFAULT 0,
    recorded_date TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (platform, user_id, app_id) REFERENCES games(platform, user_id, app_id)
);

CREATE INDEX IF NOT EXISTS idx_playtime_platform_user_app ON playtime_records(platform, user_id, app_id);
CREATE INDEX IF NOT EXISTS idx_playtime_date ON playtime_records(recorded_date DESC);

-- 成就记录表
CREATE TABLE IF NOT EXISTS achievements (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    platform      TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    app_id        INTEGER NOT NULL,
    achievement_id TEXT NOT NULL,
    name          TEXT,
    description   TEXT,
    unlocked      INTEGER NOT NULL DEFAULT 0,
    unlocked_at   TEXT,
    icon          TEXT,
    rarity        REAL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(platform, user_id, app_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_achievements_platform_user_app ON achievements(platform, user_id, app_id);

-- 好友记录表
CREATE TABLE IF NOT EXISTS friends (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    platform      TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    friend_id     TEXT NOT NULL,
    friend_name   TEXT,
    friend_avatar TEXT,
    relationship  TEXT,
    friend_since  INTEGER,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(platform, user_id, friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friends_platform_user ON friends(platform, user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 收藏分组系统
-- ─────────────────────────────────────────────────────────────────────────────

-- 收藏分组表
CREATE TABLE IF NOT EXISTS collections (
    id          TEXT PRIMARY KEY,
    platform    TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    name        TEXT NOT NULL,
    description TEXT,
    icon        TEXT,
    color       TEXT,
    is_builtin  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_collections_platform_user ON collections(platform, user_id);

-- 收藏分组-游戏关系表
CREATE TABLE IF NOT EXISTS collection_games (
    collection_id TEXT NOT NULL,
    app_id       INTEGER NOT NULL,
    added_at     TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (collection_id, app_id),
    FOREIGN KEY (collection_id) REFERENCES collections(id)
);

CREATE INDEX IF NOT EXISTS idx_collection_games_app ON collection_games(app_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 配置管理
-- ─────────────────────────────────────────────────────────────────────────────

-- 用户设置表 (统一管理所有配置)
CREATE TABLE IF NOT EXISTS user_settings (
    platform    TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    key         TEXT NOT NULL,
    value       TEXT NOT NULL,
    is_encrypted INTEGER NOT NULL DEFAULT 0,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (platform, user_id, key)
);

-- Schema 版本记录表
CREATE TABLE IF NOT EXISTS schema_version (
    version     INTEGER PRIMARY KEY,
    applied_at  TEXT NOT NULL DEFAULT (datetime('now')),
    description TEXT
);

-- 记录当前 Schema 版本
INSERT OR IGNORE INTO schema_version (version, description)
VALUES (3, 'Add notification_history table for cross-session notification history');

-- ─────────────────────────────────────────────────────────────────────────────
-- 通知历史表（v3 新增）
-- 存储通知项，支持跨会话查看历史。仅在 Tauri 端使用 SQLite 持久化。
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notification_history (
    id            TEXT PRIMARY KEY,          -- 通知项 UUID
    platform      TEXT NOT NULL,             -- 多租户隔离
    user_id       TEXT NOT NULL,
    type          TEXT NOT NULL,             -- price-drop / game-discount / card-drop / friend-playing / system
    title         TEXT NOT NULL,
    body          TEXT NOT NULL,
    icon          TEXT,                      -- 图标 URL（游戏封面等）
    action_url    TEXT,                      -- 点击跳转地址（steam://run/appid 等）
    action_label  TEXT,
    priority      TEXT NOT NULL DEFAULT 'normal', -- low / normal / high / urgent
    scope_key     TEXT,                      -- 去重维度（appId:730 / steamId:xxx）
    created_at    TEXT NOT NULL,             -- ISO 8601 时间戳
    read          INTEGER NOT NULL DEFAULT 0,-- 0=未读 1=已读
    metadata      TEXT                       -- JSON 字符串，承载各场景附加信息
);

-- 索引：按租户查询、按租户+时间倒序查询、按租户+未读查询
CREATE INDEX IF NOT EXISTS idx_notification_tenant ON notification_history(platform, user_id);
CREATE INDEX IF NOT EXISTS idx_notification_tenant_time ON notification_history(platform, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_unread ON notification_history(platform, user_id, read) WHERE read = 0;
"#;

/// 获取 Schema 版本
pub const SCHEMA_VERSION: i32 = 3;

// ─────────────────────────────────────────────────────────────────────────────
// 可更新列白名单 - 用于 update_game 的动态 SQL 构建防注入
// ─────────────────────────────────────────────────────────────────────────────

/// 游戏表可通过 `update_game` 更新的列白名单。
///
/// 此白名单与 `operations.rs` 中 `update_game` 的 `match` 分支必须保持一致。
/// 新增可更新列时，需同时修改此处和 `update_game` 的 match 分支。
/// 单元测试 `test_game_updatable_columns_complete` 会验证两者一致性。
pub const GAME_UPDATABLE_COLUMNS: &[(&str, ColumnType)] = &[
    ("name_cn", ColumnType::String),
    ("name_en", ColumnType::String),
    ("app_type", ColumnType::String),
    ("genres", ColumnType::String),
    ("publisher", ColumnType::String),
    ("developer", ColumnType::String),
    ("tags", ColumnType::String),
    ("release_date", ColumnType::I64),
    ("playtime_forever", ColumnType::I64),
    ("playtime_two_weeks", ColumnType::I64),
    ("rating", ColumnType::F64),
    ("is_favorite", ColumnType::Bool),
    ("is_delisted", ColumnType::Bool),
];

/// 可更新列的绑定类型
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum ColumnType {
    String,
    I64,
    F64,
    Bool,
}

/// 检查列名是否在可更新白名单中，返回其绑定类型
pub fn lookup_updatable_column(name: &str) -> Option<ColumnType> {
    GAME_UPDATABLE_COLUMNS
        .iter()
        .find(|(col, _)| *col == name)
        .map(|(_, ty)| *ty)
}