//! SQLite 数据库模块
//!
//! 提供数据持久化、历史追踪和多租户支持功能。

mod models;
mod schema;
pub mod career;

pub use models::*;
pub use schema::*;

use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use rusqlite::{Connection, Result as SqliteResult};
static DB_CONN: OnceLock<Mutex<Connection>> = OnceLock::new();

/// 获取数据库文件路径
fn get_db_path() -> PathBuf {
    // 数据库文件存储在应用数据目录下
    // Windows: C:\Users\{user}\AppData\Roaming\steam-game-hub\steam_hub.db
    // Linux: ~/.local/share/steam-game-hub/steam_hub.db
    // macOS: ~/Library/Application Support/steam-game-hub/steam_hub.db
    
    let app_data_dir = if cfg!(target_os = "windows") {
        std::env::var("APPDATA").unwrap_or_else(|_| ".".to_string())
    } else if cfg!(target_os = "macos") {
        std::env::var("HOME")
            .map(|h| format!("{}/Library/Application Support", h))
            .unwrap_or_else(|_| ".".to_string())
    } else {
        std::env::var("HOME")
            .map(|h| format!("{}/.local/share", h))
            .unwrap_or_else(|_| ".".to_string())
    };

    let db_dir = PathBuf::from(app_data_dir).join("steam-game-hub");
    
    // 确保目录存在
    if !db_dir.exists() {
        std::fs::create_dir_all(&db_dir).ok();
    }

    db_dir.join("steam_hub.db")
}

/// 初始化数据库连接
pub fn init_db() -> SqliteResult<()> {
    let db_path = get_db_path();
    
    let conn = Connection::open(&db_path)?;
    
    // ═══ SQLite 性能优化配置 ═══
    
    // WAL 模式：写入不阻塞读取，大幅提升并发性能
    conn.pragma_update(None, "journal_mode", "WAL")?;
    
    // 忙等待超时：10 秒，避免高并发时立即失败
    conn.pragma_update(None, "busy_timeout", 10000)?;
    
    // 外键约束：保证数据一致性
    conn.pragma_update(None, "foreign_keys", "ON")?;
    
    // 同步模式：NORMAL 在 WAL 模式下足够安全，性能更好
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    
    // 临时表存储：使用内存提升排序/临时查询性能
    conn.pragma_update(None, "temp_store", "MEMORY")?;
    
    // 内存映射：允许直接内存访问大文件（256MB）
    conn.pragma_update(None, "mmap_size", 268435456)?;
    
    // 页面缓存：64MB 缓存，减少磁盘 IO
    conn.pragma_update(None, "cache_size", -65536)?;
    
    // WAL 自动检查点：当 WAL 文件达到 1000 页时执行检查点
    conn.pragma_update(None, "wal_autocheckpoint", 1000)?;
    
    // 执行初始化 SQL
    conn.execute_batch(INIT_SCHEMA)?;
    
    // 设置连接为全局实例
    DB_CONN.set(Mutex::new(conn)).map_err(|_| rusqlite::Error::InvalidParameterName("DB already initialized".to_string()))?;
    
    tracing::info!("✅ Database initialized with WAL mode and optimized settings");
    
    Ok(())
}

/// 获取数据库连接（返回 MutexGuard）
pub fn get_db() -> SqliteResult<std::sync::MutexGuard<'static, Connection>> {
    DB_CONN.get()
        .ok_or(rusqlite::Error::InvalidParameterName("DB not initialized".to_string()))?
        .lock()
        .map_err(|_| rusqlite::Error::InvalidParameterName("DB lock failed".to_string()))
}

/// 优雅关闭数据库连接
/// 执行 WAL 检查点，确保所有数据写入主数据库文件
pub fn graceful_shutdown() {
    tracing::info!("🔄 Starting database graceful shutdown...");
    
    // 执行 WAL 检查点，将 WAL 文件中的数据写入主数据库
    if let Err(e) = perform_checkpoint() {
        tracing::warn!("⚠️ WAL checkpoint failed during shutdown: {}", e);
    }
    
    // 注意：OnceLock 无法在运行时取出值，连接会在进程退出时自动关闭
    // rusqlite 的 Connection 实现了 Drop，会在作用域结束时正确关闭
    
    tracing::info!("✅ Database graceful shutdown completed");
}

/// 同步已安装应用数据（增量同步）
///
/// 1. 扫描本地 ACF 文件获取当前应用列表
/// 2. 与数据库中已有数据进行比对
/// 3. 新增应用 → 插入 + 记录历史
/// 4. 已有应用 → 更新状态 + 记录变化
/// 5. 已卸载应用 → 标记 installed=false + 记录历史
pub fn sync_installed_apps(steam_path: &str) -> SqliteResult<SyncResult> {
    let mut conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    // 扫描本地应用
    let local_games = crate::steam_local::scan_all_libraries(steam_path)
        .map_err(|e| rusqlite::Error::InvalidPath(e.into()))?;
    
    let tx = conn.transaction()?;
    
    // 获取数据库中已有应用
    let existing_apps: std::collections::HashMap<u32, SteamAppRecord> = tx
        .prepare("SELECT id, app_id, name, installed, app_on_disk, library_path FROM steam_app")?
        .query_map([], |row| {
            Ok(SteamAppRecord {
                id: row.get(0)?,
                app_id: row.get::<_, i64>(1)? as u32,
                name: row.get(2)?,
                installed: row.get::<_, i64>(3)? != 0,
                app_on_disk: row.get(4)?,
                library_path: row.get(5)?,
                // 其他字段不需要用于比对
                name_localized: String::new(),
                install_dir: None,
                install_dir_path: None,
                app_on_disk_real: None,
                is_running: false,
                app_type: None,
                developer: None,
                publisher: None,
                steam_release_date: None,
                is_free_app: None,
                last_updated: None,
                last_played: None,
                refresh_time: 0,
            })
        })?
        .filter_map(|r| r.ok())
        .map(|app| (app.app_id, app))
        .collect();
    
    let local_app_ids: std::collections::HashSet<u32> = local_games.iter().map(|g| g.app_id).collect();
    let existing_app_ids: std::collections::HashSet<u32> = existing_apps.keys().cloned().collect();
    
    let mut result = SyncResult::default();
    
    // 新增应用
    for game in &local_games {
        if !existing_app_ids.contains(&game.app_id) {
            insert_app(&tx, game, now)?;
            insert_history(&tx, game.app_id, None, "installed", now, None, Some(game.size_on_disk as i64))?;
            result.new_apps += 1;
        }
    }
    
    // 更新已有应用
    for game in &local_games {
        if let Some(existing) = existing_apps.get(&game.app_id) {
            let needs_update = existing.installed != game.is_installed
                || existing.app_on_disk != Some(game.size_on_disk as i64)
                || existing.library_path != Some(game.library_path.clone());
            
            if needs_update {
                update_app(&tx, game, now)?;
                
                // 记录状态变化
                if existing.installed != game.is_installed {
                    let event_type = if game.is_installed { "installed" } else { "uninstalled" };
                    insert_history(
                        &tx,
                        game.app_id,
                        None,
                        event_type,
                        now,
                        existing.app_on_disk,
                        Some(game.size_on_disk as i64),
                    )?;
                    result.status_changed += 1;
                } else if existing.app_on_disk != Some(game.size_on_disk as i64) {
                    insert_history(
                        &tx,
                        game.app_id,
                        None,
                        "updated",
                        now,
                        existing.app_on_disk,
                        Some(game.size_on_disk as i64),
                    )?;
                    result.updated += 1;
                }
            }
        }
    }
    
    // 标记已卸载应用
    for (app_id, existing) in &existing_apps {
        if !local_app_ids.contains(app_id) && existing.installed {
            mark_uninstalled(&tx, existing.id, now)?;
            insert_history(
                &tx,
                *app_id,
                None,
                "uninstalled",
                now,
                existing.app_on_disk,
                None,
            )?;
            result.uninstalled += 1;
        }
    }

    // ═══ 首次同步基线 ═══
    // 解决:老用户升级时 db 里已有 N 款 app 但 app_history 为空,
    //       没有 installed 事件,趋势图全 0
    // 检测:app_history 中没有 "installed" / "initial" 事件 + 当前有已安装应用
    // 处理:写一条 baseline 事件,值 = 当前已安装数
    //       后续 get_installed_count_trend 会把 baseline 当成一次性大增量
    let has_any_history: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM app_history WHERE event_type IN ('installed', 'initial'))",
            [],
            |row| row.get::<_, i64>(0).map(|v| v != 0),
        )?;
    let current_installed_count: i64 = local_games
        .iter()
        .filter(|g| g.is_installed)
        .count() as i64;
    if !has_any_history && current_installed_count > 0 {
        // 用最早 appmanifest 的 last_updated 作为基线时间,更接近真实安装历史
        // 如果 last_updated 都是 0,fallback 到 now
        let baseline_time = local_games
            .iter()
            .filter(|g| g.is_installed && g.last_updated > 0)
            .map(|g| g.last_updated as i64)
            .min()
            .unwrap_or(now);
        tx.execute(
            "INSERT INTO app_history (app_id, steam_id, event_type, event_time, old_size, new_size, details)
             VALUES (?1, ?2, 'initial', ?3, NULL, ?4, 'baseline')",
            rusqlite::params![0_i64, Option::<String>::None, baseline_time, current_installed_count],
        )?;
        tracing::info!(
            "[sync_installed_apps] 首次同步写入基线: {} 款已安装应用,基线时间 {}",
            current_installed_count,
            baseline_time
        );
    }

    // 更新同步元数据
    tx.execute(
        "UPDATE sync_metadata SET value=?, updated_at=? WHERE key='last_full_scan'",
        [now.to_string(), now.to_string()],
    )?;
    
    tx.commit()?;
    Ok(result)
}

/// 同步结果统计
#[derive(Debug, Default, serde::Serialize)]
pub struct SyncResult {
    pub new_apps: u32,
    pub updated: u32,
    pub status_changed: u32,
    pub uninstalled: u32,
}

/// 插入新应用
fn insert_app(conn: &Connection, game: &crate::steam_status::LocalGame, now: i64) -> SqliteResult<()> {
    conn.execute(
        "INSERT INTO steam_app (app_id, name, installed, install_dir, install_dir_path, 
         app_on_disk, last_updated, last_played, library_path, refresh_time)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        rusqlite::params![
            game.app_id as i64,
            game.name,
            game.is_installed as i64,
            game.install_dir,
            game.install_path,
            game.size_on_disk as i64,
            game.last_updated as i64,
            game.last_played as i64,
            game.library_path,
            now,
        ],
    )?;
    Ok(())
}

/// 更新应用
fn update_app(conn: &Connection, game: &crate::steam_status::LocalGame, now: i64) -> SqliteResult<()> {
    conn.execute(
        "UPDATE steam_app SET 
         name=?2, installed=?3, install_dir=?4, install_dir_path=?5,
         app_on_disk=?6, last_updated=?7, last_played=?8, library_path=?9, refresh_time=?10
         WHERE app_id=?1",
        rusqlite::params![
            game.app_id as i64,
            game.name,
            game.is_installed as i64,
            game.install_dir,
            game.install_path,
            game.size_on_disk as i64,
            game.last_updated as i64,
            game.last_played as i64,
            game.library_path,
            now,
        ],
    )?;
    Ok(())
}

/// 标记应用为未安装
fn mark_uninstalled(conn: &Connection, id: i64, now: i64) -> SqliteResult<()> {
    conn.execute(
        "UPDATE steam_app SET installed=0, refresh_time=?2 WHERE id=?1",
        rusqlite::params![id, now],
    )?;
    Ok(())
}

// ═══ 报表统计缓存 ═══

/// 全量保存报表统计缓存
pub fn save_report_stats_cache(records: Vec<ReportStatsCacheRecord>) -> SqliteResult<()> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    
    // 清空旧缓存（全量覆盖模式）
    tx.execute("DELETE FROM report_stats_cache", [])?;
    
    let now = chrono::Utc::now().timestamp();
    
    for r in records {
        tx.execute(
            "INSERT INTO report_stats_cache (app_id, stat_date, expense, inbound_status, name, action, uids, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            rusqlite::params![
                r.app_id,
                r.stat_date,
                r.expense,
                r.inbound_status,
                r.name,
                r.action,
                r.uids,
                now,
            ],
        )?;
    }
    
    tx.commit()?;
    Ok(())
}

/// 增量保存报表统计缓存
pub fn update_report_stats_cache(records: Vec<ReportStatsCacheRecord>) -> SqliteResult<()> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    
    let now = chrono::Utc::now().timestamp();
    
    for r in records {
        tx.execute(
            "INSERT OR REPLACE INTO report_stats_cache (app_id, stat_date, expense, inbound_status, name, action, uids, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            rusqlite::params![
                r.app_id,
                r.stat_date,
                r.expense,
                r.inbound_status,
                r.name,
                r.action,
                r.uids,
                now,
            ],
        )?;
    }
    
    tx.commit()?;
    Ok(())
}

/// 获取所有报表统计缓存
pub fn get_report_stats_cache() -> SqliteResult<Vec<ReportStatsCacheRecord>> {
    let conn = get_db()?;
    let mut stmt = conn.prepare(
        "SELECT id, app_id, stat_date, expense, inbound_status, name, action, uids, updated_at FROM report_stats_cache ORDER BY stat_date DESC"
    )?;
    
    let rows = stmt.query_map([], |row| {
        Ok(ReportStatsCacheRecord {
            id: Some(row.get(0)?),
            app_id: row.get(1)?,
            stat_date: row.get(2)?,
            expense: row.get(3)?,
            inbound_status: row.get(4)?,
            name: row.get(5)?,
            action: row.get(6)?,
            uids: row.get(7)?,
            updated_at: row.get(8)?,
        })
    })?;
    
    let mut results = Vec::new();
    for row in rows {
        results.push(row?);
    }
    Ok(results)
}

/// 插入历史记录
fn insert_history(
    conn: &Connection,
    app_id: u32,
    steam_id: Option<&str>,
    event_type: &str,
    event_time: i64,
    old_size: Option<i64>,
    new_size: Option<i64>,
) -> SqliteResult<()> {
    conn.execute(
        "INSERT INTO app_history (app_id, steam_id, event_type, event_time, old_size, new_size)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![
            app_id as i64,
            steam_id,
            event_type,
            event_time,
            old_size,
            new_size,
        ],
    )?;
    Ok(())
}

/// 同步用户数据
pub fn sync_steam_users(steam_path: &str) -> SqliteResult<()> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    // 解析 loginusers.vdf
    let users = parse_loginusers_vdf(steam_path);
    
    for user in users {
        conn.execute(
            "INSERT OR REPLACE INTO steam_user 
             (steam_id, account_id, account_name, persona_name, remember_password, 
              wants_offline_mode, skip_offline_mode_warning, allow_auto_login, most_recent, timestamp)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            rusqlite::params![
                user.steam_id,
                user.account_id as i64,
                user.account_name,
                user.persona_name,
                user.remember_password.map(|b| b as i64),
                user.wants_offline_mode.map(|b| b as i64),
                user.skip_offline_mode_warning.map(|b| b as i64),
                user.allow_auto_login.map(|b| b as i64),
                user.most_recent.map(|b| b as i64),
                user.timestamp.map(|t| t as i64),
            ],
        )?;
    }
    
    // 更新全局状态中的用户刷新时间
    conn.execute(
        "UPDATE global_status SET steam_user_refresh_time=?1 WHERE id=1",
        rusqlite::params![now],
    )?;
    
    Ok(())
}

/// 解析 loginusers.vdf 返回用户列表
fn parse_loginusers_vdf(steam_path: &str) -> Vec<SteamUserRecord> {
    use std::path::PathBuf;
    
    let vdf_path = PathBuf::from(steam_path).join("config").join("loginusers.vdf");
    let content = std::fs::read_to_string(&vdf_path).unwrap_or_default();
    
    // 简化解析：提取 SteamID 块
    let mut users = Vec::new();
    let mut current_user: Option<SteamUserRecord> = None;
    let mut current_key = String::new();
    let mut in_quotes = false;
    let mut is_key = true;
    let mut buffer = String::new();
    let mut depth = 0;
    
    for ch in content.chars() {
        match ch {
            '"' => {
                if in_quotes {
                    if is_key {
                        current_key = buffer.clone();
                        is_key = false;
                    } else {
                        let key_lower = current_key.to_lowercase();
                        if depth == 1 {
                            // SteamID 块开始
                            if current_user.is_none() {
                                let steam_id = buffer.clone();
                                current_user = Some(SteamUserRecord {
                                    id: 0,
                                    steam_id,
                                    account_id: 0,
                                    account_name: String::new(),
                                    persona_name: None,
                                    remember_password: None,
                                    wants_offline_mode: None,
                                    skip_offline_mode_warning: None,
                                    allow_auto_login: None,
                                    most_recent: None,
                                    timestamp: None,
                                    avatar_full: None,
                                    avatar_medium: None,
                                    avatar_small: None,
                                    animated_avatar: None,
                                    avatar_frame: None,
                                    level: None,
                                    level_class: None,
                                });
                            }
                        } else if depth == 2 && current_user.is_some() {
                            match key_lower.as_str() {
                                "accountname" => current_user.as_mut().unwrap().account_name = buffer.clone(),
                                "personaname" => current_user.as_mut().unwrap().persona_name = Some(buffer.clone()),
                                "rememberpassword" => current_user.as_mut().unwrap().remember_password = Some(buffer == "1"),
                                "wantsofflinemode" => current_user.as_mut().unwrap().wants_offline_mode = Some(buffer == "1"),
                                "skipofflinemodewarning" => current_user.as_mut().unwrap().skip_offline_mode_warning = Some(buffer == "1"),
                                "allowautologin" => current_user.as_mut().unwrap().allow_auto_login = Some(buffer == "1"),
                                "mostrecent" => current_user.as_mut().unwrap().most_recent = Some(buffer == "1"),
                                "timestamp" => current_user.as_mut().unwrap().timestamp = buffer.parse().ok(),
                                _ => {}
                            }
                        }
                        is_key = true;
                    }
                    buffer.clear();
                }
                in_quotes = !in_quotes;
            }
            '{' => {
                if !in_quotes {
                    depth += 1;
                    is_key = true;
                }
            }
            '}' => {
                if !in_quotes {
                    depth -= 1;
                    is_key = true;
                    if depth == 0 && current_user.is_some() {
                        // 计算 account_id from steam_id
                        let user = current_user.take().unwrap();
                        if let Ok(steam_id_64) = user.steam_id.parse::<u64>() {
                            const STEAM64_BASE: u64 = 0x0110_0001_0000_0000;
                            let account_id = (steam_id_64 - STEAM64_BASE) as u32;
                            users.push(SteamUserRecord { account_id, ..user });
                        }
                    }
                }
            }
            _ if in_quotes => buffer.push(ch),
            _ => {}
        }
    }
    
    users
}

/// 获取所有已安装应用
pub fn get_installed_apps() -> SqliteResult<Vec<SteamAppRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, app_id, name, name_localized, installed, install_dir, install_dir_path,
         app_on_disk, app_on_disk_real, is_running, app_type, developer, publisher,
         steam_release_date, is_free_app, last_updated, last_played, library_path, refresh_time
         FROM steam_app WHERE installed=1 ORDER BY name"
    )?;
    
    let rows = stmt.query_map([], |row| {
        Ok(SteamAppRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            name: row.get(2)?,
            name_localized: row.get(3)?,
            installed: row.get::<_, i64>(4)? != 0,
            install_dir: row.get(5)?,
            install_dir_path: row.get(6)?,
            app_on_disk: row.get(7)?,
            app_on_disk_real: row.get(8)?,
            is_running: row.get::<_, i64>(9)? != 0,
            app_type: row.get(10)?,
            developer: row.get(11)?,
            publisher: row.get(12)?,
            steam_release_date: row.get(13)?,
            is_free_app: row.get::<_, Option<i64>>(14)?.map(|v| v != 0),
            last_updated: row.get(15)?,
            last_played: row.get(16)?,
            library_path: row.get(17)?,
            refresh_time: row.get(18)?,
        })
    })?;
    
    rows.collect()
}

/// 获取应用历史记录
pub fn get_app_history(app_id: u32, limit: u32) -> SqliteResult<Vec<AppHistoryRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, app_id, steam_id, event_type, event_time, old_size, new_size, details
         FROM app_history WHERE app_id=?1 ORDER BY event_time DESC LIMIT ?2"
    )?;
    
    let rows = stmt.query_map(rusqlite::params![app_id as i64, limit as i64], |row| {
        Ok(AppHistoryRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            steam_id: row.get(2)?,
            event_type: row.get(3)?,
            event_time: row.get(4)?,
            old_size: row.get(5)?,
            new_size: row.get(6)?,
            details: row.get(7)?,
        })
    })?;
    
    rows.collect()
}

/// 获取用户游玩时长统计
pub fn get_user_playtime_stats(steam_id: &str) -> SqliteResult<Vec<PlaytimeStats>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT app_id, SUM(duration) as total_duration, COUNT(*) as session_count,
         MIN(start_time) as first_played, MAX(start_time) as last_played
         FROM use_app_record WHERE steam_id=?1 AND duration IS NOT NULL
         GROUP BY app_id ORDER BY total_duration DESC"
    )?;
    
    let rows = stmt.query_map([steam_id], |row| {
        Ok(PlaytimeStats {
            app_id: row.get::<_, i64>(0)? as u32,
            total_duration: row.get(1)?,
            session_count: row.get::<_, i64>(2)? as u32,
            first_played: row.get(3)?,
            last_played: row.get(4)?,
        })
    })?;
    
    rows.collect()
}

/// 游玩时长统计
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PlaytimeStats {
    pub app_id: u32,
    pub total_duration: i64,
    pub session_count: u32,
    pub first_played: Option<i64>,
    pub last_played: Option<i64>,
}

/// 插入游玩记录
pub fn insert_playtime_session(
    app_id: u32,
    steam_id: &str,
    start_time: i64,
    end_time: i64,
    duration: i64,
) -> SqliteResult<()> {
    let conn = get_db()?;
    
    conn.execute(
        "INSERT INTO use_app_record (app_id, steam_id, start_time, end_time, duration)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![app_id as i64, steam_id, start_time, end_time, duration],
    )?;
    
    // 更新 steam_app 表的 last_played
    conn.execute(
        "UPDATE steam_app SET last_played=?2 WHERE app_id=?1",
        rusqlite::params![app_id as i64, end_time],
    )?;
    
    Ok(())
}

/// 获取当前活跃用户
pub fn get_active_user() -> SqliteResult<Option<SteamUserRecord>> {
    let conn = get_db()?;
    
    let result = conn.prepare(
        "SELECT id, steam_id, account_id, account_name, persona_name, remember_password,
         wants_offline_mode, skip_offline_mode_warning, allow_auto_login, most_recent,
         timestamp, avatar_full, avatar_medium, avatar_small, animated_avatar,
         avatar_frame, level, level_class
         FROM steam_user WHERE most_recent=1 LIMIT 1"
    )?
    .query_map([], |row| {
        Ok(SteamUserRecord {
            id: row.get(0)?,
            steam_id: row.get(1)?,
            account_id: row.get::<_, i64>(2)? as u32,
            account_name: row.get(3)?,
            persona_name: row.get(4)?,
            remember_password: row.get::<_, Option<i64>>(5)?.map(|v| v != 0),
            wants_offline_mode: row.get::<_, Option<i64>>(6)?.map(|v| v != 0),
            skip_offline_mode_warning: row.get::<_, Option<i64>>(7)?.map(|v| v != 0),
            allow_auto_login: row.get::<_, Option<i64>>(8)?.map(|v| v != 0),
            most_recent: row.get::<_, Option<i64>>(9)?.map(|v| v != 0),
            timestamp: row.get(10)?,
            avatar_full: row.get(11)?,
            avatar_medium: row.get(12)?,
            avatar_small: row.get(13)?,
            animated_avatar: row.get(14)?,
            avatar_frame: row.get(15)?,
            level: row.get(16)?,
            level_class: row.get(17)?,
        })
    })?
    .filter_map(|r| r.ok())
    .next();
    
    Ok(result)
}

/// 更新全局状态
pub fn update_global_status(status: &crate::steam_status::SteamStatus) -> SqliteResult<()> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    conn.execute(
        "UPDATE global_status SET 
         active_user_steam_id=?2, refresh_time=?3, running_app_id=?4,
         steam_client_dll_64_path=?5, steam_client_dll_path=?6, steam_exe_path=?7,
         steam_path=?8, steam_pid=?9
         WHERE id=1",
        rusqlite::params![
            status.active_user,
            now,
            status.running_app_id.map(|id| id as i64),
            status.steam_client_dll64_path,
            status.steam_client_dll_path,
            status.steam_exe_path,
            status.steam_path,
            status.pid.map(|pid| pid as i64),
        ],
    )?;
    
    Ok(())
}

/// 获取库文件夹列表
pub fn get_library_folders() -> SqliteResult<Vec<LibraryFolderRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, path, label, total_size, app_count, last_scanned
         FROM library_folder ORDER BY id"
    )?;
    
    let rows = stmt.query_map([], |row| {
        Ok(LibraryFolderRecord {
            id: row.get(0)?,
            path: row.get(1)?,
            label: row.get(2)?,
            total_size: row.get(3)?,
            app_count: row.get(4)?,
            last_scanned: row.get(5)?,
        })
    })?;
    
    rows.collect()
}

/// 同步库文件夹
pub fn sync_library_folders(steam_path: &str) -> SqliteResult<()> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    let folders = crate::steam_process::get_library_folders_info(steam_path);
    
    for folder in folders {
        conn.execute(
            "INSERT OR REPLACE INTO library_folder (path, label, total_size, app_count, last_scanned)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![
                folder.path,
                folder.label,
                folder.total_size.map(|s| s as i64),
                folder.app_count as i64,
                now,
            ],
        )?;
    }
    
    Ok(())
}

// ═══ 可挂卡游戏缓存操作 ═══

/// 获取可挂卡游戏列表（从缓存）
pub fn get_farmable_games(steam_id: &str) -> SqliteResult<Vec<FarmableGameRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, app_id, name, playtime_forever, card_drop_remaining, card_drop_total,
         badge_level, badge_progress, is_farmable, last_played, last_updated, steam_id
         FROM farmable_games WHERE steam_id=?1 AND is_farmable=1
         ORDER BY card_drop_remaining DESC"
    )?;
    
    let rows = stmt.query_map([steam_id], |row| {
        Ok(FarmableGameRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            name: row.get(2)?,
            playtime_forever: row.get(3)?,
            card_drop_remaining: row.get::<_, i64>(4)? as i32,
            card_drop_total: row.get::<_, i64>(5)? as i32,
            badge_level: row.get::<_, i64>(6)? as i32,
            badge_progress: row.get(7)?,
            is_farmable: row.get::<_, i64>(8)? != 0,
            last_played: row.get(9)?,
            last_updated: row.get(10)?,
            steam_id: row.get(11)?,
        })
    })?;
    
    rows.collect()
}

/// 批量更新可挂卡游戏缓存
pub fn sync_farmable_games(steam_id: &str, games: &[FarmableGameRecord]) -> SqliteResult<()> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    let now = chrono::Utc::now().timestamp();
    
    // 先删除该用户的旧数据
    tx.execute("DELETE FROM farmable_games WHERE steam_id=?1", [steam_id])?;
    
    // 批量插入新数据
    for game in games {
        tx.execute(
            "INSERT INTO farmable_games (app_id, name, playtime_forever, card_drop_remaining,
             card_drop_total, badge_level, badge_progress, is_farmable, last_played, last_updated, steam_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            rusqlite::params![
                game.app_id as i64,
                game.name,
                game.playtime_forever,
                game.card_drop_remaining as i64,
                game.card_drop_total as i64,
                game.badge_level as i64,
                game.badge_progress,
                game.is_farmable as i64,
                game.last_played,
                now,
                steam_id,
            ],
        )?;
    }
    
    // 更新同步元数据
    tx.execute(
        "INSERT OR REPLACE INTO sync_metadata (key, value, updated_at) VALUES ('farmable_games_sync', ?1, ?2)",
        rusqlite::params![now.to_string(), now],
    )?;
    
    tx.commit()?;
    Ok(())
}

/// 获取可挂卡游戏缓存时间
pub fn get_farmable_games_cache_time(steam_id: &str) -> SqliteResult<Option<i64>> {
    let conn = get_db()?;
    
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM farmable_games WHERE steam_id=?1",
        [steam_id],
        |row| row.get(0),
    )?;
    
    if count == 0 {
        return Ok(None);
    }
    
    let last_updated: i64 = conn.query_row(
        "SELECT MAX(last_updated) FROM farmable_games WHERE steam_id=?1",
        [steam_id],
        |row| row.get(0),
    )?;
    
    Ok(Some(last_updated))
}

/// 更新单个游戏的卡牌剩余数（挂卡进度更新时调用）
pub fn update_game_card_remaining(app_id: u32, card_remaining: i32) -> SqliteResult<()> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    conn.execute(
        "UPDATE farmable_games SET card_drop_remaining=?2, is_farmable=(?2 > 0), last_updated=?3 WHERE app_id=?1",
        rusqlite::params![app_id as i64, card_remaining as i64, now],
    )?;
    
    Ok(())
}

// ═══ 好友缓存操作 ═══

/// 获取好友列表（从缓存）
pub fn get_friends(owner_steam_id: &str) -> SqliteResult<Vec<FriendCacheRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, steam_id, owner_steam_id, name, avatar_full, avatar_medium, avatar_small,
         level, level_class, country, persona_state, last_logoff, profile_url, time_created,
         is_online, last_updated, static_updated
         FROM friends_cache WHERE owner_steam_id=?1
         ORDER BY name ASC"
    )?;
    
    let rows = stmt.query_map([owner_steam_id], |row| {
        Ok(FriendCacheRecord {
            id: row.get(0)?,
            steam_id: row.get(1)?,
            owner_steam_id: row.get(2)?,
            name: row.get(3)?,
            avatar_full: row.get(4)?,
            avatar_medium: row.get(5)?,
            avatar_small: row.get(6)?,
            level: row.get(7)?,
            level_class: row.get(8)?,
            country: row.get(9)?,
            persona_state: row.get::<_, i64>(10)? as i32,
            last_logoff: row.get(11)?,
            profile_url: row.get(12)?,
            time_created: row.get(13)?,
            is_online: row.get::<_, i64>(14)? != 0,
            last_updated: row.get(15)?,
            static_updated: row.get(16)?,
        })
    })?;
    
    rows.collect()
}

/// 获取好友缓存时间
pub fn get_friends_cache_time(owner_steam_id: &str) -> SqliteResult<Option<i64>> {
    let conn = get_db()?;
    
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM friends_cache WHERE owner_steam_id=?1",
        [owner_steam_id],
        |row| row.get(0),
    )?;
    
    if count == 0 {
        return Ok(None);
    }
    
    let last_updated: i64 = conn.query_row(
        "SELECT MAX(static_updated) FROM friends_cache WHERE owner_steam_id=?1",
        [owner_steam_id],
        |row| row.get(0),
    )?;
    
    Ok(Some(last_updated))
}

/// 同步好友列表到数据库
pub fn sync_friends(owner_steam_id: &str, friends: &[FriendCacheRecord]) -> SqliteResult<()> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    let now = chrono::Utc::now().timestamp();
    
    // 先删除该用户的旧数据
    tx.execute("DELETE FROM friends_cache WHERE owner_steam_id=?1", [owner_steam_id])?;
    
    // 批量插入新数据
    for friend in friends {
        tx.execute(
            "INSERT INTO friends_cache (steam_id, owner_steam_id, name, avatar_full, avatar_medium,
             avatar_small, level, level_class, country, persona_state, last_logoff, profile_url,
             time_created, is_online, last_updated, static_updated)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            rusqlite::params![
                friend.steam_id,
                owner_steam_id,
                friend.name,
                friend.avatar_full,
                friend.avatar_medium,
                friend.avatar_small,
                friend.level,
                friend.level_class,
                friend.country,
                friend.persona_state as i64,
                friend.last_logoff,
                friend.profile_url,
                friend.time_created,
                friend.is_online as i64,
                now,
                now,
            ],
        )?;
    }
    
    tx.commit()?;
    Ok(())
}

/// 增量更新好友在线状态
pub fn update_friends_online_status(
    updates: &[FriendOnlineStatusUpdate],
) -> SqliteResult<()> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    for update in updates {
        conn.execute(
            "UPDATE friends_cache SET persona_state=?2, is_online=(?2 > 0), last_logoff=?3, last_updated=?4 WHERE steam_id=?1",
            rusqlite::params![
                update.steam_id,
                update.persona_state as i64,
                update.last_logoff,
                now,
            ],
        )?;
    }
    
    Ok(())
}

/// 好友在线状态更新数据
#[derive(Debug, Clone, serde::Deserialize)]
pub struct FriendOnlineStatusUpdate {
    pub steam_id: String,
    pub persona_state: i32,
    pub last_logoff: Option<i64>,
}

// ═══ 勋章缓存操作 ═══

/// 获取勋章列表（从缓存）
pub fn get_badges(owner_steam_id: &str) -> SqliteResult<Vec<BadgeCacheRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, app_id, badge_id, owner_steam_id, level, progress, completion_time,
         badge_type, is_completed, last_updated
         FROM badges_cache WHERE owner_steam_id=?1
         ORDER BY app_id ASC"
    )?;
    
    let rows = stmt.query_map([owner_steam_id], |row| {
        Ok(BadgeCacheRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            badge_id: row.get::<_, i64>(2)? as u32,
            owner_steam_id: row.get(3)?,
            level: row.get::<_, i64>(4)? as i32,
            progress: row.get(5)?,
            completion_time: row.get(6)?,
            badge_type: row.get(7)?,
            is_completed: row.get::<_, i64>(8)? != 0,
            last_updated: row.get(9)?,
        })
    })?;
    
    rows.collect()
}

/// 同步勋章到数据库
pub fn sync_badges(owner_steam_id: &str, badges: &[BadgeCacheRecord]) -> SqliteResult<()> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    let now = chrono::Utc::now().timestamp();
    
    // 先删除该用户的旧数据
    tx.execute("DELETE FROM badges_cache WHERE owner_steam_id=?1", [owner_steam_id])?;
    
    // 批量插入新数据
    for badge in badges {
        tx.execute(
            "INSERT INTO badges_cache (app_id, badge_id, owner_steam_id, level, progress,
             completion_time, badge_type, is_completed, last_updated)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            rusqlite::params![
                badge.app_id as i64,
                badge.badge_id as i64,
                owner_steam_id,
                badge.level as i64,
                badge.progress,
                badge.completion_time,
                badge.badge_type,
                badge.is_completed as i64,
                now,
            ],
        )?;
    }
    
    tx.commit()?;
    Ok(())
}

/// 更新单个勋章进度
pub fn update_badge_progress(owner_steam_id: &str, app_id: u32, badge_id: u32, progress: f64) -> SqliteResult<()> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    conn.execute(
        "UPDATE badges_cache SET progress=?4, is_completed=(?4 >= 1.0), last_updated=?5
         WHERE owner_steam_id=?1 AND app_id=?2 AND badge_id=?3",
        rusqlite::params![owner_steam_id, app_id as i64, badge_id as i64, progress, now],
    )?;
    
    Ok(())
}

// ═══ 成就缓存操作 ═══

/// 获取游戏成就列表（从缓存）
pub fn get_achievements(owner_steam_id: &str, app_id: u32) -> SqliteResult<Vec<AchievementCacheRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, app_id, owner_steam_id, name, description, icon, icon_gray, hidden,
         achieved, unlock_time, progress, progress_name, is_schema_cached, last_updated
         FROM achievements_cache WHERE owner_steam_id=?1 AND app_id=?2"
    )?;
    
    let rows = stmt.query_map(rusqlite::params![owner_steam_id, app_id as i64], |row| {
        Ok(AchievementCacheRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            owner_steam_id: row.get(2)?,
            name: row.get(3)?,
            description: row.get(4)?,
            icon: row.get(5)?,
            icon_gray: row.get(6)?,
            hidden: row.get::<_, i64>(7)? != 0,
            achieved: row.get::<_, i64>(8)? != 0,
            unlock_time: row.get(9)?,
            progress: row.get(10)?,
            progress_name: row.get(11)?,
            is_schema_cached: row.get::<_, i64>(12)? != 0,
            last_updated: row.get(13)?,
        })
    })?;
    
    rows.collect()
}

/// 同步成就到数据库
pub fn sync_achievements(owner_steam_id: &str, app_id: u32, achievements: &[AchievementCacheRecord]) -> SqliteResult<()> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    let now = chrono::Utc::now().timestamp();
    
    // 先删除该游戏该用户的旧数据
    tx.execute(
        "DELETE FROM achievements_cache WHERE owner_steam_id=?1 AND app_id=?2",
        rusqlite::params![owner_steam_id, app_id as i64],
    )?;
    
    // 批量插入新数据
    for achievement in achievements {
        tx.execute(
            "INSERT INTO achievements_cache (app_id, owner_steam_id, name, description, icon,
             icon_gray, hidden, achieved, unlock_time, progress, progress_name, is_schema_cached, last_updated)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            rusqlite::params![
                app_id as i64,
                owner_steam_id,
                achievement.name,
                achievement.description,
                achievement.icon,
                achievement.icon_gray,
                achievement.hidden as i64,
                achievement.achieved as i64,
                achievement.unlock_time,
                achievement.progress,
                achievement.progress_name,
                achievement.is_schema_cached as i64,
                now,
            ],
        )?;
    }
    
    tx.commit()?;
    Ok(())
}

// ═══ 游戏详情缓存操作 ═══

/// 获取游戏详情（从缓存）
pub fn get_game_details(app_id: u32) -> SqliteResult<Option<GameDetailsCacheRecord>> {
    let conn = get_db()?;
    
    let result = conn.query_row(
        "SELECT id, app_id, type, genres, developers, publishers, release_date, short_description,
         header_image, capsule_image, review_score, review_count, recommendations, price_current,
         price_free, platforms, metacritic_score, last_updated
         FROM game_details_cache WHERE app_id=?1",
        [app_id as i64],
        |row| {
            Ok(GameDetailsCacheRecord {
                id: row.get(0)?,
                app_id: row.get::<_, i64>(1)? as u32,
                game_type: row.get(2)?,
                genres: row.get(3)?,
                developers: row.get(4)?,
                publishers: row.get(5)?,
                release_date: row.get(6)?,
                short_description: row.get(7)?,
                header_image: row.get(8)?,
                capsule_image: row.get(9)?,
                review_score: row.get(10)?,
                review_count: row.get(11)?,
                recommendations: row.get(12)?,
                price_current: row.get(13)?,
                price_free: row.get::<_, i64>(14)? != 0,
                platforms: row.get(15)?,
                metacritic_score: row.get(16)?,
                last_updated: row.get(17)?,
            })
        },
    );
    
    match result {
        Ok(record) => Ok(Some(record)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e),
    }
}

/// 批量获取游戏详情
pub fn get_game_details_batch(app_ids: &[u32]) -> SqliteResult<Vec<GameDetailsCacheRecord>> {
    let conn = get_db()?;
    
    if app_ids.is_empty() {
        return Ok(Vec::new());
    }
    
    // 构建 IN 查询
    let ids_str = app_ids.iter().map(|id| id.to_string()).collect::<Vec<_>>().join(",");
    let query = format!(
        "SELECT id, app_id, type, genres, developers, publishers, release_date, short_description,
         header_image, capsule_image, review_score, review_count, recommendations, price_current,
         price_free, platforms, metacritic_score, last_updated
         FROM game_details_cache WHERE app_id IN ({})",
        ids_str
    );
    
    let mut stmt = conn.prepare(&query)?;
    
    let rows = stmt.query_map([], |row| {
        Ok(GameDetailsCacheRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            game_type: row.get(2)?,
            genres: row.get(3)?,
            developers: row.get(4)?,
            publishers: row.get(5)?,
            release_date: row.get(6)?,
            short_description: row.get(7)?,
            header_image: row.get(8)?,
            capsule_image: row.get(9)?,
            review_score: row.get(10)?,
            review_count: row.get(11)?,
            recommendations: row.get(12)?,
            price_current: row.get(13)?,
            price_free: row.get::<_, i64>(14)? != 0,
            platforms: row.get(15)?,
            metacritic_score: row.get(16)?,
            last_updated: row.get(17)?,
        })
    })?;
    
    rows.collect()
}

/// 同步游戏详情
pub fn sync_game_details(details: &[GameDetailsCacheRecord]) -> SqliteResult<()> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    let now = chrono::Utc::now().timestamp();
    
    for detail in details {
        tx.execute(
            "INSERT OR REPLACE INTO game_details_cache (app_id, type, genres, developers, publishers,
             release_date, short_description, header_image, capsule_image, review_score, review_count,
             recommendations, price_current, price_free, platforms, metacritic_score, last_updated)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
            rusqlite::params![
                detail.app_id as i64,
                detail.game_type,
                detail.genres,
                detail.developers,
                detail.publishers,
                detail.release_date,
                detail.short_description,
                detail.header_image,
                detail.capsule_image,
                detail.review_score,
                detail.review_count,
                detail.recommendations,
                detail.price_current,
                detail.price_free as i64,
                detail.platforms,
                detail.metacritic_score,
                now,
            ],
        )?;
    }
    
    tx.commit()?;
    Ok(())
}

/// 趋势数据点
#[derive(Debug, Clone, serde::Serialize)]
pub struct TrendPoint {
    /// 时间（Unix 时间戳）
    pub time: i64,
    /// 数值
    pub value: i64,
    /// 事件类型（可选）
    pub event_type: Option<String>,
}

/// 应用安装趋势（按天聚合）
pub fn get_install_trend(days: u32) -> SqliteResult<Vec<TrendPoint>> {
    let conn = get_db()?;
    
    // 计算起始时间（days 天前）
    let start_time = chrono::Utc::now().timestamp() - (days as i64 * 86400);
    
    // 查询安装事件，按天聚合
    let mut stmt = conn.prepare(
        "SELECT 
            strftime('%s', strftime('%Y-%m-%d', datetime(event_time, 'unixepoch'))) as day_start,
            COUNT(*) as count
         FROM app_history 
         WHERE event_time >= ?1 AND event_type IN ('installed', 'uninstalled')
         GROUP BY day_start
         ORDER BY day_start ASC"
    )?;
    
    let rows = stmt.query_map([start_time], |row| {
        Ok(TrendPoint {
            time: row.get(0)?,
            value: row.get(1)?,
            event_type: None,
        })
    })?;
    
    rows.collect()
}

/// 应用使用趋势（按天聚合游玩时长）
pub fn get_usage_trend(days: u32) -> SqliteResult<Vec<TrendPoint>> {
    let conn = get_db()?;
    
    // 计算起始时间（days 天前）
    let start_time = chrono::Utc::now().timestamp() - (days as i64 * 86400);
    
    // 查询游玩时长，按天聚合
    let mut stmt = conn.prepare(
        "SELECT 
            strftime('%s', strftime('%Y-%m-%d', datetime(start_time, 'unixepoch'))) as day_start,
            SUM(duration) as total_duration
         FROM use_app_record 
         WHERE start_time >= ?1 AND duration IS NOT NULL
         GROUP BY day_start
         ORDER BY day_start ASC"
    )?;
    
    let rows = stmt.query_map([start_time], |row| {
        Ok(TrendPoint {
            time: row.get(0)?,
            value: row.get(1)?,
            event_type: None,
        })
    })?;
    
    rows.collect()
}

/// 应用安装数量快照（按天）
///
/// 聚合 app_history 中的事件，按天返回净变化（delta）。
/// 支持的事件类型：
/// - `installed`     → +1（新增一款）
/// - `uninstalled`   → -1（卸载一款）
/// - `initial`       → +new_size（首次同步基线，老用户升级时使用）
///
/// 前端用累加求和算出"到 X 时刻为止的累计已安装数"。
pub fn get_installed_count_trend(days: u32) -> SqliteResult<Vec<TrendPoint>> {
    let conn = get_db()?;

    // 计算起始时间（days 天前）
    let start_time = chrono::Utc::now().timestamp() - (days as i64 * 86400);

    // 查询安装/卸载/基线事件，按天聚合 delta
    // baseline 事件（event_type='initial'）用 new_size 作为一次性大增量
    let mut stmt = conn.prepare(
        "SELECT
            strftime('%s', strftime('%Y-%m-%d', datetime(event_time, 'unixepoch'))) as day_start,
            SUM(CASE
                WHEN event_type = 'installed' THEN 1
                WHEN event_type = 'uninstalled' THEN -1
                WHEN event_type = 'initial' THEN COALESCE(new_size, 0)
                ELSE 0
            END) as delta
         FROM app_history
         WHERE event_time >= ?1 AND event_type IN ('installed', 'uninstalled', 'initial')
         GROUP BY day_start
         ORDER BY day_start ASC"
    )?;

    let rows = stmt.query_map([start_time], |row| {
        Ok(TrendPoint {
            time: row.get(0)?,
            value: row.get(1)?,
            event_type: None,
        })
    })?;

    rows.collect()
}

/// 综合趋势数据（安装数 + 游玩时长）
#[derive(Debug, Clone, serde::Serialize)]
pub struct CombinedTrend {
    /// 安装趋势数据
    pub install_trend: Vec<TrendPoint>,
    /// 使用趋势数据（游玩时长）
    pub usage_trend: Vec<TrendPoint>,
    /// 当前已安装总数
    pub current_installed: i64,
    /// 总游玩时长（秒）
    pub total_playtime: i64,
}

/// 获取综合趋势数据
pub fn get_combined_trend(days: u32) -> SqliteResult<CombinedTrend> {
    let install_trend = get_installed_count_trend(days)?;
    let usage_trend = get_usage_trend(days)?;
    
    // 获取当前已安装总数
    let conn = get_db()?;
    let current_installed: i64 = conn.query_row(
        "SELECT COUNT(*) FROM steam_app WHERE installed=1",
        [],
        |row| row.get(0),
    )?;
    
    // 获取总游玩时长
    let total_playtime: i64 = conn.query_row(
        "SELECT COALESCE(SUM(duration), 0) FROM use_app_record WHERE duration IS NOT NULL",
        [],
        |row| row.get(0),
    )?;
    
    Ok(CombinedTrend {
        install_trend,
        usage_trend,
        current_installed,
        total_playtime,
    })
}

// ═══ 游戏时长汇总操作 ═══

/// 获取用户的所有游戏时长汇总
pub fn get_playtime_summary(steam_id: &str) -> SqliteResult<Vec<PlaytimeSummaryRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, app_id, steam_id, app_name, api_playtime, local_playtime, total_playtime,
         last_api_sync, last_local_update
         FROM playtime_summary WHERE steam_id=?1
         ORDER BY total_playtime DESC"
    )?;
    
    let rows = stmt.query_map([steam_id], |row| {
        Ok(PlaytimeSummaryRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            steam_id: row.get(2)?,
            app_name: row.get(3)?,
            api_playtime: row.get(4)?,
            local_playtime: row.get(5)?,
            total_playtime: row.get(6)?,
            last_api_sync: row.get(7)?,
            last_local_update: row.get(8)?,
        })
    })?;
    
    rows.collect()
}

/// 获取单个游戏的时长汇总
pub fn get_playtime_summary_by_app(steam_id: &str, app_id: u32) -> SqliteResult<Option<PlaytimeSummaryRecord>> {
    let conn = get_db()?;
    
    let result = conn.query_row(
        "SELECT id, app_id, steam_id, app_name, api_playtime, local_playtime, total_playtime,
         last_api_sync, last_local_update
         FROM playtime_summary WHERE steam_id=?1 AND app_id=?2",
        rusqlite::params![steam_id, app_id as i64],
        |row| {
            Ok(PlaytimeSummaryRecord {
                id: row.get(0)?,
                app_id: row.get::<_, i64>(1)? as u32,
                steam_id: row.get(2)?,
                app_name: row.get(3)?,
                api_playtime: row.get(4)?,
                local_playtime: row.get(5)?,
                total_playtime: row.get(6)?,
                last_api_sync: row.get(7)?,
                last_local_update: row.get(8)?,
            })
        },
    );
    
    match result {
        Ok(record) => Ok(Some(record)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e),
    }
}

/// 同步 API 历史时长（内部实现，接受 &Connection 参数）
///
/// 策略：使用 INSERT ... ON CONFLICT DO UPDATE 保证原子性
/// - 无记录：创建新记录，api_playtime = 输入值，local_playtime = 0
/// - 有记录：更新 api_playtime 和 app_name，保留已有的 local_playtime
fn sync_api_playtime_inner(conn: &Connection, steam_id: &str, app_id: u32, app_name: &str, api_playtime: i64) -> SqliteResult<()> {
    let now = chrono::Utc::now().timestamp();

    conn.execute(
        "INSERT INTO playtime_summary (steam_id, app_id, app_name, api_playtime, local_playtime, total_playtime, last_api_sync, last_local_update)
         VALUES (?1, ?2, ?3, ?4, 0, ?4, ?5, ?5)
         ON CONFLICT(app_id, steam_id) DO UPDATE SET
           app_name = ?3,
           api_playtime = ?4,
           total_playtime = ?4 + playtime_summary.local_playtime,
           last_api_sync = ?5,
           last_local_update = ?5",
        rusqlite::params![steam_id, app_id as i64, app_name, api_playtime, now],
    )?;

    Ok(())
}

/// 同步 API 历史时长到汇总表（公开接口，单个游戏）
pub fn sync_api_playtime(steam_id: &str, app_id: u32, app_name: &str, api_playtime: i64) -> SqliteResult<()> {
    let conn = get_db()?;
    sync_api_playtime_inner(&conn, steam_id, app_id, app_name, api_playtime)
}

/// 批量同步 API 历史时长（原子操作，只获取一次锁）
pub fn sync_api_playtime_batch(steam_id: &str, games: &[(u32, &str, i64)]) -> SqliteResult<()> {
    let conn = get_db()?;
    for (app_id, app_name, api_playtime) in games {
        sync_api_playtime_inner(&conn, steam_id, *app_id, app_name, *api_playtime)?;
    }
    Ok(())
}

/// 累加本地实时时长
/// 
/// 边界处理：
/// - 无记录且 API 时长为 0：创建记录，api_playtime=0，local_playtime=duration
/// - 无记录且 API 时长未知：创建记录，api_playtime=0，local_playtime=duration（首次游玩无历史记录）
pub fn add_local_playtime(steam_id: &str, app_id: u32, app_name: &str, duration_minutes: i64) -> SqliteResult<()> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    // 检查是否存在记录
    let existing = conn.query_row(
        "SELECT api_playtime, local_playtime FROM playtime_summary WHERE steam_id=?1 AND app_id=?2",
        rusqlite::params![steam_id, app_id as i64],
        |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)),
    );
    
    match existing {
        Ok((api_playtime, local_playtime)) => {
            // 已有记录：累加 local_playtime
            let new_local = local_playtime + duration_minutes;
            let new_total = api_playtime + new_local;
            conn.execute(
                "UPDATE playtime_summary SET local_playtime=?3, total_playtime=?4, app_name=?5, last_local_update=?6
                 WHERE steam_id=?1 AND app_id=?2",
                rusqlite::params![
                    steam_id,
                    app_id as i64,
                    new_local,
                    new_total,
                    app_name,
                    now,
                ],
            )?;
        }
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            // 无记录：首次游玩无历史记录的游戏
            // 创建记录，api_playtime=0，local_playtime=duration
            conn.execute(
                "INSERT INTO playtime_summary (app_id, steam_id, app_name, api_playtime, local_playtime,
                 total_playtime, last_api_sync, last_local_update)
                 VALUES (?1, ?2, ?3, 0, ?4, ?4, 0, ?5)",
                rusqlite::params![
                    app_id as i64,
                    steam_id,
                    app_name,
                    duration_minutes,
                    now,
                ],
            )?;
        }
        Err(e) => return Err(e),
    }
    
    Ok(())
}

/// 获取 Top N 游戏时长排行
pub fn get_top_playtime(steam_id: &str, limit: u32) -> SqliteResult<Vec<PlaytimeSummaryRecord>> {
    let conn = get_db()?;
    
    let mut stmt = conn.prepare(
        "SELECT id, app_id, steam_id, app_name, api_playtime, local_playtime, total_playtime,
         last_api_sync, last_local_update
         FROM playtime_summary WHERE steam_id=?1 AND total_playtime > 0
         ORDER BY total_playtime DESC LIMIT ?2"
    )?;
    
    let rows = stmt.query_map(rusqlite::params![steam_id, limit as i64], |row| {
        Ok(PlaytimeSummaryRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            steam_id: row.get(2)?,
            app_name: row.get(3)?,
            api_playtime: row.get(4)?,
            local_playtime: row.get(5)?,
            total_playtime: row.get(6)?,
            last_api_sync: row.get(7)?,
            last_local_update: row.get(8)?,
        })
    })?;
    
    rows.collect()
}

/// 获取用户总时长统计
pub fn get_total_playtime_stats(steam_id: &str) -> SqliteResult<TotalPlaytimeStats> {
    let conn = get_db()?;
    
    let total_api: i64 = conn.query_row(
        "SELECT COALESCE(SUM(api_playtime), 0) FROM playtime_summary WHERE steam_id=?1",
        [steam_id],
        |row| row.get(0),
    )?;
    
    let total_local: i64 = conn.query_row(
        "SELECT COALESCE(SUM(local_playtime), 0) FROM playtime_summary WHERE steam_id=?1",
        [steam_id],
        |row| row.get(0),
    )?;
    
    let total_playtime: i64 = conn.query_row(
        "SELECT COALESCE(SUM(total_playtime), 0) FROM playtime_summary WHERE steam_id=?1",
        [steam_id],
        |row| row.get(0),
    )?;
    
    let games_played: i64 = conn.query_row(
        "SELECT COUNT(*) FROM playtime_summary WHERE steam_id=?1 AND total_playtime > 0",
        [steam_id],
        |row| row.get(0),
    )?;
    
    Ok(TotalPlaytimeStats {
        total_api_playtime: total_api,
        total_local_playtime: total_local,
        total_playtime,
        games_played,
    })
}

/// 总时长统计
#[derive(Debug, Clone, serde::Serialize)]
pub struct TotalPlaytimeStats {
    /// API 历史总时长（分钟）
    pub total_api_playtime: i64,
    /// 本地增量总时长（分钟）
    pub total_local_playtime: i64,
    /// 总时长（分钟）
    pub total_playtime: i64,
    /// 已游玩游戏数
    pub games_played: i64,
}

// ═══ 收藏分组缓存操作 ═══

/// 同步收藏分组到数据库（增量合并）
///
/// 策略：
/// - 新分组 → INSERT
/// - 已存在且云存档时间戳更新 → UPDATE
/// - 已存在且云存档时间戳更旧 → SKIP
pub fn sync_collections(records: &[CollectionCacheRecord]) -> SqliteResult<CollectionSyncResult> {
    let mut conn = get_db()?;
    let tx = conn.transaction()?;
    let now = chrono::Utc::now().timestamp();

    let mut added: u32 = 0;
    let mut updated: u32 = 0;
    let mut total_games: u32 = 0;

    for r in records {
        // 查询是否已存在
        let existing_ts: Option<i64> = tx
            .query_row(
                "SELECT timestamp FROM collections_cache WHERE collection_id=?1",
                [&r.collection_id],
                |row| row.get(0),
            )
            .ok();

        match existing_ts {
            Some(old_ts) if old_ts >= r.timestamp => {
                // 已存在且本地版本更新，跳过
                total_games += serde_json::from_str::<Vec<u32>>(&r.game_ids)
                    .unwrap_or_default()
                    .len() as u32;
            }
            Some(_) => {
                // 已存在但云存档更新，执行更新
                tx.execute(
                    "UPDATE collections_cache SET name=?2, game_ids=?3, source=?4, 
                     timestamp=?5, version=?6, updated_at=?7 WHERE collection_id=?1",
                    rusqlite::params![
                        r.collection_id,
                        r.name,
                        r.game_ids,
                        r.source,
                        r.timestamp,
                        r.version,
                        now,
                    ],
                )?;
                updated += 1;
                total_games += serde_json::from_str::<Vec<u32>>(&r.game_ids)
                    .unwrap_or_default()
                    .len() as u32;
            }
            None => {
                // 新分组，插入
                tx.execute(
                    "INSERT INTO collections_cache 
                     (collection_id, name, game_ids, source, timestamp, version, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    rusqlite::params![
                        r.collection_id,
                        r.name,
                        r.game_ids,
                        r.source,
                        r.timestamp,
                        r.version,
                        now,
                        now,
                    ],
                )?;
                added += 1;
                total_games += serde_json::from_str::<Vec<u32>>(&r.game_ids)
                    .unwrap_or_default()
                    .len() as u32;
            }
        }
    }

    tx.commit()?;

    Ok(CollectionSyncResult {
        added,
        updated,
        total: records.len() as u32,
        total_games,
    })
}

/// 获取所有收藏分组（从缓存）
pub fn get_collections() -> SqliteResult<Vec<CollectionCacheRecord>> {
    let conn = get_db()?;

    let mut stmt = conn.prepare(
        "SELECT id, collection_id, name, game_ids, source, timestamp, version, created_at, updated_at
         FROM collections_cache ORDER BY timestamp DESC",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(CollectionCacheRecord {
            id: row.get(0)?,
            collection_id: row.get(1)?,
            name: row.get(2)?,
            game_ids: row.get(3)?,
            source: row.get(4)?,
            timestamp: row.get(5)?,
            version: row.get(6)?,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
        })
    })?;

    rows.collect()
}

// ═══ 数据库维护功能 ═══

/// 执行 VACUUM 操作：重建数据库文件，释放未使用空间
/// 注意：此操作会锁定数据库，建议在低峰期执行
pub fn perform_vacuum() -> SqliteResult<()> {
    let conn = get_db()?;
    conn.execute_batch("VACUUM")?;
    tracing::info!("✅ VACUUM completed - reclaimed unused space");
    Ok(())
}

/// 执行 ANALYZE 操作：更新查询优化器统计信息
/// 提高查询计划质量，建议每周执行一次
pub fn perform_analyze() -> SqliteResult<()> {
    let conn = get_db()?;
    conn.execute_batch("ANALYZE")?;
    tracing::info!("✅ ANALYZE completed - updated query optimizer statistics");
    Ok(())
}

/// 执行完整性检查：验证数据库文件完整性
pub fn perform_integrity_check() -> SqliteResult<bool> {
    let conn = get_db()?;
    let result: String = conn.query_row(
        "SELECT integrity_check FROM pragma_integrity_check()",
        [],
        |row| row.get(0),
    )?;
    
    let is_ok = result == "ok";
    if is_ok {
        tracing::info!("✅ Integrity check passed - database is healthy");
    } else {
        tracing::error!("❌ Integrity check failed: {}", result);
    }
    
    Ok(is_ok)
}

/// 执行 WAL 检查点：强制将 WAL 文件数据写入主数据库文件
pub fn perform_checkpoint() -> SqliteResult<()> {
    let conn = get_db()?;
    conn.pragma_update(None, "wal_checkpoint", "TRUNCATE")?;
    tracing::info!("✅ WAL checkpoint completed - WAL file truncated");
    Ok(())
}

/// 数据库健康状态
#[derive(Debug, Clone, serde::Serialize)]
pub struct DatabaseHealth {
    /// 数据库文件大小（字节）
    pub db_size: u64,
    /// WAL 文件大小（字节）
    pub wal_size: u64,
    /// 表数量
    pub table_count: u32,
    /// 索引数量
    pub index_count: u32,
    /// 页面大小
    pub page_size: u32,
    /// 总页面数
    pub page_count: u32,
    /// 空闲页面数
    pub free_page_count: u32,
    /// 完整性检查结果
    pub integrity_ok: bool,
    /// 最后检查时间
    pub checked_at: i64,
}

/// 获取数据库健康状态
pub fn get_database_health() -> SqliteResult<DatabaseHealth> {
    let conn = get_db()?;
    let now = chrono::Utc::now().timestamp();
    
    // 获取页面信息
    let page_size: u32 = conn.query_row(
        "SELECT page_size FROM pragma_page_size()",
        [],
        |row| row.get(0),
    ).unwrap_or(4096);
    
    let page_count: u32 = conn.query_row(
        "SELECT page_count FROM pragma_page_count()",
        [],
        |row| row.get(0),
    ).unwrap_or(0);
    
    let free_page_count: u32 = conn.query_row(
        "SELECT freelist_count FROM pragma_freelist_count()",
        [],
        |row| row.get(0),
    ).unwrap_or(0);
    
    // 获取表和索引数量
    let table_count: u32 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='table'",
        [],
        |row| row.get(0),
    ).unwrap_or(0);
    
    let index_count: u32 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='index'",
        [],
        |row| row.get(0),
    ).unwrap_or(0);
    
    // 执行完整性检查
    let integrity_ok = perform_integrity_check().unwrap_or(false);
    
    // 计算数据库文件大小
    let db_path = get_db_path();
    let db_size = std::fs::metadata(&db_path)
        .map(|m| m.len())
        .unwrap_or(0);
    
    // 计算 WAL 文件大小
    let wal_path = db_path.with_extension("db-wal");
    let wal_size = std::fs::metadata(&wal_path)
        .map(|m| m.len())
        .unwrap_or(0);
    
    Ok(DatabaseHealth {
        db_size,
        wal_size,
        table_count,
        index_count,
        page_size,
        page_count,
        free_page_count,
        integrity_ok,
        checked_at: now,
    })
}

/// 执行完整的数据库维护流程
pub fn perform_full_maintenance(include_vacuum: bool) -> SqliteResult<DatabaseHealth> {
    tracing::info!("🔧 Starting full database maintenance...");
    
    // 1. 完整性检查
    let integrity_ok = perform_integrity_check()?;
    if !integrity_ok {
        tracing::warn!("⚠️ Integrity check failed, skipping further maintenance");
        return get_database_health();
    }
    
    // 2. 更新统计信息
    perform_analyze()?;
    
    // 3. WAL 检查点
    perform_checkpoint()?;
    
    // 4. 可选：VACUUM
    if include_vacuum {
        perform_vacuum()?;
    }
    
    tracing::info!("✅ Full database maintenance completed");
    
    get_database_health()
}

/// 同步本地应用到 SQLite 并返回汇总（增量更新专用）
///
/// 流程：
/// 1. 调 `sync_installed_apps` 扫描本地 ACF,与数据库比对做增量同步
///    - 新增 → INSERT + 写 app_history
///    - 状态变化 → UPDATE + 写 app_history
///    - 已卸载 → 标记 installed=0 + 写 app_history
/// 2. 调 `get_installed_apps` 从数据库读取已安装应用列表
/// 3. 计算汇总统计(installedCount / totalApps / totalSizeOnDisk)
/// 4. 转 `LocalAppsSummary` 返回前端
///
/// 与 `scan_all_libraries_with_summary` 区别：
/// - 本函数持久化到 SQLite，下次只对比变化的部分（增量）
/// - 后者每次都全量扫描文件系统（不持久化）
pub fn sync_local_apps_to_db(
    steam_path: &str,
) -> Result<crate::steam_status::LocalAppsSummary, String> {
    // 1) 增量同步
    let sync_result = sync_installed_apps(steam_path).map_err(|e| e.to_string())?;
    tracing::info!(
        "[sync_local_apps] 增量同步完成: 新增 {} 更新 {} 状态变化 {} 卸载 {}",
        sync_result.new_apps,
        sync_result.updated,
        sync_result.status_changed,
        sync_result.uninstalled
    );

    // 2) 从数据库读取已安装应用
    let records = get_installed_apps().map_err(|e| e.to_string())?;

    // 3) 转 LocalGame
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    let games: Vec<crate::steam_status::LocalGame> = records
        .into_iter()
        .map(|r| {
            let name = r
                .name
                .as_ref()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| format!("App {}", r.app_id));
            crate::steam_status::LocalGame {
                app_id: r.app_id,
                name,
                install_dir: r.install_dir.clone().unwrap_or_default(),
                install_path: r.install_dir_path.clone().unwrap_or_default(),
                library_path: r.library_path.clone().unwrap_or_default(),
                size_on_disk: r.app_on_disk.unwrap_or(0).max(0) as u64,
                last_updated: r.last_updated.unwrap_or(0).max(0) as u64,
                last_played: r.last_played.unwrap_or(0).max(0) as u64,
                state_flags: 4, // 已安装 = 4 (StateFlags: Fully Installed)
                is_installed: r.installed,
                scanned_at: now_ms,
            }
        })
        .collect();

    // 4) 计算汇总
    let installed_count = games.len() as u32;
    let total_size: u64 = games.iter().map(|g| g.size_on_disk).sum();

    // 5) 拿数据库中所有应用数（含已卸载历史），用于 totalApps
    let conn = get_db().map_err(|e| e.to_string())?;
    let total_apps: u32 = conn
        .query_row(
            "SELECT COUNT(*) FROM steam_app",
            [],
            |row| row.get::<_, i64>(0),
        )
        .map(|v| v as u32)
        .unwrap_or(installed_count);

    Ok(crate::steam_status::LocalAppsSummary {
        games,
        installed_count,
        total_apps,
        total_size_on_disk: total_size,
        scanned_at: now_ms,
    })
}