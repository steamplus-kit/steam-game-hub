//! Root ID 到本地文件系统路径映射
//!
//! Steam 云存档的 remotecache.vdf 中每个文件条目都包含一个 `root` 字段，
//! 该字段对应 Steam SDK 内部枚举 `ERemoteStorageFileRoot`，决定文件的基目录。
//!
//! 该枚举未被 Steam 官方公开文档化，以下映射基于 SteamCloudFileManager 项目
//! 的逆向分析及 Steam SDK 头文件中的定义。
//!
//! 参考: Steam SDK `isteamremotestorage.h` 中的 `ERemoteStorageFileRoot`

use std::path::PathBuf;

/// Steam SDK 内部枚举 ERemoteStorageFileRoot 的 Rust 表示
///
/// 数值对应 remotecache.vdf 中 `root` 字段的值
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
#[repr(u32)]
pub enum FileRoot {
    /// 0 — 默认根目录: `{steam_path}/userdata/{account_id}/`
    ///
    /// 最常见的 root 值，绝大多数云存档文件使用此根目录
    Default = 0,

    /// 1 — 用户文档目录: `~/Documents/` (Windows) 或 `~/Documents/` (macOS/Linux)
    Documents = 1,

    /// 2 — 用户文档下的 My Games 目录: `~/Documents/My Games/`
    DocumentsMyGames = 2,

    /// 3 — 游戏安装目录: `{library_path}/steamapps/common/{install_dir}/`
    ///
    /// 需要结合 ACF manifest 中的 installdir 字段解析
    InstallDir = 3,

    /// 4 — 游戏安装目录下的 screenshots 子目录
    InstallDirScreenshots = 4,

    /// 5 — 游戏安装目录下的 remotestorage 子目录
    InstallDirRemotestorage = 5,

    /// 6 — 用户主目录: `~/`
    UserHome = 6,

    /// 7 — macOS Application Support 或 Windows AppData
    ApplicationSupport = 7,

    /// 8-18 — 较少使用的特殊根目录，保留以便兼容
    Other(u32),
}

impl FileRoot {
    /// 从数值创建 FileRoot
    pub fn from_u32(value: u32) -> Self {
        match value {
            0 => FileRoot::Default,
            1 => FileRoot::Documents,
            2 => FileRoot::DocumentsMyGames,
            3 => FileRoot::InstallDir,
            4 => FileRoot::InstallDirScreenshots,
            5 => FileRoot::InstallDirRemotestorage,
            6 => FileRoot::UserHome,
            7 => FileRoot::ApplicationSupport,
            other => FileRoot::Other(other),
        }
    }

    /// 转为数值
    pub fn as_u32(&self) -> u32 {
        match self {
            FileRoot::Default => 0,
            FileRoot::Documents => 1,
            FileRoot::DocumentsMyGames => 2,
            FileRoot::InstallDir => 3,
            FileRoot::InstallDirScreenshots => 4,
            FileRoot::InstallDirRemotestorage => 5,
            FileRoot::UserHome => 6,
            FileRoot::ApplicationSupport => 7,
            FileRoot::Other(v) => *v,
        }
    }

    /// 获取 root 的可读名称（用于 UI 展示）
    pub fn display_name(&self) -> &'static str {
        match self {
            FileRoot::Default => "默认 (userdata)",
            FileRoot::Documents => "文档",
            FileRoot::DocumentsMyGames => "文档/My Games",
            FileRoot::InstallDir => "游戏安装目录",
            FileRoot::InstallDirScreenshots => "游戏截图",
            FileRoot::InstallDirRemotestorage => "游戏存档目录",
            FileRoot::UserHome => "用户主目录",
            FileRoot::ApplicationSupport => "应用数据",
            FileRoot::Other(_) => "其他",
        }
    }

    /// 是否需要游戏安装目录信息
    pub fn requires_install_dir(&self) -> bool {
        matches!(
            self,
            FileRoot::InstallDir
                | FileRoot::InstallDirScreenshots
                | FileRoot::InstallDirRemotestorage
        )
    }
}

impl std::fmt::Display for FileRoot {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({})", self.as_u32(), self.display_name())
    }
}

/// Root 路径解析错误
#[derive(Debug, thiserror::Error)]
pub enum RootMappingError {
    #[error("无法获取 Steam 安装路径")]
    SteamPathNotFound,

    #[error("无法获取当前 Steam 用户 Account ID")]
    AccountIdNotFound,

    #[error("Root {0} 需要游戏安装目录信息，但未提供 app_id 或 installdir")]
    InstallDirRequired(u32),

    #[error("无法找到 AppID {0} 的安装目录")]
    InstallDirNotFound(u32),

    #[error("无法获取用户主目录")]
    HomeDirNotFound,

    #[error("无法获取文档目录")]
    DocumentsDirNotFound,
}

/// Root 路径解析上下文
///
/// 提供解析 Root 路径所需的运行时信息
#[derive(Debug, Clone)]
pub struct RootPathContext {
    /// Steam 安装路径
    pub steam_path: String,
    /// 当前用户的 Account ID (32位)
    pub account_id: u32,
    /// 游戏安装目录映射 (app_id -> installdir)
    ///
    /// 仅在解析 root=3/4/5 时需要
    pub install_dirs: std::collections::HashMap<u32, String>,
    /// Steam 库文件夹列表
    pub library_folders: Vec<String>,
}

impl RootPathContext {
    /// 从当前系统状态构建上下文
    pub fn from_system() -> Result<Self, RootMappingError> {
        let steam_path = crate::steam_process::get_steam_path_from_registry()
            .ok_or(RootMappingError::SteamPathNotFound)?;

        let account_id = crate::steam_process::get_active_account_id()
            .filter(|&id| id != 0)
            .or_else(|| {
                crate::db::get_active_user()
                    .ok()
                    .flatten()
                    .map(|u| u.account_id)
            })
            .ok_or(RootMappingError::AccountIdNotFound)?;

        let library_folders = crate::steam_process::get_library_folders(&steam_path);

        Ok(Self {
            steam_path,
            account_id,
            install_dirs: std::collections::HashMap::new(),
            library_folders,
        })
    }

    /// 添加游戏安装目录信息
    pub fn with_install_dir(mut self, app_id: u32, install_dir: String) -> Self {
        self.install_dirs.insert(app_id, install_dir);
        self
    }

    /// 查找游戏在哪个库文件夹下
    ///
    /// 遍历所有库文件夹，检查 steamapps/common/{install_dir} 是否存在
    fn find_game_install_path(&self, install_dir: &str) -> Option<PathBuf> {
        for lib_folder in &self.library_folders {
            let path = PathBuf::from(lib_folder)
                .join("steamapps")
                .join("common")
                .join(install_dir);
            if path.exists() {
                return Some(path);
            }
        }
        None
    }
}

/// 解析 Root ID 到本地文件系统绝对路径
///
/// # 参数
/// - `root` — 文件的 Root ID
/// - `context` — 路径解析上下文
/// - `app_id` — 可选的游戏 AppID（root=3/4/5 时必需）
///
/// # 返回
/// 返回该 root 对应的基目录绝对路径
///
/// # 错误
/// - `InstallDirRequired` — root 需要游戏安装目录但未提供 app_id
/// - `InstallDirNotFound` — 找不到游戏的安装目录
/// - `HomeDirNotFound` — 无法获取用户主目录
/// - `DocumentsDirNotFound` — 无法获取文档目录
pub fn resolve_root_path(
    root: u32,
    context: &RootPathContext,
    app_id: Option<u32>,
) -> Result<PathBuf, RootMappingError> {
    let file_root = FileRoot::from_u32(root);

    match file_root {
        FileRoot::Default => {
            // {steam_path}/userdata/{account_id}/
            Ok(PathBuf::from(&context.steam_path)
                .join("userdata")
                .join(context.account_id.to_string()))
        }

        FileRoot::Documents => {
            // ~/Documents/
            dirs::document_dir().ok_or(RootMappingError::DocumentsDirNotFound)
        }

        FileRoot::DocumentsMyGames => {
            // ~/Documents/My Games/
            let docs = dirs::document_dir()
                .ok_or(RootMappingError::DocumentsDirNotFound)?;
            Ok(docs.join("My Games"))
        }

        FileRoot::InstallDir => {
            // {library}/steamapps/common/{install_dir}/
            let app_id = app_id.ok_or(RootMappingError::InstallDirRequired(root))?;
            let install_dir = context
                .install_dirs
                .get(&app_id)
                .ok_or(RootMappingError::InstallDirNotFound(app_id))?;

            context
                .find_game_install_path(install_dir)
                .ok_or(RootMappingError::InstallDirNotFound(app_id))
        }

        FileRoot::InstallDirScreenshots => {
            // {install_dir}/screenshots/
            let install_path = resolve_root_path(3, context, app_id)?;
            Ok(install_path.join("screenshots"))
        }

        FileRoot::InstallDirRemotestorage => {
            // {install_dir}/remotestorage/
            let install_path = resolve_root_path(3, context, app_id)?;
            Ok(install_path.join("remotestorage"))
        }

        FileRoot::UserHome => {
            // ~/
            dirs::home_dir().ok_or(RootMappingError::HomeDirNotFound)
        }

        FileRoot::ApplicationSupport => {
            // macOS: ~/Library/Application Support/
            // Windows: %APPDATA%
            // Linux: ~/.local/share/
            if cfg!(target_os = "macos") {
                dirs::data_dir().ok_or(RootMappingError::HomeDirNotFound)
            } else if cfg!(target_os = "windows") {
                dirs::data_dir().ok_or(RootMappingError::HomeDirNotFound)
            } else {
                dirs::data_dir().ok_or(RootMappingError::HomeDirNotFound)
            }
        }

        FileRoot::Other(v) => {
            // 未知 root，回退到默认目录
            tracing::warn!("未知 Root ID: {}，回退到默认目录", v);
            Ok(PathBuf::from(&context.steam_path)
                .join("userdata")
                .join(context.account_id.to_string()))
        }
    }
}

/// 获取所有已知 Root ID 的信息列表（用于前端展示）
pub fn list_all_roots() -> Vec<RootInfo> {
    let roots = [0u32, 1, 2, 3, 4, 5, 6, 7];
    roots
        .iter()
        .map(|&id| {
            let root = FileRoot::from_u32(id);
            RootInfo {
                id,
                name: root.display_name().to_string(),
                requires_install_dir: root.requires_install_dir(),
            }
        })
        .collect()
}

/// Root ID 信息（用于前端展示）
#[derive(Debug, Clone, serde::Serialize)]
pub struct RootInfo {
    /// Root ID 数值
    pub id: u32,
    /// 可读名称
    pub name: String,
    /// 是否需要游戏安装目录信息
    pub requires_install_dir: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_file_root_from_u32() {
        assert_eq!(FileRoot::from_u32(0), FileRoot::Default);
        assert_eq!(FileRoot::from_u32(1), FileRoot::Documents);
        assert_eq!(FileRoot::from_u32(3), FileRoot::InstallDir);
        assert_eq!(FileRoot::from_u32(99), FileRoot::Other(99));
    }

    #[test]
    fn test_file_root_as_u32() {
        assert_eq!(FileRoot::Default.as_u32(), 0);
        assert_eq!(FileRoot::InstallDir.as_u32(), 3);
        assert_eq!(FileRoot::Other(99).as_u32(), 99);
    }

    #[test]
    fn test_file_root_requires_install_dir() {
        assert!(!FileRoot::Default.requires_install_dir());
        assert!(FileRoot::InstallDir.requires_install_dir());
        assert!(FileRoot::InstallDirScreenshots.requires_install_dir());
    }

    #[test]
    fn test_file_root_display_name() {
        assert_eq!(FileRoot::Default.display_name(), "默认 (userdata)");
        assert_eq!(FileRoot::InstallDir.display_name(), "游戏安装目录");
    }

    #[test]
    fn test_list_all_roots() {
        let roots = list_all_roots();
        assert_eq!(roots.len(), 8);
        assert_eq!(roots[0].id, 0);
        assert_eq!(roots[0].name, "默认 (userdata)");
        assert!(!roots[0].requires_install_dir);
        assert!(roots[3].requires_install_dir); // InstallDir = 3
    }
}
