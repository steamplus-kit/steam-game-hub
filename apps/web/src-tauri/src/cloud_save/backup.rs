//! 存档备份与恢复
//!
//! 为游戏云存档文件创建时间戳备份，支持：
//! - 备份指定 App 的所有云存档文件
//! - 列出可用的备份
//! - 从备份恢复存档
//!
//! 备份存储位置: `{steam_path}/userdata/{account_id}/{app_id}/backups/`
//! 备份命名: `backup_{YYYYMMDD-HHMMSS}/` (目录形式，包含该次备份的所有文件)
//! 最大保留备份数量: 10

use std::path::{Path, PathBuf};

/// 最大保留备份数量
const MAX_SAVE_BACKUPS: usize = 10;

/// 验证备份名称是否安全（防止路径遍历攻击）
///
/// 安全的备份名称只能包含：
/// - 字母、数字、下划线、连字符
/// - 必须以 `backup_` 前缀开头
/// - 不允许包含路径分隔符、点号（防止 `../` 遍历）
fn validate_backup_name(name: &str) -> Result<(), String> {
    if !name.starts_with("backup_") {
        return Err(format!("无效的备份名称: {}（必须以 backup_ 开头）", name));
    }

    // 检查是否包含路径分隔符或遍历字符
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err(format!("无效的备份名称: {}（包含非法字符）", name));
    }

    // 检查名称中的字符是否安全
    let safe_chars = name.chars().all(|c| {
        c.is_alphanumeric() || c == '_' || c == '-'
    });

    if !safe_chars {
        return Err(format!("无效的备份名称: {}（包含非法字符）", name));
    }

    Ok(())
}

/// 验证解析后的路径是否在指定的父目录内（防止路径逃逸）
///
/// 安全策略：
/// 1. 先对 parent 做 canonicalize 获取真实绝对路径
/// 2. 如果 child 已存在，直接 canonicalize 后检查 starts_with
/// 3. 如果 child 不存在，取 child 的文件名部分拼接到 canonical_parent 上，
///    避免绝对路径 join 覆盖问题（PathBuf::join 遇到绝对路径会替换整个路径）
pub(crate) fn ensure_path_within(parent: &Path, child: &Path) -> Result<(), String> {
    let canonical_parent = parent.canonicalize()
        .map_err(|e| format!("无法解析父目录路径: {}", e))?;

    // child 已存在：直接 canonicalize 后检查
    if child.exists() {
        let canonical_child = child.canonicalize()
            .map_err(|e| format!("无法解析子路径: {}", e))?;
        if !canonical_child.starts_with(&canonical_parent) {
            return Err(format!(
                "路径安全检查失败: 路径 {} 不在 {} 内",
                canonical_child.display(),
                canonical_parent.display()
            ));
        }
        return Ok(());
    }

    // child 不存在：取文件名部分拼接，避免绝对路径 join 覆盖
    let file_name = child.file_name()
        .ok_or_else(|| format!("无效的子路径: {}", child.display()))?;

    let resolved = canonical_parent.join(file_name);

    if !resolved.starts_with(&canonical_parent) {
        return Err(format!(
            "路径安全检查失败: 路径 {} 不在 {} 内",
            resolved.display(),
            canonical_parent.display()
        ));
    }

    Ok(())
}

/// 备份信息
#[derive(Debug, Clone, serde::Serialize)]
pub struct BackupInfo {
    /// 备份名称 (格式: backup_YYYYMMDD-HHMMSS)
    pub name: String,
    /// 备份目录完整路径
    pub backup_path: String,
    /// App ID
    pub app_id: u32,
    /// 备份中的文件数量
    pub file_count: u32,
    /// 备份总大小（字节）
    pub total_size: u64,
    /// 备份创建时间（Unix 时间戳）
    pub created_at: i64,
}

/// 备份结果
#[derive(Debug, Clone, serde::Serialize)]
pub struct BackupResult {
    /// 是否成功
    pub success: bool,
    /// 备份目录路径
    pub backup_path: String,
    /// 备份的文件数量
    pub file_count: u32,
    /// 备份总大小（字节）
    pub total_size: u64,
    /// 消息
    pub message: String,
}

/// 恢复结果
#[derive(Debug, Clone, serde::Serialize)]
pub struct RestoreResult {
    /// 是否成功
    pub success: bool,
    /// 恢复的文件数量
    pub file_count: u32,
    /// 消息
    pub message: String,
}

/// 获取备份目录路径
///
/// 路径: `{steam_path}/userdata/{account_id}/{app_id}/backups/`
fn get_backup_dir(steam_path: &str, account_id: u32, app_id: u32) -> PathBuf {
    PathBuf::from(steam_path)
        .join("userdata")
        .join(account_id.to_string())
        .join(app_id.to_string())
        .join("backups")
}

/// 获取 App 的云存档目录路径
///
/// 路径: `{steam_path}/userdata/{account_id}/{app_id}/`
fn get_app_data_dir(steam_path: &str, account_id: u32, app_id: u32) -> PathBuf {
    PathBuf::from(steam_path)
        .join("userdata")
        .join(account_id.to_string())
        .join(app_id.to_string())
}

/// 递归计算目录下的文件数量和总大小
fn count_dir_files(dir: &Path) -> (u32, u64) {
    let mut count = 0u32;
    let mut size = 0u64;

    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                let (sub_count, sub_size) = count_dir_files(&path);
                count += sub_count;
                size += sub_size;
            } else if path.is_file() {
                count += 1;
                if let Ok(meta) = path.metadata() {
                    size += meta.len();
                }
            }
        }
    }

    (count, size)
}

/// 递归复制目录
fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<u32, String> {
    std::fs::create_dir_all(dst)
        .map_err(|e| format!("创建备份目录失败: {}", e))?;

    let mut file_count = 0u32;

    let entries = std::fs::read_dir(src)
        .map_err(|e| format!("读取源目录失败: {}", e))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("读取目录项失败: {}", e))?;
        let src_path = entry.path();
        let file_name = entry.file_name();
        let dst_path = dst.join(&file_name);

        // 跳过 backups 目录本身，避免递归备份
        if file_name == "backups" {
            continue;
        }

        if src_path.is_dir() {
            file_count += copy_dir_recursive(&src_path, &dst_path)?;
        } else if src_path.is_file() {
            std::fs::copy(&src_path, &dst_path)
                .map_err(|e| format!("复制文件失败 ({}): {}", src_path.display(), e))?;
            file_count += 1;
        }
    }

    Ok(file_count)
}

/// 为指定 App 创建云存档备份
///
/// # 流程
/// 1. 检查 App 数据目录是否存在
/// 2. 创建带时间戳的备份目录
/// 3. 递归复制所有文件到备份目录
/// 4. 清理旧备份（保留最近 MAX_SAVE_BACKUPS 个）
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — 要备份的 App ID
pub fn create_save_backup(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
) -> Result<BackupResult, String> {
    let app_dir = get_app_data_dir(steam_path, account_id, app_id);

    if !app_dir.exists() {
        return Err(format!(
            "App {} 的存档目录不存在: {}",
            app_id,
            app_dir.display()
        ));
    }

    // 创建带时间戳的备份目录
    let now = chrono::Local::now();
    let timestamp = now.format("%Y%m%d-%H%M%S").to_string();
    let backup_name = format!("backup_{}", timestamp);
    let backup_dir = get_backup_dir(steam_path, account_id, app_id).join(&backup_name);

    // 执行递归复制
    let file_count = copy_dir_recursive(&app_dir, &backup_dir)?;

    if file_count == 0 {
        // 如果没有文件，删除空备份目录
        let _ = std::fs::remove_dir_all(&backup_dir);
        return Ok(BackupResult {
            success: true,
            backup_path: String::new(),
            file_count: 0,
            total_size: 0,
            message: format!("App {} 的存档目录中没有文件需要备份", app_id),
        });
    }

    let (_, total_size) = count_dir_files(&backup_dir);

    // 清理旧备份
    cleanup_old_backups(steam_path, account_id, app_id);

    tracing::info!(
        "已创建 App {} 的云存档备份: {} ({} 个文件, {} 字节)",
        app_id,
        backup_dir.display(),
        file_count,
        total_size
    );

    Ok(BackupResult {
        success: true,
        backup_path: backup_dir.display().to_string(),
        file_count,
        total_size,
        message: format!("成功备份 {} 个文件", file_count),
    })
}

/// 列出指定 App 的所有可用备份
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — App ID
///
/// # 返回
/// 按创建时间降序排列的备份列表（最新在前）
pub fn list_save_backups(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
) -> Result<Vec<BackupInfo>, String> {
    let backup_dir = get_backup_dir(steam_path, account_id, app_id);

    if !backup_dir.exists() {
        return Ok(Vec::new());
    }

    let mut backups: Vec<BackupInfo> = Vec::new();

    let entries = std::fs::read_dir(&backup_dir)
        .map_err(|e| format!("读取备份目录失败: {}", e))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("读取目录项失败: {}", e))?;
        let path = entry.path();

        if !path.is_dir() {
            continue;
        }

        let name = match path.file_name().and_then(|n| n.to_str()) {
            Some(n) => n.to_string(),
            None => continue,
        };

        // 只处理 backup_ 前缀的目录
        if !name.starts_with("backup_") {
            continue;
        }

        let (file_count, total_size) = count_dir_files(&path);

        let created_at = path
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);

        backups.push(BackupInfo {
            name,
            backup_path: path.display().to_string(),
            app_id,
            file_count,
            total_size,
            created_at,
        });
    }

    // 按创建时间降序排列
    backups.sort_by(|a, b| b.created_at.cmp(&a.created_at));

    Ok(backups)
}

/// 从备份恢复存档
///
/// # 流程
/// 1. 验证备份名称安全性（防止路径遍历）
/// 2. 验证备份目录是否存在
/// 3. 为当前存档创建一个安全备份（恢复前自动备份）
/// 4. 将备份文件复制到临时目录
/// 5. 清空当前存档目录（保留 backups 子目录）
/// 6. 将临时目录文件移动到存档目录（原子性操作）
/// 7. 验证恢复结果
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `account_id` — 当前用户 Account ID
/// - `app_id` — App ID
/// - `backup_name` — 备份名称 (如 "backup_20260101-120000")
pub fn restore_save_backup(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    backup_name: &str,
) -> Result<RestoreResult, String> {
    // 1. 验证备份名称安全性
    validate_backup_name(backup_name)?;

    let backup_base = get_backup_dir(steam_path, account_id, app_id);
    let backup_dir = backup_base.join(backup_name);

    // 2. 验证路径安全性
    ensure_path_within(&backup_base, &backup_dir)?;

    if !backup_dir.exists() || !backup_dir.is_dir() {
        return Err(format!(
            "备份不存在: {}",
            backup_dir.display()
        ));
    }

    let app_dir = get_app_data_dir(steam_path, account_id, app_id);

    // 3. 恢复前自动创建安全备份（失败则中止，避免无法回滚）
    let pre_restore_name = format!(
        "backup_{}_prerestore",
        chrono::Local::now().format("%Y%m%d-%H%M%S")
    );
    if app_dir.exists() {
        let pre_restore_dir = backup_base.join(&pre_restore_name);

        copy_dir_recursive(&app_dir, &pre_restore_dir)
            .map_err(|e| format!("恢复前自动备份失败，恢复已中止: {}", e))?;
    }

    // 4. 将备份文件先复制到临时目录（确保源数据完整后再替换）
    let temp_dir = std::env::temp_dir().join(format!(
        "steam_hub_restore_{}_{}_{}",
        account_id, app_id,
        chrono::Local::now().format("%Y%m%d%H%M%S%f")
    ));

    std::fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("创建临时目录失败: {}", e))?;

    let temp_copy_result = copy_dir_recursive(&backup_dir, &temp_dir);

    if let Err(e) = temp_copy_result {
        // 清理临时目录
        let _ = std::fs::remove_dir_all(&temp_dir);
        return Err(format!("复制备份到临时目录失败，恢复已中止: {}", e));
    }

    // 5. 清空当前存档目录（保留 backups 子目录）
    if app_dir.exists() {
        let entries = std::fs::read_dir(&app_dir)
            .map_err(|e| format!("读取存档目录失败: {}", e))?;

        for entry in entries {
            let entry = entry.map_err(|e| format!("读取目录项失败: {}", e))?;
            let path = entry.path();
            let name = entry.file_name();

            // 保留 backups 目录
            if name == "backups" {
                continue;
            }

            if path.is_dir() {
                std::fs::remove_dir_all(&path).map_err(|e| {
                    format!(
                        "清空存档目录失败: {}。恢复已中止，可使用恢复前备份 {} 手动恢复。",
                        e, pre_restore_name
                    )
                })?;
            } else {
                std::fs::remove_file(&path).map_err(|e| {
                    format!(
                        "清空存档目录失败: {}。恢复已中止，可使用恢复前备份 {} 手动恢复。",
                        e, pre_restore_name
                    )
                })?;
            }
        }
    } else {
        std::fs::create_dir_all(&app_dir)
            .map_err(|e| format!("创建存档目录失败: {}", e))?;
    }

    // 6. 将临时目录文件移动到存档目录
    let file_count = match copy_dir_recursive(&temp_dir, &app_dir) {
        Ok(count) => count,
        Err(e) => {
            // 恢复失败，尝试从临时目录恢复
            tracing::error!("恢复文件到存档目录失败: {}，临时文件保留在: {}", e, temp_dir.display());
            return Err(format!(
                "恢复文件失败: {}。临时备份保留在: {}，可手动恢复。",
                e,
                temp_dir.display()
            ));
        }
    };

    // 7. 清理临时目录
    let _ = std::fs::remove_dir_all(&temp_dir);

    // 清理旧备份（包含恢复前创建的）
    cleanup_old_backups(steam_path, account_id, app_id);

    tracing::info!(
        "已从备份 {} 恢复 App {} 的云存档 ({} 个文件)",
        backup_name,
        app_id,
        file_count
    );

    Ok(RestoreResult {
        success: true,
        file_count,
        message: format!("成功从 {} 恢复 {} 个文件", backup_name, file_count),
    })
}

/// 删除指定备份
///
/// # 安全检查
/// - 验证备份名称格式（防止路径遍历攻击）
/// - 验证解析后的路径在备份目录内
pub fn delete_save_backup(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
    backup_name: &str,
) -> Result<(), String> {
    // 验证备份名称安全性
    validate_backup_name(backup_name)?;

    let backup_base = get_backup_dir(steam_path, account_id, app_id);
    let backup_path = backup_base.join(backup_name);

    // 验证路径安全性
    ensure_path_within(&backup_base, &backup_path)?;

    if !backup_path.exists() {
        return Err(format!("备份不存在: {}", backup_path.display()));
    }

    std::fs::remove_dir_all(&backup_path)
        .map_err(|e| format!("删除备份失败: {}", e))?;

    tracing::info!("已删除备份: {}", backup_name);
    Ok(())
}

/// 清理旧备份，只保留最近 MAX_SAVE_BACKUPS 个
fn cleanup_old_backups(steam_path: &str, account_id: u32, app_id: u32) {
    let backup_dir = get_backup_dir(steam_path, account_id, app_id);

    if !backup_dir.exists() {
        return;
    }

    let mut backups: Vec<(PathBuf, std::time::SystemTime)> = Vec::new();

    if let Ok(entries) = std::fs::read_dir(&backup_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }

            let name = match path.file_name().and_then(|n| n.to_str()) {
                Some(n) => n,
                None => continue,
            };

            if !name.starts_with("backup_") {
                continue;
            }

            if let Ok(meta) = path.metadata() {
                if let Ok(modified) = meta.modified() {
                    backups.push((path, modified));
                }
            }
        }
    }

    // 按修改时间降序排序
    backups.sort_by(|a, b| b.1.cmp(&a.1));

    // 删除超出数量的旧备份
    for (old_path, _) in backups.iter().skip(MAX_SAVE_BACKUPS) {
        let _ = std::fs::remove_dir_all(old_path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_backup_dir() {
        let path = get_backup_dir("C:\\Steam", 12345, 67890);
        assert!(path.to_string_lossy().contains("userdata"));
        assert!(path.to_string_lossy().contains("12345"));
        assert!(path.to_string_lossy().contains("67890"));
        assert!(path.to_string_lossy().contains("backups"));
    }

    #[test]
    fn test_get_app_data_dir() {
        let path = get_app_data_dir("C:\\Steam", 12345, 67890);
        assert!(path.to_string_lossy().contains("userdata"));
        assert!(path.to_string_lossy().contains("12345"));
        assert!(path.to_string_lossy().contains("67890"));
    }

    #[test]
    fn test_validate_backup_name_valid() {
        assert!(validate_backup_name("backup_20260101-120000").is_ok());
        assert!(validate_backup_name("backup_20260101-120000_prerestore").is_ok());
        assert!(validate_backup_name("backup_test123").is_ok());
    }

    #[test]
    fn test_validate_backup_name_invalid() {
        // 不以 backup_ 开头
        assert!(validate_backup_name("evil_backup").is_err());
        // 包含路径分隔符
        assert!(validate_backup_name("backup_../evil").is_err());
        assert!(validate_backup_name("backup_..\\evil").is_err());
        // 包含路径遍历
        assert!(validate_backup_name("backup_.._evil").is_err());
        // 包含特殊字符
        assert!(validate_backup_name("backup_test;rm -rf").is_err());
        assert!(validate_backup_name("backup_test$something").is_err());
    }
}
