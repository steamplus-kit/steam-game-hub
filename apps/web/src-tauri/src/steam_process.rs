use std::path::PathBuf;
use std::sync::OnceLock;

use sysinfo::{ProcessRefreshKind, RefreshKind, System};

use crate::steam_status::SteamStatus;


/// 获取当前平台下 Steam 主进程名列表。
///
/// Windows 上主进程为 `steam.exe`，macOS 为 `Steam`，Linux 上通常为 `steam`。
fn steam_process_names() -> &'static [&'static str] {
    static NAMES: OnceLock<&[&str]> = OnceLock::new();
    NAMES.get_or_init(|| {
        if cfg!(target_os = "windows") {
            &["steam.exe"]
        } else if cfg!(target_os = "macos") {
            &["Steam", "steam"]
        } else {
            &["steam", "steam.exe"]
        }
    })
}

/// 检测 Steam 客户端是否正在运行。
///
/// 通过扫描系统进程名实现，仅作 best-effort 判断：
/// 检测到进程不代表 Steam 已完全就绪或已登录。
pub fn is_steam_running() -> bool {
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(ProcessRefreshKind::everything()),
    );
    is_steam_running_with(&sys)
}

/// 使用已有 System 实例检测 Steam 是否运行（避免重复初始化）
fn is_steam_running_with(sys: &System) -> bool {
    sys.processes().values().any(|process| {
        let name = process.name();
        steam_process_names()
            .iter()
            .any(|target| name.eq_ignore_ascii_case(target))
    })
}

/// 获取 Steam 进程 PID
pub fn get_steam_pid() -> Option<u32> {
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(ProcessRefreshKind::everything()),
    );
    get_steam_pid_with(&sys)
}

/// 使用已有 System 实例获取 Steam PID（避免重复初始化）
fn get_steam_pid_with(sys: &System) -> Option<u32> {
    sys.processes()
        .values()
        .find(|process| {
            let name = process.name();
            steam_process_names()
                .iter()
                .any(|target| name.eq_ignore_ascii_case(target))
        })
        .map(|process| process.pid().as_u32())
}

/// 获取 Steam 安装路径（跨平台）
///
/// - Windows: 从注册表 `HKCU\Software\Valve\Steam\SteamPath` 读取
/// - macOS: 检查 `~/Library/Application Support/Steam/`
/// - Linux: 检查 `~/.local/share/Steam/`、`~/.steam/steam/`、`~/.steam/root/`
#[cfg(target_os = "windows")]
pub fn get_steam_path_from_registry() -> Option<String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let steam_key = hkcu.open_subkey("Software\\Valve\\Steam").ok()?;
    let path: String = steam_key.get_value("SteamPath").ok()?;
    // 将正斜杠转换为反斜杠
    Some(path.replace('/', "\\"))
}

#[cfg(not(target_os = "windows"))]
pub fn get_steam_path_from_registry() -> Option<String> {
    // macOS 和 Linux 上的 Steam 安装路径候选列表
    let candidates: Vec<PathBuf> = if cfg!(target_os = "macos") {
        vec![
            dirs::home_dir()?.join("Library/Application Support/Steam"),
            dirs::home_dir()?.join("Library/Application Support/Steam (beta)"),
        ]
    } else {
        // Linux
        vec![
            dirs::home_dir()?.join(".local/share/Steam"),
            dirs::home_dir()?.join(".steam/steam"),
            dirs::home_dir()?.join(".steam/root"),
        ]
    };

    // 返回第一个存在的路径
    for candidate in &candidates {
        if candidate.exists() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }

    None
}

/// 解析 VDF 文件中的简单键值对
///
/// 支持 loginusers.vdf 和 libraryfolders.vdf 的基本格式
#[allow(dead_code)]
pub fn parse_vdf_simple(content: &str) -> std::collections::HashMap<String, String> {
    let mut result = std::collections::HashMap::new();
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
                        result.insert(current_key.clone(), buffer.clone());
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

    result
}

/// 从 loginusers.vdf 解析当前登录用户 SteamID
///
/// 查找 MostRecent=1 的用户
pub fn get_active_user(steam_path: &str) -> Option<String> {
    let vdf_path = PathBuf::from(steam_path).join("config").join("loginusers.vdf");
    let content = std::fs::read_to_string(&vdf_path).ok()?;

    // 查找 MostRecent "1" 的用户
    let lines: Vec<&str> = content.lines().collect();
    for i in 0..lines.len() {
        let line = lines[i].trim();
        if line.contains("MostRecent") && line.contains("\"1\"") {
            // 向上查找用户块的开始（包含 SteamID 的行）
            for j in (0..i).rev() {
                let prev_line = lines[j].trim();
                if prev_line.starts_with('"') && prev_line.ends_with('{') {
                    // 提取 SteamID
                    let steam_id = prev_line.trim_start_matches('"').trim_end_matches("{").trim();
                    let steam_id = steam_id.trim_end_matches('"');
                    if !steam_id.is_empty() {
                        return Some(steam_id.to_string());
                    }
                }
            }
        }
    }

    None
}

/// Steam ActiveProcess 注册表信息
#[derive(Debug, Clone)]
#[allow(dead_code)]
struct ActiveProcessInfo {
    /// 当前登录用户的 AccountID（32 位）
    pub active_user: u32,
    /// Steam 进程 ID
    pub pid: u32,
    /// steamclient.dll 文件路径
    pub steam_client_dll: String,
    /// steamclient64.dll 文件路径
    pub steam_client_dll64: String,
}

/// 将 32 位 AccountID 转换为 SteamID64
///
/// SteamID64 = 0x0110000100000000 | account_id
fn account_id_to_steam_id64(account_id: u32) -> String {
    const STEAM64_BASE: u64 = 0x0110_0001_0000_0000;
    (STEAM64_BASE + account_id as u64).to_string()
}

/// 从 Windows 注册表读取 HKEY_CURRENT_USER\Software\Valve\Steam\ActiveProcess
#[cfg(target_os = "windows")]
fn get_active_process_info() -> Option<ActiveProcessInfo> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu.open_subkey("Software\\Valve\\Steam\\ActiveProcess").ok()?;

    let active_user: u32 = key.get_value("ActiveUser").unwrap_or(0);
    let pid: u32 = key.get_value("pid").unwrap_or(0);
    let steam_client_dll: String = key.get_value("SteamClientDll").unwrap_or_default();
    let steam_client_dll64: String = key.get_value("SteamClientDll64").unwrap_or_default();

    Some(ActiveProcessInfo {
        active_user,
        pid,
        steam_client_dll,
        steam_client_dll64,
    })
}

#[cfg(not(target_os = "windows"))]
fn get_active_process_info() -> Option<ActiveProcessInfo> {
    None
}

/// 将 SteamID64 转换为 32 位 AccountID
///
/// AccountID = SteamID64 & 0xFFFFFFFF
/// SteamID64 的基础值是 0x0110000100000000
fn steam_id64_to_account_id(steam_id64: &str) -> Option<u32> {
    let id: u64 = steam_id64.parse().ok()?;
    let account_id = (id & 0xFFFFFFFF) as u32;
    if account_id > 0 {
        Some(account_id)
    } else {
        None
    }
}

/// 获取当前活跃用户的 Account ID（32 位）
///
/// - Windows: 从注册表 ActiveProcess 读取
/// - macOS/Linux: 从 loginusers.vdf 解析 MostRecent 用户，转换为 AccountID
#[cfg(target_os = "windows")]
pub fn get_active_account_id() -> Option<u32> {
    get_active_process_info().map(|info| info.active_user)
}

#[cfg(not(target_os = "windows"))]
pub fn get_active_account_id() -> Option<u32> {
    let steam_path = get_steam_path_from_registry()?;
    let steam_id64 = get_active_user(&steam_path)?;
    steam_id64_to_account_id(&steam_id64)
}

/// 从 Windows 注册表读取 HKEY_CURRENT_USER\Software\Valve\Steam\Apps\{appId} 下所有运行中的应用
#[cfg(target_os = "windows")]
pub fn get_running_apps_from_registry() -> Vec<crate::steam_status::RunningApp> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(apps_key) = hkcu.open_subkey_with_flags("Software\\Valve\\Steam\\Apps", KEY_READ) else {
        return Vec::new();
    };

    let mut running_apps = Vec::new();
    let keys: Vec<Option<String>> = apps_key.enum_keys().map(|k| k.ok()).collect();

    for key_name in keys.into_iter().flatten() {
        let Ok(subkey) = apps_key.open_subkey_with_flags(&key_name, KEY_READ) else {
            continue;
        };

        let running: u32 = subkey.get_value("Running").unwrap_or(0);
        if running != 1 {
            continue;
        }

        let app_id = key_name.parse::<u32>().unwrap_or(0);
        if app_id == 0 {
            continue;
        }

        let name: String = subkey.get_value("Name").unwrap_or_default();
        running_apps.push(crate::steam_status::RunningApp {
            app_id,
            name,
            pid: None,
        });
    }

    running_apps
}

#[cfg(not(target_os = "windows"))]
pub fn get_running_apps_from_registry() -> Vec<crate::steam_status::RunningApp> {
    Vec::new()
}

/// 注册表中 Steam App 状态信息
#[derive(Debug, Clone)]
pub struct SteamAppRegInfo {
    /// Steam App ID
    pub app_id: u32,
    /// 应用名称
    pub name: String,
    /// 是否已安装
    pub installed: bool,
    /// 是否正在运行
    pub running: bool,
    /// 是否正在更新
    pub updating: bool,
}

/// 从 Windows 注册表读取所有 Steam Apps 状态
///
/// 注册表路径: HKEY_CURRENT_USER\Software\Valve\Steam\Apps\{appId}
/// 字段: Installed, Running, Updating, Name
#[cfg(target_os = "windows")]
pub fn get_all_apps_from_registry() -> Vec<SteamAppRegInfo> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(apps_key) = hkcu.open_subkey_with_flags("Software\\Valve\\Steam\\Apps", KEY_READ) else {
        return Vec::new();
    };

    let mut apps = Vec::new();
    let keys: Vec<Option<String>> = apps_key.enum_keys().map(|k| k.ok()).collect();

    for key_name in keys.into_iter().flatten() {
        let app_id = key_name.parse::<u32>().unwrap_or(0);
        if app_id == 0 {
            continue;
        }

        let Ok(subkey) = apps_key.open_subkey_with_flags(&key_name, KEY_READ) else {
            // 即使没有子键，也可能表示已安装（Steam 不会为所有应用创建注册表项）
            continue;
        };

        let installed: u32 = subkey.get_value("Installed").unwrap_or(0);
        let running: u32 = subkey.get_value("Running").unwrap_or(0);
        let updating: u32 = subkey.get_value("Updating").unwrap_or(0);
        let name: String = subkey.get_value("Name").unwrap_or_default();

        apps.push(SteamAppRegInfo {
            app_id,
            name,
            installed: installed == 1,
            running: running == 1,
            updating: updating == 1,
        });
    }

    apps
}

#[cfg(not(target_os = "windows"))]
pub fn get_all_apps_from_registry() -> Vec<SteamAppRegInfo> {
    Vec::new()
}


/// 库文件夹详细信息
#[derive(Debug, Clone)]
pub struct LibraryFolderInfo {
    /// 路径
    pub path: String,
    /// 标签（如 "SSD" 或 "HDD"）
    pub label: Option<String>,
    /// 总大小（字节）
    pub total_size: Option<u64>,
    /// 已安装应用数量
    pub app_count: u32,
}

/// 从 libraryfolders.vdf 解析库文件夹列表（增强版）
///
/// Steam 官方路径: {SteamPath}\config\libraryfolders.vdf
/// 同时兼容旧路径: {SteamPath}\steamapps\libraryfolders.vdf
pub fn get_library_folders(steam_path: &str) -> Vec<String> {
    get_library_folders_info(steam_path).into_iter().map(|f| f.path).collect()
}

/// 从 libraryfolders.vdf 解析库文件夹详细信息
pub fn get_library_folders_info(steam_path: &str) -> Vec<LibraryFolderInfo> {
    // Steam 官方路径: config/libraryfolders.vdf
    let vdf_path_config = PathBuf::from(steam_path)
        .join("config")
        .join("libraryfolders.vdf");
    
    // 兼容旧路径: steamapps/libraryfolders.vdf
    let vdf_path_steamapps = PathBuf::from(steam_path)
        .join("steamapps")
        .join("libraryfolders.vdf");
    
    let content = match std::fs::read_to_string(&vdf_path_config)
        .or_else(|_| std::fs::read_to_string(&vdf_path_steamapps))
    {
        Ok(c) => c,
        Err(_) => return vec![LibraryFolderInfo {
            path: steam_path.to_string(),
            label: None,
            total_size: None,
            app_count: 0,
        }],
    };

    let folders = parse_libraryfolders_vdf(&content);
    
    // 如果解析结果为空，返回默认路径
    if folders.is_empty() {
        vec![LibraryFolderInfo {
            path: steam_path.to_string(),
            label: None,
            total_size: None,
            app_count: 0,
        }]
    } else {
        folders
    }
}

/// 解析 libraryfolders.vdf 内容
///
/// VDF 格式示例：
/// ```text
/// "libraryfolders"
/// {
///     "0"
///     {
///         "path"    "C:\\Program Files (x86)\\Steam"
///         "label"    ""
///         "totalsize"    "0"
///         "apps"
///         {
///             "228380"    "48576389"
///             "105600"    "12345678"
///         }
///     }
///     "1"
///     {
///         "path"    "D:\\SteamLibrary"
///         "label"    "SSD"
///         "totalsize"    "500000000000"
///     }
/// }
/// ```
fn parse_libraryfolders_vdf(content: &str) -> Vec<LibraryFolderInfo> {
    let mut folders = Vec::new();
    let mut current_folder: Option<LibraryFolderInfo> = None;
    let mut current_key = String::new();
    let mut in_quotes = false;
    let mut is_key = true;
    let mut buffer = String::new();
    let mut depth = 0;
    let mut in_apps_block = false;
    let mut app_count = 0u32;

    for ch in content.chars() {
        match ch {
            '"' => {
                if in_quotes {
                    if is_key {
                        current_key = buffer.clone();
                        is_key = false;
                    } else {
                        // 解析值
                        if depth == 2 && current_folder.is_some() {
                            // 在库文件夹块内
                            match current_key.as_str() {
                                "path" => {
                                    let path = buffer.replace("\\\\", "\\");
                                    if !path.is_empty() && std::path::Path::new(&path).exists() {
                                        current_folder.as_mut().unwrap().path = path;
                                    }
                                }
                                "label" => {
                                    let label = buffer.trim();
                                    if !label.is_empty() {
                                        current_folder.as_mut().unwrap().label = Some(label.to_string());
                                    }
                                }
                                "totalsize" => {
                                    current_folder.as_mut().unwrap().total_size = 
                                        buffer.parse().ok();
                                }
                                _ => {}
                            }
                        } else if depth == 3 && in_apps_block {
                            // 在 apps 块内，计数应用
                            app_count += 1;
                        }
                        is_key = true;
                    }
                    buffer.clear();
                }
                in_quotes = !in_quotes;
            }
            '{' => {
                if in_quotes {
                    buffer.push(ch);
                } else {
                    depth += 1;
                    is_key = true;
                    
                    // 检查是否进入 apps 块
                    if depth == 3 && current_key.trim() == "apps" {
                        in_apps_block = true;
                        app_count = 0;
                    }
                    
                    // 深度 1 时开始新库文件夹块
                    if depth == 1 {
                        // 不需要处理，只是根块
                    } else if depth == 2 {
                        // 新库文件夹块开始
                        if current_folder.is_some() {
                            // 保存上一个文件夹
                            let mut folder = current_folder.take().unwrap();
                            folder.app_count = app_count;
                            if !folder.path.is_empty() {
                                folders.push(folder);
                            }
                        }
                        current_folder = Some(LibraryFolderInfo {
                            path: String::new(),
                            label: None,
                            total_size: None,
                            app_count: 0,
                        });
                    }
                }
            }
            '}' => {
                if in_quotes {
                    buffer.push(ch);
                } else {
                    depth -= 1;
                    is_key = true;
                    
                    // 退出 apps 块
                    if depth == 2 && in_apps_block {
                        in_apps_block = false;
                        if current_folder.is_some() {
                            current_folder.as_mut().unwrap().app_count = app_count;
                        }
                    }
                    
                    // 退出库文件夹块
                    if depth == 1 && current_folder.is_some() {
                        let folder = current_folder.take().unwrap();
                        if !folder.path.is_empty() {
                            folders.push(folder);
                        }
                    }
                }
            }
            _ if in_quotes => {
                buffer.push(ch);
            }
            _ => {}
        }
    }

    // 处理最后一个文件夹（如果文件格式不完整）
    if let Some(folder) = current_folder {
        if !folder.path.is_empty() {
            folders.push(folder);
        }
    }

    folders
}

/// 获取完整的 Steam 状态（轻量级，不扫描本地应用）
pub fn get_steam_status() -> SteamStatus {
    // 共享 System 实例以避免重复初始化进程列表
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(ProcessRefreshKind::everything()),
    );

    let is_running = is_steam_running_with(&sys);
    let pid = if is_running { get_steam_pid_with(&sys) } else { None };
    let steam_path = get_steam_path_from_registry();

    let steam_exe_path = steam_path.as_ref().map(|p| {
        PathBuf::from(p)
            .join("steam.exe")
            .to_string_lossy()
            .to_string()
    });

    let active_process = get_active_process_info();

    let active_user = active_process
        .as_ref()
        .filter(|info| info.active_user > 0)
        .map(|info| account_id_to_steam_id64(info.active_user))
        .or_else(|| steam_path.as_ref().and_then(|p| get_active_user(p)));

    let library_folders = steam_path
        .as_ref()
        .map(|p| get_library_folders(p))
        .unwrap_or_default();

    let running_apps = if is_running {
        get_running_apps_from_registry()
    } else {
        Vec::new()
    };

    let running_app_id = running_apps.first().map(|app| app.app_id);

    let steam_client_dll_path = active_process
        .as_ref()
        .map(|info| info.steam_client_dll.clone())
        .filter(|s| !s.is_empty());

    let steam_client_dll64_path = active_process
        .as_ref()
        .map(|info| info.steam_client_dll64.clone())
        .filter(|s| !s.is_empty());

    SteamStatus {
        is_running,
        pid,
        steam_path,
        steam_exe_path,
        active_user,
        running_app_id,
        running_apps,
        library_folders,
        steam_client_dll_path,
        steam_client_dll64_path,
        installed_count: 0,
        total_apps: 0,
        total_size_on_disk: 0,
        last_checked: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
    }
}

/// 获取完整的 Steam 状态汇总（包含本地应用统计）
///
/// 此函数会扫描所有 Steam 库文件夹，获取已安装应用数量和总大小。
/// 由于涉及文件系统扫描，调用开销较大，建议在需要完整统计时使用。
pub fn get_steam_status_with_summary() -> SteamStatus {
    let mut status = get_steam_status();

    // 如果 Steam 路径存在，扫描本地应用获取统计信息
    if let Some(steam_path) = &status.steam_path {
        if let Ok(summary) = crate::steam_local::scan_all_libraries_with_summary(steam_path) {
            status.installed_count = summary.installed_count;
            status.total_apps = summary.total_apps;
            status.total_size_on_disk = summary.total_size_on_disk;
        }
    }

    status
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_steam_running_does_not_panic() {
        // 仅验证函数不 panic 并返回布尔值，不依赖实际 Steam 是否运行。
        let _ = is_steam_running();
    }

    #[test]
    fn test_get_steam_pid_does_not_panic() {
        let _ = get_steam_pid();
    }

    #[test]
    fn test_get_steam_status_does_not_panic() {
        let status = get_steam_status();
        // 验证基本结构
        assert!(status.last_checked > 0);
    }

    #[test]
    fn test_parse_vdf_simple() {
        let vdf_content = r#""users"
{
    "76561198000000000"
    {
        "AccountName"    "username"
        "PersonaName"    "Display Name"
        "MostRecent"    "1"
    }
}"#;
        let result = parse_vdf_simple(vdf_content);
        assert_eq!(result.get("AccountName"), Some(&"username".to_string()));
        assert_eq!(result.get("MostRecent"), Some(&"1".to_string()));
    }
}
