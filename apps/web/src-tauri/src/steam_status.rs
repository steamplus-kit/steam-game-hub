use serde::{Deserialize, Serialize};

/// 运行中的应用信息
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningApp {
    /// Steam App ID
    pub app_id: u32,
    /// 应用名称（从注册表或 ACF 获取）
    pub name: String,
    /// 进程 ID（若可获取）
    pub pid: Option<u32>,
}

/// Steam 客户端运行状态（通过 Tauri IPC 传递给前端）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamStatus {
    /// Steam 是否正在运行
    pub is_running: bool,
    /// Steam 主进程 PID
    pub pid: Option<u32>,
    /// Steam 安装路径（如 C:\Program Files (x86)\Steam）
    pub steam_path: Option<String>,
    /// steam.exe 完整路径
    pub steam_exe_path: Option<String>,
    /// 当前登录用户 SteamID64
    pub active_user: Option<String>,
    /// 当前运行的游戏 AppID（兼容旧字段，取 runningApps 第一个）
    pub running_app_id: Option<u32>,
    /// 当前运行的应用列表
    pub running_apps: Vec<RunningApp>,
    /// Steam 库文件夹列表
    pub library_folders: Vec<String>,
    /// SteamClient DLL（32 位）路径
    pub steam_client_dll_path: Option<String>,
    /// SteamClient DLL（64 位）路径
    pub steam_client_dll64_path: Option<String>,
    /// 已安装应用数量
    pub installed_count: u32,
    /// 总应用数量（包含未安装）
    pub total_apps: u32,
    /// 已安装应用总占用磁盘空间（字节）
    pub total_size_on_disk: u64,
    /// 最后检测时间（Unix 毫秒）
    pub last_checked: u64,
}

impl Default for SteamStatus {
    fn default() -> Self {
        Self {
            is_running: false,
            pid: None,
            steam_path: None,
            steam_exe_path: None,
            active_user: None,
            running_app_id: None,
            running_apps: Vec::new(),
            library_folders: Vec::new(),
            steam_client_dll_path: None,
            steam_client_dll64_path: None,
            installed_count: 0,
            total_apps: 0,
            total_size_on_disk: 0,
            last_checked: 0,
        }
    }
}

/// SteamID 缓存结构（存入 Tauri Store）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct SteamIdCache {
    /// SteamID64
    pub steam_id: String,
    /// 账号名称
    pub account_name: String,
    /// 昵称
    pub persona_name: Option<String>,
    /// 缓存时间（Unix 毫秒）
    pub cached_at: u64,
}

/// 本地游戏记录（ACF 解析结果，通过 Tauri IPC 传递给前端）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalGame {
    /// Steam App ID
    pub app_id: u32,
    /// 游戏名称
    pub name: String,
    /// 安装目录名
    pub install_dir: String,
    /// 完整安装路径
    pub install_path: String,
    /// 所属库文件夹路径
    pub library_path: String,
    /// 磁盘占用（字节）
    pub size_on_disk: u64,
    /// 最后更新时间（Unix 秒）
    pub last_updated: u64,
    /// 最后游玩时间（Unix 秒）
    pub last_played: u64,
    /// 安装状态标志
    pub state_flags: u32,
    /// 是否已安装
    pub is_installed: bool,
    /// 扫描时间（Unix 毫秒）
    pub scanned_at: u64,
}

/// 本地应用扫描结果汇总
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAppsSummary {
    /// 本地游戏列表
    pub games: Vec<LocalGame>,
    /// 已安装数量
    pub installed_count: u32,
    /// 总应用数量
    pub total_apps: u32,
    /// 总占用磁盘空间（字节）
    pub total_size_on_disk: u64,
    /// 扫描时间（Unix 毫秒）
    pub scanned_at: u64,
}
