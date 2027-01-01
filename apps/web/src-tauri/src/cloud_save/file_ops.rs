//! 云存档文件操作 (Phase 2)
//!
//! 提供云存档文件的上传、下载、删除、移出同步等核心操作。
//!
//! # 实现策略
//!
//! 与 SteamCloudFileManager 不同，本模块不依赖 Steamworks SDK 原生库，
//! 而是通过直接文件系统操作 + remotecache.vdf 更新来实现云存档管理。
//!
//! 原理：Steam 云存档文件存储在 `{steam_path}/userdata/{account_id}/{app_id}/` 目录下，
//! Steam 客户端在启动时会扫描 remotecache.vdf 并自动同步文件。
//! 因此：
//! - **上传** = 将本地文件复制到 cloud 目录 + 更新 remotecache.vdf
//! - **下载** = 将 cloud 目录文件复制到本地解析路径
//! - **删除** = 从 cloud 目录移除文件 + 从 remotecache.vdf 移除条目
//! - **移出同步** = 仅从 remotecache.vdf 移除条目（保留文件）
//!
//! 这种方式避免了引入 steamworks crate 的原生库依赖和构建复杂性，
//! 同时覆盖了 90% 以上的日常云存档管理需求。

use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use super::root_mapping::{resolve_root_path, RootPathContext};
use super::vdf_parser::{
    get_remotecache_vdf_path, parse_remotecache_vdf, read_remotecache_vdf, RemoteCacheEntry,
    RemoteCacheFile,
};

/// 文件操作结果
#[derive(Debug, Clone, serde::Serialize)]
pub struct FileOperationResult {
    /// 是否成功
    pub success: bool,
    /// 操作的文件路径（相对路径）
    pub file_path: String,
    /// 操作类型
    pub operation: String,
    /// 消息
    pub message: String,
}

/// 文件冲突信息
#[derive(Debug, Clone, serde::Serialize)]
pub struct FileConflict {
    /// 文件相对路径
    pub file_path: String,
    /// Root ID
    pub root: u32,
    /// 本地文件是否存在
    pub local_exists: bool,
    /// 本地文件 SHA（如果存在）
    pub local_sha: Option<String>,
    /// 云端 SHA
    pub remote_sha: String,
    /// 本地修改时间
    pub local_mtime: u64,
    /// 云端修改时间
    pub remote_mtime: u64,
    /// 冲突类型
    pub conflict_type: ConflictType,
}

/// 冲突类型
#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ConflictType {
    /// 无冲突（已同步）
    None,
    /// 本地较新
    LocalNewer,
    /// 云端较新
    RemoteNewer,
    /// 内容冲突（SHA 不同但时间戳相同）
    ContentMismatch,
    /// 仅云端存在
    RemoteOnly,
    /// 仅本地存在
    LocalOnly,
}

/// 批量冲突检测结果
#[derive(Debug, Clone, serde::Serialize)]
pub struct ConflictReport {
    /// App ID
    pub app_id: u32,
    /// 检查的文件总数
    pub total_files: u32,
    /// 有冲突的文件列表
    pub conflicts: Vec<FileConflict>,
    /// 无冲突的文件数
    pub synced_count: u32,
}

// ═══════════════════════════════════════════════════════════════════════
// 路径解析辅助
// ═══════════════════════════════════════════════════════════════════════

/// 获取云存档目录路径
///
/// 路径: `{steam_path}/userdata/{account_id}/{app_id}/`
fn get_cloud_dir(steam_path: &str, account_id: u32, app_id: u32) -> PathBuf {
    PathBuf::from(steam_path)
        .join("userdata")
        .join(account_id.to_string())
        .join(app_id.to_string())
}

/// 获取文件在云存档目录中的完整路径
fn get_cloud_file_path(steam_path: &str, account_id: u32, app_id: u32, relative_path: &str) -> PathBuf {
    get_cloud_dir(steam_path, account_id, app_id).join(relative_path)
}

/// 验证文件路径安全性（防止路径遍历）
fn validate_file_path(relative_path: &str) -> Result<(), String> {
    if relative_path.is_empty() {
        return Err("文件路径不能为空".to_string());
    }

    if relative_path.contains("..") {
        return Err(format!("文件路径包含非法字符: {}", relative_path));
    }

    // 检查是否为绝对路径
    if relative_path.starts_with('/') || relative_path.starts_with('\\') {
        return Err(format!("文件路径不能是绝对路径: {}", relative_path));
    }

    // Windows 盘符检查
    if relative_path.len() >= 2 && relative_path.as_bytes()[1] == b':' {
        return Err(format!("文件路径不能是绝对路径: {}", relative_path));
    }

    Ok(())
}

/// 把候选路径解析并限制在 base 目录内，返回最终可写入的路径。
///
/// 与 `ensure_path_within` 的区别：这里返回解析后的路径，
/// 且对「尚不存在」的嵌套路径也做真实父目录的 canonicalize 校验，
/// 避免调用方继续使用未校验的原始路径。
fn resolve_within(base: &Path, candidate: &Path) -> Result<PathBuf, String> {
    std::fs::create_dir_all(base)
        .map_err(|e| format!("创建基目录失败: {}", e))?;
    let canonical_base = base
        .canonicalize()
        .map_err(|e| format!("无法解析基目录路径: {}", e))?;

    let resolved = if candidate.is_absolute() {
        candidate.to_path_buf()
    } else {
        canonical_base.join(candidate)
    };

    let checked = if resolved.exists() {
        resolved
            .canonicalize()
            .map_err(|e| format!("无法解析目标路径: {}", e))?
    } else {
        let parent = resolved
            .parent()
            .ok_or_else(|| format!("无效的目标路径: {}", resolved.display()))?;

        // 向上找到最近一个真实存在的祖先目录做 canonicalize 校验，
        // 校验通过前不创建任何目录，避免在校验失败时产生越界副作用。
        let mut ancestor = parent;
        loop {
            if ancestor.exists() {
                break;
            }
            match ancestor.parent() {
                Some(p) => ancestor = p,
                None => {
                    return Err(format!("无法解析目标路径: {}", resolved.display()));
                }
            }
        }
        let canonical_ancestor = ancestor
            .canonicalize()
            .map_err(|e| format!("无法解析目标父目录: {}", e))?;

        if !canonical_ancestor.starts_with(&canonical_base) {
            return Err(format!(
                "路径安全检查失败: 目标 {} 不在基目录 {} 内",
                resolved.display(),
                canonical_base.display()
            ));
        }

        let file_name = resolved
            .file_name()
            .ok_or_else(|| format!("无效的目标文件名: {}", resolved.display()))?;
        canonical_ancestor.join(file_name)
    };

    if !checked.starts_with(&canonical_base) {
        return Err(format!(
            "路径安全检查失败: 目标 {} 不在基目录 {} 内",
            checked.display(),
            canonical_base.display()
        ));
    }

    // 校验通过后才创建目录
    if let Some(parent) = resolved.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("创建目标目录失败: {}", e))?;
    }

    Ok(resolved)
}

/// 计算文件的 SHA-256 哈希
///
/// 使用 8KB 缓冲区分块读取，避免大存档文件一次性加载到内存
fn compute_file_sha(path: &Path) -> Result<String, String> {
    use std::io::{BufReader, Read};

    let file = std::fs::File::open(path)
        .map_err(|e| format!("读取文件失败 ({}): {}", path.display(), e))?;

    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 8192];

    loop {
        let bytes_read = reader
            .read(&mut buffer)
            .map_err(|e| format!("读取文件内容失败: {}", e))?;
        if bytes_read == 0 {
            break;
        }
        hasher.update(&buffer[..bytes_read]);
    }

    let hash = hasher.finalize();
    Ok(hash.iter().map(|b| format!("{:02x}", b)).collect())
}

/// 获取文件修改时间（Unix 时间戳）
fn get_file_mtime(path: &Path) -> Result<u64, String> {
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("获取文件元数据失败: {}", e))?;

    let mtime = meta.modified()
        .map_err(|e| format!("获取修改时间失败: {}", e))?;

    Ok(mtime
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0))
}

// ═══════════════════════════════════════════════════════════════════════
// remotecache.vdf 读写
// ═══════════════════════════════════════════════════════════════════════

/// 序列化 remotecache.vdf 内容
///
/// 将 RemoteCacheEntry 序列化为 VDF 文本格式
fn serialize_remotecache_vdf(entry: &RemoteCacheEntry) -> String {
    let mut output = String::new();
    output.push_str(&format!("\"{}\"\n{{\n", entry.app_id));

    for file in &entry.files {
        output.push_str(&format!("    \"{}\"\n    {{\n", file.path));
        output.push_str(&format!("        \"root\"        \"{}\"\n", file.root));
        output.push_str(&format!("        \"size\"        \"{}\"\n", file.size));
        output.push_str(&format!("        \"localtime\"   \"{}\"\n", file.localtime));
        output.push_str(&format!("        \"remotetime\"  \"{}\"\n", file.remotetime));
        output.push_str(&format!("        \"sha\"         \"{}\"\n", file.sha));
        output.push_str("    }\n");
    }

    output.push_str("}\n");
    output
}

/// 原子写入 remotecache.vdf
///
/// 使用临时文件 + 重命名的方式确保写入的原子性
fn write_remotecache_vdf_atomic(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    entry: &RemoteCacheEntry,
) -> Result<(), String> {
    let vdf_path = get_remotecache_vdf_path(steam_path, account_id, app_id);
    let content = serialize_remotecache_vdf(entry);

    // 确保目录存在
    if let Some(parent) = vdf_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("创建目录失败: {}", e))?;
    }

    // 写入临时文件
    let temp_path = vdf_path.with_extension("vdf.tmp");
    std::fs::write(&temp_path, &content)
        .map_err(|e| format!("写入临时文件失败: {}", e))?;

    // 原子重命名
    std::fs::rename(&temp_path, &vdf_path)
        .map_err(|e| {
            // 清理临时文件
            let _ = std::fs::remove_file(&temp_path);
            format!("重命名文件失败: {}", e)
        })?;

    Ok(())
}

/// 更新 remotecache.vdf 中的单个文件条目
fn update_remotecache_entry(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    file_path: &str,
    root: u32,
    size: u64,
    localtime: u64,
    remotetime: u64,
    sha: &str,
) -> Result<(), String> {
    // 读取现有条目
    let mut entry = match read_remotecache_vdf(steam_path, account_id, app_id) {
        Ok(e) => e,
        Err(_) => RemoteCacheEntry {
            app_id,
            files: Vec::new(),
        },
    };

    // 查找并更新或添加文件条目
    let existing = entry.files.iter_mut().find(|f| f.path == file_path);
    if let Some(file) = existing {
        file.root = root;
        file.size = size;
        file.localtime = localtime;
        file.remotetime = remotetime;
        file.sha = sha.to_string();
    } else {
        entry.files.push(RemoteCacheFile {
            path: file_path.to_string(),
            root,
            size,
            localtime,
            remotetime,
            sha: sha.to_string(),
        });
    }

    // 排序
    entry.files.sort_by(|a, b| a.path.cmp(&b.path));

    // 原子写入
    write_remotecache_vdf_atomic(steam_path, account_id, app_id, &entry)
}

/// 从 remotecache.vdf 中移除文件条目
fn remove_remotecache_entry(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    file_path: &str,
) -> Result<(), String> {
    let mut entry = read_remotecache_vdf(steam_path, account_id, app_id)?;

    let original_len = entry.files.len();
    entry.files.retain(|f| f.path != file_path);

    if entry.files.len() == original_len {
        // 文件条目不存在，无需更新
        return Ok(());
    }

    write_remotecache_vdf_atomic(steam_path, account_id, app_id, &entry)
}

// ═══════════════════════════════════════════════════════════════════════
// 文件操作
// ═══════════════════════════════════════════════════════════════════════

/// 上传文件到云存档
///
/// 将本地文件复制到 Steam 云存档目录，并更新 remotecache.vdf。
/// Steam 客户端下次启动时会自动将文件同步到云端。
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — App ID
/// - `file_path` — 文件相对路径（相对于 root 基目录）
/// - `root` — Root ID
/// - `local_file_path` — 本地文件的完整路径（可选，如果不提供则根据 root 解析）
pub fn upload_file(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    file_path: &str,
    root: u32,
    local_file_path: Option<&str>,
) -> Result<FileOperationResult, String> {
    validate_file_path(file_path)?;

    // 确定本地文件路径：显式路径同样必须位于 root 基目录内，防止任意文件读取
    let context = RootPathContext::from_system()
        .map_err(|e| format!("构建路径上下文失败: {}", e))?;
    let base_path = resolve_root_path(root, &context, Some(app_id))
        .map_err(|e| format!("解析 Root {} 路径失败: {}", root, e))?;

    let local_path = match local_file_path {
        Some(path) => resolve_within(&base_path, Path::new(path))?,
        None => resolve_within(&base_path, Path::new(file_path))?,
    };

    if !local_path.exists() {
        return Err(format!("本地文件不存在: {}", local_path.display()));
    }

    // 计算文件信息
    let size = std::fs::metadata(&local_path)
        .map_err(|e| format!("获取文件大小失败: {}", e))?
        .len();

    let sha = compute_file_sha(&local_path)?;
    let mtime = get_file_mtime(&local_path)?;

    // 目标路径（云存档目录）
    let cloud_path = get_cloud_file_path(steam_path, account_id, app_id, file_path);

    // 确保目标目录存在
    if let Some(parent) = cloud_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("创建云存档目录失败: {}", e))?;
    }

    // 复制文件到云存档目录
    std::fs::copy(&local_path, &cloud_path)
        .map_err(|e| format!("复制文件到云存档目录失败: {}", e))?;

    // 更新 remotecache.vdf
    update_remotecache_entry(
        steam_path,
        account_id,
        app_id,
        file_path,
        root,
        size,
        mtime,
        mtime,
        &sha,
    )?;

    tracing::info!(
        "已上传文件 {} (App {}, root={}, size={}, sha={})",
        file_path, app_id, root, size, &sha[..8.min(sha.len())]
    );

    Ok(FileOperationResult {
        success: true,
        file_path: file_path.to_string(),
        operation: "upload".to_string(),
        message: format!("成功上传文件 ({} 字节)", size),
    })
}

/// 从云存档下载文件到本地
///
/// 将 Steam 云存档目录中的文件复制到本地解析路径。
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — App ID
/// - `file_path` — 文件相对路径（相对于 root 基目录）
/// - `root` — Root ID
/// - `target_path` — 目标本地路径（可选，如果不提供则根据 root 解析）
pub fn download_file(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    file_path: &str,
    root: u32,
    target_path: Option<&str>,
) -> Result<FileOperationResult, String> {
    validate_file_path(file_path)?;

    // 源文件路径（云存档目录）
    let cloud_path = get_cloud_file_path(steam_path, account_id, app_id, file_path);

    if !cloud_path.exists() {
        return Err(format!(
            "云存档文件不存在: {}（可能尚未从云端同步，请先启动 Steam 让其同步）",
            cloud_path.display()
        ));
    }

    // 确定目标路径：显式 target_path 必须限制在 root 基目录内，防止任意文件写
    let context = RootPathContext::from_system()
        .map_err(|e| format!("构建路径上下文失败: {}", e))?;
    let base_path = resolve_root_path(root, &context, Some(app_id))
        .map_err(|e| format!("解析 Root {} 路径失败: {}", root, e))?;

    let target = match target_path {
        Some(path) => resolve_within(&base_path, Path::new(path))?,
        None => resolve_within(&base_path, Path::new(file_path))?,
    };

    // 确保目标目录存在
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("创建目标目录失败: {}", e))?;
    }

    // 复制文件
    std::fs::copy(&cloud_path, &target)
        .map_err(|e| format!("下载文件失败: {}", e))?;

    // 更新 remotecache.vdf：localtime 用本地文件时间，remotetime 保留原始云端时间
    let size = std::fs::metadata(&cloud_path)
        .map_err(|e| format!("获取文件大小失败: {}", e))?
        .len();

    let local_mtime = get_file_mtime(&target)?;
    let cloud_mtime = get_file_mtime(&cloud_path).unwrap_or(local_mtime);
    let sha = compute_file_sha(&cloud_path)?;

    // 保留原始 remotetime：优先使用 VDF 中已记录的值，其次使用云端文件修改时间
    let remotetime = read_remotecache_vdf(steam_path, account_id, app_id)
        .ok()
        .and_then(|entry| {
            entry
                .files
                .iter()
                .find(|f| f.path == file_path)
                .map(|f| f.remotetime)
        })
        .filter(|&t| t > 0)
        .unwrap_or(cloud_mtime);

    update_remotecache_entry(
        steam_path,
        account_id,
        app_id,
        file_path,
        root,
        size,
        local_mtime,
        remotetime,
        &sha,
    )?;

    tracing::info!(
        "已下载文件 {} (App {}, root={})",
        file_path, app_id, root
    );

    Ok(FileOperationResult {
        success: true,
        file_path: file_path.to_string(),
        operation: "download".to_string(),
        message: format!("成功下载文件 ({} 字节)", size),
    })
}

/// 删除云存档文件
///
/// 从云存档目录移除文件，并从 remotecache.vdf 中删除条目。
/// Steam 客户端下次启动时会同步删除云端的对应文件。
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — App ID
/// - `file_path` — 文件相对路径
/// - `also_delete_local` — 是否同时删除本地解析路径的文件
pub fn delete_file(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    file_path: &str,
    also_delete_local: bool,
) -> Result<FileOperationResult, String> {
    validate_file_path(file_path)?;

    // 在删除条目之前读取 remotecache.vdf，以获取 root 信息用于本地文件删除
    // （remove_remotecache_entry 会移除条目，之后再读取将找不到该文件）
    let root_for_local_delete = if also_delete_local {
        read_remotecache_vdf(steam_path, account_id, app_id)
            .ok()
            .and_then(|entry| {
                entry
                    .files
                    .iter()
                    .find(|f| f.path == file_path)
                    .map(|f| f.root)
            })
    } else {
        None
    };

    // 云存档目录中的文件路径
    let cloud_path = get_cloud_file_path(steam_path, account_id, app_id, file_path);

    // 删除云存档目录中的文件
    if cloud_path.exists() {
        std::fs::remove_file(&cloud_path)
            .map_err(|e| format!("删除云存档文件失败: {}", e))?;
    }

    // 从 remotecache.vdf 中移除条目
    remove_remotecache_entry(steam_path, account_id, app_id, file_path)?;

    // 可选：同时删除本地文件（使用之前读取的 root 信息）
    if let Some(root) = root_for_local_delete {
        let context = RootPathContext::from_system()
            .map_err(|e| format!("构建路径上下文失败: {}", e))?;

        if let Ok(base_path) = resolve_root_path(root, &context, Some(app_id)) {
            let local_path = base_path.join(file_path);
            if local_path.exists() {
                let _ = std::fs::remove_file(&local_path);
            }
        }
    }

    tracing::info!(
        "已删除云存档文件 {} (App {}, delete_local={})",
        file_path, app_id, also_delete_local
    );

    Ok(FileOperationResult {
        success: true,
        file_path: file_path.to_string(),
        operation: "delete".to_string(),
        message: if also_delete_local {
            "已删除云端和本地文件".to_string()
        } else {
            "已删除云端文件".to_string()
        },
    })
}

/// 移出同步（Forget）
///
/// 仅从 remotecache.vdf 中移除文件条目，不删除实际文件。
/// Steam 客户端将不再跟踪该文件的同步状态。
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — App ID
/// - `file_path` — 文件相对路径
pub fn forget_file(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    file_path: &str,
) -> Result<FileOperationResult, String> {
    validate_file_path(file_path)?;

    // 仅从 remotecache.vdf 中移除条目
    remove_remotecache_entry(steam_path, account_id, app_id, file_path)?;

    tracing::info!(
        "已移出同步文件 {} (App {})",
        file_path, app_id
    );

    Ok(FileOperationResult {
        success: true,
        file_path: file_path.to_string(),
        operation: "forget".to_string(),
        message: "已移出同步（文件保留在本地，Steam 不再跟踪）".to_string(),
    })
}

// ═══════════════════════════════════════════════════════════════════════
// 冲突检测
// ═══════════════════════════════════════════════════════════════════════

/// 检测指定 App 的所有云存档文件冲突
///
/// 比较本地文件和 remotecache.vdf 中记录的云端状态，
/// 返回所有有冲突的文件列表。
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — App ID
pub fn detect_conflicts(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
) -> Result<ConflictReport, String> {
    let entry = read_remotecache_vdf(steam_path, account_id, app_id)?;

    // 构建路径解析上下文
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

    let mut conflicts = Vec::new();
    let mut synced_count = 0u32;

    for file in &entry.files {
        let base_path = resolve_root_path(file.root, &context, Some(app_id));

        let (local_exists, local_sha, local_mtime) = match &base_path {
            Ok(base) => {
                let local_path = base.join(&file.path);
                if local_path.exists() {
                    let sha = compute_file_sha(&local_path).ok();
                    let mtime = get_file_mtime(&local_path).unwrap_or(0);
                    (true, sha, mtime)
                } else {
                    (false, None, 0)
                }
            }
            Err(_) => (false, None, 0),
        };

        let conflict_type = if !local_exists && file.remotetime > 0 {
            ConflictType::RemoteOnly
        } else if local_exists && file.remotetime == 0 {
            ConflictType::LocalOnly
        } else if file.localtime > file.remotetime {
            ConflictType::LocalNewer
        } else if file.remotetime > file.localtime {
            ConflictType::RemoteNewer
        } else {
            // 时间戳相同，检查 SHA
            match &local_sha {
                Some(sha) if sha == &file.sha => ConflictType::None,
                Some(_) => ConflictType::ContentMismatch,
                None => ConflictType::None, // 无法计算本地 SHA，不标记为冲突
            }
        };

        if conflict_type == ConflictType::None {
            synced_count += 1;
        } else {
            conflicts.push(FileConflict {
                file_path: file.path.clone(),
                root: file.root,
                local_exists,
                local_sha,
                remote_sha: file.sha.clone(),
                local_mtime,
                remote_mtime: file.remotetime,
                conflict_type,
            });
        }
    }

    let total_files = entry.files.len() as u32;

    Ok(ConflictReport {
        app_id,
        total_files,
        conflicts,
        synced_count,
    })
}

/// 获取单个文件的冲突状态
pub fn check_file_conflict(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    file_path: &str,
) -> Result<FileConflict, String> {
    validate_file_path(file_path)?;

    let entry = read_remotecache_vdf(steam_path, account_id, app_id)?;

    let file = entry.files.iter().find(|f| f.path == file_path)
        .ok_or_else(|| format!("文件 {} 不在 remotecache.vdf 中", file_path))?;

    let mut context = RootPathContext::from_system()
        .map_err(|e| format!("构建路径上下文失败: {}", e))?;

    if let Ok(apps) = crate::db::get_installed_apps() {
        if let Some(app) = apps.iter().find(|a| a.app_id == app_id) {
            if let Some(install_dir) = &app.install_dir {
                if !install_dir.is_empty() {
                    context = context.with_install_dir(app_id, install_dir.clone());
                }
            }
        }
    }

    let base_path = resolve_root_path(file.root, &context, Some(app_id))
        .map_err(|e| format!("解析 Root {} 路径失败: {}", file.root, e))?;

    let local_path = base_path.join(file_path);
    let (local_exists, local_sha, local_mtime) = if local_path.exists() {
        let sha = compute_file_sha(&local_path).ok();
        let mtime = get_file_mtime(&local_path).unwrap_or(0);
        (true, sha, mtime)
    } else {
        (false, None, 0)
    };

    let conflict_type = if !local_exists && file.remotetime > 0 {
        ConflictType::RemoteOnly
    } else if local_exists && file.remotetime == 0 {
        ConflictType::LocalOnly
    } else if file.localtime > file.remotetime {
        ConflictType::LocalNewer
    } else if file.remotetime > file.localtime {
        ConflictType::RemoteNewer
    } else {
        match &local_sha {
            Some(sha) if sha == &file.sha => ConflictType::None,
            Some(_) => ConflictType::ContentMismatch,
            None => ConflictType::None,
        }
    };

    Ok(FileConflict {
        file_path: file.path.clone(),
        root: file.root,
        local_exists,
        local_sha,
        remote_sha: file.sha.clone(),
        local_mtime,
        remote_mtime: file.remotetime,
        conflict_type,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_file_path_valid() {
        assert!(validate_file_path("saves/save1.dat").is_ok());
        assert!(validate_file_path("config.cfg").is_ok());
        assert!(validate_file_path("saves/autosave/slot1.dat").is_ok());
    }

    #[test]
    fn test_validate_file_path_invalid() {
        assert!(validate_file_path("").is_err());
        assert!(validate_file_path("../evil").is_err());
        assert!(validate_file_path("saves/../../evil").is_err());
        assert!(validate_file_path("/absolute/path").is_err());
        assert!(validate_file_path("C:\\Games\\save.dat").is_err());
    }

    #[test]
    fn test_serialize_remotecache_vdf() {
        let entry = RemoteCacheEntry {
            app_id: 12345,
            files: vec![RemoteCacheFile {
                path: "saves/save1.dat".to_string(),
                root: 0,
                size: 1024,
                localtime: 1609459200,
                remotetime: 1609459200,
                sha: "abc123".to_string(),
            }],
        };

        let vdf = serialize_remotecache_vdf(&entry);
        assert!(vdf.contains("\"12345\""));
        assert!(vdf.contains("\"saves/save1.dat\""));
        assert!(vdf.contains("\"root\"        \"0\""));
        assert!(vdf.contains("\"sha\"         \"abc123\""));

        // 验证可以重新解析
        let reparsed = parse_remotecache_vdf(&vdf, 12345).unwrap();
        assert_eq!(reparsed.files.len(), 1);
        assert_eq!(reparsed.files[0].path, "saves/save1.dat");
        assert_eq!(reparsed.files[0].sha, "abc123");
    }

    #[test]
    fn test_serialize_remotecache_vdf_empty() {
        let entry = RemoteCacheEntry {
            app_id: 12345,
            files: vec![],
        };

        let vdf = serialize_remotecache_vdf(&entry);
        let reparsed = parse_remotecache_vdf(&vdf, 12345).unwrap();
        assert_eq!(reparsed.files.len(), 0);
    }
}
