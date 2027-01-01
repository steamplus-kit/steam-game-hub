import { useMemo, useState, useCallback } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useReviewStore } from '../../store/reviewStore';
import type { GameRecord, ReviewRecord } from '../../db/types';
import { ReviewFilterCard } from './ReviewFilterCard';
import { ReviewScoreChart } from './ReviewScoreChart';
import { Button } from '../../components/ui/button';
import {
  Search,
  SlidersHorizontal,
  TrendingUp,
  MessageSquare,
  X,
  BarChart3,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface GameReviewItem {
  game: GameRecord;
  review: ReviewRecord;
}

type SortKey = 'positiveRate' | 'totalReviews' | 'gameName';
type SortDir = 'asc' | 'desc';

const SCORE_CATEGORIES = [
  '好评如潮',
  '特别好评',
  '多半好评',
  '褒贬不一',
  '多半差评',
  '差评如潮',
  '无用户评测',
];

export default function ReviewInsightsPage() {
  const { games } = useGameStore();
  const { reviews } = useReviewStore();

  // Filter states
  const [search, setSearch] = useState('');
  const [minPositiveRate, setMinPositiveRate] = useState<string>('');
  const [maxPositiveRate, setMaxPositiveRate] = useState<string>('');
  const [minReviewCount, setMinReviewCount] = useState<string>('');
  const [maxReviewCount, setMaxReviewCount] = useState<string>('');
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>('positiveRate');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [showFilters, setShowFilters] = useState(false);

  // Build joined game+review items
  const gameReviewItems = useMemo<GameReviewItem[]>(() => {
    const gameMap = new Map(games.map((g) => [g.appId, g]));
    const items: GameReviewItem[] = [];
    for (const review of reviews) {
      const game = gameMap.get(review.appId);
      if (game) {
        items.push({ game, review });
      }
    }
    return items;
  }, [games, reviews]);

  // Extract unique categories from actual data
  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const { review } of gameReviewItems) {
      const desc = review.reviewScoreDescCn || review.reviewScoreDesc;
      if (desc) cats.add(desc);
    }
    return SCORE_CATEGORIES.filter((c) => cats.has(c));
  }, [gameReviewItems]);

  // Filtered and sorted results
  const filteredItems = useMemo<GameReviewItem[]>(() => {
    let result = [...gameReviewItems];

    // Search by game name
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      result = result.filter(
        ({ game }) =>
          game.name?.cn?.toLowerCase().includes(s) ||
          game.name?.en?.toLowerCase().includes(s),
      );
    }

    // Min positive rate
    if (minPositiveRate !== '') {
      const min = parseFloat(minPositiveRate);
      if (!Number.isNaN(min)) {
        result = result.filter(({ review }) => review.positiveRate >= min);
      }
    }

    // Max positive rate
    if (maxPositiveRate !== '') {
      const max = parseFloat(maxPositiveRate);
      if (!Number.isNaN(max)) {
        result = result.filter(({ review }) => review.positiveRate <= max);
      }
    }

    // Min review count
    if (minReviewCount !== '') {
      const min = parseInt(minReviewCount, 10);
      if (!Number.isNaN(min)) {
        result = result.filter(({ review }) => review.totalReviews >= min);
      }
    }

    // Max review count
    if (maxReviewCount !== '') {
      const max = parseInt(maxReviewCount, 10);
      if (!Number.isNaN(max)) {
        result = result.filter(({ review }) => review.totalReviews <= max);
      }
    }

    // Category filter
    if (selectedCategories.size > 0) {
      result = result.filter(({ review }) => {
        const desc = review.reviewScoreDescCn || review.reviewScoreDesc;
        return desc ? selectedCategories.has(desc) : false;
      });
    }

    // Sorting
    result.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'positiveRate':
          cmp = a.review.positiveRate - b.review.positiveRate;
          break;
        case 'totalReviews':
          cmp = a.review.totalReviews - b.review.totalReviews;
          break;
        case 'gameName': {
          const nameA = a.game.name?.cn || a.game.name?.en || '';
          const nameB = b.game.name?.cn || b.game.name?.en || '';
          cmp = nameA.localeCompare(nameB, 'zh-CN');
          break;
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return result;
  }, [
    gameReviewItems,
    search,
    minPositiveRate,
    maxPositiveRate,
    minReviewCount,
    maxReviewCount,
    selectedCategories,
    sortKey,
    sortDir,
  ]);

  // Clear all filters
  const clearFilters = useCallback(() => {
    setSearch('');
    setMinPositiveRate('');
    setMaxPositiveRate('');
    setMinReviewCount('');
    setMaxReviewCount('');
    setSelectedCategories(new Set());
    setSortKey('positiveRate');
    setSortDir('desc');
  }, []);

  const hasActiveFilters =
    search.trim() !== '' ||
    minPositiveRate !== '' ||
    maxPositiveRate !== '' ||
    minReviewCount !== '' ||
    maxReviewCount !== '' ||
    selectedCategories.size > 0;

  const handleSort = useCallback(
    (key: SortKey) => {
      if (sortKey === key) {
        setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortKey(key);
        setSortDir('desc');
      }
    },
    [sortKey],
  );

  const toggleCategory = useCallback((cat: string) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) {
        next.delete(cat);
      } else {
        next.add(cat);
      }
      return next;
    });
  }, []);

  // Stats
  const totalGamesAnalyzed = gameReviewItems.length;
  const avgPositiveRate = useMemo(() => {
    if (gameReviewItems.length === 0) return 0;
    const sum = gameReviewItems.reduce((acc, { review }) => acc + review.positiveRate, 0);
    return sum / gameReviewItems.length;
  }, [gameReviewItems]);

  const totalReviewsCount = useMemo(() => {
    return gameReviewItems.reduce((acc, { review }) => acc + review.totalReviews, 0);
  }, [gameReviewItems]);

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              评论分析
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              共分析了 {totalGamesAnalyzed.toLocaleString('zh-CN')} 款游戏的评论数据
              {totalGamesAnalyzed > 0 && (
                <span className="ml-2 text-xs">
                  · 平均好评率 {avgPositiveRate.toFixed(1)}% · 总评论数{' '}
                  {totalReviewsCount.toLocaleString('zh-CN')}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowFilters((prev) => !prev)}
              className="gap-1.5"
            >
              <SlidersHorizontal size={14} />
              {showFilters ? '收起筛选' : '筛选'}
              {showFilters ? (
                <ChevronUp size={14} />
              ) : (
                <ChevronDown size={14} />
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* ── Filters ── */}
      {showFilters && (
        <div className="space-y-4 rounded-xl border border-border bg-card/50 p-4">
          <div className="flex flex-wrap items-end gap-4">
            {/* Search */}
            <div className="relative min-w-[240px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索游戏名称..."
                className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-8 text-sm transition-colors focus:border-primary focus:outline-none"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Sort */}
            <div className="flex items-center gap-2">
              <ArrowUpDown size={14} className="text-muted-foreground" />
              <select
                value={sortKey}
                onChange={(e) => handleSort(e.target.value as SortKey)}
                className="h-10 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none"
              >
                <option value="positiveRate">按好评率</option>
                <option value="totalReviews">按评论数</option>
                <option value="gameName">按游戏名称</option>
              </select>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                className="h-10 px-3"
              >
                {sortDir === 'asc' ? '升序' : '降序'}
              </Button>
            </div>
          </div>

          {/* Numeric filters */}
          <div className="flex flex-wrap gap-4">
            <div className="flex items-center gap-2">
              <TrendingUp size={14} className="text-muted-foreground" />
              <span className="text-sm text-muted-foreground">好评率</span>
              <input
                type="number"
                min={0}
                max={100}
                value={minPositiveRate}
                onChange={(e) => setMinPositiveRate(e.target.value)}
                placeholder="最小值"
                className="h-9 w-24 rounded-lg border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
              <span className="text-sm text-muted-foreground">-</span>
              <input
                type="number"
                min={0}
                max={100}
                value={maxPositiveRate}
                onChange={(e) => setMaxPositiveRate(e.target.value)}
                placeholder="最大值"
                className="h-9 w-24 rounded-lg border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
              <span className="text-xs text-muted-foreground">%</span>
            </div>

            <div className="flex items-center gap-2">
              <MessageSquare size={14} className="text-muted-foreground" />
              <span className="text-sm text-muted-foreground">评论数</span>
              <input
                type="number"
                min={0}
                value={minReviewCount}
                onChange={(e) => setMinReviewCount(e.target.value)}
                placeholder="最小值"
                className="h-9 w-24 rounded-lg border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
              <span className="text-sm text-muted-foreground">-</span>
              <input
                type="number"
                min={0}
                value={maxReviewCount}
                onChange={(e) => setMaxReviewCount(e.target.value)}
                placeholder="最大值"
                className="h-9 w-24 rounded-lg border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Category filters */}
          {availableCategories.length > 0 && (
            <div className="space-y-2">
              <span className="text-sm text-muted-foreground">评分分类</span>
              <div className="flex flex-wrap gap-2">
                {availableCategories.map((cat) => {
                  const active = selectedCategories.has(cat);
                  return (
                    <button
                      key={cat}
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-all ${
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'border border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Clear filters */}
          {hasActiveFilters && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-muted-foreground">
                筛选结果: {filteredItems.length} 款游戏
              </span>
              <Button variant="ghost" size="sm" onClick={clearFilters} className="gap-1.5">
                <X size={14} />
                清除筛选
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ── Chart & Summary ── */}
      {gameReviewItems.length > 0 && (
        <ReviewScoreChart
          reviews={filteredItems.map((item) => item.review)}
        />
      )}

      {/* ── Results Grid ── */}
      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredItems.map(({ game, review }) => (
            <ReviewFilterCard key={game.appId} game={game} review={review} />
          ))}
        </div>
      ) : (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-border">
          <BarChart3 size={40} className="text-muted-foreground/40" />
          <p className="mt-3 text-sm text-muted-foreground">
            {hasActiveFilters ? '没有符合筛选条件的游戏' : '暂无评论数据'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground/60">
            {hasActiveFilters
              ? '尝试调整筛选条件'
              : '请先同步或导入游戏评论数据'}
          </p>
          {hasActiveFilters && (
            <Button
              variant="outline"
              size="sm"
              onClick={clearFilters}
              className="mt-4 gap-1.5"
            >
              <X size={14} />
              清除筛选
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
