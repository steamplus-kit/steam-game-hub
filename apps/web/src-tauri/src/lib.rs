mod commands;
mod commands_v2;
mod db;
mod db_v2;
mod idle_control;
mod scheduler;
mod steam_api;
mod steam_cm_client;
mod steam_process;
mod steam_status;
mod steam_local;
mod achievement;
mod app_status_poller;
mod cloud_save;

use tauri::{Emitter, Manager};
use tauri_plugin_store::StoreExt;

/// 应用全局配置（通过 Tauri Store 持久化）
#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct AppConfig {
    #[serde(rename = "steamApiKey", default)]
    pub steam_api_key: String,
    #[serde(rename = "steamId", default)]
    pub steam_id: String,
    #[serde(rename = "dbMaintenance", default)]
    pub db_maintenance: DbMaintenanceConfig,
}

impl std::fmt::Debug for AppConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AppConfig")
            .field("steam_api_key", &if self.steam_api_key.is_empty() { "<empty>" } else { "<redacted>" })
            .field("steam_id", &self.steam_id)
            .field("db_maintenance", &self.db_maintenance)
            .finish()
    }
}

/// 数据库维护配置
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct DbMaintenanceConfig {
    /// 是否启用自动维护
    #[serde(rename = "enabled", default)]
    pub enabled: bool,
    /// 维护执行时间（小时，0-23）
    #[serde(rename = "hour", default = "default_maintenance_hour")]
    pub hour: u32,
    /// 是否执行 VACUUM（每月）
    #[serde(rename = "vacuum", default = "default_true")]
    pub vacuum: bool,
    /// 是否执行 ANALYZE（每周）
    #[serde(rename = "analyze", default = "default_true")]
    pub analyze: bool,
    /// 是否执行完整性检查（每周）
    #[serde(rename = "integrityCheck", default = "default_true")]
    pub integrity_check: bool,
}

fn default_maintenance_hour() -> u32 {
    3
}

fn default_true() -> bool {
    true
}

impl Default for DbMaintenanceConfig {
    fn default() -> Self {
        Self {
            enabled: false, // 默认关闭
            hour: 3,
            vacuum: true,
            analyze: true,
            integrity_check: true,
        }
    }
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            steam_api_key: String::new(),
            steam_id: String::new(),
            db_maintenance: DbMaintenanceConfig::default(),
        }
    }
}

/// 从 Tauri Store 加载配置，若不存在则返回默认值
fn load_config(app: &tauri::AppHandle) -> AppConfig {
    match app.store("settings.json") {
        Ok(store) => {
            let json = store.get("app-settings");
            json.and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or_default()
        }
        Err(_) => AppConfig::default(),
    }
}

/// 保存配置到 Tauri Store
fn save_config(app: &tauri::AppHandle, config: &AppConfig) -> Result<(), String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    let value =
        serde_json::to_value(config).map_err(|e| format!("序列化配置失败: {}", e))?;
    store.set("app-settings", value);
    store.save().map_err(|e| format!("保存配置失败: {}", e))?;
    Ok(())
}

#[tauri::command]
fn get_config(app: tauri::AppHandle) -> AppConfig {
    load_config(&app)
}

#[tauri::command]
fn save_app_config(app: tauri::AppHandle, config: AppConfig) -> Result<(), String> {
    save_config(&app, &config)
}

// ═══ 数据库相关 Tauri 命令 ═══

/// 获取数据库中已安装应用列表
#[tauri::command]
fn db_get_installed_apps() -> Result<Vec<db::SteamAppRecord>, String> {
    db::get_installed_apps().map_err(|e| e.to_string())
}

/// 获取应用历史记录
#[tauri::command]
fn db_get_app_history(app_id: u32, limit: u32) -> Result<Vec<db::AppHistoryRecord>, String> {
    db::get_app_history(app_id, limit).map_err(|e| e.to_string())
}

/// 获取用户游玩时长统计
#[tauri::command]
fn db_get_playtime_stats(steam_id: String) -> Result<Vec<db::PlaytimeStats>, String> {
    db::get_user_playtime_stats(&steam_id).map_err(|e| e.to_string())
}

/// 同步应用数据到数据库
#[tauri::command]
fn db_sync_apps() -> Result<db::SyncResult, String> {
    let steam_path = steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;
    db::sync_installed_apps(&steam_path).map_err(|e| e.to_string())
}

/// 同步本地应用到 SQLite 并返回汇总（增量更新，避免每次都重新获取）
#[tauri::command]
fn db_sync_local_apps() -> Result<crate::steam_status::LocalAppsSummary, String> {
    let steam_path = steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;
    db::sync_local_apps_to_db(&steam_path)
}

/// 获取当前活跃用户
#[tauri::command]
fn db_get_active_user() -> Result<Option<db::SteamUserRecord>, String> {
    db::get_active_user().map_err(|e| e.to_string())
}

/// 获取库文件夹列表
#[tauri::command]
fn db_get_library_folders() -> Result<Vec<db::LibraryFolderRecord>, String> {
    db::get_library_folders().map_err(|e| e.to_string())
}

/// 获取综合趋势数据（安装数 + 游玩时长）
#[tauri::command]
fn db_get_combined_trend(days: u32) -> Result<db::CombinedTrend, String> {
    db::get_combined_trend(days).map_err(|e| e.to_string())
}

/// 获取安装趋势数据
#[tauri::command]
fn db_get_install_trend(days: u32) -> Result<Vec<db::TrendPoint>, String> {
    db::get_installed_count_trend(days).map_err(|e| e.to_string())
}

/// 获取使用趋势数据（游玩时长）
#[tauri::command]
fn db_get_usage_trend(days: u32) -> Result<Vec<db::TrendPoint>, String> {
    db::get_usage_trend(days).map_err(|e| e.to_string())
}

/// 获取可挂卡游戏列表（从缓存）
#[tauri::command]
fn db_get_farmable_games(steam_id: String) -> Result<Vec<db::FarmableGameRecord>, String> {
    db::get_farmable_games(&steam_id).map_err(|e| e.to_string())
}

/// 获取可挂卡游戏缓存时间
#[tauri::command]
fn db_get_farmable_games_cache_time(steam_id: String) -> Result<Option<i64>, String> {
    db::get_farmable_games_cache_time(&steam_id).map_err(|e| e.to_string())
}

/// 更新单个游戏的卡牌剩余数
#[tauri::command]
fn db_update_game_card_remaining(app_id: u32, card_remaining: i32) -> Result<(), String> {
    db::update_game_card_remaining(app_id, card_remaining).map_err(|e| e.to_string())
}

/// 同步可挂卡游戏到数据库
#[tauri::command]
fn db_sync_farmable_games(steam_id: String, games: Vec<db::FarmableGameRecord>) -> Result<(), String> {
    db::sync_farmable_games(&steam_id, &games).map_err(|e| e.to_string())
}

// ═══ 好友缓存命令 ═══

/// 获取好友列表（从缓存）
#[tauri::command]
fn db_get_friends(owner_steam_id: String) -> Result<Vec<db::FriendCacheRecord>, String> {
    db::get_friends(&owner_steam_id).map_err(|e| e.to_string())
}

/// 获取好友缓存时间
#[tauri::command]
fn db_get_friends_cache_time(owner_steam_id: String) -> Result<Option<i64>, String> {
    db::get_friends_cache_time(&owner_steam_id).map_err(|e| e.to_string())
}

/// 同步好友列表到数据库
#[tauri::command]
fn db_sync_friends(owner_steam_id: String, friends: Vec<db::FriendCacheRecord>) -> Result<(), String> {
    db::sync_friends(&owner_steam_id, &friends).map_err(|e| e.to_string())
}

/// 增量更新好友在线状态
#[tauri::command]
fn db_update_friends_online_status(updates: Vec<db::FriendOnlineStatusUpdate>) -> Result<(), String> {
    db::update_friends_online_status(&updates).map_err(|e| e.to_string())
}

// ═══ 勋章缓存命令 ═══

/// 获取勋章列表（从缓存）
#[tauri::command]
fn db_get_badges(owner_steam_id: String) -> Result<Vec<db::BadgeCacheRecord>, String> {
    db::get_badges(&owner_steam_id).map_err(|e| e.to_string())
}

/// 同步勋章到数据库
#[tauri::command]
fn db_sync_badges(owner_steam_id: String, badges: Vec<db::BadgeCacheRecord>) -> Result<(), String> {
    db::sync_badges(&owner_steam_id, &badges).map_err(|e| e.to_string())
}

/// 更新单个勋章进度
#[tauri::command]
fn db_update_badge_progress(owner_steam_id: String, app_id: u32, badge_id: u32, progress: f64) -> Result<(), String> {
    db::update_badge_progress(&owner_steam_id, app_id, badge_id, progress).map_err(|e| e.to_string())
}

// ═══ 成就缓存命令 ═══

/// 获取游戏成就列表（从缓存）
#[tauri::command]
fn db_get_achievements(owner_steam_id: String, app_id: u32) -> Result<Vec<db::AchievementCacheRecord>, String> {
    db::get_achievements(&owner_steam_id, app_id).map_err(|e| e.to_string())
}

/// 同步成就到数据库
#[tauri::command]
fn db_sync_achievements(owner_steam_id: String, app_id: u32, achievements: Vec<db::AchievementCacheRecord>) -> Result<(), String> {
    db::sync_achievements(&owner_steam_id, app_id, &achievements).map_err(|e| e.to_string())
}

// ═══ 游戏详情缓存命令 ═══

/// 获取游戏详情（从缓存）
#[tauri::command]
fn db_get_game_details(app_id: u32) -> Result<Option<db::GameDetailsCacheRecord>, String> {
    db::get_game_details(app_id).map_err(|e| e.to_string())
}

/// 批量获取游戏详情
#[tauri::command]
fn db_get_game_details_batch(app_ids: Vec<u32>) -> Result<Vec<db::GameDetailsCacheRecord>, String> {
    db::get_game_details_batch(&app_ids).map_err(|e| e.to_string())
}

/// 同步游戏详情
#[tauri::command]
fn db_sync_game_details(details: Vec<db::GameDetailsCacheRecord>) -> Result<(), String> {
    db::sync_game_details(&details).map_err(|e| e.to_string())
}

// ═══ 游戏时长汇总命令 ═══

/// 获取用户的所有游戏时长汇总
#[tauri::command]
fn db_get_playtime_summary(steam_id: String) -> Result<Vec<db::PlaytimeSummaryRecord>, String> {
    db::get_playtime_summary(&steam_id).map_err(|e| e.to_string())
}

/// 获取单个游戏的时长汇总
#[tauri::command]
fn db_get_playtime_summary_by_app(steam_id: String, app_id: u32) -> Result<Option<db::PlaytimeSummaryRecord>, String> {
    db::get_playtime_summary_by_app(&steam_id, app_id).map_err(|e| e.to_string())
}

/// 同步 API 历史时长到汇总表（单个游戏）
#[tauri::command]
fn db_sync_api_playtime(steam_id: String, app_id: u32, app_name: String, api_playtime: i64) -> Result<(), String> {
    db::sync_api_playtime(&steam_id, app_id, &app_name, api_playtime).map_err(|e| e.to_string())
}

/// 批量同步 API 历史时长到汇总表（原子操作）
/// games 格式: Vec<[app_id, app_name, api_playtime_minutes]>
#[tauri::command]
fn db_sync_api_playtime_batch(steam_id: String, games: Vec<serde_json::Value>) -> Result<u32, String> {
    let parsed: Vec<(u32, String, i64)> = games.iter().filter_map(|g| {
        let app_id = g.get("appId")?.as_u64()? as u32;
        let app_name = g.get("appName")?.as_str().unwrap_or("Unknown").to_string();
        let api_playtime = g.get("apiPlaytime")?.as_i64()?;
        Some((app_id, app_name, api_playtime))
    }).collect();
    let count = parsed.len() as u32;
    db::sync_api_playtime_batch(&steam_id, &parsed.iter().map(|(id, name, pt)| (*id, name.as_str(), *pt)).collect::<Vec<_>>())
        .map_err(|e| e.to_string())?;
    Ok(count)
}

/// 累加本地实时时长
#[tauri::command]
fn db_add_local_playtime(steam_id: String, app_id: u32, app_name: String, duration_minutes: i64) -> Result<(), String> {
    db::add_local_playtime(&steam_id, app_id, &app_name, duration_minutes).map_err(|e| e.to_string())
}

/// 获取 Top N 游戏时长排行
#[tauri::command]
fn db_get_top_playtime(steam_id: String, limit: u32) -> Result<Vec<db::PlaytimeSummaryRecord>, String> {
    db::get_top_playtime(&steam_id, limit).map_err(|e| e.to_string())
}

/// 获取用户总时长统计
#[tauri::command]
fn db_get_total_playtime_stats(steam_id: String) -> Result<db::TotalPlaytimeStats, String> {
    db::get_total_playtime_stats(&steam_id).map_err(|e| e.to_string())
}

// ═══ 生涯报告命令 ═══

/// 重新构建生涯事件
#[tauri::command(rename_all = "camelCase")]
async fn career_rebuild(snap: db::CareerBuilderSnapshot) -> Result<db::CareerBuildResult, String> {
    tokio::task::spawn_blocking(move || {
        db::career::rebuild_career_events(&snap).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 列出生涯事件
#[tauri::command(rename_all = "camelCase")]
async fn career_list_events(
    limit: u32,
    offset: u32,
    event_type: Option<String>,
    year_month: Option<String>,
    search: Option<String>,
) -> Result<Vec<db::CareerEventRecord>, String> {
    tokio::task::spawn_blocking(move || {
        db::career::list_events(limit, offset, event_type, year_month, search).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 获取生涯统计
#[tauri::command(rename_all = "camelCase")]
async fn career_stats() -> Result<db::CareerStats, String> {
    tokio::task::spawn_blocking(move || {
        db::career::compute_stats().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 清空生涯事件
#[tauri::command(rename_all = "camelCase")]
async fn career_clear() -> Result<u32, String> {
    tokio::task::spawn_blocking(move || {
        db::career::clear_all().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 构建生涯快照
#[tauri::command(rename_all = "camelCase")]
async fn career_snapshot(steam_id: String) -> Result<db::CareerBuilderSnapshot, String> {
    tokio::task::spawn_blocking(move || {
        db::career::build_snapshot_from_db(&steam_id).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ═══ 收藏分组同步命令 ═══

/// 解析 Steam 云存档收藏分组文件路径
///
/// 路径: {steam_path}/userdata/{account_id}/config/cloudstorage/cloud-storage-namespace-1.json
fn resolve_cloud_storage_path() -> Result<std::path::PathBuf, String> {
    let steam_path = steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| db::get_active_user().ok().flatten().map(|u| u.account_id))
        .ok_or("无法获取当前 Steam 用户 Account ID，请确保 Steam 已登录或存在历史登录记录")?;

    Ok(std::path::PathBuf::from(&steam_path)
        .join("userdata")
        .join(account_id.to_string())
        .join("config")
        .join("cloudstorage")
        .join("cloud-storage-namespace-1.json"))
}

/// 读取本地 Steam 云存档中的收藏分组数据
///
/// 路径: {steam_path}/userdata/{account_id}/config/cloudstorage/cloud-storage-namespace-1.json
#[tauri::command]
fn read_steam_cloud_collections() -> Result<String, String> {
    let file_path = resolve_cloud_storage_path()?;

    if !file_path.exists() {
        return Err(format!(
            "云存档文件不存在: {}，请确保 Steam 云同步已开启",
            file_path.display()
        ));
    }

    std::fs::read_to_string(&file_path)
        .map_err(|e| format!("读取云存档失败 ({}): {}", file_path.display(), e))
}

/// 同步收藏分组到后端 SQLite 缓存
#[tauri::command]
fn sync_collections_to_db(records: Vec<db::CollectionCacheRecord>) -> Result<db::CollectionSyncResult, String> {
    db::sync_collections(&records).map_err(|e| e.to_string())
}

/// 获取后端 SQLite 缓存中的收藏分组
#[tauri::command]
fn get_cached_collections() -> Result<Vec<db::CollectionCacheRecord>, String> {
    db::get_collections().map_err(|e| e.to_string())
}

/// Steam 云存档文件信息
#[derive(Debug, Clone, serde::Serialize)]
struct SteamCloudCollectionsInfo {
    /// 文件是否存在
    exists: bool,
    /// 文件路径
    file_path: String,
    /// 文件大小（字节）
    file_size: u64,
    /// 最后修改时间（Unix 秒）
    modified_at: i64,
    /// Steam 客户端是否正在运行
    steam_running: bool,
}

/// 获取 Steam 云存档收藏分组文件信息
#[tauri::command]
fn get_steam_cloud_collections_info() -> Result<SteamCloudCollectionsInfo, String> {
    let file_path = resolve_cloud_storage_path()?;
    let steam_running = steam_process::is_steam_running();

    if !file_path.exists() {
        return Ok(SteamCloudCollectionsInfo {
            exists: false,
            file_path: file_path.display().to_string(),
            file_size: 0,
            modified_at: 0,
            steam_running,
        });
    }

    let metadata = std::fs::metadata(&file_path)
        .map_err(|e| format!("获取文件元数据失败: {}", e))?;

    let modified_at = metadata.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    Ok(SteamCloudCollectionsInfo {
        exists: true,
        file_path: file_path.display().to_string(),
        file_size: metadata.len(),
        modified_at,
        steam_running,
    })
}

/// 回写结果
#[derive(Debug, Clone, serde::Serialize)]
struct SteamCloudWriteResult {
    /// 是否成功
    success: bool,
    /// 备份文件路径（如果已创建备份）
    backup_path: Option<String>,
    /// 写入的字节数
    bytes_written: usize,
    /// 消息
    message: String,
}

/// 最大保留备份数量
const MAX_BACKUPS: usize = 5;

/// 为云存档文件创建时间戳备份
///
/// 备份文件命名: cloud-storage-namespace-1.json.bak.{YYYYMMDD-HHMMSS}
/// 保留最近 MAX_BACKUPS 个备份，自动清理旧备份
fn create_backup(file_path: &std::path::Path) -> Result<std::path::PathBuf, String> {
    if !file_path.exists() {
        return Err("原文件不存在，无法创建备份".to_string());
    }

    let parent = file_path.parent()
        .ok_or("无法获取文件父目录")?;

    let now = chrono::Local::now();
    let timestamp = now.format("%Y%m%d-%H%M%S").to_string();
    let file_stem = file_path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("cloud-storage-namespace-1");
    let ext = file_path.extension()
        .and_then(|s| s.to_str())
        .unwrap_or("json");

    let backup_name = format!("{}.{}.bak.{}", file_stem, ext, timestamp);
    let backup_path = parent.join(backup_name);

    std::fs::copy(file_path, &backup_path)
        .map_err(|e| format!("创建备份失败: {}", e))?;

    // 清理旧备份：只保留最近 MAX_BACKUPS 个
    let backup_prefix = format!("{}.{}.bak.", file_stem, ext);
    let mut backups: Vec<(std::path::PathBuf, std::time::SystemTime)> = Vec::new();

    if let Ok(entries) = std::fs::read_dir(parent) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if name_str.starts_with(&backup_prefix) {
                if let Ok(meta) = entry.metadata() {
                    if let Ok(modified) = meta.modified() {
                        backups.push((entry.path(), modified));
                    }
                }
            }
        }
    }

    // 按修改时间降序排序，保留最新的 MAX_BACKUPS 个
    backups.sort_by(|a, b| b.1.cmp(&a.1));
    for (old_path, _) in backups.iter().skip(MAX_BACKUPS) {
        let _ = std::fs::remove_file(old_path);
    }

    tracing::info!("已创建云存档备份: {}", backup_path.display());
    Ok(backup_path)
}

/// 将收藏分组数据回写到 Steam 云存档文件
///
/// 流程:
/// 1. 解析云存档文件路径
/// 2. 如果原文件存在，创建时间戳备份
/// 3. 原子写入新内容（先写临时文件，再重命名）
/// 4. 返回写入结果
///
/// **警告**: 如果 Steam 客户端正在运行，回写可能被 Steam 云同步覆盖。
/// 建议在前端先检查 `steam_running` 状态并提醒用户。
#[tauri::command]
fn write_steam_cloud_collections(content: String) -> Result<SteamCloudWriteResult, String> {
    let file_path = resolve_cloud_storage_path()?;

    // 确保父目录存在
    if let Some(parent) = file_path.parent() {
        if !parent.exists() {
            return Err(format!(
                "云存档目录不存在: {}，请确保 Steam 已登录且云同步已开启",
                parent.display()
            ));
        }
    }

    // 创建备份（如果原文件存在）
    let backup_path = if file_path.exists() {
        match create_backup(&file_path) {
            Ok(p) => Some(p.display().to_string()),
            Err(e) => {
                tracing::warn!("备份创建失败，继续写入: {}", e);
                None
            }
        }
    } else {
        None
    };

    // 原子写入：先写入临时文件，再重命名
    let temp_path = file_path.with_extension("json.tmp");
    std::fs::write(&temp_path, &content)
        .map_err(|e| {
            // 清理临时文件
            let _ = std::fs::remove_file(&temp_path);
            format!("写入临时文件失败: {}", e)
        })?;

    // 重命名临时文件为目标文件
    std::fs::rename(&temp_path, &file_path)
        .map_err(|e| {
            let _ = std::fs::remove_file(&temp_path);
            format!("重命名文件失败: {}。注意：Steam 可能正在运行并锁定文件", e)
        })?;

    let bytes_written = content.len();
    tracing::info!(
        "已回写收藏分组到云存档: {} ({} 字节)",
        file_path.display(),
        bytes_written
    );

    Ok(SteamCloudWriteResult {
        success: true,
        backup_path,
        bytes_written,
        message: format!("成功写入 {} 字节", bytes_written),
    })
}

/// 检查 Steam 客户端是否正在运行
#[tauri::command]
fn check_steam_running() -> bool {
    steam_process::is_steam_running()
}

/// 备份文件信息
#[derive(Debug, Clone, serde::Serialize)]
struct CollectionBackupInfo {
    /// 备份文件名
    filename: String,
    /// 备份文件完整路径
    file_path: String,
    /// 文件大小（字节）
    file_size: u64,
    /// 修改时间（Unix 秒）
    modified_at: i64,
}

/// 列出所有可用的收藏分组备份文件
///
/// 扫描云存档目录，列出所有 `.bak.*` 后缀的备份文件，
/// 按修改时间降序排列（最新的在前）。
#[tauri::command]
fn list_collection_backups() -> Result<Vec<CollectionBackupInfo>, String> {
    let file_path = resolve_cloud_storage_path()?;
    let parent = file_path.parent()
        .ok_or("无法获取云存档父目录")?;

    let file_stem = file_path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("cloud-storage-namespace-1");
    let ext = file_path.extension()
        .and_then(|s| s.to_str())
        .unwrap_or("json");
    let backup_prefix = format!("{}.{}.bak.", file_stem, ext);

    let mut backups: Vec<CollectionBackupInfo> = Vec::new();

    if let Ok(entries) = std::fs::read_dir(parent) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if name_str.starts_with(&backup_prefix) {
                if let Ok(meta) = entry.metadata() {
                    let modified_at = meta.modified()
                        .ok()
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64)
                        .unwrap_or(0);
                    backups.push(CollectionBackupInfo {
                        filename: name_str.to_string(),
                        file_path: entry.path().display().to_string(),
                        file_size: meta.len(),
                        modified_at,
                    });
                }
            }
        }
    }

    // 按修改时间降序排列（最新的在前）
    backups.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    Ok(backups)
}

/// 读取指定备份文件的内容
///
/// @param filename - 备份文件名（仅文件名，不含路径）
#[tauri::command]
fn read_collection_backup(filename: String) -> Result<String, String> {
    let file_path = resolve_cloud_storage_path()?;
    let parent = file_path.parent()
        .ok_or("无法获取云存档父目录")?;

    // 安全检查：文件名不能包含路径分隔符，防止目录遍历攻击
    if filename.contains('/') || filename.contains('\\') || filename.contains("..") {
        return Err("非法文件名：不允许包含路径分隔符".to_string());
    }

    let backup_path = parent.join(&filename);
    if !backup_path.exists() {
        return Err(format!("备份文件不存在: {}", filename));
    }

    std::fs::read_to_string(&backup_path)
        .map_err(|e| format!("读取备份文件失败 ({}): {}", filename, e))
}

// ═══ 数据库维护命令 ═══

/// 获取数据库健康状态
#[tauri::command]
fn db_get_health() -> Result<db::DatabaseHealth, String> {
    db::get_database_health().map_err(|e| e.to_string())
}

/// 执行数据库完整性检查
#[tauri::command]
fn db_integrity_check() -> Result<bool, String> {
    db::perform_integrity_check().map_err(|e| e.to_string())
}

/// 执行数据库 ANALYZE（更新统计信息）
#[tauri::command]
fn db_analyze() -> Result<(), String> {
    db::perform_analyze().map_err(|e| e.to_string())
}

/// 执行 WAL 检查点
#[tauri::command]
fn db_checkpoint() -> Result<(), String> {
    db::perform_checkpoint().map_err(|e| e.to_string())
}

/// 执行数据库 VACUUM（释放空间）
#[tauri::command]
fn db_vacuum() -> Result<(), String> {
    db::perform_vacuum().map_err(|e| e.to_string())
}

/// 执行完整数据库维护
#[tauri::command]
fn db_full_maintenance(include_vacuum: bool) -> Result<db::DatabaseHealth, String> {
    db::perform_full_maintenance(include_vacuum).map_err(|e| e.to_string())
}

/// 更新数据库维护配置
#[tauri::command]
fn update_db_maintenance_config(
    app: tauri::AppHandle,
    config: DbMaintenanceConfig,
    scheduler: tauri::State<std::sync::Mutex<scheduler::DatabaseMaintenanceScheduler>>,
) -> Result<(), String> {
    // 更新调度器配置
    let mut scheduler = scheduler.lock().map_err(|e| e.to_string())?;
    let maintenance_config = scheduler::MaintenanceConfig {
        enabled: config.enabled,
        hour: config.hour,
        vacuum: config.vacuum,
        analyze: config.analyze,
        integrity_check: config.integrity_check,
    };
    scheduler.update_config(maintenance_config);
    scheduler.restart();
    
    // 保存到 Tauri Store
    let mut app_config = load_config(&app);
    app_config.db_maintenance = config;
    save_config(&app, &app_config)?;
    
    tracing::info!("Database maintenance config updated and saved");
    Ok(())
}

/// 获取数据库维护配置
#[tauri::command]
fn get_db_maintenance_config(app: tauri::AppHandle) -> DbMaintenanceConfig {
    let config = load_config(&app);
    config.db_maintenance
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            app.manage(scheduler::IdleScheduler::new(app.handle().clone()));

            // 初始化 Steam CM Client 管理器（Sidecar 模式）
            app.manage(std::sync::Arc::new(tokio::sync::Mutex::new(
                steam_cm_client::SteamCMClientManager::new(),
            )));

            // 初始化 SQLite 数据库
            if let Err(e) = db::init_db() {
                let err_msg = format!("数据库初始化失败: {}。所有数据库相关功能将不可用，请检查磁盘空间和文件权限。", e);
                eprintln!("{}", err_msg);
                // 向前端发送错误事件，让前端可以展示给用户
                let handle = app.handle().clone();
                handle.emit("db-init-error", &err_msg).ok();
            }

            // 初始化 V2 SQLite 数据库 (sqlx)。
            // 成功后注册全局实例；失败时全局保持 None，V2 命令调用返回
            // V2Error::db_not_ready() 而非 panic（详见 db_v2::get_db_v2）。
            let db_v2_path = app.path().app_data_dir()
                .map(|dir| dir.join("steam_hub_v2.db"))
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|_| "steam_hub_v2.db".to_string());
            if let Err(e) = tauri::async_runtime::block_on(async {
                db_v2::init_global_db_v2(&db_v2_path).await
            }) {
                let err_msg = format!("V2 数据库初始化失败: {}。V2 功能将不可用。", e);
                eprintln!("{}", err_msg);
                app.handle().emit("db-v2-init-error", &err_msg).ok();
            }

            // 启动本地 Steam 应用状态轮询器，向前端推送运行应用列表
            let poller = app_status_poller::AppStatusPoller::new(app.handle().clone());
            poller.start();
            app.manage(poller);
            
            // 启动数据库维护调度器（从配置读取设置）
            let config = load_config(app.handle());
            let mut maintenance_scheduler = scheduler::DatabaseMaintenanceScheduler::new();
            let maintenance_config = scheduler::MaintenanceConfig {
                enabled: config.db_maintenance.enabled,
                hour: config.db_maintenance.hour,
                vacuum: config.db_maintenance.vacuum,
                analyze: config.db_maintenance.analyze,
                integrity_check: config.db_maintenance.integrity_check,
            };
            maintenance_scheduler.update_config(maintenance_config);
            maintenance_scheduler.start();
            app.manage(std::sync::Mutex::new(maintenance_scheduler));

            // 首次启动时尝试从 IndexedDB 迁移配置到 Store（bridge 脚本通过 Tauri IPC 调用）
            // 运行时由前端 config-storage.ts 负责迁移逻辑
            Ok(())
        })
        .on_window_event(|_window, event| {
            // 窗口关闭时执行数据库优雅关闭
            if let tauri::WindowEvent::Destroyed = event {
                tracing::info!("Window destroyed, performing database graceful shutdown");
                db::graceful_shutdown();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::start_idle,
            commands::stop_idle,
            commands::start_batch_idle,
            commands::stop_all_idle,
            commands::pause_batch_idle,
            commands::resume_batch_idle,
            commands::cancel_batch_idle,
            commands::get_idle_status,
            steam_cm_client::steam_cm_login,
            steam_cm_client::steam_cm_logout,
            steam_cm_client::steam_cm_simulate_games,
            steam_cm_client::steam_cm_stop_games,
            steam_cm_client::steam_cm_start_farming,
            steam_cm_client::steam_cm_stop_farming,
            steam_cm_client::steam_cm_pause_farming,
            steam_cm_client::steam_cm_resume_farming,
            steam_cm_client::steam_cm_get_status,
            steam_cm_client::steam_cm_get_product_info,
            commands::steam_api_request,
            commands::sync_achievements,
            commands::get_steam_status,
            commands::get_steam_status_with_summary,
            commands::scan_local_games,
            commands::scan_local_apps_with_summary,
            get_config,
            save_app_config,
            db_get_installed_apps,
            db_get_app_history,
            db_get_playtime_stats,
            db_sync_apps,
            db_sync_local_apps,
            db_get_active_user,
            db_get_library_folders,
            db_get_combined_trend,
            db_get_install_trend,
            db_get_usage_trend,
            db_get_farmable_games,
            db_get_farmable_games_cache_time,
            db_update_game_card_remaining,
            db_sync_farmable_games,
            // 好友缓存命令
            db_get_friends,
            db_get_friends_cache_time,
            db_sync_friends,
            db_update_friends_online_status,
            // 勋章缓存命令
            db_get_badges,
            db_sync_badges,
            db_update_badge_progress,
            // 成就缓存命令
            db_get_achievements,
            db_sync_achievements,
            // 游戏详情缓存命令
            db_get_game_details,
            db_get_game_details_batch,
            db_sync_game_details,
            // 游戏时长汇总命令
            db_get_playtime_summary,
            db_get_playtime_summary_by_app,
            db_sync_api_playtime,
            db_sync_api_playtime_batch,
            db_add_local_playtime,
            db_get_top_playtime,
            db_get_total_playtime_stats,
            commands::save_report_cache,
            commands::update_report_cache,
            commands::get_report_cache,
            commands::get_steam_user_region,
            career_rebuild,
            career_list_events,
            career_stats,
            career_clear,
            career_snapshot,
            // 收藏分组同步命令
            read_steam_cloud_collections,
            sync_collections_to_db,
            get_cached_collections,
            get_steam_cloud_collections_info,
            write_steam_cloud_collections,
            check_steam_running,
            list_collection_backups,
            read_collection_backup,
            // 数据库维护命令
            db_get_health,
            db_integrity_check,
            db_analyze,
            db_checkpoint,
            db_vacuum,
            db_full_maintenance,
            update_db_maintenance_config,
            get_db_maintenance_config,
            // V2 架构命令
            commands_v2::games::get_games,
            commands_v2::games::import_games,
            commands_v2::games::update_game,
            commands_v2::games::toggle_favorite,
            commands_v2::games::delete_game,
            commands_v2::games::get_game_stats,
            commands_v2::cache::get_cached_game_details,
            commands_v2::cache::update_game_details_cache,
            commands_v2::cache::clear_expired_cache,
            commands_v2::cache::get_cached_ai_analysis,
            commands_v2::cache::save_ai_analysis_cache,
            commands_v2::cache::get_cache_stats,
            commands_v2::history::get_sync_history,
            commands_v2::history::get_game_operation_history,
            commands_v2::history::clear_old_history,
            commands_v2::transactions::get_transactions,
            commands_v2::transactions::import_transactions,
            commands_v2::transactions::get_transaction_stats,
            commands_v2::settings::get_setting,
            commands_v2::settings::set_setting,
            commands_v2::settings::get_all_settings,
            commands_v2::settings::delete_setting,
            commands_v2::sync::start_sync,
            commands_v2::sync::complete_sync,
            commands_v2::sync::fail_sync,
            commands_v2::sync::sync_games,
            commands_v2::sync::sync_transactions,
            commands_v2::migration::migrate_from_indexeddb_command,
            commands_v2::migration::verify_migration_command,
            // V2 时长/成就/好友/收藏分组命令
            commands_v2::playtime::get_playtime_records,
            commands_v2::playtime::import_playtime_records,
            commands_v2::achievements::get_achievements,
            commands_v2::achievements::import_achievements,
            commands_v2::friends::get_friends,
            commands_v2::friends::import_friends,
            commands_v2::collections::get_collections,
            commands_v2::collections::upsert_collection,
            commands_v2::collections::delete_collection,
            commands_v2::collections::add_game_to_collection,
            commands_v2::collections::remove_game_from_collection,
            commands_v2::collections::get_collection_games,
            // 通知历史命令
            commands_v2::notifications::insert_notification,
            commands_v2::notifications::insert_notifications_batch,
            commands_v2::notifications::list_notifications,
            commands_v2::notifications::list_unread_notifications,
            commands_v2::notifications::count_unread_notifications,
            commands_v2::notifications::mark_notification_read,
            commands_v2::notifications::mark_all_notifications_read,
            commands_v2::notifications::delete_notification,
            commands_v2::notifications::clear_all_notifications,
            commands_v2::notifications::trim_notifications,
            // 云存档管理命令
            cloud_save::commands::cloud_save_get_apps,
            cloud_save::commands::cloud_save_get_app_summaries,
            cloud_save::commands::cloud_save_get_remotecache,
            cloud_save::commands::cloud_save_get_file_tree,
            cloud_save::commands::cloud_save_get_appinfo,
            cloud_save::commands::cloud_save_list_roots,
            cloud_save::commands::cloud_save_create_backup,
            cloud_save::commands::cloud_save_list_backups,
            cloud_save::commands::cloud_save_restore_backup,
            cloud_save::commands::cloud_save_delete_backup,
            cloud_save::commands::cloud_save_upload_file,
            cloud_save::commands::cloud_save_download_file,
            cloud_save::commands::cloud_save_delete_file,
            cloud_save::commands::cloud_save_forget_file,
            cloud_save::commands::cloud_save_detect_conflicts,
            cloud_save::commands::cloud_save_check_file_conflict,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
