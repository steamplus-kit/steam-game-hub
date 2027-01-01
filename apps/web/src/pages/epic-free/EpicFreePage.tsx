/**
 * Epic 免费赠送游戏页面
 *
 * 功能：
 * 1. KPI 统计卡片（总数/进行中/即将开始/已结束/已领取）
 * 2. 状态筛选 + 搜索 + 排序
 * 3. 双视图切换：卡片网格 + 列表
 * 4. 手动刷新 + JSON 导入
 * 5. 标记已领取状态
 * 6. Epic 商店页面跳转
 */

import { useEffect, useMemo, useCallback, useState } from 'react';
import {
  Gift,
  RefreshCw,
  Search,
  Clock,
  CheckCircle2,
  ChevronUp,
  ChevronDown,
  LayoutGrid,
  List as ListIcon,
  ExternalLink,
  Upload,
  Package,
  Timer,
  CalendarClock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { useEpicFreeStore, useFilteredEpicGames } from '@/store/epicFreeStore';
import type { EpicFreeGame } from '@/services/epic-free-service';

// ═══ 状态标签配置 ═══

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  active: { label: '进行中', color: 'text-emerald-400', bg: 'bg-emerald-500/15' },
  upcoming: { label: '即将开始', color: 'text-blue-400', bg: 'bg-blue-500/15' },
  ended: { label: '已结束', color: 'text-zinc-400', bg: 'bg-zinc-500/15' },
};

// ═══ 日期格式化 ═══

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '未知';
  try {
    return new Date(dateStr).toLocaleDateString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

// ═══ KPI 卡片组件 ═══

function KpiCard({
  icon: Icon,
  label,
  value,
  color,
  bg,
  onClick,
  active,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: number;
  color: string;
  bg: string;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all',
        'border-white/5 bg-white/[0.02] hover:border-white/10 hover:bg-white/[0.04]',
        active && 'ring-1 ring-primary/40 border-primary/30 bg-primary/5',
      )}
    >
      <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg', bg)}>
        <Icon size={18} className={color} />
      </div>
      <div>
        <div className={cn('text-lg font-bold', color)}>{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </div>
    </button>
  );
}

// ═══ 游戏卡片组件 ═══

function GameCard({
  game,
  onToggleClaimed,
}: {
  game: EpicFreeGame;
  onToggleClaimed: (id: number) => void;
}) {
  const statusCfg = STATUS_CONFIG[game.status];

  return (
    <div className="group relative overflow-hidden rounded-xl border border-white/5 bg-white/[0.02] transition-all hover:border-white/10 hover:bg-white/[0.04]">
      {/* 封面 */}
      <div className="relative aspect-[16/9] overflow-hidden bg-zinc-900">
        {game.coverUrl ? (
          <img
            src={game.coverUrl}
            alt={game.title}
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gift size={32} className="text-zinc-600" />
          </div>
        )}
        {/* 状态标签 */}
        <div className="absolute left-2 top-2">
          <Badge className={cn('text-[10px]', statusCfg.bg, statusCfg.color)}>
            {statusCfg.label}
          </Badge>
        </div>
        {/* 已领取标签 */}
        {game.isClaimed && (
          <div className="absolute right-2 top-2">
            <Badge className="bg-emerald-500/20 text-emerald-400 text-[10px]">
              <CheckCircle2 size={10} className="mr-0.5" /> 已领取
            </Badge>
          </div>
        )}
      </div>

      {/* 信息 */}
      <div className="p-3 space-y-2">
        <h3 className="text-sm font-semibold line-clamp-1">{game.title}</h3>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <CalendarClock size={12} />
          <span>
            {formatDate(game.freeStartDate)} - {formatDate(game.freeEndDate)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{game.seller}</span>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={() => onToggleClaimed(game.offerId)}
            >
              {game.isClaimed ? '取消' : '领取'}
            </Button>
            {game.pageSlug && (
              <a
                href={`https://store.epicgames.com/p/${game.pageSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-6 items-center rounded-md px-2 text-xs text-blue-400 hover:bg-blue-500/10"
              >
                <ExternalLink size={10} className="mr-0.5" />
                Epic
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══ 列表行组件 ═══

function GameRow({
  game,
  onToggleClaimed,
}: {
  game: EpicFreeGame;
  onToggleClaimed: (id: number) => void;
}) {
  const statusCfg = STATUS_CONFIG[game.status];

  return (
    <div className="flex items-center gap-4 rounded-lg border border-white/5 bg-white/[0.02] px-4 py-3 transition-all hover:border-white/10 hover:bg-white/[0.04]">
      {/* 缩略图 */}
      <div className="h-10 w-16 flex-shrink-0 overflow-hidden rounded bg-zinc-900">
        {game.coverUrl ? (
          <img src={game.coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gift size={14} className="text-zinc-600" />
          </div>
        )}
      </div>

      {/* 信息 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{game.title}</span>
          <Badge className={cn('flex-shrink-0 text-[10px]', statusCfg.bg, statusCfg.color)}>
            {statusCfg.label}
          </Badge>
          {game.isClaimed && (
            <Badge className="flex-shrink-0 bg-emerald-500/20 text-emerald-400 text-[10px]">
              已领取
            </Badge>
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
          <span>{game.seller}</span>
          <span>
            {formatDate(game.freeStartDate)} - {formatDate(game.freeEndDate)}
          </span>
        </div>
      </div>

      {/* 操作 */}
      <div className="flex flex-shrink-0 gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => onToggleClaimed(game.offerId)}
        >
          {game.isClaimed ? '取消领取' : '标记领取'}
        </Button>
        {game.pageSlug && (
          <a
            href={`https://store.epicgames.com/p/${game.pageSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-7 items-center rounded-md px-2 text-xs text-blue-400 hover:bg-blue-500/10"
          >
            <ExternalLink size={10} className="mr-0.5" />
            Epic
          </a>
        )}
      </div>
    </div>
  );
}

// ═══ 主页面 ═══

export default function EpicFreePage() {
  const {
    stats,
    hydrated,
    loading,
    refreshing,
    error,
    lastSyncedAt,
    filters,
    hydrate,
    refresh,
    setFilters,
    toggleClaimed,
    importJson,
  } = useEpicFreeStore();

  const filteredGames = useFilteredEpicGames();
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    if (!hydrated) void hydrate();
  }, [hydrated, hydrate]);

  const handleImport = useCallback(async () => {
    const el = document.querySelector<HTMLTextAreaElement>('#epic-import-textarea');
    const text = el?.value?.trim();
    if (!text) return;
    try {
      await importJson(text);
      setShowImport(false);
      if (el) el.value = '';
    } catch {
      // error handled in store
    }
  }, [importJson]);

  const lastSyncText = useMemo(() => {
    if (!lastSyncedAt) return '未同步';
    return new Date(lastSyncedAt).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [lastSyncedAt]);

  return (
    <div className="space-y-6 p-6">
      {/* 标题栏 */}
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pink-500/15">
              <Gift size={20} className="text-pink-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Epic 免费赠送</h1>
              <p className="text-sm text-muted-foreground">
                追踪 Epic Games Store 每周免费游戏 · 上次同步: {lastSyncText}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowImport(!showImport)}
            >
              <Upload size={14} className="mr-1" />
              导入
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refresh(true)}
              disabled={refreshing}
            >
              <RefreshCw
                size={14}
                className={cn('mr-1', refreshing && 'animate-spin')}
              />
              刷新
            </Button>
          </div>
        </div>
      </ScrollReveal>

      {/* 导入面板 */}
      {showImport && (
        <ScrollReveal>
          <Card>
            <CardContent className="p-4 space-y-3">
              <p className="text-sm text-muted-foreground">
                粘贴 Epic 免费游戏 JSON 数据（keylol.com 格式）
              </p>
              <textarea
                id="epic-import-textarea"
                className="h-32 w-full rounded-lg border bg-background p-3 text-sm font-mono"
                placeholder='[{"id": 123, "title": "Game Name", ...}]'
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void handleImport()}>
                  导入数据
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setShowImport(false)}>
                  取消
                </Button>
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* KPI 卡片 */}
      {stats && (
        <ScrollReveal>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <KpiCard
              icon={Package}
              label="总数"
              value={stats.total}
              color="text-zinc-300"
              bg="bg-zinc-500/15"
              onClick={() => setFilters({ status: 'all' })}
              active={filters.status === 'all'}
            />
            <KpiCard
              icon={Gift}
              label="进行中"
              value={stats.active}
              color="text-emerald-400"
              bg="bg-emerald-500/15"
              onClick={() => setFilters({ status: 'active' })}
              active={filters.status === 'active'}
            />
            <KpiCard
              icon={Timer}
              label="即将开始"
              value={stats.upcoming}
              color="text-blue-400"
              bg="bg-blue-500/15"
              onClick={() => setFilters({ status: 'upcoming' })}
              active={filters.status === 'upcoming'}
            />
            <KpiCard
              icon={Clock}
              label="已结束"
              value={stats.ended}
              color="text-zinc-400"
              bg="bg-zinc-500/15"
              onClick={() => setFilters({ status: 'ended' })}
              active={filters.status === 'ended'}
            />
            <KpiCard
              icon={CheckCircle2}
              label="已领取"
              value={stats.claimed}
              color="text-amber-400"
              bg="bg-amber-500/15"
            />
          </div>
        </ScrollReveal>
      )}

      {/* 工具栏 */}
      <ScrollReveal>
        <div className="flex flex-wrap items-center gap-3">
          {/* 搜索 */}
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索游戏名称..."
              value={filters.search}
              onChange={(e) => setFilters({ search: e.target.value })}
              className="h-9 w-full rounded-lg border bg-background pl-9 pr-3 text-sm"
            />
          </div>

          {/* 排序 */}
          <select
            value={filters.sortBy}
            onChange={(e) => setFilters({ sortBy: e.target.value as (typeof filters)['sortBy'] })}
            className="h-9 rounded-lg border bg-background px-3 text-sm"
          >
            <option value="freeStartDate">按日期</option>
            <option value="title">按名称</option>
            <option value="status">按状态</option>
          </select>
          <Button
            variant="outline"
            size="sm"
            className="h-9 w-9 p-0"
            onClick={() => setFilters({ sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })}
          >
            {filters.sortDir === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </Button>

          {/* 视图切换 */}
          <div className="flex rounded-lg border">
            <button
              onClick={() => setFilters({ viewMode: 'grid' })}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-l-lg transition-colors',
                filters.viewMode === 'grid' ? 'bg-primary/20 text-primary' : 'text-muted-foreground hover:bg-muted',
              )}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              onClick={() => setFilters({ viewMode: 'list' })}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-r-lg transition-colors',
                filters.viewMode === 'list' ? 'bg-primary/20 text-primary' : 'text-muted-foreground hover:bg-muted',
              )}
            >
              <ListIcon size={14} />
            </button>
          </div>

          {/* 结果计数 */}
          <span className="text-sm text-muted-foreground">
            {filteredGames.length} 个游戏
          </span>
        </div>
      </ScrollReveal>

      {/* 错误提示 */}
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}

      {/* 加载状态 */}
      {loading && !hydrated && (
        <div className="flex items-center justify-center py-20">
          <RefreshCw size={24} className="animate-spin text-muted-foreground" />
        </div>
      )}

      {/* 游戏列表 */}
      {!loading || hydrated ? (
        filteredGames.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Gift size={40} className="mb-4 opacity-20" />
            <p>暂无游戏数据</p>
            <p className="text-sm">点击"刷新"按钮获取最新数据</p>
          </div>
        ) : filters.viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredGames.map((game) => (
              <GameCard key={game.offerId} game={game} onToggleClaimed={toggleClaimed} />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredGames.map((game) => (
              <GameRow key={game.offerId} game={game} onToggleClaimed={toggleClaimed} />
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
