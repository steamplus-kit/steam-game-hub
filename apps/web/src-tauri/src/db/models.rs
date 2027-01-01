//! 数据库模型定义
//!
//! 参考 ElectronNet 项目设计，支持多租户（多 Steam 用户）场景。

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Steam 应用信息（数据库持久化）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SteamAppRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 应用名称
    pub name: Option<String>,
    /// 本地化名称 JSON（{"zh": "名称", "en": "Name"}）
    pub name_localized: String,
    /// 是否已安装
    pub installed: bool,
    /// 安装目录名称
    pub install_dir: Option<String>,
    /// 安装目录完整路径
    pub install_dir_path: Option<String>,
    /// 应用占用磁盘空间（字节）
    pub app_on_disk: Option<i64>,
    /// 应用真实占用空间（字节）
    pub app_on_disk_real: Option<i64>,
    /// 是否正在运行
    pub is_running: bool,
    /// 应用类型（game, dlc, tool, etc.）
    pub app_type: Option<String>,
    /// 开发者
    pub developer: Option<String>,
    /// 发行商
    pub publisher: Option<String>,
    /// Steam 发布日期（Unix 时间戳）
    pub steam_release_date: Option<i64>,
    /// 是否免费应用
    pub is_free_app: Option<bool>,
    /// 最后更新时间（Unix 时间戳）
    pub last_updated: Option<i64>,
    /// 最后游玩时间（Unix 时间戳）
    pub last_played: Option<i64>,
    /// 所属库文件夹路径
    pub library_path: Option<String>,
    /// 数据刷新时间（Unix 时间戳）
    pub refresh_time: i64,
}

/// Steam 用户信息（多租户支持）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SteamUserRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam ID（64 位）
    pub steam_id: String,
    /// Account ID（32 位）
    pub account_id: u32,
    /// 账号名称
    pub account_name: String,
    /// 用户昵称
    pub persona_name: Option<String>,
    /// 是否记住密码
    pub remember_password: Option<bool>,
    /// 是否开启离线模式
    pub wants_offline_mode: Option<bool>,
    /// 是否跳过离线模式警告
    pub skip_offline_mode_warning: Option<bool>,
    /// 是否允许自动登录
    pub allow_auto_login: Option<bool>,
    /// 是否最近登录用户
    pub most_recent: Option<bool>,
    /// 最近登录时间（Unix 时间戳）
    pub timestamp: Option<i64>,
    /// 全尺寸头像（184x184）Base64 或 URL
    pub avatar_full: Option<String>,
    /// 中等尺寸头像（64x64）Base64 或 URL
    pub avatar_medium: Option<String>,
    /// 小尺寸头像（32x32）Base64 或 URL
    pub avatar_small: Option<String>,
    /// 动画头像
    pub animated_avatar: Option<String>,
    /// 头像边框
    pub avatar_frame: Option<String>,
    /// Steam 等级
    pub level: Option<i32>,
    /// 等级样式类
    pub level_class: Option<String>,
}

/// 应用使用记录（游玩时长追踪）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UseAppRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 使用者的 Steam ID
    pub steam_id: String,
    /// 开始使用时间（Unix 时间戳）
    pub start_time: i64,
    /// 结束使用时间（Unix 时间戳）
    pub end_time: Option<i64>,
    /// 持续使用时间（秒）
    pub duration: Option<i64>,
}

/// 库文件夹信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LibraryFolderRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// 库文件夹路径
    pub path: String,
    /// 标签（如 "SSD"、"HDD"）
    pub label: Option<String>,
    /// 总大小（字节）
    pub total_size: Option<i64>,
    /// 应用数量
    pub app_count: Option<i32>,
    /// 最后扫描时间（Unix 时间戳）
    pub last_scanned: i64,
}

/// 全局状态（单行数据表）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalStatusRecord {
    /// ID（固定为 1）
    pub id: i32,
    /// 当前登录用户的 Steam ID
    pub active_user_steam_id: Option<String>,
    /// 刷新时间（Unix 时间戳）
    pub refresh_time: i64,
    /// 当前运行的应用 App ID
    pub running_app_id: Option<u32>,
    /// steamclient64.dll 文件路径
    pub steam_client_dll_64_path: Option<String>,
    /// steamclient.dll 文件路径
    pub steam_client_dll_path: Option<String>,
    /// Steam 可执行文件路径
    pub steam_exe_path: Option<String>,
    /// Steam 安装路径
    pub steam_path: Option<String>,
    /// Steam 进程 PID
    pub steam_pid: Option<u32>,
    /// steam_user 表刷新时间
    pub steam_user_refresh_time: Option<i64>,
}

/// 应用历史事件类型
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum AppHistoryEventType {
    Installed,
    Uninstalled,
    Updated,
    Started,
    Stopped,
}

/// 应用历史记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppHistoryRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 关联用户 Steam ID
    pub steam_id: Option<String>,
    /// 事件类型
    pub event_type: String,
    /// 事件时间（Unix 时间戳）
    pub event_time: i64,
    /// 旧大小（字节）
    pub old_size: Option<i64>,
    /// 新大小（字节）
    pub new_size: Option<i64>,
    /// 详细信息 JSON
    pub details: Option<String>,
}

/// 可挂卡游戏缓存记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FarmableGameRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 游戏名称
    pub name: String,
    /// 总游玩时长（分钟）
    pub playtime_forever: i64,
    /// 剩余掉落卡牌数
    pub card_drop_remaining: i32,
    /// 总掉落卡牌数
    pub card_drop_total: i32,
    /// 徽章等级
    pub badge_level: i32,
    /// 徽章进度（0.0-1.0）
    pub badge_progress: f64,
    /// 是否可挂卡
    pub is_farmable: bool,
    /// 最后游玩时间（Unix 时间戳）
    pub last_played: Option<i64>,
    /// 数据更新时间（Unix 时间戳）
    pub last_updated: i64,
    /// 用户 Steam ID
    pub steam_id: String,
}

/// 好友缓存记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FriendCacheRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam ID
    pub steam_id: String,
    /// 所属用户 Steam ID（多租户）
    pub owner_steam_id: String,
    /// 昵称
    pub name: String,
    /// 全尺寸头像 URL
    pub avatar_full: Option<String>,
    /// 中等尺寸头像 URL
    pub avatar_medium: Option<String>,
    /// 小尺寸头像 URL
    pub avatar_small: Option<String>,
    /// Steam 等级
    pub level: Option<i32>,
    /// 等级样式类
    pub level_class: Option<String>,
    /// 国家/地区
    pub country: Option<String>,
    /// 在线状态（0=离线, 1=在线, 2=忙碌, 3=离开, 4=打盹, 5=想交易, 6=想玩游戏）
    pub persona_state: i32,
    /// 最后离线时间（Unix 时间戳）
    pub last_logoff: Option<i64>,
    /// 个人资料 URL
    pub profile_url: Option<String>,
    /// 账号创建时间（Unix 时间戳）
    pub time_created: Option<i64>,
    /// 是否在线
    pub is_online: bool,
    /// 数据更新时间（Unix 时间戳）
    pub last_updated: i64,
    /// 静态信息更新时间（Unix 时间戳）
    pub static_updated: i64,
}

/// 报表统计缓存记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportStatsCacheRecord {
    pub id: Option<i64>,
    pub app_id: Option<u32>,
    pub stat_date: String,
    pub expense: f64,
    pub inbound_status: Option<String>,
    pub name: Option<String>,
    pub action: Option<String>,
    pub uids: Option<String>,
    pub updated_at: i64,
}

/// 勋章缓存记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BadgeCacheRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 徽章 ID
    pub badge_id: u32,
    /// 所属用户 Steam ID
    pub owner_steam_id: String,
    /// 徽章等级
    pub level: i32,
    /// 进度（0.0-1.0）
    pub progress: f64,
    /// 完成时间（Unix 时间戳）
    pub completion_time: Option<i64>,
    /// 徽章类型
    pub badge_type: Option<String>,
    /// 是否已完成
    pub is_completed: bool,
    /// 数据更新时间（Unix 时间戳）
    pub last_updated: i64,
}

/// 成就缓存记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AchievementCacheRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 所属用户 Steam ID
    pub owner_steam_id: String,
    /// 成就名称（API 名称）
    pub name: String,
    /// 成就描述
    pub description: Option<String>,
    /// 成就图标 URL
    pub icon: Option<String>,
    /// 未解锁图标 URL
    pub icon_gray: Option<String>,
    /// 是否隐藏
    pub hidden: bool,
    /// 是否已解锁
    pub achieved: bool,
    /// 解锁时间（Unix 时间戳）
    pub unlock_time: Option<i64>,
    /// 进度（0.0-1.0）
    pub progress: f64,
    /// 进度名称
    pub progress_name: Option<String>,
    /// Schema 是否已缓存
    pub is_schema_cached: bool,
    /// 数据更新时间（Unix 时间戳）
    pub last_updated: i64,
}

/// 游戏详情缓存记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameDetailsCacheRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 游戏类型（game, dlc, demo, etc.）
    pub game_type: Option<String>,
    /// 类型标签（JSON 数组）
    pub genres: Option<String>,
    /// 开发者（JSON 数组）
    pub developers: Option<String>,
    /// 发行商（JSON 数组）
    pub publishers: Option<String>,
    /// 发布日期（Unix 时间戳）
    pub release_date: Option<i64>,
    /// 简短描述
    pub short_description: Option<String>,
    /// 头图 URL
    pub header_image: Option<String>,
    /// 封面图 URL
    pub capsule_image: Option<String>,
    /// 评测评分
    pub review_score: Option<i32>,
    /// 评测数量
    pub review_count: Option<i32>,
    /// 推荐数量
    pub recommendations: Option<i32>,
    /// 当前价格（JSON）
    pub price_current: Option<String>,
    /// 是否免费
    pub price_free: bool,
    /// 平台支持（JSON）
    pub platforms: Option<String>,
    /// Metacritic 评分
    pub metacritic_score: Option<i32>,
    /// 数据更新时间（Unix 时间戳）
    pub last_updated: i64,
}

/// 游戏时长汇总记录（API历史时长 + 本地实时增量）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaytimeSummaryRecord {
    /// 数据库主键 ID
    pub id: i64,
    /// Steam App ID
    pub app_id: u32,
    /// 用户 Steam ID
    pub steam_id: String,
    /// 游戏名称
    pub app_name: Option<String>,
    /// API 历史时长（分钟）
    pub api_playtime: i64,
    /// 本地增量时长（分钟）
    pub local_playtime: i64,
    /// 总时长（分钟） = api_playtime + local_playtime
    pub total_playtime: i64,
    /// API 同步时间（Unix 时间戳）
    pub last_api_sync: i64,
    /// 本地更新时间（Unix 时间戳）
    pub last_local_update: i64,
}

// ═══ 生涯报告相关模型 ═══

/// 生涯事件类型
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum CareerEventType {
    License,
    Purchase,
    Refund,
    Topup,
    Playtime,
    Friend,
    LocalInstall,
}

/// 生涯事件来源
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum CareerEventSource {
    Transaction,
    License,
    Friend,
    Playtime,
    LocalGame,
    Api,
}

/// 生涯事件记录
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CareerEventRecord {
    /// 唯一标识（career:{type}:{date}:{appId|0}:{key}）
    pub uid: String,
    /// 事件类型
    pub event_type: String,
    /// 事件日期（YYYY-MM-DD）
    pub event_date: String,
    /// 事件时间戳（Unix 秒）
    pub event_timestamp: i64,
    /// 年月（YYYY-MM）
    pub year_month: String,
    /// 游戏名称
    pub game_name: Option<String>,
    /// Steam App ID
    pub app_id: Option<u32>,
    /// 数据来源
    pub source: String,
    /// 详细负载（JSON 字符串）
    pub payload: String,
    /// 计算时间（Unix 秒）
    pub computed_at: i64,
    /// 最后看到时间（Unix 秒）
    pub last_seen_at: i64,
}

/// 支付方式
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Payment {
    pub method: String,
    pub amount: String,
}

/// 分割支付信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SplitInfo {
    pub original_total: Option<String>,
    pub split_count: Option<u32>,
    pub payments: Option<Vec<Payment>>,
}

/// 消费记录镜像（对齐 Web 端 TransactionRecord）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransactionRecord {
    pub id: Option<i64>,
    pub uid: String,
    pub date: String,
    pub item: String,
    pub action: String,
    pub category: String,
    pub total: String,
    #[serde(rename = "walletChange")]
    pub wallet_change: String,
    pub payments: Vec<Payment>,
    #[serde(rename = "splitInfo")]
    pub split_info: Option<SplitInfo>,
    pub currency: Option<String>,
    #[serde(rename = "relatedAppId")]
    pub related_app_id: Option<u32>,
    #[serde(rename = "matchType")]
    pub match_type: Option<String>,
    #[serde(rename = "updatedAt")]
    pub updated_at: i64,
    pub source: String,
}

/// 许可证镜像（对齐 Web 端 LicenseRecord）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseRecord {
    pub id: Option<i64>,
    pub uid: String,
    pub date: String,
    pub name: String,
    pub category: String,
    #[serde(rename = "categoryLabel")]
    pub category_label: String,
    pub details: String,
    #[serde(rename = "relatedAppId")]
    pub related_app_id: Option<u32>,
    #[serde(rename = "matchType")]
    pub match_type: Option<String>,
    #[serde(rename = "updatedAt")]
    pub updated_at: i64,
    pub source: String,
}

/// 生涯构建快照输入
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CareerBuilderSnapshot {
    pub transactions: Vec<TransactionRecord>,
    pub licenses: Vec<LicenseRecord>,
    pub friends: Vec<FriendCacheRecord>,
    #[serde(rename = "playtime_summary")]
    pub playtime_summary: Vec<PlaytimeSummaryRecord>,
    #[serde(rename = "steam_apps")]
    pub steam_apps: Vec<SteamAppRecord>,
}

/// 生涯构建结果
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CareerBuildResult {
    pub added: u32,
    pub updated: u32,
    pub removed: u32,
    pub total: u32,
    pub duration_ms: u64,
}

/// 生涯统计年月项
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CareerStatsYearMonth {
    pub ym: String,
    pub count: u32,
}

/// 生涯统计输出
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CareerStats {
    pub total: u32,
    pub by_type: HashMap<String, u32>,
    pub by_year_month: Vec<CareerStatsYearMonth>,
    pub first_event_date: Option<String>,
    pub last_event_date: Option<String>,
    pub total_amount: Option<f64>,
}

/// 收藏分组缓存记录（Steam 云存档同步）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CollectionCacheRecord {
    /// 数据库主键
    pub id: i64,
    /// 分组 ID（如 favorite, from-tag-xxx, uc-xxx）
    pub collection_id: String,
    /// 分组名称
    pub name: String,
    /// 游戏 AppID 列表（JSON 数组字符串）
    pub game_ids: String,
    /// 分组来源（favorite, hidden, tag, manual）
    pub source: Option<String>,
    /// 云存档时间戳
    pub timestamp: i64,
    /// 云存档版本号
    pub version: Option<String>,
    /// 创建时间（Unix 秒）
    pub created_at: i64,
    /// 更新时间（Unix 秒）
    pub updated_at: i64,
}

/// 收藏分组同步结果
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CollectionSyncResult {
    /// 新增分组数
    pub added: u32,
    /// 更新分组数
    pub updated: u32,
    /// 总分组数
    pub total: u32,
    /// 总游戏数
    pub total_games: u32,
}