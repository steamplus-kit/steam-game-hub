/**
 * 游戏兼容性列表
 *
 * 展示每款游戏在当前 PC 配置下的兼容性分析结果：
 * 预测画质、FPS 范围、瓶颈组件、需求达标情况与兼容性分数。
 *
 * 支持搜索、排序和画质筛选。
 */

import { useState, useMemo } from 'react';
import { Search, ChevronDown, Image as ImageIcon, Cpu, Zap, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { GameCompatibility, QualityPreset, BottleneckType } from '@/types/hardware';

interface GameCompatibilityListProps {
  results: GameCompatibility[];
}

const PAGE_SIZE = 20;

type SortKey = 'score' | 'name' | 'fps';
type QualityFilter = 'all' | QualityPreset | 'no-data';

const QUALITY_COLORS: Record<QualityFilter, string> = {
  all: '#2563eb',
  ultra: '#00d2d3',
  high: '#54a0ff',
  medium: '#feca57',
  low: '#ff9f43',
  unplayable: '#ee5253',
  'no-data': '#778ca3',
};

const QUALITY_LABELS: Record<QualityFilter, string> = {
  all: '全部',
  ultra: '极致',
  high: '高',
  medium: '中',
  low: '低',
  unplayable: '不可玩',
  'no-data': '无数据',
};

const BOTTLENECK_LABELS: Record<BottleneckType, string> = {
  gpu: 'GPU',
  cpu: 'CPU',
  ram: 'RAM',
  storage: '存储',
  none: '无',
};

const FILTER_PILLS: QualityFilter[] = ['all', 'ultra', 'high', 'medium', 'low', 'unplayable', 'no-data'];

const selectClass =
  'h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

function getScoreColor(score: number): string {
  if (score >= 80) return 'text-emerald-500';
  if (score >= 60) return 'text-primary';
  if (score >= 40) return 'text-amber-500';
  return 'text-red-500';
}

function getGameQualityFilter(game: GameCompatibility): QualityFilter {
  if (!game.hasRequirements) return 'no-data';
  return game.predictedQuality;
}

export function GameCompatibilityList({ results }: GameCompatibilityListProps) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const filtered = useMemo(() => {
    let list = results;

    // 搜索过滤
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((g) => g.name.toLowerCase().includes(q));
    }

    // 画质过滤
    if (qualityFilter !== 'all') {
      list = list.filter((g) => getGameQualityFilter(g) === qualityFilter);
    }

    // 排序
    const sorted = [...list];
    switch (sortKey) {
      case 'score':
        sorted.sort((a, b) => b.score - a.score);
        break;
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
        break;
      case 'fps':
        sorted.sort((a, b) => b.predictedFPS.avg - a.predictedFPS.avg);
        break;
    }

    return sorted;
  }, [results, search, sortKey, qualityFilter]);

  const visibleGames = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
      {/* 工具栏 */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* 搜索框 */}
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="搜索游戏..."
            className={cn(selectClass, 'w-full pl-9')}
          />
        </div>

        {/* 排序下拉 */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">排序</span>
          <div className="relative">
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className={cn(selectClass, 'appearance-none pr-8')}
            >
              <option value="score">兼容性分数</option>
              <option value="name">游戏名称</option>
              <option value="fps">平均 FPS</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          </div>
        </div>
      </div>

      {/* 画质筛选药丸 */}
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTER_PILLS.map((pill) => {
          const active = qualityFilter === pill;
          const color = QUALITY_COLORS[pill];
          return (
            <button
              key={pill}
              onClick={() => {
                setQualityFilter(pill);
                setVisibleCount(PAGE_SIZE);
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                active
                  ? 'text-white'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted',
              )}
              style={active ? { backgroundColor: color, borderColor: color } : undefined}
            >
              {QUALITY_LABELS[pill]}
            </button>
          );
        })}
      </div>

      {/* 游戏列表 */}
      {visibleGames.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <ImageIcon className="mb-2 h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">未找到匹配的游戏</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleGames.map((game) => (
            <GameCompatibilityRow key={game.appId} game={game} />
          ))}
        </div>
      )}

      {/* 加载更多 */}
      {hasMore && (
        <div className="mt-4 flex justify-center">
          <button
            onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            className="rounded-lg border border-border bg-card px-6 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            加载更多
          </button>
        </div>
      )}

      {/* 统计信息 */}
      <div className="mt-3 text-center text-xs text-muted-foreground">
        共 {filtered.length} 款游戏{search.trim() || qualityFilter !== 'all' ? `（已筛选）` : ''}
      </div>
    </div>
  );
}

function GameCompatibilityRow({ game }: { game: GameCompatibility }) {
  const qualityFilter = getGameQualityFilter(game);
  const qualityColor = QUALITY_COLORS[qualityFilter];
  const qualityLabel = QUALITY_LABELS[qualityFilter];
  const scoreColor = getScoreColor(game.score);

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-2.5 transition-colors hover:bg-muted/50">
      {/* 封面图 */}
      <div className="h-[28px] w-[112px] shrink-0 overflow-hidden rounded bg-muted">
        {game.headerImage ? (
          <img
            src={game.headerImage}
            alt={game.name}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <ImageIcon className="h-3.5 w-3.5 text-muted-foreground/50" />
          </div>
        )}
      </div>

      {/* 游戏信息 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">{game.name}</span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
          {/* FPS 范围 */}
          <span>
            FPS{' '}
            <span className="font-medium text-foreground">
              {game.predictedFPS.min}–{game.predictedFPS.max}
            </span>
          </span>
          {/* 瓶颈 */}
          {game.bottleneck !== 'none' && (
            <span className="flex items-center gap-0.5">
              <Zap className="h-2.5 w-2.5 text-amber-500" />
              瓶颈 {BOTTLENECK_LABELS[game.bottleneck]}
            </span>
          )}
          {/* 需求达标状态 */}
          {game.hasRequirements ? (
            <span className="flex items-center gap-0.5">
              {game.recommendedStatus.met ? (
                <>
                  <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500" />
                  推荐达标
                </>
              ) : game.minimumStatus.met ? (
                <>
                  <CheckCircle2 className="h-2.5 w-2.5 text-amber-500" />
                  最低达标
                </>
              ) : (
                <>
                  <XCircle className="h-2.5 w-2.5 text-red-500" />
                  未达标
                </>
              )}
            </span>
          ) : (
            <span className="flex items-center gap-0.5">
              <Cpu className="h-2.5 w-2.5 text-muted-foreground/50" />
              无需求数据
            </span>
          )}
        </div>
      </div>

      {/* 画质徽章 */}
      <span
        className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold text-white"
        style={{ backgroundColor: qualityColor }}
      >
        {qualityLabel}
      </span>

      {/* 兼容性分数 */}
      <div className="shrink-0 text-right">
        <div className={cn('text-lg font-bold tabular-nums', scoreColor)}>{game.score}</div>
        <div className="text-[9px] text-muted-foreground">分数</div>
      </div>
    </div>
  );
}
