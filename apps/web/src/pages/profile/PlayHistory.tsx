/**
 * 游玩历史页面
 *
 * 展示玩家的游玩历史记录，包括：
 * - 时间线视图（按日期分组）
 * - 每个条目显示：游戏名、游玩时长、解锁成就数
 * - 筛选器（按游戏、按日期范围）
 *
 * 使用 FeatureGate 包裹，需要 "player-history" 功能开关
 */

import { useState, useMemo, useCallback } from 'react';
import {
  useGameStore,
  useAchievementStore,
  usePlaytimeStore,
} from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { FeatureGate } from '@/components/FeatureGate';
import {
  Calendar,
  Gamepad2,
  Clock,
  Trophy,
  Filter,
  ChevronDown,
  ChevronUp,
  Search,
  X,
  ChevronsDown,
} from 'lucide-react';
import {
  calculatePlayHistory,
  formatPlaytime,
  formatDateCN,
  formatRelativeTime,
  toPlaytimeRecords,
} from '@/services/player-statistics';
import type { PlayHistoryEntry, PlayHistoryFilter } from '@/services/player-statistics';

/* ── 分页配置 ── */
const INITIAL_PAGE_SIZE = 10;
const PAGE_INCREMENT = 10;

/* ── 主组件 ── */
export default function PlayHistory() {
  return (
    <FeatureGate feature="player-history">
      <PlayHistoryContent />
    </FeatureGate>
  );
}

/* ── 内容组件 ── */
function PlayHistoryContent() {
  const { games } = useGameStore();
  const achievementRecords = useAchievementStore((s) => s.records);
  const { summaryRecords } = usePlaytimeStore();

  /* ── 筛选状态 ── */
  const [filter, setFilter] = useState<PlayHistoryFilter>({});
  const [showFilters, setShowFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(INITIAL_PAGE_SIZE);

  /* ── 加载更多 ── */
  const loadMore = useCallback(() => {
    setVisibleCount(prev => prev + PAGE_INCREMENT);
  }, []);

  /* ── 筛选变化时重置分页 ── */
  const updateFilter = useCallback((next: PlayHistoryFilter) => {
    setFilter(next);
    setVisibleCount(INITIAL_PAGE_SIZE);
  }, []);

  const updateSearchQuery = useCallback((q: string) => {
    setSearchQuery(q);
    setVisibleCount(INITIAL_PAGE_SIZE);
  }, []);

  /* ── 游玩历史数据 ── */
  const allHistory = useMemo(() => {
    return calculatePlayHistory(games, toPlaytimeRecords(summaryRecords), achievementRecords);
  }, [games, summaryRecords, achievementRecords]);

  /* ── 筛选后的历史记录 ── */
  const filteredHistory = useMemo(() => {
    let result = allHistory;

    // 按游戏筛选
    if (filter.appId) {
      result = result.filter(entry => entry.appId === filter.appId);
    }

    // 按日期范围筛选
    if (filter.startDate) {
      result = result.filter(entry => entry.date >= filter.startDate!);
    }
    if (filter.endDate) {
      result = result.filter(entry => entry.date <= filter.endDate!);
    }

    // 按搜索词筛选
    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      result = result.filter(entry =>
        entry.gameName.toLowerCase().includes(query)
      );
    }

    return result;
  }, [allHistory, filter, searchQuery]);

  /* ── 按日期分组 ── */
  const groupedHistory = useMemo(() => {
    const groups = new Map<string, PlayHistoryEntry[]>();

    for (const entry of filteredHistory) {
      const date = entry.date;
      if (!groups.has(date)) {
        groups.set(date, []);
      }
      groups.get(date)!.push(entry);
    }

    // 转换为数组并按日期降序排序
    return Array.from(groups.entries())
      .sort(([a], [b]) => b.localeCompare(a));
  }, [filteredHistory]);

  /* ── 分页截取 ── */
  const visibleGroups = useMemo(() => {
    return groupedHistory.slice(0, visibleCount);
  }, [groupedHistory, visibleCount]);

  const hasMore = visibleCount < groupedHistory.length;
  const remainingCount = groupedHistory.length - visibleCount;

  /* ── 可选游戏列表（用于筛选器） ── */
  const availableGames = useMemo(() => {
    const gameSet = new Set(allHistory.map(h => h.appId));
    return games
      .filter(g => gameSet.has(g.appId))
      .map(g => ({
        appId: g.appId,
        name: g.name?.cn || g.name?.en || `游戏 ${g.appId}`,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [games, allHistory]);

  /* ── 统计摘要 ── */
  const summary = useMemo(() => {
    const totalEntries = filteredHistory.length;
    const totalMinutes = filteredHistory.reduce((sum, e) => sum + e.minutesPlayed, 0);
    const totalAchievements = filteredHistory.reduce((sum, e) => sum + e.achievementsUnlocked, 0);
    const uniqueGames = new Set(filteredHistory.map(e => e.appId)).size;

    return { totalEntries, totalMinutes, totalAchievements, uniqueGames };
  }, [filteredHistory]);

  /* ── 清除筛选 ── */
  const clearFilters = () => {
    updateFilter({});
    updateSearchQuery('');
  };

  const hasActiveFilters = filter.appId || filter.startDate || filter.endDate || searchQuery.trim();

  return (
    <div className="space-y-6">
      {/* ═══ 统计摘要 + 筛选器 ═══ */}
      <ScrollReveal>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Calendar size={18} className="text-blue-400" />
                游玩历史
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowFilters(!showFilters)}
                className="flex items-center gap-1"
              >
                <Filter size={14} />
                筛选
                {showFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {/* 统计摘要 */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 mb-4">
              <div className="rounded-lg bg-muted/50 p-3 text-center">
                <p className="text-2xl font-bold text-blue-400">{summary.uniqueGames}</p>
                <p className="text-xs text-muted-foreground">款游戏</p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3 text-center">
                <p className="text-2xl font-bold text-cyan-400">{formatPlaytime(summary.totalMinutes)}</p>
                <p className="text-xs text-muted-foreground">总游玩</p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3 text-center">
                <p className="text-2xl font-bold text-amber-400">{summary.totalAchievements}</p>
                <p className="text-xs text-muted-foreground">成就解锁</p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3 text-center">
                <p className="text-2xl font-bold text-purple-400">{summary.totalEntries}</p>
                <p className="text-xs text-muted-foreground">条记录</p>
              </div>
            </div>

            {/* 筛选器面板 */}
            {showFilters && (
              <div className="rounded-lg border border-border/50 bg-muted/30 p-4 space-y-4">
                {/* 搜索框 */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="搜索游戏名称..."
                    value={searchQuery}
                    onChange={(e) => updateSearchQuery(e.target.value)}
                    className="w-full rounded-lg border border-border/50 bg-background py-2 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => updateSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2"
                    >
                      <X size={14} className="text-muted-foreground hover:text-foreground" />
                    </button>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  {/* 游戏筛选 */}
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">游戏</label>
                    <select
                      value={filter.appId ?? ''}
                      onChange={(e) => updateFilter({
                        ...filter,
                        appId: e.target.value ? Number(e.target.value) : undefined,
                      })}
                      className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                    >
                      <option value="">全部游戏</option>
                      {availableGames.map(game => (
                        <option key={game.appId} value={game.appId}>
                          {game.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 开始日期 */}
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">开始日期</label>
                    <input
                      type="date"
                      value={filter.startDate ?? ''}
                      onChange={(e) => updateFilter({
                        ...filter,
                        startDate: e.target.value || undefined,
                      })}
                      className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                  </div>

                  {/* 结束日期 */}
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">结束日期</label>
                    <input
                      type="date"
                      value={filter.endDate ?? ''}
                      onChange={(e) => updateFilter({
                        ...filter,
                        endDate: e.target.value || undefined,
                      })}
                      className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                  </div>
                </div>

                {/* 清除筛选按钮 */}
                {hasActiveFilters && (
                  <div className="flex justify-end">
                    <Button variant="ghost" size="sm" onClick={clearFilters}>
                      <X size={14} className="mr-1" />
                      清除筛选
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* ═══ 时间线视图 ═══ */}
      {visibleGroups.length > 0 ? (
        <div className="space-y-6">
          {visibleGroups.map(([date, entries], groupIndex) => (
            <ScrollReveal key={date} delay={groupIndex * 0.03}>
              <div className="relative">
                {/* 日期标题 */}
                <div className="sticky top-0 z-10 mb-4 flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-blue text-white shadow-lg">
                    <Calendar size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold">{formatDateCN(date)}</h3>
                    <p className="text-xs text-muted-foreground">{formatRelativeTime(date)}</p>
                  </div>
                  <Badge variant="secondary" className="ml-auto">
                    {entries.length} 条记录
                  </Badge>
                </div>

                {/* 时间线连接线 */}
                {groupIndex < visibleGroups.length - 1 && (
                  <div className="absolute left-5 top-14 bottom-0 w-px bg-border" />
                )}

                {/* 条目列表 */}
                <div className="ml-12 space-y-3">
                  {entries.map((entry, entryIndex) => (
                    <HistoryEntry key={`${entry.appId}-${entryIndex}`} entry={entry} />
                  ))}
                </div>
              </div>
            </ScrollReveal>
          ))}

          {/* 加载更多按钮 */}
          {hasMore && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={loadMore}
                className="gap-2"
              >
                <ChevronsDown size={14} />
                加载更多（剩余 {remainingCount} 个日期）
              </Button>
            </div>
          )}
        </div>
      ) : (
        <ScrollReveal>
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <Calendar className="mb-4 h-16 w-16 text-muted-foreground/30" />
              <h3 className="mb-2 text-lg font-semibold">暂无游玩历史</h3>
              <p className="text-sm text-muted-foreground">
                {hasActiveFilters
                  ? '没有符合筛选条件的记录，请尝试调整筛选器'
                  : '同步游戏库和游玩时长后即可查看历史记录'}
              </p>
              {hasActiveFilters && (
                <Button variant="outline" size="sm" onClick={clearFilters} className="mt-4">
                  清除筛选
                </Button>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}

/* ── 历史记录条目组件 ── */
function HistoryEntry({ entry }: { entry: PlayHistoryEntry }) {
  return (
    <HoverCardWrapper>
      <Card className="transition-all duration-200 hover:shadow-md">
        <CardContent className="flex items-center gap-4 p-4">
          {/* 游戏封面 */}
          <img
            src={`https://cdn.akamai.steamstatic.com/steam/apps/${entry.appId}/header.jpg`}
            alt={entry.gameName}
            className="h-16 w-28 rounded-lg object-cover flex-shrink-0"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjgiIGhlaWdodD0iMTYiIHZpZXdCb3g9IjAgMCAyOCAxNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMjgiIGhlaWdodD0iMTYiIGZpbGw9IiMxZTI5M2IiLz48L3N2Zz4=';
            }}
          />

          {/* 游戏信息 */}
          <div className="min-w-0 flex-1">
            <h4 className="truncate font-medium">{entry.gameName}</h4>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {entry.minutesPlayed > 0 && (
                <span className="flex items-center gap-1">
                  <Clock size={13} />
                  {formatPlaytime(entry.minutesPlayed)}
                </span>
              )}
              {entry.achievementsUnlocked > 0 && (
                <span className="flex items-center gap-1">
                  <Trophy size={13} />
                  解锁 {entry.achievementsUnlocked} 个成就
                </span>
              )}
            </div>
          </div>

          {/* 游玩时长指示器 */}
          {entry.minutesPlayed > 0 && (
            <div className="flex-shrink-0">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                <Gamepad2 size={16} className="text-muted-foreground" />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </HoverCardWrapper>
  );
}

/* ── 悬停卡片包装器（简化版） ── */
function HoverCardWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="group relative">
      <div className="absolute -inset-1 rounded-xl bg-gradient-to-r from-blue-500/10 to-purple-500/10 opacity-0 blur-sm transition-opacity duration-300 group-hover:opacity-100" />
      <div className="relative">{children}</div>
    </div>
  );
}
