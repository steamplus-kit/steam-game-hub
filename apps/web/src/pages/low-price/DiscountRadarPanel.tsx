/**
 * 全站折扣雷达面板
 *
 * 借鉴自 AetherSwap 的 Steam Search specials=1 全站折扣发现。
 * 展示 Steam 全站折扣游戏列表，支持分页加载、按折扣/价格排序。
 * 与库内游戏交叉匹配，标注"已拥有"和"史低"。
 */

import { useState, useCallback, useMemo } from 'react';
import { ScrollReveal } from '@/components/animations';
import { HoverCard } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import {
  fetchSteamSpecials,
  type SteamSpecialGame,
} from '@/services/steamSpecials';
import { fetchCheapSharkHistory } from '@/services/cheapsharkHistory';
import {
  Radar,
  RefreshCw,
  ChevronRight,
  TrendingDown,
  Zap,
  Target,
  AlertCircle,
  Package,
} from 'lucide-react';

interface DiscountRadarPanelProps {
  /** 已拥有的游戏 appId 集合（用于标注） */
  ownedAppIds?: Set<number>;
}

type RadarSortMode = 'discount' | 'discountAmount' | 'price';

const SORT_OPTIONS: { value: RadarSortMode; label: string; icon: typeof TrendingDown }[] = [
  { value: 'discount', label: '折扣%', icon: TrendingDown },
  { value: 'discountAmount', label: '省¥', icon: Target },
  { value: 'price', label: '价格', icon: Package },
];

export function DiscountRadarPanel({
  ownedAppIds = new Set(),
}: DiscountRadarPanelProps) {
  const [games, setGames] = useState<SteamSpecialGame[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [sortBy, setSortBy] = useState<RadarSortMode>('discount');
  const [maxPages, setMaxPages] = useState(3);
  const [dealStatusMap, setDealStatusMap] = useState<Map<number, 'NEW_LOW' | 'MATCH_LOW' | 'REGULAR'>>(new Map());

  const handleFetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchSteamSpecials(maxPages, 'CN', {
        onProgress: () => {},
      });
      setGames(result);
      setLoaded(true);

      // 异步检查前 50 个游戏的历史最低价（CheapShark）
      const top50 = result.slice(0, 50);
      const statusMap = new Map<number, 'NEW_LOW' | 'MATCH_LOW' | 'REGULAR'>();
      for (const game of top50) {
        try {
          const cs = await fetchCheapSharkHistory(game.appId, game.name);
          if (cs?.lowest && cs.lowest.price > 0) {
            const ratio = game.price / cs.lowest.price;
            if (ratio < 0.98) statusMap.set(game.appId, 'NEW_LOW');
            else if (ratio <= 1.05) statusMap.set(game.appId, 'MATCH_LOW');
            else statusMap.set(game.appId, 'REGULAR');
          }
        } catch {
          // skip
        }
      }
      setDealStatusMap(statusMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : '获取失败');
    } finally {
      setLoading(false);
    }
  }, [maxPages]);

  const sortedGames = useMemo(() => {
    const sorted = [...games];
    switch (sortBy) {
      case 'discount':
        sorted.sort((a, b) => b.discount - a.discount);
        break;
      case 'discountAmount':
        sorted.sort((a, b) => b.discountAmount - a.discountAmount);
        break;
      case 'price':
        sorted.sort((a, b) => a.price - b.price);
        break;
    }
    return sorted;
  }, [games, sortBy]);

  const stats = useMemo(() => {
    if (games.length === 0) return null;
    const newLow = Array.from(dealStatusMap.values()).filter((s) => s === 'NEW_LOW').length;
    const avgDiscount = games.reduce((sum, g) => sum + g.discount, 0) / games.length;
    const totalSavings = games.reduce((sum, g) => sum + g.discountAmount, 0);
    const ownedCount = games.filter((g) => ownedAppIds.has(g.appId)).length;
    return { newLow, avgDiscount, totalSavings, ownedCount, total: games.length };
  }, [games, dealStatusMap, ownedAppIds]);

  return (
    <ScrollReveal>
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        {/* 标题栏 */}
        <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-sky-500/5 to-transparent px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600">
              <Radar size={18} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold">全站折扣雷达</h2>
              <p className="text-xs text-muted-foreground">
                Steam Store 全站折扣发现（非仅库内）
              </p>
            </div>
          </div>
          {stats && (
            <div className="hidden gap-4 text-xs sm:flex">
              <div className="text-center">
                <p className="font-bold text-sky-400">{stats.total}</p>
                <p className="text-muted-foreground">折扣游戏</p>
              </div>
              <div className="text-center">
                <p className="font-bold text-emerald-400">{stats.newLow}</p>
                <p className="text-muted-foreground">新史低</p>
              </div>
              <div className="text-center">
                <p className="font-bold text-amber-400">{stats.avgDiscount.toFixed(0)}%</p>
                <p className="text-muted-foreground">均折扣</p>
              </div>
            </div>
          )}
        </div>

        {/* 控制栏 */}
        <div className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">页数</label>
            <select
              value={maxPages}
              onChange={(e) => setMaxPages(Number(e.target.value))}
              className="rounded-md border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
            >
              <option value={1}>1页 (100款)</option>
              <option value={3}>3页 (300款)</option>
              <option value={5}>5页 (500款)</option>
              <option value={10}>10页 (1000款)</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setSortBy(opt.value)}
                className={cn(
                  'flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors',
                  sortBy === opt.value
                    ? 'bg-primary text-white'
                    : 'bg-muted/30 text-muted-foreground hover:bg-muted/50',
                )}
              >
                <opt.icon size={12} />
                {opt.label}
              </button>
            ))}
            <button
              onClick={handleFetch}
              disabled={loading}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all',
                loading
                  ? 'cursor-not-allowed bg-muted text-muted-foreground'
                  : 'bg-sky-600 text-white hover:bg-sky-700 active:scale-95',
              )}
            >
              {loading ? (
                <>
                  <RefreshCw size={12} className="animate-spin" />
                  扫描中...
                </>
              ) : loaded ? (
                <>
                  <RefreshCw size={12} />
                  重新扫描
                </>
              ) : (
                <>
                  <Radar size={12} />
                  开始扫描
                </>
              )}
            </button>
          </div>
        </div>

        {/* 错误 */}
        {error && (
          <div className="mx-5 mb-3 flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2">
            <AlertCircle size={14} className="mt-0.5 flex-shrink-0 text-rose-400" />
            <p className="text-xs text-rose-400">{error}</p>
          </div>
        )}

        {/* 游戏列表 */}
        {loaded && sortedGames.length > 0 && (
          <div className="max-h-[500px] overflow-y-auto px-5 pb-5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {sortedGames.slice(0, 200).map((game) => {
                const owned = ownedAppIds.has(game.appId);
                const dealStatus = dealStatusMap.get(game.appId);
                return (
                  <HoverCard
                    key={game.appId}
                    glowColor="rgba(102,192,244,0.04)"
                  >
                    <div
                      className={cn(
                        'flex items-center gap-3 rounded-lg border p-2.5 transition-colors',
                        owned
                          ? 'border-emerald-500/20 bg-emerald-500/5'
                          : 'border-border bg-background/50',
                      )}
                    >
                      {/* 折扣徽章 */}
                      <div className="flex h-12 w-12 flex-shrink-0 flex-col items-center justify-center rounded-md bg-gradient-to-br from-emerald-500/20 to-transparent">
                        <span className="text-xs font-bold text-emerald-400">
                          -{game.discount}%
                        </span>
                      </div>

                      {/* 游戏信息 */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-medium">{game.name}</p>
                          {owned && (
                            <span className="flex-shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                              已拥有
                            </span>
                          )}
                          {dealStatus === 'NEW_LOW' && (
                            <span className="flex-shrink-0 rounded-full bg-zap-500/15 px-1.5 py-0.5 text-[10px] font-bold text-yellow-400">
                              <Zap size={8} className="mr-0.5 inline" />
                              新史低
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          {game.originalPrice > 0 && (
                            <span className="line-through">¥{game.originalPrice}</span>
                          )}
                          <span className="font-bold text-foreground">¥{game.price}</span>
                          {game.discountAmount > 0 && (
                            <span className="text-emerald-400">省¥{game.discountAmount.toFixed(0)}</span>
                          )}
                          {game.reviewScore > 0 && (
                            <span className="ml-auto">{game.reviewScore}%好评</span>
                          )}
                        </div>
                      </div>

                      <ChevronRight size={14} className="flex-shrink-0 text-muted-foreground" />
                    </div>
                  </HoverCard>
                );
              })}
            </div>
            {sortedGames.length > 200 && (
              <p className="py-3 text-center text-xs text-muted-foreground">
                显示前 200 款（共 {sortedGames.length} 款），请调整排序查看更多
              </p>
            )}
          </div>
        )}

        {/* 空状态 */}
        {!loaded && !loading && !error && (
          <div className="px-5 pb-5 pt-4 text-center text-sm text-muted-foreground">
            <Radar size={40} className="mx-auto mb-2 opacity-20" />
            点击「开始扫描」获取 Steam 全站折扣游戏
            <br />
            <span className="text-xs">数据来自 Steam Store 搜索接口，非仅库内游戏</span>
          </div>
        )}
      </div>
    </ScrollReveal>
  );
}
