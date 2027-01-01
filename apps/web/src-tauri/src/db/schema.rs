//! 数据库表结构定义（SQL Schema）
//!
//! 参考 ElectronNet Migrations 设计，支持多租户场景。

/// 数据库初始化 SQL
pub const INIT_SCHEMA: &str = "
-- 全局状态表（单行数据表）
CREATE TABLE IF NOT EXISTS global_status (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    active_user_steam_id TEXT,
    refresh_time INTEGER NOT NULL DEFAULT 0,
    running_app_id INTEGER,
    steam_client_dll_64_path TEXT,
    steam_client_dll_path TEXT,
    steam_exe_path TEXT,
    steam_path TEXT,
    steam_pid INTEGER,
    steam_user_refresh_time INTEGER
);

-- 初始化全局状态（确保有一行数据）
INSERT OR IGNORE INTO global_status (id, refresh_time) VALUES (1, 0);

-- Steam 应用表
CREATE TABLE IF NOT EXISTS steam_app (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL UNIQUE,
    name TEXT,
    name_localized TEXT NOT NULL DEFAULT '{}',
    installed INTEGER NOT NULL DEFAULT 0,
    install_dir TEXT,
    install_dir_path TEXT,
    app_on_disk INTEGER,
    app_on_disk_real INTEGER,
    is_running INTEGER NOT NULL DEFAULT 0,
    app_type TEXT,
    developer TEXT,
    publisher TEXT,
    steam_release_date INTEGER,
    is_free_app INTEGER,
    last_updated INTEGER,
    last_played INTEGER,
    library_path TEXT,
    refresh_time INTEGER NOT NULL DEFAULT 0
);

-- Steam 应用表索引
CREATE INDEX IF NOT EXISTS IX_steam_app_app_id ON steam_app(app_id);
CREATE INDEX IF NOT EXISTS steam_app_installed_idx ON steam_app(installed);
CREATE INDEX IF NOT EXISTS steam_app_name_idx ON steam_app(name);
CREATE INDEX IF NOT EXISTS steam_app_library_path_idx ON steam_app(library_path);

-- Steam 用户表（多租户支持）
CREATE TABLE IF NOT EXISTS steam_user (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    steam_id TEXT NOT NULL UNIQUE,
    account_id INTEGER NOT NULL,
    account_name TEXT NOT NULL,
    persona_name TEXT,
    remember_password INTEGER,
    wants_offline_mode INTEGER,
    skip_offline_mode_warning INTEGER,
    allow_auto_login INTEGER,
    most_recent INTEGER,
    timestamp INTEGER,
    avatar_full TEXT,
    avatar_medium TEXT,
    avatar_small TEXT,
    animated_avatar TEXT,
    avatar_frame TEXT,
    level INTEGER,
    level_class TEXT
);

-- Steam 用户表索引
CREATE INDEX IF NOT EXISTS IX_steam_user_account_id ON steam_user(account_id);
CREATE INDEX IF NOT EXISTS IX_steam_user_steam_id ON steam_user(steam_id);
CREATE INDEX IF NOT EXISTS steam_user_most_recent_idx ON steam_user(most_recent);

-- 应用使用记录表（游玩时长追踪）
CREATE TABLE IF NOT EXISTS use_app_record (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL,
    steam_id TEXT NOT NULL,
    start_time INTEGER NOT NULL,
    end_time INTEGER,
    duration INTEGER
);

-- 应用使用记录表索引
CREATE INDEX IF NOT EXISTS use_app_record_app_id_idx ON use_app_record(app_id);
CREATE INDEX IF NOT EXISTS use_app_record_start_time_idx ON use_app_record(start_time);
CREATE INDEX IF NOT EXISTS use_app_record_steam_id_idx ON use_app_record(steam_id);
CREATE INDEX IF NOT EXISTS use_app_record_steam_id_app_id_idx ON use_app_record(steam_id, app_id);

-- 库文件夹表
CREATE TABLE IF NOT EXISTS library_folder (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL UNIQUE,
    label TEXT,
    total_size INTEGER,
    app_count INTEGER,
    last_scanned INTEGER NOT NULL DEFAULT 0
);

-- 应用历史记录表（安装/卸载/更新追踪）
CREATE TABLE IF NOT EXISTS app_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL,
    steam_id TEXT,
    event_type TEXT NOT NULL,
    event_time INTEGER NOT NULL,
    old_size INTEGER,
    new_size INTEGER,
    details TEXT
);

-- 应用历史记录表索引
CREATE INDEX IF NOT EXISTS app_history_app_id_idx ON app_history(app_id);
CREATE INDEX IF NOT EXISTS app_history_event_time_idx ON app_history(event_time);
CREATE INDEX IF NOT EXISTS app_history_event_type_idx ON app_history(event_type);
CREATE INDEX IF NOT EXISTS app_history_steam_id_idx ON app_history(steam_id);

-- 同步元数据表
CREATE TABLE IF NOT EXISTS sync_metadata (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0
);

-- 初始化同步元数据
INSERT OR IGNORE INTO sync_metadata (key, value, updated_at) VALUES ('last_full_scan', '0', 0);
INSERT OR IGNORE INTO sync_metadata (key, value, updated_at) VALUES ('schema_version', '1', 0);

-- 可挂卡游戏缓存表
CREATE TABLE IF NOT EXISTS farmable_games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    playtime_forever INTEGER NOT NULL DEFAULT 0,
    card_drop_remaining INTEGER NOT NULL DEFAULT 0,
    card_drop_total INTEGER NOT NULL DEFAULT 0,
    badge_level INTEGER NOT NULL DEFAULT 0,
    badge_progress REAL NOT NULL DEFAULT 0.0,
    is_farmable INTEGER NOT NULL DEFAULT 1,
    last_played INTEGER,
    last_updated INTEGER NOT NULL DEFAULT 0,
    steam_id TEXT NOT NULL DEFAULT ''
);

-- 可挂卡游戏表索引
CREATE INDEX IF NOT EXISTS farmable_games_app_id_idx ON farmable_games(app_id);
CREATE INDEX IF NOT EXISTS farmable_games_card_remaining_idx ON farmable_games(card_drop_remaining);
CREATE INDEX IF NOT EXISTS farmable_games_steam_id_idx ON farmable_games(steam_id);
CREATE INDEX IF NOT EXISTS farmable_games_is_farmable_idx ON farmable_games(is_farmable);

-- 好友缓存表
CREATE TABLE IF NOT EXISTS friends_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    steam_id TEXT NOT NULL UNIQUE,
    owner_steam_id TEXT NOT NULL,
    name TEXT NOT NULL,
    avatar_full TEXT,
    avatar_medium TEXT,
    avatar_small TEXT,
    level INTEGER,
    level_class TEXT,
    country TEXT,
    persona_state INTEGER NOT NULL DEFAULT 0,
    last_logoff INTEGER,
    profile_url TEXT,
    time_created INTEGER,
    is_online INTEGER NOT NULL DEFAULT 0,
    last_updated INTEGER NOT NULL DEFAULT 0,
    static_updated INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS friends_cache_steam_id_idx ON friends_cache(steam_id);
CREATE INDEX IF NOT EXISTS friends_cache_owner_idx ON friends_cache(owner_steam_id);
CREATE INDEX IF NOT EXISTS friends_cache_online_idx ON friends_cache(is_online);

-- 勋章缓存表
CREATE TABLE IF NOT EXISTS badges_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL,
    badge_id INTEGER NOT NULL,
    owner_steam_id TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 0,
    progress REAL NOT NULL DEFAULT 0.0,
    completion_time INTEGER,
    badge_type TEXT,
    is_completed INTEGER NOT NULL DEFAULT 0,
    last_updated INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS badges_cache_app_id_idx ON badges_cache(app_id);
CREATE INDEX IF NOT EXISTS badges_cache_owner_idx ON badges_cache(owner_steam_id);
CREATE INDEX IF NOT EXISTS badges_cache_completed_idx ON badges_cache(is_completed);
CREATE UNIQUE INDEX IF NOT EXISTS badges_cache_unique_idx ON badges_cache(owner_steam_id, app_id, badge_id);

-- 成就缓存表
CREATE TABLE IF NOT EXISTS achievements_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL,
    owner_steam_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    icon TEXT,
    icon_gray TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    achieved INTEGER NOT NULL DEFAULT 0,
    unlock_time INTEGER,
    progress REAL NOT NULL DEFAULT 0.0,
    progress_name TEXT,
    is_schema_cached INTEGER NOT NULL DEFAULT 1,
    last_updated INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS achievements_cache_app_id_idx ON achievements_cache(app_id);
CREATE INDEX IF NOT EXISTS achievements_cache_owner_idx ON achievements_cache(owner_steam_id);
CREATE INDEX IF NOT EXISTS achievements_cache_achieved_idx ON achievements_cache(achieved);
CREATE UNIQUE INDEX IF NOT EXISTS achievements_cache_unique_idx ON achievements_cache(owner_steam_id, app_id, name);

-- 游戏详情缓存表
CREATE TABLE IF NOT EXISTS game_details_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL UNIQUE,
    type TEXT,
    genres TEXT,
    developers TEXT,
    publishers TEXT,
    release_date INTEGER,
    short_description TEXT,
    header_image TEXT,
    capsule_image TEXT,
    review_score INTEGER,
    review_count INTEGER,
    recommendations INTEGER,
    price_current TEXT,
    price_free INTEGER NOT NULL DEFAULT 0,
    platforms TEXT,
    metacritic_score INTEGER,
    last_updated INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS game_details_cache_app_id_idx ON game_details_cache(app_id);

-- 游戏时长汇总表（API历史时长 + 本地实时增量）
CREATE TABLE IF NOT EXISTS playtime_summary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL,
    steam_id TEXT NOT NULL,
    app_name TEXT,
    api_playtime INTEGER NOT NULL DEFAULT 0,
    local_playtime INTEGER NOT NULL DEFAULT 0,
    total_playtime INTEGER NOT NULL DEFAULT 0,
    last_api_sync INTEGER NOT NULL DEFAULT 0,
    last_local_update INTEGER NOT NULL DEFAULT 0,
    UNIQUE(app_id, steam_id)
);
-- 游戏时长汇总表索引
CREATE INDEX IF NOT EXISTS playtime_summary_app_id_idx ON playtime_summary(app_id);
CREATE INDEX IF NOT EXISTS playtime_summary_steam_id_idx ON playtime_summary(steam_id);

-- 报表统计缓存表
CREATE TABLE IF NOT EXISTS report_stats_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER,
    stat_date TEXT NOT NULL, -- YYYY-MM-DD
    expense REAL NOT NULL DEFAULT 0.0,
    inbound_status TEXT, -- store, retail, gift, free, etc.
    name TEXT,
    action TEXT,
    uids TEXT, -- 逗号分隔的原始 UID
    updated_at INTEGER NOT NULL DEFAULT 0
);

-- 报表统计缓存表索引
CREATE INDEX IF NOT EXISTS report_stats_cache_app_id_idx ON report_stats_cache(app_id);
CREATE INDEX IF NOT EXISTS report_stats_cache_date_idx ON report_stats_cache(stat_date);
CREATE INDEX IF NOT EXISTS report_stats_cache_unique_idx ON report_stats_cache(app_id, stat_date, expense, action, name);
CREATE INDEX IF NOT EXISTS playtime_summary_total_idx ON playtime_summary(total_playtime);

-- 生涯事件表
CREATE TABLE IF NOT EXISTS career_events (
    uid TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    event_date TEXT NOT NULL,
    event_timestamp INTEGER NOT NULL,
    year_month TEXT NOT NULL,
    game_name TEXT,
    app_id INTEGER,
    source TEXT NOT NULL,
    payload TEXT NOT NULL,
    computed_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
);

-- 生涯事件表索引
CREATE INDEX IF NOT EXISTS career_events_type_idx ON career_events(event_type);
CREATE INDEX IF NOT EXISTS career_events_date_idx ON career_events(event_date);
CREATE INDEX IF NOT EXISTS career_events_ym_idx ON career_events(year_month);
CREATE INDEX IF NOT EXISTS career_events_app_id_idx ON career_events(app_id);
CREATE INDEX IF NOT EXISTS career_events_source_idx ON career_events(source);
CREATE INDEX IF NOT EXISTS career_events_timestamp_idx ON career_events(event_timestamp);

-- 收藏分组缓存表（Steam 云存档同步）
CREATE TABLE IF NOT EXISTS collections_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collection_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    game_ids TEXT NOT NULL DEFAULT '[]',
    source TEXT,
    timestamp INTEGER NOT NULL DEFAULT 0,
    version TEXT,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS collections_cache_id_idx ON collections_cache(collection_id);
CREATE INDEX IF NOT EXISTS collections_cache_source_idx ON collections_cache(source);
CREATE INDEX IF NOT EXISTS collections_cache_updated_idx ON collections_cache(updated_at);

-- 升级 schema 版本到 2
UPDATE sync_metadata SET value='2', updated_at=strftime('%s','now') WHERE key='schema_version' AND value='1';
";

/// 检查表是否存在
pub const CHECK_TABLE_EXISTS: &str = "SELECT name FROM sqlite_master WHERE type='table' AND name=?";

/// 获取 schema 版本
pub const GET_SCHEMA_VERSION: &str = "SELECT value FROM sync_metadata WHERE key='schema_version'";

/// 更新 schema 版本
pub const SET_SCHEMA_VERSION: &str = "UPDATE sync_metadata SET value=?, updated_at=? WHERE key='schema_version'";