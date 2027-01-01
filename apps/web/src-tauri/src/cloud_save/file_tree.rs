//! 云存档文件树数据结构与构建
//!
//! 将 remotecache.vdf 中扁平的文件路径列表转换为层级化的文件树，
//! 便于前端以树形结构展示。
//!
//! # 示例
//! ```text
//! 输入文件列表:
//!   "saves/savefile1.dat" (root=0)
//!   "saves/autosave/slot1.dat" (root=0)
//!   "config/settings.cfg" (root=3)
//!
//! 构建的文件树:
//!   root: 默认 (userdata)
//!   ├── saves/
//!   │   ├── savefile1.dat
//!   │   └── autosave/
//!   │       └── slot1.dat
//!   root: 游戏安装目录
//!   └── config/
//!       └── settings.cfg
//! ```

use std::collections::BTreeMap;

use super::vdf_parser::RemoteCacheFile;
use super::root_mapping::FileRoot;

/// 文件树节点类型
#[derive(Debug, Clone, serde::Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CloudFileNode {
    /// 目录节点
    Directory {
        /// 目录名称
        name: String,
        /// 相对路径（相对于 root 基目录）
        path: String,
        /// 子节点
        children: Vec<CloudFileNode>,
        /// 该目录下的文件总数（递归）
        file_count: u32,
        /// 该目录下文件总大小（递归，字节）
        total_size: u64,
    },
    /// 文件节点
    File {
        /// 文件名称
        name: String,
        /// 相对路径（相对于 root 基目录）
        path: String,
        /// Root ID
        root: u32,
        /// Root 可读名称
        root_name: String,
        /// 文件大小（字节）
        size: u64,
        /// 本地修改时间（Unix 时间戳）
        localtime: u64,
        /// 云端修改时间（Unix 时间戳）
        remotetime: u64,
        /// 文件 SHA 哈希
        sha: String,
        /// 本地文件是否存在
        local_exists: bool,
        /// 同步状态
        sync_status: SyncStatus,
    },
}

/// 同步状态
#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SyncStatus {
    /// 本地和云端同步
    Synced,
    /// 本地较新（localtime > remotetime）
    LocalNewer,
    /// 云端较新（remotetime > localtime）
    RemoteNewer,
    /// 仅存在于云端（本地文件不存在）
    RemoteOnly,
    /// 仅存在于本地（remotetime 为 0）
    LocalOnly,
}

/// 按 Root 分组的文件树
#[derive(Debug, Clone, serde::Serialize)]
pub struct RootFileTree {
    /// Root ID
    pub root: u32,
    /// Root 可读名称
    pub root_name: String,
    /// 该 root 对应的基目录路径（解析后的绝对路径，可能为空）
    pub base_path: String,
    /// 该 root 下的文件树根节点
    pub nodes: Vec<CloudFileNode>,
    /// 文件总数
    pub file_count: u32,
    /// 文件总大小（字节）
    pub total_size: u64,
}

/// 完整的云存档文件树
#[derive(Debug, Clone, serde::Serialize)]
pub struct CloudFileTree {
    /// Steam App ID
    pub app_id: u32,
    /// 按 Root 分组的文件树列表
    pub root_trees: Vec<RootFileTree>,
    /// 文件总数
    pub total_files: u32,
    /// 文件总大小（字节）
    pub total_size: u64,
}

/// 从解析后的文件列表构建文件树
///
/// # 参数
/// - `app_id` — Steam App ID
/// - `files` — remotecache.vdf 解析出的文件列表
/// - `base_paths` — Root ID 到基目录绝对路径的映射
///
/// # 返回
/// 完整的云存档文件树
pub fn build_file_tree(
    app_id: u32,
    files: &[RemoteCacheFile],
    base_paths: &std::collections::HashMap<u32, String>,
) -> CloudFileTree {
    // 按 Root 分组
    let mut root_groups: BTreeMap<u32, Vec<&RemoteCacheFile>> = BTreeMap::new();
    for file in files {
        root_groups.entry(file.root).or_default().push(file);
    }

    let mut root_trees = Vec::new();
    let mut total_files = 0u32;
    let mut total_size = 0u64;

    for (root_id, group_files) in &root_groups {
        let file_root = FileRoot::from_u32(*root_id);
        let root_name = file_root.display_name().to_string();
        let base_path = base_paths.get(root_id).cloned().unwrap_or_default();

        // 构建该 root 下的文件树
        let (nodes, file_count, group_size) = build_tree_nodes(group_files, base_paths, *root_id);

        root_trees.push(RootFileTree {
            root: *root_id,
            root_name,
            base_path,
            nodes,
            file_count,
            total_size: group_size,
        });

        total_files += file_count;
        total_size += group_size;
    }

    CloudFileTree {
        app_id,
        root_trees,
        total_files,
        total_size,
    }
}

/// 递归构建文件树节点
///
/// # 参数
/// - `files` — 同一 root 下的文件列表
/// - `base_paths` — Root 到基目录的映射（用于检查本地文件是否存在）
/// - `root_id` — 当前 root ID
fn build_tree_nodes(
    files: &[&RemoteCacheFile],
    base_paths: &std::collections::HashMap<u32, String>,
    root_id: u32,
) -> (Vec<CloudFileNode>, u32, u64) {
    // 使用 BTreeMap 实现目录和文件的有序排列
    // key: 路径段名称, value: (子目录, 文件)
    let mut dirs: BTreeMap<String, (Vec<&RemoteCacheFile>, Vec<&RemoteCacheFile>)> = BTreeMap::new();

    // 根目录下的直接文件
    let mut root_files: Vec<&RemoteCacheFile> = Vec::new();

    for file in files {
        let path = &file.path;
        if let Some(slash_pos) = path.find('/') {
            // 包含子目录
            let dir_name = &path[..slash_pos];
            let remaining = &path[slash_pos + 1..];

            if remaining.is_empty() {
                // 路径以 / 结尾，视为文件
                root_files.push(file);
            } else {
                let entry = dirs.entry(dir_name.to_string()).or_default();
                // 将剩余路径重新组装为完整路径，方便递归
                entry.0.push(file);
            }
        } else {
            // 直接文件
            root_files.push(file);
        }
    }

    let mut nodes = Vec::new();
    let mut file_count = 0u32;
    let mut total_size = 0u64;

    // 先添加目录节点
    for (dir_name, (subdir_files, _)) in &dirs {
        // 为子目录构建虚拟的 RemoteCacheFile 列表（修改 path 为相对路径）
        let sub_files: Vec<RemoteCacheFile> = subdir_files
            .iter()
            .map(|f| {
                let relative_path = f.path[f.path.find('/').map(|i| i + 1).unwrap_or(0)..].to_string();
                RemoteCacheFile {
                    path: relative_path,
                    root: f.root,
                    size: f.size,
                    localtime: f.localtime,
                    remotetime: f.remotetime,
                    sha: f.sha.clone(),
                }
            })
            .collect();

        let sub_refs: Vec<&RemoteCacheFile> = sub_files.iter().collect();
        let (children, child_count, child_size) =
            build_tree_nodes(&sub_refs, base_paths, root_id);

        let dir_path = if let Some(first) = subdir_files.first() {
            let slash_pos = first.path.find('/').unwrap_or(first.path.len());
            first.path[..slash_pos].to_string()
        } else {
            dir_name.clone()
        };

        nodes.push(CloudFileNode::Directory {
            name: dir_name.clone(),
            path: dir_path,
            children,
            file_count: child_count,
            total_size: child_size,
        });

        file_count += child_count;
        total_size += child_size;
    }

    // 再添加文件节点
    for file in &root_files {
        let file_name = file
            .path
            .rsplit('/')
            .next()
            .unwrap_or(&file.path)
            .to_string();

        let base_path = base_paths.get(&root_id);
        let local_exists = check_local_file_exists(base_path, &file.path);

        let sync_status = compute_sync_status(file, local_exists);

        total_size += file.size;
        file_count += 1;

        nodes.push(CloudFileNode::File {
            name: file_name,
            path: file.path.clone(),
            root: root_id,
            root_name: FileRoot::from_u32(root_id).display_name().to_string(),
            size: file.size,
            localtime: file.localtime,
            remotetime: file.remotetime,
            sha: file.sha.clone(),
            local_exists,
            sync_status,
        });
    }

    (nodes, file_count, total_size)
}

/// 检查本地文件是否存在
fn check_local_file_exists(base_path: Option<&String>, relative_path: &str) -> bool {
    let base = match base_path {
        Some(b) => b,
        None => return false,
    };
    if base.is_empty() {
        return false;
    }

    let full_path = std::path::Path::new(base).join(relative_path);
    full_path.exists()
}

/// 计算文件同步状态
fn compute_sync_status(file: &RemoteCacheFile, local_exists: bool) -> SyncStatus {
    if !local_exists && file.remotetime > 0 {
        return SyncStatus::RemoteOnly;
    }

    if local_exists && file.remotetime == 0 {
        return SyncStatus::LocalOnly;
    }

    if file.localtime > file.remotetime {
        return SyncStatus::LocalNewer;
    }

    if file.remotetime > file.localtime {
        return SyncStatus::RemoteNewer;
    }

    SyncStatus::Synced
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cloud_save::vdf_parser::RemoteCacheFile;

    fn make_file(path: &str, root: u32, size: u64, localtime: u64, remotetime: u64) -> RemoteCacheFile {
        RemoteCacheFile {
            path: path.to_string(),
            root,
            size,
            localtime,
            remotetime,
            sha: "abc123".to_string(),
        }
    }

    #[test]
    fn test_build_file_tree_single_root() {
        let files = vec![
            make_file("saves/save1.dat", 0, 100, 1000, 1000),
            make_file("saves/autosave/slot1.dat", 0, 200, 2000, 1500),
            make_file("config.cfg", 0, 50, 1000, 1000),
        ];

        let mut base_paths = std::collections::HashMap::new();
        base_paths.insert(0u32, "/tmp/userdata".to_string());

        let tree = build_file_tree(123456, &files, &base_paths);

        assert_eq!(tree.app_id, 123456);
        assert_eq!(tree.total_files, 3);
        assert_eq!(tree.total_size, 350);
        assert_eq!(tree.root_trees.len(), 1);

        let root_tree = &tree.root_trees[0];
        assert_eq!(root_tree.root, 0);
        assert_eq!(root_tree.file_count, 3);
        assert_eq!(root_tree.total_size, 350);

        // 应该有 2 个顶级节点：saves 目录 + config.cfg 文件
        assert_eq!(root_tree.nodes.len(), 2);

        // 检查目录节点
        if let CloudFileNode::Directory { name, children, file_count, total_size, .. } = &root_tree.nodes[0] {
            assert_eq!(name, "saves");
            assert_eq!(*file_count, 2);
            assert_eq!(*total_size, 300);
            // saves 下有 save1.dat 和 autosave/ 目录
            assert_eq!(children.len(), 2);
        } else {
            panic!("第一个节点应该是目录");
        }
    }

    #[test]
    fn test_build_file_tree_multiple_roots() {
        let files = vec![
            make_file("save1.dat", 0, 100, 1000, 1000),
            make_file("config.cfg", 3, 50, 1000, 1000),
        ];

        let mut base_paths = std::collections::HashMap::new();
        base_paths.insert(0u32, "/tmp/userdata".to_string());
        base_paths.insert(3u32, "/tmp/game".to_string());

        let tree = build_file_tree(123456, &files, &base_paths);

        assert_eq!(tree.root_trees.len(), 2);
        assert_eq!(tree.total_files, 2);
        assert_eq!(tree.total_size, 150);
    }

    #[test]
    fn test_compute_sync_status() {
        let file = make_file("test.dat", 0, 100, 1000, 1000);
        assert_eq!(compute_sync_status(&file, true), SyncStatus::Synced);

        let file = make_file("test.dat", 0, 100, 2000, 1000);
        assert_eq!(compute_sync_status(&file, true), SyncStatus::LocalNewer);

        let file = make_file("test.dat", 0, 100, 1000, 2000);
        assert_eq!(compute_sync_status(&file, true), SyncStatus::RemoteNewer);

        let file = make_file("test.dat", 0, 100, 1000, 1000);
        assert_eq!(compute_sync_status(&file, false), SyncStatus::RemoteOnly);

        let file = make_file("test.dat", 0, 100, 1000, 0);
        assert_eq!(compute_sync_status(&file, true), SyncStatus::LocalOnly);
    }
}
