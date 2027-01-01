import { useState, useCallback, useEffect } from 'react';
import type { CollectionDiffResult, CollectionDiffModified } from '@steam/data-core';
import type { CollectionBackupInfo } from '../../lib/tauri-commands';
import { GitCompare, X, ChevronDown, ChevronRight, FileText, ArrowRight, Plus, Minus, Edit3, Check, Zap, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { isTauri, getTauriInvoke } from '../../lib/tauri';

/* ──────────────────── 备份文件选择器 ──────────────────── */

function BackupSelector({
  label,
  backups,
  selected,
  onSelect,
  loading,
}: {
  label: string;
  backups: CollectionBackupInfo[];
  selected: string | null;
  onSelect: (filename: string) => void;
  loading: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <select
        value={selected ?? ''}
        onChange={(e) => onSelect(e.target.value)}
        disabled={loading || backups.length === 0}
        className="h-9 rounded-lg border border-border/60 bg-muted/30 px-3 text-sm outline-none transition-colors focus:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value="">{loading ? '加载中...' : backups.length === 0 ? '无可用备份' : '选择备份版本'}</option>
        {backups.map((b) => (
          <option key={b.filename} value={b.filename}>
            {new Date(b.modified_at * 1000).toLocaleString('zh-CN')} ({(b.file_size / 1024).toFixed(1)}KB)
          </option>
        ))}
      </select>
    </div>
  );
}

/* ──────────────────── 差异统计卡片 ──────────────────── */

function DiffSummaryCard({ diff }: { diff: CollectionDiffResult }) {
  const { summary } = diff;
  const cards = [
    { label: '新增分组', value: summary.totalAdded, icon: Plus, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: '删除分组', value: summary.totalRemoved, icon: Minus, color: 'text-red-400', bg: 'bg-red-500/10' },
    { label: '修改分组', value: summary.totalModified, icon: Edit3, color: 'text-amber-400', bg: 'bg-amber-500/10' },
    { label: '未变化', value: summary.totalUnchanged, icon: Check, color: 'text-muted-foreground', bg: 'bg-muted/30' },
    { label: '新增游戏', value: summary.totalAddedGames, icon: Plus, color: 'text-emerald-400', bg: 'bg-emerald-500/5' },
    { label: '删除游戏', value: summary.totalRemovedGames, icon: Minus, color: 'text-red-400', bg: 'bg-red-500/5' },
  ];

  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div key={c.label} className={`rounded-lg ${c.bg} p-3 text-center`}>
            <Icon size={14} className={`mx-auto mb-1 ${c.color}`} />
            <div className={`text-lg font-bold ${c.color}`}>{c.value}</div>
            <div className="text-[10px] text-muted-foreground">{c.label}</div>
          </div>
        );
      })}
    </div>
  );
}

/* ──────────────────── 修改的分组详情（可展开） ──────────────────── */

/** 单个分组内最多渲染的 App ID 数量，超出部分折叠 */
const MAX_VISIBLE_GAME_IDS = 50;

/** 渲染 App ID 列表，超出上限时显示 "+N more" */
function GameIdList({ ids, colorClass, bgClass }: { ids: number[]; colorClass: string; bgClass: string }) {
  if (ids.length === 0) {
    return <span className="text-xs text-muted-foreground/50">无</span>;
  }
  const visible = ids.slice(0, MAX_VISIBLE_GAME_IDS);
  const remaining = ids.length - visible.length;
  return (
    <div className="flex flex-wrap gap-1">
      {visible.map((id) => (
        <span key={id} className={`rounded ${bgClass} px-1.5 py-0.5 text-[11px] ${colorClass}`}>
          {id}
        </span>
      ))}
      {remaining > 0 && (
        <span className="rounded bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted-foreground">
          +{remaining} more
        </span>
      )}
    </div>
  );
}

function ModifiedCollectionItem({
  item,
  index,
  onApplyDiff,
}: {
  item: CollectionDiffModified;
  index: number;
  /** 应用差异到当前分组（同时处理新增和移除） */
  onApplyDiff?: (collectionId: string, addedAppIds: number[], removedAppIds: number[]) => { addedCount: number; removedCount: number };
}) {
  const [expanded, setExpanded] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<{ added: number; removed: number } | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);

  const handleApply = useCallback(async () => {
    if (!onApplyDiff || applying) return;
    setApplying(true);
    setApplyError(null);
    setApplyResult(null);
    try {
      // 同时应用新增和移除的游戏到当前分组
      const result = onApplyDiff(item.id, item.addedGames, item.removedGames);
      if (result.addedCount > 0 || result.removedCount > 0) {
        setApplyResult({ added: result.addedCount, removed: result.removedCount });
      } else {
        setApplyError('无需更新：数据已一致');
      }
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : '应用更新失败');
    } finally {
      setApplying(false);
    }
  }, [onApplyDiff, item.id, item.addedGames, item.removedGames, applying]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className="rounded-lg border border-amber-500/20 bg-amber-500/5 overflow-hidden"
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-amber-500/10"
      >
        {expanded ? <ChevronDown size={16} className="text-muted-foreground" /> : <ChevronRight size={16} className="text-muted-foreground" />}
        <Edit3 size={14} className="text-amber-400" />
        <span className="flex-1 truncate text-sm font-medium text-foreground">{item.name}</span>
        <span className="text-xs text-muted-foreground">
          {item.oldGameCount} → <span className="text-amber-400 font-medium">{item.newGameCount}</span>
        </span>
        <span className="flex gap-1.5">
          {item.addedGames.length > 0 && (
            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
              +{item.addedGames.length}
            </span>
          )}
          {item.removedGames.length > 0 && (
            <span className="rounded-md bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-400">
              -{item.removedGames.length}
            </span>
          )}
        </span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-amber-500/15"
          >
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              {/* 新增的游戏 */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                  <Plus size={12} /> 新增的游戏 ({item.addedGames.length})
                </h4>
                <GameIdList
                  ids={item.addedGames}
                  colorClass="text-emerald-400/80"
                  bgClass="bg-emerald-500/10"
                />
              </div>

              {/* 删除的游戏 */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-red-400">
                  <Minus size={12} /> 删除的游戏 ({item.removedGames.length})
                </h4>
                <GameIdList
                  ids={item.removedGames}
                  colorClass="text-red-400/80"
                  bgClass="bg-red-500/10"
                />
              </div>
            </div>

            {/* 应用差异更新 */}
            {onApplyDiff && (
              <div className="border-t border-amber-500/15 px-4 py-3">
                {applyResult ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-400">
                    <Check size={14} />
                    已应用：新增 {applyResult.added} 款，移除 {applyResult.removed} 款
                  </div>
                ) : applyError ? (
                  <div className="flex items-center gap-2 text-xs text-red-400">
                    <AlertCircle size={14} />
                    {applyError}
                  </div>
                ) : (
                  <button
                    onClick={handleApply}
                    disabled={applying || (item.addedGames.length === 0 && item.removedGames.length === 0)}
                    className="flex items-center gap-2 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-400 ring-1 ring-amber-500/20 transition-all hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Zap size={12} className={applying ? 'animate-pulse' : ''} />
                    {applying ? '应用中...' : '应用差异到当前'}
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ──────────────────── 差异对比视图主体 ──────────────────── */

export interface CollectionDiffViewProps {
  /** 对比当前数据与备份的回调 */
  onCompareWithBackup?: (filename: string) => Promise<CollectionDiffResult>;
  /** 对比两个备份的回调 */
  onCompareBackups?: (oldFilename: string, newFilename: string) => Promise<CollectionDiffResult>;
  /** 应用差异到当前分组（仅当前 vs 备份模式可用） */
  onApplyDiff?: (collectionId: string, addedAppIds: number[], removedAppIds: number[]) => { addedCount: number; removedCount: number };
  onClose?: () => void;
}

export function CollectionDiffView({ onCompareWithBackup, onCompareBackups, onApplyDiff, onClose }: CollectionDiffViewProps) {
  const [backups, setBackups] = useState<CollectionBackupInfo[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [oldBackup, setOldBackup] = useState<string | null>(null);
  const [newBackup, setNewBackup] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<'current_vs_backup' | 'backup_vs_backup'>('current_vs_backup');
  const [diffResult, setDiffResult] = useState<CollectionDiffResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 加载备份列表
  const loadBackups = useCallback(async () => {
    if (!isTauri()) return;
    setLoadingBackups(true);
    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return;
      const result = (await invoke('list_collection_backups')) as CollectionBackupInfo[];
      setBackups(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载备份列表失败');
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  // 首次挂载时加载备份列表（内联以避免 setState-in-effect 警告）
  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    getTauriInvoke().then((invoke) => {
      if (!invoke || cancelled) return;
      invoke('list_collection_backups')
        .then((result) => {
          if (!cancelled) setBackups(result as CollectionBackupInfo[]);
        })
        .catch((e) => {
          if (!cancelled) setError(e instanceof Error ? e.message : '加载备份列表失败');
        });
    });
    return () => { cancelled = true; };
  }, []);

  const handleCompare = useCallback(async () => {
    setError(null);
    setDiffResult(null);
    setComparing(true);
    try {
      let result: CollectionDiffResult;
      if (compareMode === 'current_vs_backup') {
        if (!onCompareWithBackup || !newBackup) throw new Error('请选择一个备份版本');
        result = await onCompareWithBackup(newBackup);
      } else {
        if (!onCompareBackups || !oldBackup || !newBackup) throw new Error('请选择两个备份版本');
        if (oldBackup === newBackup) throw new Error('请选择不同的备份版本');
        result = await onCompareBackups(oldBackup, newBackup);
      }
      setDiffResult(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : '对比失败');
    } finally {
      setComparing(false);
    }
  }, [compareMode, oldBackup, newBackup, onCompareWithBackup, onCompareBackups]);

  return (
    <div className="flex h-full flex-col">
      {/* 头部 */}
      <div className="shrink-0 border-b border-border/60 bg-card px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <GitCompare size={20} className="text-primary" />
            <h2 className="text-lg font-bold">收藏分组差异对比</h2>
          </div>
          {onClose && (
            <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* 对比配置区 */}
      <div className="shrink-0 space-y-3 border-b border-border/60 bg-card/50 p-6">
        {/* 模式切换 */}
        <div className="flex gap-2">
          <button
            onClick={() => { setCompareMode('current_vs_backup'); setDiffResult(null); setOldBackup(null); }}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              compareMode === 'current_vs_backup'
                ? 'bg-primary/15 text-primary ring-1 ring-primary/20'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            当前 vs 备份
          </button>
          <button
            onClick={() => { setCompareMode('backup_vs_backup'); setDiffResult(null); }}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              compareMode === 'backup_vs_backup'
                ? 'bg-primary/15 text-primary ring-1 ring-primary/20'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            备份 vs 备份
          </button>
        </div>

        {/* 选择器 */}
        <div className="flex items-end gap-3">
          {compareMode === 'backup_vs_backup' && (
            <>
              <div className="flex-1">
                <BackupSelector
                  label="旧版本（左）"
                  backups={backups}
                  selected={oldBackup}
                  onSelect={setOldBackup}
                  loading={loadingBackups}
                />
              </div>
              <ArrowRight size={16} className="mb-2 shrink-0 text-muted-foreground" />
            </>
          )}
          <div className="flex-1">
            <BackupSelector
              label={compareMode === 'current_vs_backup' ? '备份版本' : '新版本（右）'}
              backups={backups}
              selected={newBackup}
              onSelect={setNewBackup}
              loading={loadingBackups}
            />
          </div>
          {compareMode === 'current_vs_backup' && (
            <div className="flex items-center gap-1.5 pb-2 text-xs text-muted-foreground">
              <ArrowRight size={16} />
              <span>当前数据</span>
            </div>
          )}
          <button
            onClick={handleCompare}
            disabled={comparing || (compareMode === 'current_vs_backup' ? !newBackup : !oldBackup || !newBackup)}
            className="h-9 shrink-0 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {comparing ? '对比中...' : '开始对比'}
          </button>
        </div>

        {/* 刷新备份列表 */}
        <button onClick={loadBackups} disabled={loadingBackups} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <FileText size={12} />
          {loadingBackups ? '加载中...' : `刷新备份列表 (${backups.length})`}
        </button>
      </div>

      {/* 结果区 */}
      <div className="flex-1 overflow-y-auto p-6">
        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-400 ring-1 ring-red-500/20">
            <X size={16} className="shrink-0" />
            {error}
          </div>
        )}

        {diffResult ? (
          <div className="space-y-4">
            {/* 统计卡片 */}
            <DiffSummaryCard diff={diffResult} />

            {/* 新增的分组 */}
            {diffResult.addedCollections.length > 0 && (
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                  <Plus size={16} /> 新增的分组 ({diffResult.addedCollections.length})
                </h3>
                {diffResult.addedCollections.map((c, i) => (
                  <motion.div key={c.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                    className="flex items-center gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-2.5">
                    <Plus size={14} className="text-emerald-400" />
                    <span className="flex-1 text-sm font-medium text-foreground">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{c.gameCount} 款游戏</span>
                  </motion.div>
                ))}
              </div>
            )}

            {/* 删除的分组 */}
            {diffResult.removedCollections.length > 0 && (
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-red-400">
                  <Minus size={16} /> 删除的分组 ({diffResult.removedCollections.length})
                </h3>
                {diffResult.removedCollections.map((c, i) => (
                  <motion.div key={c.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                    className="flex items-center gap-3 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2.5">
                    <Minus size={14} className="text-red-400" />
                    <span className="flex-1 text-sm font-medium text-foreground/70 line-through">{c.name}</span>
                    <span className="text-xs text-muted-foreground">原 {c.gameCount} 款游戏</span>
                  </motion.div>
                ))}
              </div>
            )}

            {/* 修改的分组 */}
            {diffResult.modifiedCollections.length > 0 && (
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-400">
                  <Edit3 size={16} /> 修改的分组 ({diffResult.modifiedCollections.length})
                </h3>
                {diffResult.modifiedCollections.map((c, i) => (
                  <ModifiedCollectionItem
                    key={c.id}
                    item={c}
                    index={i}
                    onApplyDiff={compareMode === 'current_vs_backup' ? onApplyDiff : undefined}
                  />
                ))}
              </div>
            )}

            {/* 未变化的分组 */}
            {diffResult.unchangedCollections.length > 0 && (
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                  <Check size={16} /> 未变化的分组 ({diffResult.unchangedCollections.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {diffResult.unchangedCollections.map((c) => (
                    <span key={c.id} className="rounded-lg bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
                      {c.name} ({c.gameCount})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* 空结果 */}
            {diffResult.summary.totalAdded === 0 &&
              diffResult.summary.totalRemoved === 0 &&
              diffResult.summary.totalModified === 0 && (
                <div className="flex h-32 flex-col items-center justify-center text-muted-foreground">
                  <Check size={32} className="opacity-30" />
                  <p className="mt-2 text-sm">两个版本完全一致，无差异</p>
                </div>
              )}
          </div>
        ) : (
          !error && (
            <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
              <GitCompare size={40} className="opacity-20" />
              <p className="mt-3 text-sm">选择备份版本后点击"开始对比"</p>
              <p className="mt-1 text-xs text-muted-foreground/60">对比结果将显示四维差异：新增/删除/修改/未变化</p>
            </div>
          )
        )}
      </div>
    </div>
  );
}
