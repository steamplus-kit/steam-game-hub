//! 云存档管理 Tauri 命令
//!
//! 提供前端调用的 Tauri 命令接口，封装云存档管理的所有操作。

use std::collections::HashMap;

use super::backup::{BackupInfo, BackupResult, RestoreResult};
use super::file_ops::{ConflictReport, FileConflict, FileOperationResult};
use super::file_tree::CloudFileTree;
use super::root_mapping::{resolve_root_path, RootPathContext};
use super::vdf_parser::{
    list_cloud_save_apps, read_remotecache_vdf, AppInfoData, RemoteCacheEntry,
};

/// 云存档 App 摘要信息
#[derive(Debug, Clone, serde::Serialize)]
pub struct CloudSaveAppSummary {
    /// Steam App ID
    pub app_id: u32,
    /// 云存档文件数量
    pub file_count: u32,
    /// 云存档总大小（字节）
    pub total_size: u64,
    /// 最近一次同步时间（Unix 时间戳，取所有文件中最大的 remotetime）
    pub last_sync_time: u64,
    /// remotecache.vdf 文件路径
    pub vdf_path: String,
}

/// 获取有云存档的所有 App 列表
///
/// 扫描当前用户的 userdata 目录，返回所有包含 remotecache.vdf 的 App ID。
#[tauri::command]
pub fn cloud_save_get_apps() -> Result<Vec<u32>, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID，请确保 Steam 已登录")?;

    list_cloud_save_apps(&steam_path, account_id)
}

/// 获取所有有云存档的 App 的摘要信息
///
/// 批量读取每个 App 的 remotecache.vdf，返回摘要统计。
#[tauri::command]
pub fn cloud_save_get_app_summaries() -> Result<Vec<CloudSaveAppSummary>, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    let app_ids = list_cloud_save_apps(&steam_path, account_id)?;
    let mut summaries = Vec::new();

    for app_id in app_ids {
        let vdf_path = super::vdf_parser::get_remotecache_vdf_path(&steam_path, account_id, app_id);

        match read_remotecache_vdf(&steam_path, account_id, app_id) {
            Ok(entry) => {
                let file_count = entry.files.len() as u32;
                let total_size: u64 = entry.files.iter().map(|f| f.size).sum();
                let last_sync_time = entry
                    .files
                    .iter()
                    .map(|f| f.remotetime)
                    .max()
                    .unwrap_or(0);

                summaries.push(CloudSaveAppSummary {
                    app_id,
                    file_count,
                    total_size,
                    last_sync_time,
                    vdf_path: vdf_path.display().to_string(),
                });
            }
            Err(e) => {
                tracing::warn!("读取 App {} 的 remotecache.vdf 失败: {}", app_id, e);
            }
        }
    }

    // 按最近同步时间降序排列
    summaries.sort_by(|a, b| b.last_sync_time.cmp(&a.last_sync_time));

    Ok(summaries)
}

/// 获取指定 App 的 remotecache.vdf 解析数据
///
/// # 参数
/// - `app_id` — Steam App ID
#[tauri::command]
pub fn cloud_save_get_remotecache(app_id: u32) -> Result<RemoteCacheEntry, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    read_remotecache_vdf(&steam_path, account_id, app_id)
}

/// 获取指定 App 的云存档文件树
///
/// 解析 remotecache.vdf 并构建层级化的文件树，包含每个文件的本地存在状态和同步状态。
///
/// # 参数
/// - `app_id` — Steam App ID
#[tauri::command]
pub fn cloud_save_get_file_tree(app_id: u32) -> Result<CloudFileTree, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    // 1. 解析 remotecache.vdf
    let entry = read_remotecache_vdf(&steam_path, account_id, app_id)?;

    // 2. 构建路径解析上下文
    let mut context = RootPathContext::from_system()
        .map_err(|e| format!("构建路径上下文失败: {}", e))?;

    // 尝试从数据库获取游戏安装目录
    if let Ok(apps) = crate::db::get_installed_apps() {
        if let Some(app) = apps.iter().find(|a| a.app_id == app_id) {
            if let Some(install_dir) = &app.install_dir {
                if !install_dir.is_empty() {
                    context = context.with_install_dir(app_id, install_dir.clone());
                }
            }
        }
    }

    // 3. 解析每个 Root 的基目录
    let mut base_paths: HashMap<u32, String> = HashMap::new();
    let unique_roots: std::collections::HashSet<u32> =
        entry.files.iter().map(|f| f.root).collect();

    for root_id in &unique_roots {
        match resolve_root_path(*root_id, &context, Some(app_id)) {
            Ok(path) => {
                base_paths.insert(*root_id, path.display().to_string());
            }
            Err(e) => {
                tracing::warn!("解析 Root {} 路径失败: {}", root_id, e);
                base_paths.insert(*root_id, String::new());
            }
        }
    }

    // 4. 构建文件树
    let tree = super::file_tree::build_file_tree(app_id, &entry.files, &base_paths);

    Ok(tree)
}

/// 获取指定 App 的 UFS 配置（appinfo.vdf 中的云存档规则）
///
/// 解析 Steam 的 appinfo.vdf 二进制文件，提取指定 App 的 UFS savefiles 配置。
/// 支持三个版本：v28（旧格式）、v29（简化格式）、v40（带字符串表）。
///
/// # 参数
/// - `app_id` — Steam App ID
///
/// # 返回
/// UFS 配置数据。如果 appinfo.vdf 不存在或解析失败，返回空配置（不报错）。
#[tauri::command]
pub fn cloud_save_get_appinfo(app_id: u32) -> Result<AppInfoData, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    match super::vdf_parser::read_appinfo_vdf(&steam_path, app_id) {
        Ok(data) => {
            if data.cloud_enabled {
                tracing::debug!(
                    "App {} UFS 配置: cloud_enabled=true, {} 条 savefile 规则",
                    app_id,
                    data.savefiles.len()
                );
            }
            Ok(data)
        }
        Err(e) => {
            tracing::warn!("解析 appinfo.vdf 失败 (app_id={}): {}", app_id, e);
            // 解析失败时返回空配置，不阻断前端功能
            Ok(AppInfoData {
                app_id,
                savefiles: Vec::new(),
                cloud_enabled: false,
            })
        }
    }
}

/// 列出所有已知 Root ID 信息
#[tauri::command]
pub fn cloud_save_list_roots() -> Vec<super::root_mapping::RootInfo> {
    super::root_mapping::list_all_roots()
}

/// 为指定 App 创建云存档备份
///
/// # 参数
/// - `app_id` — Steam App ID
#[tauri::command]
pub fn cloud_save_create_backup(app_id: u32) -> Result<BackupResult, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    super::backup::create_save_backup(&steam_path, account_id, app_id)
}

/// 列出指定 App 的所有备份
///
/// # 参数
/// - `app_id` — Steam App ID
#[tauri::command]
pub fn cloud_save_list_backups(app_id: u32) -> Result<Vec<BackupInfo>, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    super::backup::list_save_backups(&steam_path, account_id, app_id)
}

/// 从备份恢复存档
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `backup_name` — 备份名称 (如 "backup_20260101-120000")
#[tauri::command]
pub fn cloud_save_restore_backup(app_id: u32, backup_name: String) -> Result<RestoreResult, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    // 检查 Steam 是否正在运行
    if crate::steam_process::is_steam_running() {
        return Err("Steam 客户端正在运行，恢复存档可能导致冲突。请先关闭 Steam 再恢复。".to_string());
    }

    super::backup::restore_save_backup(&steam_path, account_id, app_id, &backup_name)
}

/// 删除指定备份
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `backup_name` — 备份名称
#[tauri::command]
pub fn cloud_save_delete_backup(app_id: u32, backup_name: String) -> Result<(), String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    super::backup::delete_save_backup(&steam_path, account_id, app_id, &backup_name)
}

// ═══════════════════════════════════════════════════════════════════════
// Phase 2: 文件操作命令
// ═══════════════════════════════════════════════════════════════════════

/// 上传文件到云存档
///
/// 将本地文件复制到 Steam 云存档目录，并更新 remotecache.vdf。
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `file_path` — 文件相对路径（相对于 root 基目录）
/// - `root` — Root ID
/// - `local_file_path` — 本地文件完整路径（可选，不提供则根据 root 自动解析）
#[tauri::command]
pub fn cloud_save_upload_file(
    app_id: u32,
    file_path: String,
    root: u32,
    local_file_path: Option<String>,
) -> Result<FileOperationResult, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    if crate::steam_process::is_steam_running() {
        return Err("Steam 客户端正在运行，文件操作可能导致冲突。请先关闭 Steam 再操作。".to_string());
    }

    super::file_ops::upload_file(
        &steam_path,
        account_id,
        app_id,
        &file_path,
        root,
        local_file_path.as_deref(),
    )
}

/// 从云存档下载文件到本地
///
/// 将 Steam 云存档目录中的文件复制到本地解析路径。
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `file_path` — 文件相对路径
/// - `root` — Root ID
/// - `target_path` — 目标本地路径（可选，不提供则根据 root 自动解析）
#[tauri::command]
pub fn cloud_save_download_file(
    app_id: u32,
    file_path: String,
    root: u32,
    target_path: Option<String>,
) -> Result<FileOperationResult, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    if crate::steam_process::is_steam_running() {
        return Err("Steam 客户端正在运行，文件操作可能导致冲突。请先关闭 Steam 再操作。".to_string());
    }

    super::file_ops::download_file(
        &steam_path,
        account_id,
        app_id,
        &file_path,
        root,
        target_path.as_deref(),
    )
}

/// 删除云存档文件
///
/// 从云存档目录移除文件，并从 remotecache.vdf 中删除条目。
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `file_path` — 文件相对路径
/// - `also_delete_local` — 是否同时删除本地文件
#[tauri::command]
pub fn cloud_save_delete_file(
    app_id: u32,
    file_path: String,
    also_delete_local: bool,
) -> Result<FileOperationResult, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    if crate::steam_process::is_steam_running() {
        return Err("Steam 客户端正在运行，文件操作可能导致冲突。请先关闭 Steam 再操作。".to_string());
    }

    super::file_ops::delete_file(
        &steam_path,
        account_id,
        app_id,
        &file_path,
        also_delete_local,
    )
}

/// 移出同步（Forget）
///
/// 仅从 remotecache.vdf 中移除文件条目，不删除实际文件。
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `file_path` — 文件相对路径
#[tauri::command]
pub fn cloud_save_forget_file(
    app_id: u32,
    file_path: String,
) -> Result<FileOperationResult, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    if crate::steam_process::is_steam_running() {
        return Err("Steam 客户端正在运行，文件操作可能导致冲突。请先关闭 Steam 再操作。".to_string());
    }

    super::file_ops::forget_file(
        &steam_path,
        account_id,
        app_id,
        &file_path,
    )
}

/// 检测指定 App 的所有云存档文件冲突
///
/// # 参数
/// - `app_id` — Steam App ID
#[tauri::command]
pub fn cloud_save_detect_conflicts(app_id: u32) -> Result<ConflictReport, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    super::file_ops::detect_conflicts(&steam_path, account_id, app_id)
}

/// 检查单个文件的冲突状态
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `file_path` — 文件相对路径
#[tauri::command]
pub fn cloud_save_check_file_conflict(
    app_id: u32,
    file_path: String,
) -> Result<FileConflict, String> {
    let steam_path = crate::steam_process::get_steam_path_from_registry()
        .ok_or("无法获取 Steam 安装路径")?;

    let account_id = crate::steam_process::get_active_account_id()
        .filter(|&id| id != 0)
        .or_else(|| {
            crate::db::get_active_user()
                .ok()
                .flatten()
                .map(|u| u.account_id)
        })
        .ok_or("无法获取当前 Steam 用户 Account ID")?;

    super::file_ops::check_file_conflict(
        &steam_path,
        account_id,
        app_id,
        &file_path,
    )
}
