/**
 * 绝版游戏页面
 *
 * 功能：
 * 1. 展示 Steam 绝版游戏统计数据（总数、按类型分布、拥有率分布）
 * 2. 显示用户拥有的绝版游戏收藏
 * 3. 支持按类型、拥有状态、搜索关键词筛选
 * 4. 支持手动刷新数据
 * 5. 稀缺度排序和视觉标记
 * 6. 双视图切换：封面卡片视图（grid）+ 列表视图（虚拟滚动）
 * 7. 分页加载（每页 100 条），避免全量渲染卡顿
 *
 * 性能优化：
 * - 封面视图：grid + 分页（100/页），GameCover 懒加载
 * - 列表视图：虚拟列表 (@tanstack/react-virtual) + 分页
 * - 统计数据从 Store 的 stats 字段读取（由 Dexie 直接计算）
 * - 页面加载仅从 Dexie 读取（毫秒级），后台异步同步网络数据
 */

import { useEffect, useMemo, useCallback, useState, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ShieldAlert,
  RefreshCw,
  Search,
  Filter,
  Gamepad2,
  TrendingDown,
  Award,
  Clock,
  ChevronUp,
  ChevronDown,
  Package,
  AlertTriangle,
  Lock,
  ShoppingCart,
  Zap,
  TestTube2,
  Star,
  BarChart3,
  Users,
  LayoutGrid,
  List as ListIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { GameCover } from '@/components/games/GameCover';
import { PaginationBar } from '@/components/shared/PaginationBar';
import { useDelistedStore } from '@/store/delistedStore';
import { useGameStore } from '@/store/gameStore';
import type { DelistType, DelistedGameData } from '@steam/data-core';
import { DELIST_TYPE_LABELS, DELIST_TYPE_SCARCITY, sortByScarcity } from '@steam/data-core';

// ═══════════════════════════════════════════════════════
// 常量
// ═══════════════════════════════════════════════════════

/** 每页条数 */
const PAGE_SIZE = 100;

/** 虚拟列表每行高度（px） */
const ROW_HEIGHT = 72;

/** 下架类型图标映射 */
const DELIST_TYPE_ICONS: Record<DelistType, React.ComponentType<{ size?: number; className?: string }>> = {
  delisted: ShieldAlert,
  purchase_disabled: Lock,
  retail_only: ShoppingCart,
  f2p_unavailable: Zap,
  test_app: TestTube2,
};

/** KPI 卡片样式 */
const DELIST_TYPE_KPI: Record<DelistType, { bg: string; text: string }> = {
  delisted: { bg: 'bg-red-500/15', text: 'text-red-400' },
  purchase_disabled: { bg: 'bg-orange-500/15', text: 'text-orange-400' },
  retail_only: { bg: 'bg-blue-500/15', text: 'text-blue-400' },
  f2p_unavailable: { bg: 'bg-yellow-500/15', text: 'text-yellow-400' },
  test_app: { bg: 'bg-purple-500/15', text: 'text-purple-400' },
};

/** 稀缺度等级颜色 */
function getScarcityColor(scarcity: number): string {
  if (scarcity >= 5) return 'text-red-400';
  if (scarcity >= 4) return 'text-orange-400';
  if (scarcity >= 3) return 'text-yellow-400';
  if (scarcity >= 2) return 'text-blue-400';
  return 'text-muted-foreground';
}

/** 稀缺度星级显示 */
function getScarcityStars(scarcity: number): number {
  return Math.min(scarcity, 5);
}

// ═══════════════════════════════════════════════════════
// 子组件
// ═══════════════════════════════════════════════════════

/** 稀缺度星级 */
function ScarcityStars({ level, size = 12 }: { level: number; size?: number }) {
  const stars = getScarcityStars(level);
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <Star
          key={i}
          size={size}
          className={cn(
            i < stars ? 'fill-current' : 'opacity-20',
            getScarcityColor(level),
          )}
        />
      ))}
    </div>
  );
}

/** 封面卡片：竖版封面 + 类型 badge + 稀缺度星级 + 名称 + AppID */
function DelistedCoverCard({ game, isOwned }: { game: DelistedGameData; isOwned: boolean }) {
  const TypeIcon = DELIST_TYPE_ICONS[game.delistType];
  const scarcity = DELIST_TYPE_SCARCITY[game.delistType];
  const stars = getScarcityStars(scarcity);
  const kpi = DELIST_TYPE_KPI[game.delistType];

  return (
    <a
      href={`https://store.steampowered.com/app/${game.appId}`}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-lg border bg-card transition-all hover:-translate-y-0.5 hover:shadow-lg',
        isOwned ? 'border-primary/40 ring-1 ring-primary/20' : 'border-border hover:border-primary/50',
      )}
    >
      {/* 封面图 */}
      <div className="relative aspect-[2/3] overflow-hidden bg-muted">
        <GameCover
          appId={game.appId}
          name={game.name}
          variant="portrait"
          className="h-full w-full"
          lazy
        />
        {/* 类型 badge */}
        <div className={cn('absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold backdrop-blur-sm', kpi.bg, kpi.text, 'bg-black/30')}>
          <TypeIcon size={10} className="inline" />
          {DELIST_TYPE_LABELS[game.delistType]}
        </div>
        {/* 已拥有标记 */}
        {isOwned && (
          <div className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded bg-primary/80 px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground backdrop-blur-sm">
            <Gamepad2 size={10} className="inline" />
            已拥有
          </div>
        )}
        {/* 稀缺度星级 */}
        <div className={cn('absolute bottom-1.5 right-1.5 text-xs font-bold drop-shadow-lg', getScarcityColor(scarcity))}>
          {'★'.repeat(stars)}
          <span className="text-muted-foreground/40">{'★'.repeat(5 - stars)}</span>
        </div>
      </div>
      {/* 信息区 */}
      <div className="flex-1 px-2 py-1.5">
        <div className="truncate text-[11px] font-semibold" title={game.name}>
          {game.name}
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[9px] text-muted-foreground">
          <span className="font-mono">#{game.appId}</span>
          <span className="tabular-nums">{game.ownerPercentage.toFixed(2)}%</span>
        </div>
      </div>
    </a>
  );
}

/** 列表行：横版头图 + 类型 badge + 元信息 + 星级 */
function DelistedListRow({ game, isOwned }: { game: DelistedGameData; isOwned: boolean }) {
  const TypeIcon = DELIST_TYPE_ICONS[game.delistType];
  const scarcity = DELIST_TYPE_SCARCITY[game.delistType];
  const stars = getScarcityStars(scarcity);
  const kpi = DELIST_TYPE_KPI[game.delistType];

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg border p-2 transition-colors hover:bg-muted/30',
        isOwned ? 'border-primary/30 bg-primary/5' : 'border-border',
      )}
    >
      {/* 横版封面图 */}
      <a
        href={`https://store.steampowered.com/app/${game.appId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex-shrink-0"
        title="打开 Steam 商店"
      >
        <GameCover
          appId={game.appId}
          name={game.name}
          variant="landscape"
          className="h-8 w-20 rounded"
          lazy
        />
      </a>

      {/* 游戏信息 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-medium">{game.name}</span>
          <span className="shrink-0 text-[9px] font-mono text-muted-foreground">#{game.appId}</span>
          {isOwned && (
            <Badge variant="default" className="shrink-0 text-[9px]">已拥有</Badge>
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-2.5 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock size={10} />
            {game.delistedAt}
          </span>
          <span className="flex items-center gap-1">
            <Users size={10} />
            <span className="tabular-nums">{game.ownerPercentage.toFixed(2)}%</span>
          </span>
          {game.keyshopPrice != null && game.keyshopPrice > 0 && (
            <span className="flex items-center gap-1 text-green-400">
              ${game.keyshopPrice.toFixed(2)}
            </span>
          )}
        </div>
      </div>

      {/* 类型标签 + 星级 */}
      <div className="flex flex-shrink-0 items-center gap-2">
        <span className={cn('inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-bold', kpi.bg, kpi.text)}>
          <TypeIcon size={10} />
          {DELIST_TYPE_LABELS[game.delistType]}
        </span>
        <div className={cn('text-sm', getScarcityColor(scarcity))} title={`${stars} 星`}>
          {'★'.repeat(stars)}
          <span className="text-muted-foreground/30">{'★'.repeat(5 - stars)}</span>
        </div>
      </div>
    </div>
  );
}

/** 虚拟列表游戏列表 */
function VirtualGameList({
  games,
  ownedAppIds,
}: {
  games: DelistedGameData[];
  ownedAppIds: Set<number>;
}) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: games.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });

  if (games.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-border">
        <p className="text-sm text-muted-foreground">没有匹配的游戏</p>
      </div>
    );
  }

  return (
    <div
      ref={parentRef}
      className="h-[600px] overflow-y-auto"
    >
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: '100%',
          position: 'relative',
        }}
      >
        {virtualizer.getVirtualItems().map((virtualItem) => {
          const game = games[virtualItem.index];
          if (!game) return null;

          return (
            <div
              key={game.appId}
              data-index={virtualItem.index}
              ref={virtualizer.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${virtualItem.start}px)`,
              }}
            >
              <div className="pb-2">
                <DelistedListRow game={game} isOwned={ownedAppIds.has(game.appId)} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 类型分布卡片 */
function TypeDistributionCard({
  byType,
  total,
}: {
  byType: Record<DelistType, number>;
  total: number;
}) {
  const types = (Object.entries(byType) as [DelistType, number][])
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <BarChart3 size={16} className="text-primary" />
          <CardTitle className="text-sm">类型分布</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {types.map(([type, count]) => {
          const Icon = DELIST_TYPE_ICONS[type];
          const pct = total > 0 ? (count / total) * 100 : 0;
          return (
            <div key={type} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <Icon size={12} className={getScarcityColor(DELIST_TYPE_SCARCITY[type])} />
                  {DELIST_TYPE_LABELS[type]}
                </span>
                <span className="text-muted-foreground">{count} ({pct.toFixed(1)}%)</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn('h-full rounded-full transition-all', {
                    'bg-red-500': type === 'delisted',
                    'bg-orange-500': type === 'purchase_disabled',
                    'bg-blue-500': type === 'retail_only',
                    'bg-yellow-500': type === 'f2p_unavailable',
                    'bg-purple-500': type === 'test_app',
                  })}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** 用户收藏卡片 */
function UserCollectionCard({
  ownedCount,
  percentageOfLibrary,
  topScarcest,
}: {
  ownedCount: number;
  percentageOfLibrary: number;
  topScarcest: DelistedGameData[];
}) {
  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Package size={16} className="text-primary" />
          <CardTitle className="text-sm">我的绝版收藏</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-2xl font-bold text-primary">{ownedCount}</p>
            <p className="text-xs text-muted-foreground">拥有绝版游戏</p>
          </div>
          <div>
            <p className="text-2xl font-bold">{percentageOfLibrary.toFixed(1)}%</p>
            <p className="text-xs text-muted-foreground">占游戏库比例</p>
          </div>
        </div>

        {topScarcest.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">最稀缺的绝版游戏</p>
            {topScarcest.slice(0, 5).map((game) => (
              <div key={game.appId} className="flex items-center gap-2 text-xs">
                <ScarcityStars level={DELIST_TYPE_SCARCITY[game.delistType]} size={10} />
                <span className="truncate">{game.name}</span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ═══════════════════════════════════════════════════════
// 主组件
// ═══════════════════════════════════════════════════════

export default function DelistedPage() {
  const delistedGames = useDelistedStore((s) => s.delistedGames);
  const userCollection = useDelistedStore((s) => s.userCollection);
  const stats = useDelistedStore((s) => s.stats);
  const hydrated = useDelistedStore((s) => s.hydrated);
  const loading = useDelistedStore((s) => s.loading);
  const refreshing = useDelistedStore((s) => s.refreshing);
  const backgroundSyncing = useDelistedStore((s) => s.backgroundSyncing);
  const error = useDelistedStore((s) => s.error);
  const lastSyncedAt = useDelistedStore((s) => s.lastSyncedAt);
  const isStale = useDelistedStore((s) => s.isStale);
  const filters = useDelistedStore((s) => s.filters);
  const hydrate = useDelistedStore((s) => s.hydrate);
  const refresh = useDelistedStore((s) => s.refresh);
  const setFilters = useDelistedStore((s) => s.setFilters);

  const userGames = useGameStore((s) => s.games);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'cover' | 'list'>('cover');
  const [page, setPage] = useState(1);

  // ── 初始化 ──
  useEffect(() => {
    if (!hydrated && !loading) {
      hydrate();
    }
  }, [hydrated, loading, hydrate]);

  // ── 用户拥有的 AppID 集合 ──
  const ownedAppIds = useMemo(() => {
    return new Set(userGames.map((g) => g.appId));
  }, [userGames]);

  // ── 筛选后的列表（内联实现，避免 store 函数的时序问题） ──
  const filteredGames = useMemo(() => {
    let result = [...delistedGames];

    // 搜索筛选
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      result = result.filter(
        (g) =>
          g.name.toLowerCase().includes(searchLower) ||
          g.appId.toString().includes(searchLower),
      );
    }

    // 下架类型筛选
    if (filters.delistType !== 'all') {
      result = result.filter((g) => g.delistType === filters.delistType);
    }

    // 只显示已拥有（使用组件内 ownedAppIds，与卡片显示一致）
    if (filters.ownedOnly) {
      result = result.filter((g) => ownedAppIds.has(g.appId));
    }

    // 排序
    switch (filters.sortBy) {
      case 'scarcity':
        result = sortByScarcity(result, filters.sortDir);
        break;
      case 'ownerPercentage':
        result.sort((a, b) =>
          filters.sortDir === 'desc'
            ? b.ownerPercentage - a.ownerPercentage
            : a.ownerPercentage - b.ownerPercentage,
        );
        break;
      case 'delistedAt':
        result.sort((a, b) =>
          filters.sortDir === 'desc'
            ? b.delistedAt.localeCompare(a.delistedAt)
            : a.delistedAt.localeCompare(b.delistedAt),
        );
        break;
      case 'name':
        result.sort((a, b) =>
          filters.sortDir === 'desc'
            ? b.name.localeCompare(a.name)
            : a.name.localeCompare(b.name),
        );
        break;
    }

    return result;
  }, [delistedGames, filters, ownedAppIds]);

  // ── 分页 ──
  const totalPages = Math.max(1, Math.ceil(filteredGames.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedGames = useMemo(
    () => filteredGames.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredGames, safePage]
  );

  // ── 筛选/视图变化时重置页码 ──
  useEffect(() => {
    setPage(1);
  }, [filters.search, filters.delistType, filters.ownedOnly, filters.sortBy, filters.sortDir, viewMode]);

  // ── 刷新处理 ──
  const handleRefresh = useCallback(async () => {
    await refresh(true);
  }, [refresh]);

  // ── 格式化更新时间 ──
  const formattedUpdateTime = useMemo(() => {
    if (!lastSyncedAt) return '从未更新';
    try {
      const date = new Date(lastSyncedAt);
      return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '未知';
    }
  }, [lastSyncedAt]);

  // ═══════════════════════════════════════════════════
  // 加载状态
  // ═══════════════════════════════════════════════════

  if (loading && !hydrated) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="mt-4 text-sm text-muted-foreground">正在加载绝版游戏数据...</p>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════
  // 错误状态（无缓存数据时）
  // ═══════════════════════════════════════════════════

  if (error && delistedGames.length === 0) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="text-center">
          <AlertTriangle size={48} className="mx-auto text-destructive" />
          <p className="mt-4 text-sm text-muted-foreground">{error}</p>
          <Button onClick={handleRefresh} className="mt-4" variant="outline" size="sm">
            <RefreshCw size={14} className="mr-2" />
            重试
          </Button>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════
  // 正常渲染
  // ═══════════════════════════════════════════════════

  return (
    <div className="space-y-6 p-6">
      {/* ── 页面标题 ── */}
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-red-500 to-orange-500 shadow-lg">
              <ShieldAlert size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">绝版游戏</h1>
              <p className="text-sm text-muted-foreground">
                Steam 已下架的游戏追踪 · 数据来源 steam-tracker.com
                {isStale && (
                  <span className="ml-2 text-yellow-500">
                    <AlertTriangle size={12} className="mr-1 inline" />
                    数据可能过期
                  </span>
                )}
                {backgroundSyncing && (
                  <span className="ml-2 text-blue-400">
                    <RefreshCw size={12} className="mr-1 inline animate-spin" />
                    后台同步中
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              更新于 {formattedUpdateTime}
            </span>
            <Button
              onClick={handleRefresh}
              disabled={refreshing}
              variant="outline"
              size="sm"
            >
              <RefreshCw size={14} className={cn('mr-2', refreshing && 'animate-spin')} />
              {refreshing ? '同步中...' : '同步数据'}
            </Button>
          </div>
        </div>
      </ScrollReveal>

      {/* ── KPI 筛选卡片（点击筛选类型） ── */}
      <ScrollReveal>
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
          {/* 全部 */}
          <button
            onClick={() => setFilters({ delistType: 'all' })}
            className={cn(
              'rounded-lg border p-2.5 text-left transition-all',
              filters.delistType === 'all'
                ? 'border-primary bg-primary/10'
                : 'border-border bg-card hover:border-primary/40'
            )}
          >
            <div className="flex items-center gap-1.5">
              <div className="inline-flex h-6 w-6 items-center justify-center rounded bg-primary/15 text-primary">
                <Package size={12} />
              </div>
              <span className="truncate text-[10px] text-muted-foreground">绝版总数</span>
            </div>
            <div className="mt-1.5 text-lg font-bold leading-none tabular-nums">
              {(stats?.totalCount ?? 0).toLocaleString()}
            </div>
          </button>

          {/* 各类型 */}
          {(Object.entries(DELIST_TYPE_LABELS) as [DelistType, string][]).map(([type, label]) => {
            const Icon = DELIST_TYPE_ICONS[type];
            const count = stats?.byType[type] ?? 0;
            const kpi = DELIST_TYPE_KPI[type];
            const active = filters.delistType === type;
            return (
              <button
                key={type}
                onClick={() => setFilters({ delistType: type })}
                className={cn(
                  'rounded-lg border p-2.5 text-left transition-all',
                  active
                    ? 'border-primary ring-1 ring-primary/30'
                    : 'border-border bg-card hover:border-primary/40'
                )}
              >
                <div className="flex items-center gap-1.5">
                  <div className={cn('inline-flex h-6 w-6 items-center justify-center rounded', kpi.bg, kpi.text)}>
                    <Icon size={12} />
                  </div>
                  <span className="truncate text-[10px] text-muted-foreground">{label}</span>
                </div>
                <div className="mt-1.5 text-lg font-bold leading-none tabular-nums">
                  {count.toLocaleString()}
                </div>
              </button>
            );
          })}
        </div>
      </ScrollReveal>

      {/* ── 统计卡片 ── */}
      <ScrollReveal>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="border-border bg-card">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-red-500 to-red-600">
                  <TrendingDown size={16} className="text-white" />
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">{(stats?.totalCount ?? 0).toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">绝版游戏总数</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border bg-card">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary/80">
                  <Gamepad2 size={16} className="text-primary-foreground" />
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">{userCollection?.ownedCount ?? 0}</p>
                  <p className="text-xs text-muted-foreground">我拥有的绝版游戏</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border bg-card">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-amber-600">
                  <Award size={16} className="text-white" />
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">{(userCollection?.percentageOfLibrary ?? 0).toFixed(1)}%</p>
                  <p className="text-xs text-muted-foreground">占游戏库比例</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border bg-card">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-rose-600">
                  <ShieldAlert size={16} className="text-white" />
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">{stats?.byType.delisted ?? 0}</p>
                  <p className="text-xs text-muted-foreground">完全下架</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </ScrollReveal>

      {/* ── 搜索 + 筛选工具栏 ── */}
      <ScrollReveal>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* 搜索框 */}
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
              <input
                type="text"
                placeholder="搜索游戏名称或 AppID..."
                value={filters.search}
                onChange={(e) => setFilters({ search: e.target.value })}
                className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary"
              />
            </div>

            {/* 只看已拥有 */}
            <Button
              variant={filters.ownedOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilters({ ownedOnly: !filters.ownedOnly })}
            >
              <Gamepad2 size={14} className="mr-2" />
              只看已拥有
            </Button>

            {/* 排序按钮 */}
            <Button
              variant={showFilters ? 'default' : 'outline'}
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
            >
              <Filter size={14} className="mr-2" />
              筛选
            </Button>

            {/* 视图切换 */}
            <div className="flex items-center rounded-lg border border-border p-0.5 bg-card">
              <button
                onClick={() => setViewMode('cover')}
                className={cn(
                  'p-1.5 rounded transition-colors',
                  viewMode === 'cover'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="封面视图"
              >
                <LayoutGrid size={14} />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={cn(
                  'p-1.5 rounded transition-colors',
                  viewMode === 'list'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="列表视图"
              >
                <ListIcon size={14} />
              </button>
            </div>

            {/* 结果计数 */}
            <span className="text-xs text-muted-foreground">
              共 {filteredGames.length} 款
              {filters.search || filters.delistType !== 'all' || filters.ownedOnly
                ? `（筛选自 ${delistedGames.length} 款）`
                : ''}
            </span>
          </div>

          {/* 展开的筛选面板 */}
          {showFilters && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
              {/* 类型筛选 */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">类型：</span>
                <select
                  value={filters.delistType}
                  onChange={(e) => setFilters({ delistType: e.target.value as DelistType | 'all' })}
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs outline-none"
                >
                  <option value="all">全部类型</option>
                  {(Object.entries(DELIST_TYPE_LABELS) as [DelistType, string][]).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>

              {/* 排序方式 */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">排序：</span>
                <select
                  value={filters.sortBy}
                  onChange={(e) => setFilters({ sortBy: e.target.value as 'scarcity' | 'ownerPercentage' | 'delistedAt' | 'name' })}
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs outline-none"
                >
                  <option value="scarcity">稀缺度</option>
                  <option value="ownerPercentage">拥有率</option>
                  <option value="delistedAt">下架时间</option>
                  <option value="name">名称</option>
                </select>
              </div>

              {/* 排序方向 */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setFilters({ sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })}
                className="h-8 px-2"
              >
                {filters.sortDir === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {filters.sortDir === 'asc' ? '升序' : '降序'}
              </Button>
            </div>
          )}
        </div>
      </ScrollReveal>

      {/* ── 错误提示（有缓存数据时） ── */}
      {error && delistedGames.length > 0 && (
        <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-sm text-yellow-400">
          <AlertTriangle size={14} className="mr-2 inline" />
          {error}（显示缓存数据）
        </div>
      )}

      {/* ── 游戏列表 ── */}
      <ScrollReveal>
        {filteredGames.length === 0 && delistedGames.length === 0 ? (
          <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-border">
            <p className="text-sm text-muted-foreground">
              暂无绝版游戏数据，请点击"同步数据"获取
            </p>
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-border">
            <p className="text-sm text-muted-foreground">没有匹配的游戏</p>
            {(filters.search || filters.delistType !== 'all' || filters.ownedOnly) && (
              <button
                onClick={() => setFilters({ search: '', delistType: 'all', ownedOnly: false })}
                className="ml-2 text-xs text-primary hover:underline"
              >
                清除筛选条件
              </button>
            )}
          </div>
        ) : (
          <>
            {viewMode === 'cover' ? (
              /* ═══ 封面视图：grid 自适应列数 ═══ */
              <div className="rounded-xl border border-border bg-card p-3">
                <div
                  className="grid gap-3"
                  style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}
                >
                  {pagedGames.map((g) => (
                    <DelistedCoverCard key={g.appId} game={g} isOwned={ownedAppIds.has(g.appId)} />
                  ))}
                </div>
              </div>
            ) : (
              /* ═══ 列表视图：虚拟滚动 ═══ */
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <VirtualGameList games={pagedGames} ownedAppIds={ownedAppIds} />
              </div>
            )}

            {/* 分页 */}
            <PaginationBar
              page={safePage}
              totalPages={totalPages}
              total={filteredGames.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />

            {/* 底部统计 */}
            <div className="pt-2 text-center text-xs text-muted-foreground">
              共 {filteredGames.length} 款绝版游戏
              {userCollection && userCollection.ownedCount > 0 && (
                <span> · 你拥有其中 {userCollection.ownedCount} 款</span>
              )}
            </div>
          </>
        )}
      </ScrollReveal>

      {/* ── 类型分布 + 用户收藏 ── */}
      <ScrollReveal>
        <div className="grid gap-4 lg:grid-cols-2">
          {stats && <TypeDistributionCard byType={stats.byType} total={stats.totalCount} />}
          <UserCollectionCard
            ownedCount={userCollection?.ownedCount ?? 0}
            percentageOfLibrary={userCollection?.percentageOfLibrary ?? 0}
            topScarcest={userCollection?.topScarcest ?? []}
          />
        </div>
      </ScrollReveal>
    </div>
  );
}
