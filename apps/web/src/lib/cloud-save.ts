/**
 * 云存档管理 — Tauri 命令封装
 *
 * 封装后端 cloud_save 模块的 Tauri 命令调用，
 * 提供类型安全的接口供前端组件使用。
 */

import { invoke } from '@tauri-apps/api/core';

// ─────────────────────────────────────────────────────────────────────────────
// 类型定义（与后端 Rust 结构一致）
// ─────────────────────────────────────────────────────────────────────────────

/** Root ID 信息 */
export interface RootInfo {
  /** Root ID 数值 */
  id: number;
  /** 可读名称 */
  name: string;
  /** 是否需要游戏安装目录信息 */
  requires_install_dir: boolean;
}

/** 云存档文件信息（remotecache.vdf 中的单条记录） */
export interface RemoteCacheFile {
  /** 文件相对路径（相对于 root 基目录） */
  path: string;
  /** Root ID */
  root: number;
  /** 文件大小（字节） */
  size: number;
  /** 本地修改时间（Unix 时间戳） */
  localtime: number;
  /** 云端修改时间（Unix 时间戳） */
  remotetime: number;
  /** 文件 SHA 哈希 */
  sha: string;
}

/** 单个 App 的云存档清单 */
export interface RemoteCacheEntry {
  /** Steam App ID */
  app_id: number;
  /** 该 App 的所有云存档文件 */
  files: RemoteCacheFile[];
}

/** UFS 保存文件规则 */
export interface UfsSaveFileRule {
  /** Root ID */
  root: number;
  /** 搜索路径 */
  path: string;
  /** 文件匹配模式 */
  pattern: string;
  /** 是否递归搜索 */
  recursive: boolean;
}

/** App 的 UFS 配置 */
export interface AppInfoData {
  /** Steam App ID */
  app_id: number;
  /** UFS 保存文件规则列表 */
  savefiles: UfsSaveFileRule[];
  /** 是否启用云存档 */
  cloud_enabled: boolean;
}

/** 同步状态 */
export type SyncStatus =
  | 'synced'
  | 'local_newer'
  | 'remote_newer'
  | 'remote_only'
  | 'local_only';

/** 文件树节点 */
export type CloudFileNode =
  | {
      type: 'directory';
      name: string;
      path: string;
      children: CloudFileNode[];
      file_count: number;
      total_size: number;
    }
  | {
      type: 'file';
      name: string;
      path: string;
      root: number;
      root_name: string;
      size: number;
      localtime: number;
      remotetime: number;
      sha: string;
      local_exists: boolean;
      sync_status: SyncStatus;
    };

/** 按 Root 分组的文件树 */
export interface RootFileTree {
  root: number;
  root_name: string;
  base_path: string;
  nodes: CloudFileNode[];
  file_count: number;
  total_size: number;
}

/** 完整的云存档文件树 */
export interface CloudFileTree {
  app_id: number;
  root_trees: RootFileTree[];
  total_files: number;
  total_size: number;
}

/** 云存档 App 摘要信息 */
export interface CloudSaveAppSummary {
  app_id: number;
  file_count: number;
  total_size: number;
  last_sync_time: number;
  vdf_path: string;
}

/** 备份信息 */
export interface BackupInfo {
  name: string;
  backup_path: string;
  app_id: number;
  file_count: number;
  total_size: number;
  created_at: number;
}

/** 备份结果 */
export interface BackupResult {
  success: boolean;
  backup_path: string;
  file_count: number;
  total_size: number;
  message: string;
}

/** 恢复结果 */
export interface RestoreResult {
  success: boolean;
  file_count: number;
  message: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 2: 文件操作类型
// ─────────────────────────────────────────────────────────────────────────────

/** 文件操作结果 */
export interface FileOperationResult {
  success: boolean;
  file_path: string;
  operation: string;
  message: string;
}

/** 冲突类型 */
export type ConflictType =
  | 'none'
  | 'local_newer'
  | 'remote_newer'
  | 'content_mismatch'
  | 'remote_only'
  | 'local_only';

/** 单个文件的冲突信息 */
export interface FileConflict {
  file_path: string;
  root: number;
  local_exists: boolean;
  local_sha: string | null;
  remote_sha: string;
  local_mtime: number;
  remote_mtime: number;
  conflict_type: ConflictType;
}

/** 批量冲突检测报告 */
export interface ConflictReport {
  app_id: number;
  total_files: number;
  conflicts: FileConflict[];
  synced_count: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// 命令封装
// ─────────────────────────────────────────────────────────────────────────────

/** 获取有云存档的所有 App ID 列表 */
export async function getCloudSaveApps(): Promise<number[]> {
  return invoke('cloud_save_get_apps');
}

/** 获取所有有云存档的 App 的摘要信息 */
export async function getCloudSaveAppSummaries(): Promise<CloudSaveAppSummary[]> {
  return invoke('cloud_save_get_app_summaries');
}

/** 获取指定 App 的 remotecache.vdf 解析数据 */
export async function getCloudSaveRemoteCache(appId: number): Promise<RemoteCacheEntry> {
  return invoke('cloud_save_get_remotecache', { appId });
}

/** 获取指定 App 的云存档文件树 */
export async function getCloudSaveFileTree(appId: number): Promise<CloudFileTree> {
  return invoke('cloud_save_get_file_tree', { appId });
}

/** 获取指定 App 的 UFS 配置 */
export async function getCloudSaveAppInfo(appId: number): Promise<AppInfoData> {
  return invoke('cloud_save_get_appinfo', { appId });
}

/** 列出所有已知 Root ID 信息 */
export async function getCloudSaveRoots(): Promise<RootInfo[]> {
  return invoke('cloud_save_list_roots');
}

/** 为指定 App 创建云存档备份 */
export async function createCloudSaveBackup(appId: number): Promise<BackupResult> {
  return invoke('cloud_save_create_backup', { appId });
}

/** 列出指定 App 的所有备份 */
export async function listCloudSaveBackups(appId: number): Promise<BackupInfo[]> {
  return invoke('cloud_save_list_backups', { appId });
}

/** 从备份恢复存档 */
export async function restoreCloudSaveBackup(appId: number, backupName: string): Promise<RestoreResult> {
  return invoke('cloud_save_restore_backup', { appId, backupName });
}

/** 删除指定备份 */
export async function deleteCloudSaveBackup(appId: number, backupName: string): Promise<void> {
  return invoke('cloud_save_delete_backup', { appId, backupName });
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 2: 文件操作命令
// ─────────────────────────────────────────────────────────────────────────────

/** 上传文件到云存档 */
export async function uploadCloudSaveFile(
  appId: number,
  filePath: string,
  root: number,
  localFilePath?: string,
): Promise<FileOperationResult> {
  return invoke('cloud_save_upload_file', {
    appId,
    filePath,
    root,
    localFilePath: localFilePath ?? null,
  });
}

/** 从云存档下载文件到本地 */
export async function downloadCloudSaveFile(
  appId: number,
  filePath: string,
  root: number,
  targetPath?: string,
): Promise<FileOperationResult> {
  return invoke('cloud_save_download_file', {
    appId,
    filePath,
    root,
    targetPath: targetPath ?? null,
  });
}

/** 删除云存档文件 */
export async function deleteCloudSaveFile(
  appId: number,
  filePath: string,
  alsoDeleteLocal: boolean = false,
): Promise<FileOperationResult> {
  return invoke('cloud_save_delete_file', {
    appId,
    filePath,
    alsoDeleteLocal,
  });
}

/** 移出同步（Forget）— 仅从 remotecache.vdf 移除条目，保留文件 */
export async function forgetCloudSaveFile(
  appId: number,
  filePath: string,
): Promise<FileOperationResult> {
  return invoke('cloud_save_forget_file', { appId, filePath });
}

/** 检测指定 App 的所有云存档文件冲突 */
export async function detectCloudSaveConflicts(appId: number): Promise<ConflictReport> {
  return invoke('cloud_save_detect_conflicts', { appId });
}

/** 检查单个文件的冲突状态 */
export async function checkCloudSaveFileConflict(
  appId: number,
  filePath: string,
): Promise<FileConflict> {
  return invoke('cloud_save_check_file_conflict', { appId, filePath });
}

// ─────────────────────────────────────────────────────────────────────────────
// 辅助函数
// ─────────────────────────────────────────────────────────────────────────────

/** 格式化文件大小 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

/** 格式化 Unix 时间戳为可读日期 */
export function formatTimestamp(timestamp: number): string {
  if (timestamp === 0) return '—';
  const date = new Date(timestamp * 1000);
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 获取同步状态的可读名称和颜色 */
export function getSyncStatusDisplay(status: SyncStatus): { label: string; color: string } {
  switch (status) {
    case 'synced':
      return { label: '已同步', color: 'text-emerald-400' };
    case 'local_newer':
      return { label: '本地较新', color: 'text-amber-400' };
    case 'remote_newer':
      return { label: '云端较新', color: 'text-blue-400' };
    case 'remote_only':
      return { label: '仅云端', color: 'text-cyan-400' };
    case 'local_only':
      return { label: '仅本地', color: 'text-slate-400' };
    default:
      return { label: '未知', color: 'text-slate-400' };
  }
}

/** 获取冲突类型的可读名称和颜色 */
export function getConflictTypeDisplay(type: ConflictType): { label: string; color: string } {
  switch (type) {
    case 'none':
      return { label: '已同步', color: 'text-emerald-400' };
    case 'local_newer':
      return { label: '本地较新', color: 'text-amber-400' };
    case 'remote_newer':
      return { label: '云端较新', color: 'text-blue-400' };
    case 'content_mismatch':
      return { label: '内容冲突', color: 'text-red-400' };
    case 'remote_only':
      return { label: '仅云端', color: 'text-cyan-400' };
    case 'local_only':
      return { label: '仅本地', color: 'text-slate-400' };
    default:
      return { label: '未知', color: 'text-slate-400' };
  }
}
