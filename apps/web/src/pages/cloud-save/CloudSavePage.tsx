/**
 * 云存档管理页面
 *
 * 借鉴 SteamCloudFileManager 项目，提供云存档的浏览、文件操作和备份管理能力。
 *
 * 布局：
 * 1. Header       — 标题 + 统计概览
 * 2. AppList      — 有云存档的游戏列表（左侧）
 * 3. FileTreeView — 选中游戏的云存档文件树（中间）
 * 4. BackupPanel  — 备份管理面板（右侧/弹窗）
 * 5. FileOpsBar   — 文件操作工具栏（上传/下载/删除/移出同步/冲突检测）
 *
 * 数据流：
 * - 后端读取 remotecache.vdf 解析云存档清单
 * - 构建 Root 分组的文件树展示
 * - 支持文件级操作：上传、下载、删除、移出同步
 * - 支持冲突检测：比较本地和云端 SHA/时间戳
 * - 支持创建/恢复/删除备份
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Cloud,
  Folder,
  File,
  FileCheck,
  FileX,
  HardDrive,
  Archive,
  RotateCcw,
  Trash2,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Loader2,
  AlertCircle,
  Clock,
  Database,
  ShieldAlert,
  Upload,
  Download,
  EyeOff,
  GitCompare,
  FileCog,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  getCloudSaveAppSummaries,
  getCloudSaveFileTree,
  getCloudSaveAppInfo,
  createCloudSaveBackup,
  listCloudSaveBackups,
  restoreCloudSaveBackup,
  deleteCloudSaveBackup,
  uploadCloudSaveFile,
  downloadCloudSaveFile,
  deleteCloudSaveFile,
  forgetCloudSaveFile,
  detectCloudSaveConflicts,
  formatFileSize,
  formatTimestamp,
  getSyncStatusDisplay,
  getConflictTypeDisplay,
  type CloudSaveAppSummary,
  type CloudFileTree,
  type CloudFileNode,
  type AppInfoData,
  type BackupInfo,
  type BackupResult,
  type RestoreResult,
  type FileOperationResult,
  type ConflictReport,
  type ConflictType,
} from '@/lib/cloud-save';
import { useGameStore } from '@/store/gameStore';

// ═══════════════════════════════════════════════════════════════════════════
// 文件树节点组件
// ═══════════════════════════════════════════════════════════════════════════

function FileTreeNode({
  node,
  depth = 0,
  selectedPath,
  onSelectFile,
}: {
  node: CloudFileNode;
  depth?: number;
  selectedPath?: string | null;
  onSelectFile?: (file: SelectedFile) => void;
}) {
  const [expanded, setExpanded] = useState(true);

  if (node.type === 'directory') {
    return (
      <div>
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-foreground/[0.04]"
          style={{ paddingLeft: `${depth * 20 + 8}px` }}
        >
          {expanded ? (
            <ChevronDown size={14} className="flex-shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight size={14} className="flex-shrink-0 text-muted-foreground" />
          )}
          <Folder size={16} className="flex-shrink-0 text-amber-400/70" />
          <span className="flex-1 truncate text-sm text-foreground/90">{node.name}</span>
          <span className="flex-shrink-0 text-xs text-muted-foreground">
            {node.file_count} 项 · {formatFileSize(node.total_size)}
          </span>
        </button>
        {expanded && node.children.length > 0 && (
          <div>
            {node.children.map((child, i) => (
              <FileTreeNode
                key={`${child.path}-${i}`}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                onSelectFile={onSelectFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // 文件节点
  const statusDisplay = getSyncStatusDisplay(node.sync_status);
  const Icon = node.local_exists ? FileCheck : FileX;
  const iconColor = node.local_exists ? 'text-emerald-400/70' : 'text-slate-500';
  const isSelected = selectedPath === node.path;

  return (
    <button
      onClick={() => onSelectFile?.({ path: node.path, root: node.root, name: node.name })}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 transition-colors',
        isSelected
          ? 'bg-sky-500/10 ring-1 ring-sky-500/20'
          : 'hover:bg-foreground/[0.04]'
      )}
      style={{ paddingLeft: `${depth * 20 + 24}px` }}
    >
      <File size={16} className="flex-shrink-0 text-muted-foreground" />
      <Icon size={14} className={cn('flex-shrink-0', iconColor)} />
      <span className="flex-1 truncate text-left text-sm text-foreground/80">{node.name}</span>
      <span className={cn('flex-shrink-0 text-xs font-medium', statusDisplay.color)}>
        {statusDisplay.label}
      </span>
      <span className="flex-shrink-0 text-xs text-muted-foreground">
        {formatFileSize(node.size)}
      </span>
      <span className="flex-shrink-0 text-xs text-muted-foreground/60">
        {formatTimestamp(node.remotetime)}
      </span>
    </button>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Root 文件树分组组件
// ═══════════════════════════════════════════════════════════════════════════

function RootTreeSection({
  rootTree,
  selectedPath,
  onSelectFile,
}: {
  rootTree: CloudFileTree['root_trees'][0];
  selectedPath?: string | null;
  onSelectFile?: (file: SelectedFile) => void;
}) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="rounded-lg border border-foreground/[0.06] overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 bg-foreground/[0.03] px-3 py-2.5 text-left transition-colors hover:bg-foreground/[0.06]"
      >
        {expanded ? (
          <ChevronDown size={16} className="text-muted-foreground" />
        ) : (
          <ChevronRight size={16} className="text-muted-foreground" />
        )}
        <HardDrive size={16} className="text-cyan-400/70" />
        <span className="font-medium text-foreground/90">{rootTree.root_name}</span>
        <span className="text-xs text-muted-foreground">Root {rootTree.root}</span>
        <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          <span>{rootTree.file_count} 个文件</span>
          <span>{formatFileSize(rootTree.total_size)}</span>
        </div>
      </button>
      {expanded && (
        <div className="py-1">
          {rootTree.base_path && (
            <div className="border-b border-foreground/[0.04] px-3 py-1.5">
              <span className="text-xs text-muted-foreground">路径: </span>
              <code className="text-xs text-foreground/60">{rootTree.base_path}</code>
            </div>
          )}
          {rootTree.nodes.length > 0 ? (
            rootTree.nodes.map((node, i) => (
              <FileTreeNode
                key={`${node.path}-${i}`}
                node={node}
                selectedPath={selectedPath}
                onSelectFile={onSelectFile}
              />
            ))
          ) : (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">
              无文件
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 备份管理面板
// ═══════════════════════════════════════════════════════════════════════════

function BackupPanel({ appId, appName }: { appId: number; appName: string }) {
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listCloudSaveBackups(appId);
      setBackups(list);
    } catch (e) {
      console.error('加载备份列表失败:', e);
    } finally {
      setLoading(false);
    }
  }, [appId]);

  // Initial load — cancelled-flag pattern avoids synchronous setState in effect
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await listCloudSaveBackups(appId);
        if (!cancelled) setBackups(list);
      } catch (e) {
        if (!cancelled) console.error('加载备份列表失败:', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [appId]);

  const handleCreateBackup = async () => {
    setActionLoading(true);
    setMessage(null);
    try {
      const result: BackupResult = await createCloudSaveBackup(appId);
      setMessage({
        type: 'success',
        text: result.message || `成功备份 ${result.file_count} 个文件`,
      });
      await loadBackups();
    } catch (e) {
      setMessage({ type: 'error', text: String(e) });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestore = async (backupName: string) => {
    if (!confirm(`确定要从备份 ${backupName} 恢复吗？当前存档将被覆盖（会自动创建恢复前备份）。`)) {
      return;
    }
    setActionLoading(true);
    setMessage(null);
    try {
      const result: RestoreResult = await restoreCloudSaveBackup(appId, backupName);
      setMessage({
        type: 'success',
        text: result.message || `成功恢复 ${result.file_count} 个文件`,
      });
      await loadBackups();
    } catch (e) {
      setMessage({ type: 'error', text: String(e) });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (backupName: string) => {
    if (!confirm(`确定要删除备份 ${backupName} 吗？此操作不可撤销。`)) {
      return;
    }
    setActionLoading(true);
    setMessage(null);
    try {
      await deleteCloudSaveBackup(appId, backupName);
      setMessage({ type: 'success', text: `已删除备份 ${backupName}` });
      await loadBackups();
    } catch (e) {
      setMessage({ type: 'error', text: String(e) });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="flex items-center gap-2 text-sm font-medium text-foreground/90">
          <Archive size={16} className="text-violet-400" />
          备份管理
          <span className="text-xs font-normal text-muted-foreground">— {appName}</span>
        </h4>
        <button
          onClick={handleCreateBackup}
          disabled={actionLoading}
          className="flex items-center gap-1.5 rounded-md bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-400 transition-colors hover:bg-violet-500/20 disabled:opacity-50"
        >
          {actionLoading ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Archive size={14} />
          )}
          创建备份
        </button>
      </div>

      {message && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-md px-3 py-2 text-xs',
            message.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-400'
              : 'bg-red-500/10 text-red-400'
          )}
        >
          {message.type === 'success' ? <FileCheck size={14} /> : <AlertCircle size={14} />}
          {message.text}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 size={20} className="animate-spin text-muted-foreground" />
        </div>
      ) : backups.length === 0 ? (
        <div className="rounded-md border border-dashed border-foreground/[0.08] px-4 py-6 text-center">
          <Archive size={24} className="mx-auto mb-2 text-muted-foreground/40" />
          <p className="text-xs text-muted-foreground">暂无备份记录</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {backups.map((backup) => (
            <div
              key={backup.name}
              className="flex items-center gap-3 rounded-md border border-foreground/[0.06] bg-foreground/[0.02] px-3 py-2"
            >
              <Archive size={16} className="flex-shrink-0 text-violet-400/60" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground/80">
                  {backup.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {backup.file_count} 个文件 · {formatFileSize(backup.total_size)} ·{' '}
                  {formatTimestamp(backup.created_at)}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleRestore(backup.name)}
                  disabled={actionLoading}
                  className="rounded p-1.5 text-cyan-400 transition-colors hover:bg-cyan-500/10 disabled:opacity-50"
                  title="恢复"
                >
                  <RotateCcw size={14} />
                </button>
                <button
                  onClick={() => handleDelete(backup.name)}
                  disabled={actionLoading}
                  className="rounded p-1.5 text-red-400 transition-colors hover:bg-red-500/10 disabled:opacity-50"
                  title="删除"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-start gap-2 rounded-md bg-amber-500/[0.04] px-3 py-2 text-[11px] text-amber-400/70">
        <ShieldAlert size={14} className="mt-0.5 flex-shrink-0" />
        <span>
          恢复存档前请确保 Steam 已关闭。恢复操作会自动创建当前存档的备份。
          最多保留 10 个备份，超出后自动清理最旧的备份。
        </span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 文件操作工具栏
// ═══════════════════════════════════════════════════════════════════════════

interface SelectedFile {
  path: string;
  root: number;
  name: string;
}

function FileOpsBar({
  appId,
  selectedFile,
  onRefresh,
}: {
  appId: number;
  selectedFile: SelectedFile | null;
  onRefresh: () => void;
}) {
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleAction = async (
    action: () => Promise<FileOperationResult>,
    actionName: string,
  ) => {
    setActionLoading(true);
    setMessage(null);
    try {
      const result = await action();
      setMessage({
        type: 'success',
        text: result.message || `${actionName}成功`,
      });
      onRefresh();
    } catch (e) {
      setMessage({ type: 'error', text: String(e) });
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpload = () => {
    if (!selectedFile) return;
    handleAction(
      () => uploadCloudSaveFile(appId, selectedFile.path, selectedFile.root),
      '上传',
    );
  };

  const handleDownload = () => {
    if (!selectedFile) return;
    handleAction(
      () => downloadCloudSaveFile(appId, selectedFile.path, selectedFile.root),
      '下载',
    );
  };

  const handleDelete = () => {
    if (!selectedFile) return;
    if (!confirm(`确定要删除云存档文件 ${selectedFile.name} 吗？`)) return;
    handleAction(
      () => deleteCloudSaveFile(appId, selectedFile.path, false),
      '删除',
    );
  };

  const handleForget = () => {
    if (!selectedFile) return;
    if (!confirm(`确定要将文件 ${selectedFile.name} 移出同步吗？Steam 将不再跟踪此文件。`)) return;
    handleAction(
      () => forgetCloudSaveFile(appId, selectedFile.path),
      '移出同步',
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <h4 className="mr-2 flex items-center gap-1.5 text-sm font-medium text-foreground/90">
          <Upload size={14} className="text-sky-400" />
          文件操作
        </h4>
        <button
          onClick={handleUpload}
          disabled={!selectedFile || actionLoading}
          className="flex items-center gap-1.5 rounded-md bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-400 transition-colors hover:bg-sky-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
          title={!selectedFile ? '请先选择一个文件' : '上传本地文件到云存档'}
        >
          <Upload size={13} />
          上传
        </button>
        <button
          onClick={handleDownload}
          disabled={!selectedFile || actionLoading}
          className="flex items-center gap-1.5 rounded-md bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-400 transition-colors hover:bg-cyan-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
          title={!selectedFile ? '请先选择一个文件' : '从云存档下载到本地'}
        >
          <Download size={13} />
          下载
        </button>
        <button
          onClick={handleForget}
          disabled={!selectedFile || actionLoading}
          className="flex items-center gap-1.5 rounded-md bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-400 transition-colors hover:bg-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
          title={!selectedFile ? '请先选择一个文件' : '移出同步（保留文件，Steam 不再跟踪）'}
        >
          <EyeOff size={13} />
          移出同步
        </button>
        <button
          onClick={handleDelete}
          disabled={!selectedFile || actionLoading}
          className="flex items-center gap-1.5 rounded-md bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 transition-colors hover:bg-red-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
          title={!selectedFile ? '请先选择一个文件' : '从云存档删除文件'}
        >
          <Trash2 size={13} />
          删除
        </button>
        {selectedFile && (
          <span className="ml-auto text-xs text-muted-foreground">
            已选: <code className="text-foreground/70">{selectedFile.name}</code>
          </span>
        )}
      </div>

      {actionLoading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 size={12} className="animate-spin" />
          正在执行操作...
        </div>
      )}

      {message && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-md px-3 py-2 text-xs',
            message.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-400'
              : 'bg-red-500/10 text-red-400'
          )}
        >
          {message.type === 'success' ? <FileCheck size={14} /> : <AlertCircle size={14} />}
          {message.text}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 冲突检测面板
// ═══════════════════════════════════════════════════════════════════════════

function ConflictPanel({ appId, onRefresh }: { appId: number; onRefresh: () => void }) {
  const [report, setReport] = useState<ConflictReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const loadConflicts = useCallback(async () => {
    setLoading(true);
    try {
      const r = await detectCloudSaveConflicts(appId);
      setReport(r);
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [appId]);

  const handleResolve = async (filePath: string, root: number, action: 'upload' | 'download') => {
    setActionLoading(true);
    try {
      if (action === 'upload') {
        await uploadCloudSaveFile(appId, filePath, root);
      } else {
        await downloadCloudSaveFile(appId, filePath, root);
      }
      await loadConflicts();
      onRefresh();
    } catch (e) {
      console.error('解决冲突失败:', e);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="flex items-center gap-1.5 text-sm font-medium text-foreground/90">
          <GitCompare size={14} className="text-violet-400" />
          冲突检测
        </h4>
        <button
          onClick={loadConflicts}
          disabled={loading}
          className="flex items-center gap-1 rounded-md bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-400 transition-colors hover:bg-violet-500/20 disabled:opacity-50"
        >
          {loading ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          {report ? '重新检测' : '检测冲突'}
        </button>
      </div>

      {report && (
        <div className="space-y-1.5">
          {report.conflicts.length === 0 ? (
            <div className="rounded-md bg-emerald-500/[0.04] px-3 py-2 text-xs text-emerald-400">
              <FileCheck size={14} className="inline mr-1.5" />
              全部 {report.synced_count} 个文件已同步，无冲突
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="text-emerald-400">{report.synced_count} 已同步</span>
                <span className="text-amber-400">{report.conflicts.length} 冲突</span>
                <span>共 {report.total_files} 文件</span>
              </div>
              <div className="max-h-[300px] space-y-1 overflow-y-auto">
                {report.conflicts.map((conflict, i) => {
                  const display = getConflictTypeDisplay(conflict.conflict_type as ConflictType);
                  return (
                    <div
                      key={`${conflict.file_path}-${i}`}
                      className="flex items-center gap-2 rounded-md border border-foreground/[0.06] bg-foreground/[0.02] px-3 py-2"
                    >
                      <File size={14} className="flex-shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-xs text-foreground/80">
                        {conflict.file_path}
                      </span>
                      <span className={cn('flex-shrink-0 text-xs font-medium', display.color)}>
                        {display.label}
                      </span>
                      {conflict.conflict_type === 'local_newer' && (
                        <button
                          onClick={() => handleResolve(conflict.file_path, conflict.root, 'upload')}
                          disabled={actionLoading}
                          className="flex-shrink-0 rounded p-1 text-sky-400 transition-colors hover:bg-sky-500/10 disabled:opacity-50"
                          title="上传本地版本解决冲突"
                        >
                          <Upload size={12} />
                        </button>
                      )}
                      {conflict.conflict_type === 'remote_newer' && (
                        <button
                          onClick={() => handleResolve(conflict.file_path, conflict.root, 'download')}
                          disabled={actionLoading}
                          className="flex-shrink-0 rounded p-1 text-cyan-400 transition-colors hover:bg-cyan-500/10 disabled:opacity-50"
                          title="下载云端版本解决冲突"
                        >
                          <Download size={12} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// UFS 配置面板（appinfo.vdf 解析结果）
// ═══════════════════════════════════════════════════════════════════════════

/** Root ID 到可读名称的映射（与后端 FileRoot::display_name 一致） */
const ROOT_NAMES: Record<number, string> = {
  0: '默认 (userdata)',
  1: '文档',
  2: '文档/My Games',
  3: '游戏安装目录',
  4: '游戏截图',
  5: '游戏存档目录',
  6: '用户主目录',
  7: '应用数据',
};

function getRootName(rootId: number): string {
  return ROOT_NAMES[rootId] || `Root ${rootId}`;
}

function UfsConfigPanel({ appId }: { appId: number }) {
  const [appInfo, setAppInfo] = useState<AppInfoData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const info = await getCloudSaveAppInfo(appId);
        if (!cancelled) setAppInfo(info);
      } catch (e) {
        if (!cancelled) {
          setError(String(e));
          setAppInfo(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [appId]);

  return (
    <div className="space-y-3">
      <h4 className="flex items-center gap-2 text-sm font-medium text-foreground/90">
        <FileCog size={16} className="text-cyan-400" />
        UFS 云存档配置
        <span className="text-xs font-normal text-muted-foreground">
          — appinfo.vdf 解析
        </span>
      </h4>

      {loading ? (
        <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
          <Loader2 size={14} className="animate-spin" />
          正在解析 appinfo.vdf...
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 rounded-md bg-red-500/[0.04] px-3 py-2 text-xs text-red-400">
          <AlertCircle size={14} />
          {error}
        </div>
      ) : appInfo ? (
        <div className="space-y-3">
          {/* 云存档状态 */}
          <div
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium',
              appInfo.cloud_enabled
                ? 'bg-emerald-500/[0.06] text-emerald-400'
                : 'bg-slate-500/[0.06] text-slate-400'
            )}
          >
            {appInfo.cloud_enabled ? (
              <CheckCircle2 size={14} />
            ) : (
              <XCircle size={14} />
            )}
            {appInfo.cloud_enabled
              ? `云存档已启用 — ${appInfo.savefiles.length} 条同步规则`
              : '该游戏未启用云存档或未找到 UFS 配置'}
          </div>

          {/* 保存规则列表 */}
          {appInfo.cloud_enabled && appInfo.savefiles.length > 0 && (
            <div className="space-y-1.5">
              {appInfo.savefiles.map((rule, i) => (
                <div
                  key={i}
                  className="rounded-md border border-foreground/[0.06] bg-foreground/[0.02] px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-cyan-400/80">
                      #{i}
                    </span>
                    <span className="text-xs font-medium text-foreground/80">
                      {getRootName(rule.root)}
                    </span>
                    {rule.recursive && (
                      <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">
                        递归
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span>
                      路径:{' '}
                      <code className="text-foreground/60">
                        {rule.path || '(根目录)'}
                      </code>
                    </span>
                    <span>
                      匹配:{' '}
                      <code className="text-foreground/60">{rule.pattern}</code>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 说明信息 */}
          <div className="flex items-start gap-2 rounded-md bg-foreground/[0.02] px-3 py-2 text-[11px] text-muted-foreground/70">
            <FileCog size={12} className="mt-0.5 flex-shrink-0" />
            <span>
              UFS 配置来自 Steam 的 appinfo.vdf 二进制文件，定义了哪些文件会被同步到云端。
              支持解析 v28/v29/v40 三种格式。
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 主页面
// ═══════════════════════════════════════════════════════════════════════════

function CloudSavePage() {
  const [summaries, setSummaries] = useState<CloudSaveAppSummary[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [fileTree, setFileTree] = useState<CloudFileTree | null>(null);
  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingTree, setLoadingTree] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { games } = useGameStore();

  // 手动刷新 App 列表（不覆盖已有选中项）
  const loadAppList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const list = await getCloudSaveAppSummaries();
      setSummaries(list);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoadingList(false);
    }
  }, []);

  // 手动刷新文件树
  const loadFileTree = useCallback(async (appId: number) => {
    setLoadingTree(true);
    setError(null);
    try {
      const tree = await getCloudSaveFileTree(appId);
      setFileTree(tree);
    } catch (e) {
      setError(String(e));
      setFileTree(null);
    } finally {
      setLoadingTree(false);
    }
  }, []);

  // 切换游戏时重置衍生状态（React 推荐的"渲染期间调整状态"模式）
  const [prevSelectedAppId, setPrevSelectedAppId] = useState(selectedAppId);
  if (selectedAppId !== prevSelectedAppId) {
    setPrevSelectedAppId(selectedAppId);
    setSelectedFile(null);
    setFileTree(null);
    setLoadingTree(selectedAppId !== null);
  }

  // 初始加载 App 列表 — cancelled-flag 模式避免 effect 内同步 setState
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await getCloudSaveAppSummaries();
        if (cancelled) return;
        setSummaries(list);
        if (list.length > 0) setSelectedAppId(list[0].app_id);
      } catch (e) {
        if (!cancelled) setError(String(e));
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 选中游戏变化时加载文件树 — cancelled-flag 模式
  useEffect(() => {
    if (selectedAppId === null) return;
    let cancelled = false;
    (async () => {
      try {
        const tree = await getCloudSaveFileTree(selectedAppId);
        if (cancelled) return;
        setFileTree(tree);
      } catch (e) {
        if (cancelled) return;
        setError(String(e));
        setFileTree(null);
      } finally {
        if (!cancelled) setLoadingTree(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedAppId]);

  // 获取游戏名称
  const getAppName = useCallback(
    (appId: number): string => {
      const game = games.find((g) => g.appId === appId);
      const name = typeof game?.name === 'string' ? game.name : game?.name?.cn || game?.name?.en;
      return name || `App ${appId}`;
    },
    [games]
  );

  // 统计概览
  const stats = useMemo(() => {
    const totalApps = summaries.length;
    const totalFiles = summaries.reduce((sum, s) => sum + s.file_count, 0);
    const totalSize = summaries.reduce((sum, s) => sum + s.total_size, 0);
    return { totalApps, totalFiles, totalSize };
  }, [summaries]);

  const selectedSummary = summaries.find((s) => s.app_id === selectedAppId);
  const selectedAppName = selectedAppId ? getAppName(selectedAppId) : '';

  // ═══ Loading 状态 ═══
  if (loadingList && summaries.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 size={32} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* ═══ Header ═══ */}
      <header className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/20 to-cyan-500/20 ring-1 ring-sky-500/20">
            <Cloud size={24} className="text-sky-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">云存档管理</h1>
            <p className="text-sm text-muted-foreground">
              浏览 Steam 云存档文件，创建和管理存档备份
            </p>
          </div>
        </div>
        <button
          onClick={loadAppList}
          disabled={loadingList}
          className="flex items-center gap-2 rounded-lg border border-foreground/[0.08] px-3 py-2 text-sm text-foreground/70 transition-colors hover:bg-foreground/[0.04] disabled:opacity-50"
        >
          <RefreshCw size={16} className={loadingList ? 'animate-spin' : ''} />
          刷新
        </button>
      </header>

      {/* ═══ 统计卡片 ═══ */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard
          icon={<Database size={18} />}
          label="云存档游戏数"
          value={stats.totalApps.toString()}
          color="text-cyan-400"
          bg="bg-cyan-500/10"
        />
        <StatCard
          icon={<File size={18} />}
          label="存档文件总数"
          value={stats.totalFiles.toString()}
          color="text-sky-400"
          bg="bg-sky-500/10"
        />
        <StatCard
          icon={<HardDrive size={18} />}
          label="存档总大小"
          value={formatFileSize(stats.totalSize)}
          color="text-violet-400"
          bg="bg-violet-500/10"
        />
      </div>

      {/* ═══ 错误提示 ═══ */}
      {error && (
        <div className="flex items-center gap-3 rounded-lg border border-red-500/20 bg-red-500/[0.04] px-4 py-3">
          <AlertCircle size={20} className="flex-shrink-0 text-red-400" />
          <div className="flex-1">
            <p className="text-sm text-red-400">{error}</p>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-xs text-red-400/60 hover:text-red-400"
          >
            关闭
          </button>
        </div>
      )}

      {/* ═══ 空状态 ═══ */}
      {summaries.length === 0 && !loadingList ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-foreground/[0.08] py-20">
          <Cloud size={48} className="mb-4 text-muted-foreground/30" />
          <h3 className="mb-2 text-lg font-medium text-foreground/60">未发现云存档</h3>
          <p className="max-w-md text-center text-sm text-muted-foreground">
            未在当前 Steam 用户目录下找到任何 remotecache.vdf 文件。
            请确保 Steam 已登录且至少有一款游戏启用了云存档。
          </p>
        </div>
      ) : (
        /* ═══ 主内容区：三栏布局 ═══ */
        <div className="grid grid-cols-12 gap-4">
          {/* 左栏：App 列表 */}
          <div className="col-span-12 md:col-span-4 lg:col-span-3">
            <div className="rounded-xl border border-foreground/[0.06] bg-card/30">
              <div className="border-b border-foreground/[0.06] px-4 py-3">
                <h3 className="text-sm font-semibold text-foreground/90">游戏列表</h3>
                <p className="text-xs text-muted-foreground">{summaries.length} 个有云存档</p>
              </div>
              <div className="max-h-[600px] overflow-y-auto p-2">
                {summaries.map((summary) => {
                  const name = getAppName(summary.app_id);
                  const isSelected = summary.app_id === selectedAppId;
                  return (
                    <button
                      key={summary.app_id}
                      onClick={() => setSelectedAppId(summary.app_id)}
                      className={cn(
                        'mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-all',
                        isSelected
                          ? 'bg-sky-500/10 ring-1 ring-sky-500/20'
                          : 'hover:bg-foreground/[0.04]'
                      )}
                    >
                      <div
                        className={cn(
                          'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg',
                          isSelected ? 'bg-sky-500/15' : 'bg-foreground/[0.04]'
                        )}
                      >
                        <Database
                          size={16}
                          className={isSelected ? 'text-sky-400' : 'text-muted-foreground'}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            'truncate text-sm font-medium',
                            isSelected ? 'text-sky-400' : 'text-foreground/80'
                          )}
                        >
                          {name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {summary.file_count} 个文件 · {formatFileSize(summary.total_size)}
                        </p>
                      </div>
                      {summary.last_sync_time > 0 && (
                        <div className="flex flex-shrink-0 items-center gap-1 text-xs text-muted-foreground/60">
                          <Clock size={12} />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 中栏+右栏：文件树 + 文件操作 + 冲突检测 + 备份 */}
          <div className="col-span-12 md:col-span-8 lg:col-span-9 space-y-4">
            {selectedAppId !== null ? (
              <>
                {/* 文件操作工具栏 */}
                <div className="rounded-xl border border-foreground/[0.06] bg-card/30 p-4">
                  <FileOpsBar
                    appId={selectedAppId}
                    selectedFile={selectedFile}
                    onRefresh={() => loadFileTree(selectedAppId)}
                  />
                </div>

                {/* 文件树 */}
                <div className="rounded-xl border border-foreground/[0.06] bg-card/30">
                  <div className="flex items-center justify-between border-b border-foreground/[0.06] px-4 py-3">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground/90">
                        {selectedAppName}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        App ID: {selectedAppId}
                        {selectedSummary && (
                          <>
                            {' · '}
                            {selectedSummary.file_count} 个文件 ·{' '}
                            {formatFileSize(selectedSummary.total_size)}
                          </>
                        )}
                      </p>
                    </div>
                    {fileTree && (
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span>{fileTree.root_trees.length} 个 Root 分组</span>
                      </div>
                    )}
                  </div>

                  <div className="max-h-[500px] overflow-y-auto p-3">
                    {loadingTree ? (
                      <div className="flex items-center justify-center py-12">
                        <Loader2 size={24} className="animate-spin text-muted-foreground" />
                      </div>
                    ) : fileTree ? (
                      fileTree.root_trees.length > 0 ? (
                        <div className="space-y-2">
                          {fileTree.root_trees.map((rootTree, i) => (
                            <RootTreeSection
                              key={`${rootTree.root}-${i}`}
                              rootTree={rootTree}
                              selectedPath={selectedFile?.path}
                              onSelectFile={setSelectedFile}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="py-8 text-center text-sm text-muted-foreground">
                          该游戏没有云存档文件
                        </div>
                      )
                    ) : (
                      <div className="py-8 text-center text-sm text-muted-foreground">
                        加载失败
                      </div>
                    )}
                  </div>
                </div>

                {/* 冲突检测 */}
                <div className="rounded-xl border border-foreground/[0.06] bg-card/30 p-4">
                  <ConflictPanel
                    appId={selectedAppId}
                    onRefresh={() => loadFileTree(selectedAppId)}
                  />
                </div>

                {/* UFS 配置 */}
                <div className="rounded-xl border border-foreground/[0.06] bg-card/30 p-4">
                  <UfsConfigPanel appId={selectedAppId} />
                </div>

                {/* 备份管理 */}
                <div className="rounded-xl border border-foreground/[0.06] bg-card/30 p-4">
                  <BackupPanel appId={selectedAppId} appName={selectedAppName} />
                </div>
              </>
            ) : (
              <div className="flex h-full min-h-[400px] items-center justify-center rounded-xl border border-dashed border-foreground/[0.08]">
                <div className="text-center">
                  <Cloud size={40} className="mx-auto mb-3 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">从左侧选择一个游戏查看云存档</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 统计卡片组件
// ═══════════════════════════════════════════════════════════════════════════

function StatCard({
  icon,
  label,
  value,
  color,
  bg,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
  bg: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-foreground/[0.06] bg-card/30 px-4 py-3">
      <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', bg, color)}>
        {icon}
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-bold text-foreground/90">{value}</p>
      </div>
    </div>
  );
}

export default CloudSavePage;
