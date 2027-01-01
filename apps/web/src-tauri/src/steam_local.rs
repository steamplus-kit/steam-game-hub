use std::path::Path;

use crate::steam_status::LocalGame;

/// 解析单个 ACF 文件内容（增强版）
///
/// ACF 文件格式（Valve KeyValues）：
/// ```text
/// "AppState"
/// {
///     "appid"    "220"
///     "Universe"    "1"
///     "name"    "Half-Life 2"
///     "installdir"    "Half-Life 2"
///     "StateFlags"    "4"
///     "LastUpdated"    "1234567890"
///     "LastPlayed"    "1234567890"
///     "SizeOnDisk"    "1234567890"
/// }
/// ```
pub fn parse_acf_content(content: &str, library_path: &str) -> Option<LocalGame> {
    let mut app_id: Option<u32> = None;
    let mut name = String::new();
    let mut install_dir = String::new();
    let mut size_on_disk: u64 = 0;
    let mut last_updated: u64 = 0;
    let mut last_played: u64 = 0;
    let mut state_flags: u32 = 0;

    let mut current_key = String::new();
    let mut in_quotes = false;
    let mut is_key = true;
    let mut buffer = String::new();

    for ch in content.chars() {
        match ch {
            '"' => {
                if in_quotes {
                    if is_key {
                        current_key = buffer.clone();
                        is_key = false;
                    } else {
                        // 解析值（忽略大小写）
                        let key_lower = current_key.to_lowercase();
                        match key_lower.as_str() {
                            "appid" => {
                                app_id = buffer.parse().ok();
                            }
                            "name" => {
                                name = buffer.clone();
                            }
                            "installdir" => {
                                install_dir = buffer.clone();
                            }
                            "sizeondisk" => {
                                size_on_disk = buffer.parse().unwrap_or(0);
                            }
                            "lastupdated" => {
                                last_updated = buffer.parse().unwrap_or(0);
                            }
                            "lastplayed" => {
                                last_played = buffer.parse().unwrap_or(0);
                            }
                            "stateflags" => {
                                state_flags = buffer.parse().unwrap_or(0);
                            }
                            _ => {}
                        }
                        is_key = true;
                    }
                    buffer.clear();
                }
                in_quotes = !in_quotes;
            }
            '{' | '}' => {
                if in_quotes {
                    buffer.push(ch);
                } else {
                    is_key = true;
                }
            }
            _ if in_quotes => {
                buffer.push(ch);
            }
            _ => {}
        }
    }

    let app_id = app_id?;
    let is_installed = (state_flags & 4) != 0; // bit 4 = 已安装

    let install_path = Path::new(library_path)
        .join("steamapps")
        .join("common")
        .join(&install_dir)
        .to_string_lossy()
        .to_string();

    Some(LocalGame {
        app_id,
        name,
        install_dir,
        install_path,
        library_path: library_path.to_string(),
        size_on_disk,
        last_updated,
        last_played,
        state_flags,
        is_installed,
        scanned_at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
    })
}

/// 扫描单个 Steam 库文件夹下的所有 ACF 文件
pub fn scan_steam_library(library_path: &str) -> Result<Vec<LocalGame>, String> {
    let steamapps_dir = Path::new(library_path).join("steamapps");

    if !steamapps_dir.exists() {
        return Err(format!("steamapps 目录不存在: {}", steamapps_dir.display()));
    }

    let mut games = Vec::new();

    let entries = std::fs::read_dir(&steamapps_dir)
        .map_err(|e| format!("读取目录失败: {}", e))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("读取目录项失败: {}", e))?;
        let path = entry.path();

        // 只处理 appmanifest_*.acf 文件
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");

        if !file_name.starts_with("appmanifest_") || !file_name.ends_with(".acf") {
            continue;
        }

        match std::fs::read_to_string(&path) {
            Ok(content) => {
                if let Some(game) = parse_acf_content(&content, library_path) {
                    games.push(game);
                }
            }
            Err(e) => {
                // 文件读取失败（可能被锁定），跳过
                eprintln!("跳过 ACF 文件 {}: {}", path.display(), e);
            }
        }
    }

    Ok(games)
}

/// 扫描所有 Steam 库文件夹（包含磁盘扫描备用方案）
pub fn scan_all_libraries(steam_path: &str) -> Result<Vec<LocalGame>, String> {
    // 从 libraryfolders.vdf 获取库文件夹列表
    let library_folders = crate::steam_process::get_library_folders(steam_path);
    let mut all_games = Vec::new();

    for folder in library_folders {
        match scan_steam_library(&folder) {
            Ok(games) => all_games.extend(games),
            Err(e) => {
                eprintln!("扫描库文件夹 {} 失败: {}", folder, e);
            }
        }
    }

    // 如果没有找到游戏，尝试磁盘扫描备用方案
    if all_games.is_empty() {
        let disk_folders = scan_disks_for_steam_libraries();
        for folder in disk_folders {
            if let Ok(games) = scan_steam_library(&folder) {
                if !games.is_empty() {
                    eprintln!("磁盘扫描发现 Steam 库: {}", folder);
                    all_games.extend(games);
                }
            }
        }
    }

    Ok(all_games)
}

/// 扫描所有 Steam 库文件夹并返回汇总信息
pub fn scan_all_libraries_with_summary(
    steam_path: &str,
) -> Result<crate::steam_status::LocalAppsSummary, String> {
    let games = scan_all_libraries(steam_path)?;

    // 合并注册表状态信息
    let reg_apps = crate::steam_process::get_all_apps_from_registry();
    let reg_map: std::collections::HashMap<u32, _> = reg_apps
        .into_iter()
        .map(|app| (app.app_id, app))
        .collect();

    // 更新游戏的安装状态（注册表信息更准确）
    let games: Vec<LocalGame> = games
        .into_iter()
        .map(|mut game| {
            if let Some(reg_info) = reg_map.get(&game.app_id) {
                // 注册表中的 Installed 状态更准确
                if reg_info.installed && !game.is_installed {
                    game.is_installed = true;
                }
                // 如果注册表有名称但 ACF 没有，使用注册表名称
                if game.name.is_empty() && !reg_info.name.is_empty() {
                    game.name = reg_info.name.clone();
                }
            }
            game
        })
        .collect();

    let installed_count = games.iter().filter(|g| g.is_installed).count() as u32;
    let total_apps = games.len() as u32;
    let total_size_on_disk = games.iter().map(|g| g.size_on_disk).sum();
    let scanned_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    Ok(crate::steam_status::LocalAppsSummary {
        games,
        installed_count,
        total_apps,
        total_size_on_disk,
        scanned_at,
    })
}

/// 扫描所有磁盘驱动器寻找 SteamLibrary 文件夹
///
/// 检查每个驱动器的根目录下是否存在 SteamLibrary 或 Steam 文件夹
#[cfg(target_os = "windows")]
fn scan_disks_for_steam_libraries() -> Vec<String> {
    let mut libraries = Vec::new();

    // Windows 驱动器字母 A-Z
    for letter in 'A'..='Z' {
        let drive_path = format!("{}:\\", letter);
        let drive = Path::new(&drive_path);

        if !drive.exists() {
            continue;
        }

        // 检查常见 Steam 库文件夹名称
        let possible_paths = [
            "SteamLibrary",
            "Steam",
            "Steam Games",
            "Games\\SteamLibrary",
            "Games\\Steam",
            "Program Files (x86)\\Steam",
            "Program Files\\Steam",
        ];

        for sub_path in possible_paths {
            let full_path = drive.join(sub_path);
            if full_path.exists() {
                let steamapps = full_path.join("steamapps");
                if steamapps.exists() {
                    libraries.push(full_path.to_string_lossy().to_string());
                }
            }
        }
    }

    libraries
}

#[cfg(not(target_os = "windows"))]
fn scan_disks_for_steam_libraries() -> Vec<String> {
    // Linux/Mac: 检查常见路径
    let possible_paths = [
        "/home", // 需要进一步扫描用户目录
        "/mnt",
        "/media",
        "/opt/SteamLibrary",
        "/opt/Steam",
    ];

    let mut libraries = Vec::new();

    for base_path in possible_paths {
        let path = Path::new(base_path);
        if !path.exists() {
            continue;
        }

        // 简化处理：只检查直接子目录
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                let sub_path = entry.path();
                let steamapps = sub_path.join("steamapps");
                if steamapps.exists() {
                    libraries.push(sub_path.to_string_lossy().to_string());
                }
            }
        }
    }

    libraries
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_acf_content() {
        let acf_content = r#""AppState"
{
    "appid"    "220"
    "Universe"    "1"
    "name"    "Half-Life 2"
    "installdir"    "Half-Life 2"
    "StateFlags"    "4"
    "LastUpdated"    "1234567890"
    "LastPlayed"    "1234567890"
    "SizeOnDisk"    "1234567890"
}"#;

        let result = parse_acf_content(acf_content, "C:\\Steam");
        assert!(result.is_some());

        let game = result.unwrap();
        assert_eq!(game.app_id, 220);
        assert_eq!(game.name, "Half-Life 2");
        assert_eq!(game.install_dir, "Half-Life 2");
        assert_eq!(game.size_on_disk, 1234567890);
        assert_eq!(game.last_played, 1234567890);
        assert!(game.is_installed);
    }

    #[test]
    fn test_parse_acf_content_case_insensitive() {
        // 测试大小写不敏感
        let acf_content = r#""AppState"
{
    "AppID"    "220"
    "NAME"    "Half-Life 2"
    "InstallDir"    "Half-Life 2"
    "SIZEONDISK"    "1234567890"
}"#;

        let result = parse_acf_content(acf_content, "C:\\Steam");
        assert!(result.is_some());

        let game = result.unwrap();
        assert_eq!(game.app_id, 220);
        assert_eq!(game.name, "Half-Life 2");
        assert_eq!(game.size_on_disk, 1234567890);
    }

    #[test]
    fn test_parse_acf_content_missing_fields() {
        let acf_content = r#""AppState"
{
    "appid"    "220"
}"#;

        let result = parse_acf_content(acf_content, "C:\\Steam");
        assert!(result.is_some());

        let game = result.unwrap();
        assert_eq!(game.app_id, 220);
        assert_eq!(game.name, "");
        assert!(!game.is_installed); // StateFlags 默认为 0
    }

    #[test]
    fn test_parse_acf_content_no_appid() {
        let acf_content = r#""AppState"
{
    "name"    "Test Game"
}"#;

        let result = parse_acf_content(acf_content, "C:\\Steam");
        assert!(result.is_none()); // 没有 appid 应该返回 None
    }
}