import { useState, useMemo, memo, useCallback, useEffect } from 'react';
import type { CollectionGroup, CollectionSource } from '../../store/gameStore';
import type { GameRecord } from '../../db/types';
import { Search, X, Package, RefreshCw, Check, AlertCircle, Upload, AlertTriangle, Shield, GitCompare } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { isTauri, getTauriInvoke } from '../../lib/tauri';
import { CollectionDiffView } from './CollectionDiffView';

/* ──────────────────────────── SVG 分组图标 ──────────────────────────── */

/** 收藏 - 星形书签 */
function IconFavorite({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor" opacity="0.9" />
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

/** 标签 - 标牌 */
function IconTag({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" fill="currentColor" opacity="0.15" />
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="7" cy="7" r="1.5" fill="currentColor" />
    </svg>
  );
}

/** 手动 - 文件夹加号 */
function IconManual({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2v11z" fill="currentColor" opacity="0.15" />
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2v11z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 11v6M9 14h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** 隐藏 - 带斜线的眼睛 */
function IconHidden({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M14.12 14.12a3 3 0 11-4.24-4.24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M1 1l22 22" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="12" r="3" fill="currentColor" opacity="0.2" />
    </svg>
  );
}

/** 自定义 - 游戏手柄 */
function IconCustom({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M6 11h4M8 9v4M15 12h1M18 11h1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="currentColor" opacity="0.1" />
      <path d="M2 12c0 5.52 4.48 10 10 10s10-4.48 10-10S17.52 2 12 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <path d="M12 2c-5.52 0-10 4.48-10 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** 默认分组图标 */
function IconDefault({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" fill="currentColor" opacity="0.3" stroke="currentColor" strokeWidth="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" fill="currentColor" opacity="0.3" stroke="currentColor" strokeWidth="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" fill="currentColor" opacity="0.4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

const SOURCE_ICON_MAP: Record<CollectionSource, React.ComponentType<{ className?: string }>> = {
  favorite: IconFavorite,
  tag: IconTag,
  manual: IconManual,
  hidden: IconHidden,
  custom: IconCustom,
};

const SOURCE_CONFIG: Record<CollectionSource, { label: string; color: string; bgColor: string; borderColor: string }> = {
  tag: { label: '标签', color: 'text-blue-400', bgColor: 'bg-blue-500/10', borderColor: 'border-blue-500/20' },
  manual: { label: '手动', color: 'text-sky-400', bgColor: 'bg-sky-500/10', borderColor: 'border-sky-500/20' },
  favorite: { label: '收藏', color: 'text-amber-400', bgColor: 'bg-amber-500/10', borderColor: 'border-amber-500/20' },
  hidden: { label: '隐藏', color: 'text-zinc-400', bgColor: 'bg-zinc-500/10', borderColor: 'border-zinc-500/20' },
  custom: { label: '自定义', color: 'text-emerald-400', bgColor: 'bg-emerald-500/10', borderColor: 'border-emerald-500/20' },
};

/* ──────────────────────────── props ──────────────────────────── */

interface GroupViewProps {
  groups: CollectionGroup[];
  selectedGroupId: string | null;
  onToggleFavorite?: (appId: number) => void;
  onGameClick?: (game: GameRecord) => void;
  onImportClick?: () => void;
  onSyncLocal?: () => Promise<{ imported: number; total: number }>;
  onWriteBack?: () => Promise<{
    success: boolean;
    backupPath: string | null;
    bytesWritten: number;
    collectionsCount: number;
    message: string;
  }>;
  /** 差异对比回调 */
  onCompareWithBackup?: (filename: string) => Promise<import('@steam/data-core').CollectionDiffResult>;
  onCompareBackups?: (oldFilename: string, newFilename: string) => Promise<import('@steam/data-core').CollectionDiffResult>;
  /** 应用差异到当前分组回调（同时处理新增和移除） */
  onApplyDiff?: (collectionId: string, addedAppIds: number[], removedAppIds: number[]) => { addedCount: number; removedCount: number };
  /** 从分组移除游戏 */
  onRemoveGameFromCollection?: (collectionId: string, appId: number) => void;
  /** 删除分组 */
  onDeleteCollection?: (collectionId: string) => void;
}

/* ──────────────────── 左侧分组列表项 ──────────────────── */

const GroupListItem = memo(function GroupListItem({
  group,
  isActive,
  onClick,
}: {
  group: CollectionGroup;
  isActive: boolean;
  onClick: () => void;
}) {
  const srcCfg = SOURCE_CONFIG[group.source] ?? SOURCE_CONFIG.tag;
  const SrcIcon = SOURCE_ICON_MAP[group.source] ?? IconDefault;

  return (
    <button
      onClick={onClick}
      className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-all duration-200 ${
        isActive
          ? 'bg-gradient-to-r from-primary/15 to-primary/5 ring-1 ring-primary/30 shadow-lg shadow-primary/5'
          : 'hover:bg-accent/80'
      }`}
    >
      {/* 左侧图标容器 */}
      <div className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${srcCfg.bgColor} ${srcCfg.borderColor} border`}>
        <SrcIcon className={`h-5 w-5 ${srcCfg.color}`} />
        {isActive && (
          <motion.div
            layoutId="activeIndicator"
            className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-card bg-primary"
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          />
        )}
      </div>

      {/* 名称 + 统计 */}
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-medium ${isActive ? 'text-foreground' : 'text-foreground/80'}`}>
          {group.name}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>{group.count} 款游戏</span>
          {group.totalValue > 0 && (
            <>
              <span className="text-muted-foreground/50">·</span>
              <span>¥{group.totalValue.toFixed(0)}</span>
            </>
          )}
        </div>
      </div>

      {/* 来源标签 */}
      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-medium ${srcCfg.bgColor} ${srcCfg.color} ${srcCfg.borderColor} border`}>
        {srcCfg.label}
      </span>
    </button>
  );
});

/* ──────────────────── 游戏卡片 ──────────────────── */

const GroupGameCard = memo(function GroupGameCard({
  game,
  index,
  onToggleFavorite,
  onGameClick,
  onRemoveFromGroup,
}: {
  game: GameRecord;
  index: number;
  onToggleFavorite?: (appId: number) => void;
  onGameClick?: (game: GameRecord) => void;
  onRemoveFromGroup?: (appId: number) => void;
}) {
  const imageUrl = game.appId > 0
    ? `https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`
    : '';
  const gameName = game.name?.cn || game.name?.en || (game.appId > 0 ? `App ${game.appId}` : '未知游戏');

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.03, ease: [0.25, 0.46, 0.45, 0.94] }}
      whileHover={{ y: -3, transition: { duration: 0.2 } }}
      onClick={() => onGameClick?.(game)}
      className="group relative cursor-pointer overflow-hidden rounded-xl border border-border/60 bg-card transition-colors hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5"
    >
      {/* 封面图 */}
      <div className="aspect-video overflow-hidden bg-muted/50">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={gameName}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Package size={32} className="text-muted-foreground/30" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card/90 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      </div>

      {/* 游戏信息 */}
      <div className="p-3">
        <h3 className="line-clamp-1 text-sm font-semibold text-foreground/90 transition-colors group-hover:text-foreground">
          {gameName}
        </h3>
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-muted-foreground">
          {game.playtime !== undefined && game.playtime > 0 && (
            <span>{Math.round(game.playtime / 60)}h</span>
          )}
          {game.rating !== undefined && game.rating > 0 && (
            <span className="text-amber-400">{game.rating}%</span>
          )}
        </div>
      </div>

      {/* 收藏按钮 */}
      {onToggleFavorite && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(game.appId);
          }}
          className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/40 text-white/70 backdrop-blur-sm transition-all hover:bg-black/60 hover:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill={game.isFavorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>
      )}

      {/* 从分组移除按钮 */}
      {onRemoveFromGroup && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemoveFromGroup(game.appId);
          }}
          title="从分组移除"
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/40 text-white/70 opacity-0 backdrop-blur-sm transition-all hover:bg-red-500/80 hover:text-white group-hover:opacity-100"
        >
          <X size={14} />
        </button>
      )}
    </motion.div>
  );
});

/* ──────────────────── 右侧游戏内容区 ──────────────────── */

function GroupContent({
  group,
  onToggleFavorite,
  onGameClick,
  onRemoveFromGroup,
  onDeleteGroup,
}: {
  group: CollectionGroup;
  onToggleFavorite?: (appId: number) => void;
  onGameClick?: (game: GameRecord) => void;
  onRemoveFromGroup?: (appId: number) => void;
  onDeleteGroup?: (groupId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const filteredGames = useMemo(() => {
    if (!search.trim()) return group.games;
    const q = search.toLowerCase();
    return group.games.filter((g) => {
      const name = g.name?.cn || g.name?.en || '';
      return name.toLowerCase().includes(q) || String(g.appId).includes(q);
    });
  }, [group.games, search]);

  const srcCfg = SOURCE_CONFIG[group.source] ?? SOURCE_CONFIG.tag;
  const SrcIcon = SOURCE_ICON_MAP[group.source] ?? IconDefault;
  const isBuiltin = group.source === 'favorite' || group.source === 'hidden';

  return (
    <div className="flex h-full flex-col">
      {/* 分组头部 */}
      <div className="shrink-0 border-b border-border/60 bg-gradient-to-r from-card to-card/80 px-6 py-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${srcCfg.bgColor} ${srcCfg.borderColor} border`}>
              <SrcIcon className={`h-6 w-6 ${srcCfg.color}`} />
            </div>
            <div>
              <h2 className="text-xl font-bold">{group.name}</h2>
              <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Package size={12} />
                  {group.count} 款游戏
                </span>
                {group.totalValue > 0 && <span>¥{group.totalValue.toFixed(0)}</span>}
                {group.avgRating > 0 && <span className="text-amber-400">{group.avgRating}% 好评</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* 搜索 */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索游戏..."
                className="h-8 w-48 rounded-lg border border-border/60 bg-muted/30 pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/50 focus:border-primary/50 focus:bg-muted/50"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <X size={12} />
                </button>
              )}
            </div>

            {/* 删除分组按钮 */}
            {onDeleteGroup && !isBuiltin && (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                title="删除分组"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/15 hover:text-red-400"
              >
                <AlertTriangle size={16} />
              </button>
            )}
          </div>
        </div>

        {/* 删除确认面板 */}
        <AnimatePresence>
          {showDeleteConfirm && onDeleteGroup && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3 overflow-hidden rounded-lg border border-red-500/30 bg-red-500/5 p-3"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-400" />
                <div className="flex-1 text-[11px] text-foreground/80">
                  <p className="font-medium">确认删除分组「{group.name}」？</p>
                  <p className="mt-1 text-muted-foreground">此操作不可撤销，分组内的 {group.count} 款游戏将从此分组移除（不会从游戏库删除）。</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    className="rounded-md bg-muted/50 px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => { onDeleteGroup(group.id); setShowDeleteConfirm(false); }}
                    className="rounded-md bg-red-500 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-red-600"
                  >
                    确认删除
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 游戏网格 */}
      <div className="flex-1 overflow-y-auto p-6">
        {filteredGames.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredGames.map((game, index) => (
              <GroupGameCard
                key={game.appId}
                game={game}
                index={index}
                onToggleFavorite={onToggleFavorite}
                onGameClick={onGameClick}
                onRemoveFromGroup={onRemoveFromGroup}
              />
            ))}
          </div>
        ) : (
          <div className="flex h-48 flex-col items-center justify-center text-muted-foreground">
            <Search size={32} className="opacity-30" />
            <p className="mt-2 text-sm">未找到匹配的游戏</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ──────────────────── 空内容区 ──────────────────── */

function EmptyContent({ onImportClick }: { onImportClick?: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <svg viewBox="0 0 80 80" className="h-20 w-20 text-muted-foreground/20">
        <rect x="8" y="8" width="28" height="28" rx="6" fill="currentColor" opacity="0.3" />
        <rect x="44" y="8" width="28" height="28" rx="6" fill="currentColor" opacity="0.5" />
        <rect x="8" y="44" width="28" height="28" rx="6" fill="currentColor" opacity="0.5" />
        <rect x="44" y="44" width="28" height="28" rx="6" fill="currentColor" opacity="0.7" />
      </svg>
      <p className="mt-4 text-sm font-medium text-muted-foreground">选择左侧分组查看游戏</p>
      <p className="mt-1 text-xs text-muted-foreground/60">点击左侧分组列表中的任意分组</p>
      {onImportClick && (
        <button onClick={onImportClick} className="mt-6 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:bg-primary/90">
          导入分组数据
        </button>
      )}
    </div>
  );
}

/* ──────────────────── 分组视图主体 ──────────────────── */

export function GroupView({
  groups,
  selectedGroupId,
  onToggleFavorite,
  onGameClick,
  onImportClick,
  onSyncLocal,
  onWriteBack,
  onCompareWithBackup,
  onCompareBackups,
  onApplyDiff,
  onRemoveGameFromCollection,
  onDeleteCollection,
}: GroupViewProps) {
  const [activeGroupId, setActiveGroupId] = useState<string | null>(selectedGroupId);
  const [sourceFilter, setSourceFilter] = useState<CollectionSource | 'all'>('all');
  const [leftSearch, setLeftSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ imported: number; total: number } | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // 回写相关状态
  const [writing, setWriting] = useState(false);
  const [writeResult, setWriteResult] = useState<{
    collectionsCount: number;
    bytesWritten: number;
    backupPath: string | null;
  } | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [showWriteConfirm, setShowWriteConfirm] = useState(false);
  const [steamRunning, setSteamRunning] = useState<boolean | null>(null);

  // 差异对比视图状态
  const [showDiffView, setShowDiffView] = useState(false);

  // 检测 Steam 运行状态
  useEffect(() => {
    if (!isTauri() || !onWriteBack) return;
    let cancelled = false;
    getTauriInvoke().then((invoke) => {
      if (!invoke || cancelled) return;
      invoke('check_steam_running')
        .then((running) => { if (!cancelled) setSteamRunning(running as boolean); })
        .catch(() => { if (!cancelled) setSteamRunning(null); });
    });
    return () => { cancelled = true; };
  }, [onWriteBack]);

  const handleSync = useCallback(async () => {
    if (!onSyncLocal || syncing) return;
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const result = await onSyncLocal();
      setSyncResult(result);
      setTimeout(() => setSyncResult(null), 3000);
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : '同步失败');
      setTimeout(() => setSyncError(null), 5000);
    } finally {
      setSyncing(false);
    }
  }, [onSyncLocal, syncing]);

  const handleWriteBack = useCallback(async () => {
    if (!onWriteBack || writing) return;
    setWriting(true);
    setWriteError(null);
    setWriteResult(null);
    setShowWriteConfirm(false);
    try {
      const result = await onWriteBack();
      setWriteResult({
        collectionsCount: result.collectionsCount,
        bytesWritten: result.bytesWritten,
        backupPath: result.backupPath,
      });
      setTimeout(() => setWriteResult(null), 5000);
    } catch (e) {
      setWriteError(e instanceof Error ? e.message : '回写失败');
      setTimeout(() => setWriteError(null), 6000);
    } finally {
      setWriting(false);
    }
  }, [onWriteBack, writing]);

  const filteredGroups = useMemo(() => {
    let result = groups;
    if (sourceFilter !== 'all') result = result.filter((g) => g.source === sourceFilter);
    if (leftSearch.trim()) {
      const q = leftSearch.toLowerCase();
      result = result.filter((g) => g.name.toLowerCase().includes(q));
    }
    return result;
  }, [groups, sourceFilter, leftSearch]);

  const activeGroup = useMemo(() => groups.find((g) => g.id === activeGroupId) ?? null, [groups, activeGroupId]);

  const summary = useMemo(() => {
    const uniqueAppIds = new Set<number>();
    let totalValue = 0;
    for (const g of groups) {
      totalValue += g.totalValue;
      for (const appId of g.appIds) uniqueAppIds.add(appId);
    }
    return { totalGroups: groups.length, uniqueGames: uniqueAppIds.size, totalValue };
  }, [groups]);

  if (groups.length === 0) {
    return (
      <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-border/60 bg-card/50">
        <svg viewBox="0 0 80 80" className="h-16 w-16 text-muted-foreground/25">
          <rect x="8" y="8" width="28" height="28" rx="6" fill="currentColor" opacity="0.3" />
          <rect x="44" y="8" width="28" height="28" rx="6" fill="currentColor" opacity="0.5" />
          <rect x="8" y="44" width="28" height="28" rx="6" fill="currentColor" opacity="0.5" />
          <rect x="44" y="44" width="28" height="28" rx="6" fill="currentColor" opacity="0.7" />
        </svg>
        <p className="mt-3 text-sm text-muted-foreground">暂无分组数据</p>
        <p className="mt-1 text-xs text-muted-foreground/60">导入 Steam 云存档中的收藏分组</p>
        {onImportClick && (
          <button onClick={onImportClick} className="mt-4 rounded-xl bg-primary px-5 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:bg-primary/90">
            导入分组数据
          </button>
        )}
      </div>
    );
  }

  const sourceOptions: Array<{ value: CollectionSource | 'all'; label: string }> = [
    { value: 'all', label: '全部' },
    { value: 'favorite', label: '收藏' },
    { value: 'tag', label: '标签' },
    { value: 'manual', label: '手动' },
    { value: 'hidden', label: '隐藏' },
    { value: 'custom', label: '自定义' },
  ];

  return (
    <div className="relative flex h-[calc(100vh-220px)] overflow-hidden rounded-xl border border-border/60 bg-card shadow-xl shadow-black/5">
      {/* 差异对比覆盖层 */}
      <AnimatePresence>
        {showDiffView && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 bg-card"
          >
            <CollectionDiffView
              onCompareWithBackup={onCompareWithBackup}
              onCompareBackups={onCompareBackups}
              onApplyDiff={onApplyDiff}
              onClose={() => setShowDiffView(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>
      {/* ═══ 左侧边栏 ═══ */}
      <div className="flex w-72 shrink-0 flex-col border-r border-border/60 bg-card/50 backdrop-blur-sm">
        {/* 汇总统计 */}
        <div className="grid grid-cols-2 gap-1 border-b border-border/60 p-4">
          <div className="rounded-lg bg-muted/30 p-2 text-center">
            <div className="text-lg font-bold text-primary">{summary.totalGroups}</div>
            <div className="text-[10px] text-muted-foreground">分组</div>
          </div>
          <div className="rounded-lg bg-muted/30 p-2 text-center">
            <div className="text-lg font-bold text-amber-400">¥{summary.totalValue.toFixed(0)}</div>
            <div className="text-[10px] text-muted-foreground">价值</div>
          </div>
        </div>

        {/* 本地同步按钮 */}
        {isTauri() && onSyncLocal && (
          <div className="border-b border-border/60 px-4 py-3 space-y-2">
            <button
              onClick={handleSync}
              disabled={syncing}
              className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-all ${
                syncing
                  ? 'bg-muted text-muted-foreground cursor-not-allowed'
                  : syncResult
                    ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/20'
                    : syncError
                      ? 'bg-red-500/15 text-red-400 ring-1 ring-red-500/20'
                      : 'bg-primary/10 text-primary ring-1 ring-primary/20 hover:bg-primary/20'
              }`}
            >
              {syncing ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  同步中...
                </>
              ) : syncResult ? (
                <>
                  <Check size={14} />
                  已同步 {syncResult.imported} 个分组
                </>
              ) : syncError ? (
                <>
                  <AlertCircle size={14} />
                  {syncError}
                </>
              ) : (
                <>
                  <RefreshCw size={14} />
                  从 Steam 本地同步
                </>
              )}
            </button>
            <p className="text-center text-[10px] text-muted-foreground/60">
              读取 Steam 云存档本地备份
            </p>
          </div>
        )}

        {/* 回写到 Steam 按钮 */}
        {isTauri() && onWriteBack && (
          <div className="border-b border-border/60 px-4 py-3 space-y-2">
            {/* Steam 运行状态警告 */}
            {steamRunning === true && !showWriteConfirm && !writing && !writeResult && !writeError && (
              <div className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-400 ring-1 ring-amber-500/20">
                <AlertTriangle size={11} className="shrink-0" />
                <span>Steam 正在运行，回写可能被覆盖</span>
              </div>
            )}

            {/* 确认回写面板 */}
            <AnimatePresence>
              {showWriteConfirm && !writing && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <Shield size={14} className="mt-0.5 shrink-0 text-primary" />
                    <div className="text-[11px] text-foreground/80">
                      <p className="font-medium">确认回写到 Steam 云存档？</p>
                      <p className="mt-1 text-muted-foreground">
                        将写入 {groups.length} 个分组到本地云存档文件。
                        {steamRunning === true && ' 建议先关闭 Steam。'}
                      </p>
                      <p className="mt-1 text-muted-foreground/70">
                        原文件将自动备份（保留最近 5 个备份）。
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setShowWriteConfirm(false)}
                      className="flex-1 rounded-md bg-muted/50 px-2 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted"
                    >
                      取消
                    </button>
                    <button
                      onClick={handleWriteBack}
                      className="flex-1 rounded-md bg-primary px-2 py-1.5 text-[11px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      确认回写
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* 回写按钮 */}
            {!showWriteConfirm && (
              <button
                onClick={() => { setShowWriteConfirm(true); setWriteError(null); setWriteResult(null); }}
                disabled={writing}
                className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-all ${
                  writing
                    ? 'bg-muted text-muted-foreground cursor-not-allowed'
                    : writeResult
                      ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/20'
                      : writeError
                        ? 'bg-red-500/15 text-red-400 ring-1 ring-red-500/20'
                        : 'bg-accent text-foreground ring-1 ring-border/60 hover:bg-accent/80'
                }`}
              >
                {writing ? (
                  <>
                    <Upload size={14} className="animate-pulse" />
                    回写中...
                  </>
                ) : writeResult ? (
                  <>
                    <Check size={14} />
                    已回写 {writeResult.collectionsCount} 个分组
                  </>
                ) : writeError ? (
                  <>
                    <AlertCircle size={14} />
                    <span className="truncate">{writeError}</span>
                  </>
                ) : (
                  <>
                    <Upload size={14} />
                    回写到 Steam
                  </>
                )}
              </button>
            )}

            {/* 回写成功详情 */}
            {writeResult && (
              <div className="rounded-lg bg-emerald-500/5 px-2.5 py-1.5 text-[10px] text-emerald-400/80">
                <p>{writeResult.bytesWritten} 字节已写入</p>
                {writeResult.backupPath && (
                  <p className="mt-0.5 text-muted-foreground/60 truncate">
                    备份: {writeResult.backupPath.split(/[\\/]/).pop()}
                  </p>
                )}
              </div>
            )}

            {!showWriteConfirm && !writeResult && !writeError && (
              <p className="text-center text-[10px] text-muted-foreground/60">
                将分组变更写入 Steam 本地文件
              </p>
            )}
          </div>
        )}

        {/* 差异对比按钮 */}
        {isTauri() && (onCompareWithBackup || onCompareBackups) && (
          <div className="border-b border-border/60 px-4 py-3">
            <button
              onClick={() => setShowDiffView(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-foreground ring-1 ring-border/60 transition-all hover:bg-accent/80"
            >
              <GitCompare size={14} />
              差异对比
            </button>
            <p className="mt-1.5 text-center text-[10px] text-muted-foreground/60">
              对比备份版本间的变更
            </p>
          </div>
        )}

        {/* 搜索 */}
        <div className="px-3 pt-3">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input type="text" value={leftSearch} onChange={(e) => setLeftSearch(e.target.value)} placeholder="搜索分组..." className="h-8 w-full rounded-lg border border-border/60 bg-muted/30 pl-8 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/50 focus:border-primary/50 focus:bg-muted/50" />
          </div>
        </div>

        {/* 来源筛选 */}
        <div className="flex flex-wrap gap-1 px-3 pt-2.5">
          {sourceOptions.map((opt) => (
            <button key={opt.value} onClick={() => setSourceFilter(opt.value)} className={`rounded-md px-2 py-1 text-[11px] font-medium transition-all ${sourceFilter === opt.value ? 'bg-primary/15 text-primary ring-1 ring-primary/20' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}>
              {opt.label}
            </button>
          ))}
        </div>

        {/* 分组列表 */}
        <div className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          <AnimatePresence mode="popLayout">
            {filteredGroups.map((group) => (
              <motion.div key={group.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
                <GroupListItem group={group} isActive={activeGroupId === group.id} onClick={() => setActiveGroupId(activeGroupId === group.id ? null : group.id)} />
              </motion.div>
            ))}
          </AnimatePresence>
          {filteredGroups.length === 0 && <div className="flex h-24 items-center justify-center text-xs text-muted-foreground">无匹配分组</div>}
        </div>
      </div>

      {/* ═══ 右侧内容区 ═══ */}
      <div className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {activeGroup ? (
            <motion.div key={activeGroup.id} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25 }} className="h-full">
              <GroupContent
                group={activeGroup}
                onToggleFavorite={onToggleFavorite}
                onGameClick={onGameClick}
                onRemoveFromGroup={onRemoveGameFromCollection ? (appId) => onRemoveGameFromCollection(activeGroup.id, appId) : undefined}
                onDeleteGroup={onDeleteCollection}
              />
            </motion.div>
          ) : (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
              <EmptyContent onImportClick={onImportClick} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
