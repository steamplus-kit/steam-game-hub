//! 云存档管理模块
//!
//! 借鉴 SteamCloudFileManager 项目，为 steam-game-hub 提供云存档管理能力。
//!
//! 模块结构：
//! - `root_mapping` — Root ID 到本地文件系统路径的映射
//! - `vdf_parser` — remotecache.vdf / appinfo.vdf 解析
//! - `file_tree` — 云存档文件树数据结构与构建
//! - `backup` — 存档备份与恢复
//! - `file_ops` — 文件操作（上传/下载/删除/移出同步）+ 冲突检测
//! - `commands` — Tauri 命令处理器

pub mod root_mapping;
pub mod vdf_parser;
pub mod file_tree;
pub mod backup;
pub mod file_ops;
pub mod commands;

// 重新导出常用类型
pub use root_mapping::{FileRoot, resolve_root_path, RootMappingError};
pub use vdf_parser::{
    RemoteCacheEntry, RemoteCacheFile, parse_remotecache_vdf,
    AppInfoData, parse_appinfo_vdf, parse_appinfo_vdf_binary, read_appinfo_vdf,
    get_appinfo_vdf_path, UfsSaveFileRule,
};
pub use file_tree::{CloudFileNode, CloudFileTree, build_file_tree};
pub use backup::{BackupInfo, create_save_backup, list_save_backups, restore_save_backup};
pub use file_ops::{FileOperationResult, FileConflict, ConflictType, ConflictReport};
