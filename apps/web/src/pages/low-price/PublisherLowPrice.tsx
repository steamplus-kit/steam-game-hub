import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { usePriceStore, useGameStore, useReviewStore } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import { flattenGameDB, PUBLISHER_COUNT, GAME_COUNT } from '@/lib/publisherGameDB';
import {
  Building2,
  Percent,
  Search,
  ExternalLink,
  Star,
  BarChart3,
  TrendingDown,
  DollarSign,
  MapPin,
  ArrowDownRight,
  TrendingUp,
  Trophy,
  Package,
  PiggyBank,
  RefreshCw,
  Database,
  Library,
} from 'lucide-react';

const GRADIENTS = [
  'bg-gradient-blue',
  'bg-gradient-purple',
  'bg-gradient-emerald',
  'bg-gradient-amber',
  'bg-gradient-rose',
  'bg-gradient-cyan',
];

interface PublisherStats {
  publisher: string;
  gameCount: number;
  discountedCount: number;
  discountRate: number;
  avgPrice: number;
  minPrice: number;
  maxDiscount: number;
  games: Array<{
    appId: number;
    name: string;
    currentPrice: number | null;
    discount: number;
    rating: number;
  }>;
}

/* ── 图表主题常量 ── */
const CHART_THEME = {
  tooltip: {
    backgroundColor: 'rgba(22,32,44,0.95)',
    borderColor: 'rgba(102,192,244,0.2)',
    textStyle: { color: '#c7d5e0', fontSize: 12 },
  },
  grid: { top: 20, right: 20, bottom: 30, left: 50 },
  axisLabelColor: '#55606d',
  splitLineColor: 'rgba(102,192,244,0.06)',
};

/* ── 统计卡片渐变背景 ── */
const STAT_GRADIENTS = [
  'from-blue-500/20 to-blue-600/5',
  'from-emerald-500/20 to-emerald-600/5',
  'from-purple-500/20 to-purple-600/5',
  'from-amber-500/20 to-amber-600/5',
  'from-rose-500/20 to-rose-600/5',
];

/* ── 主组件 ── */
export function PublisherLowPrice() {
  const { prices } = usePriceStore();
  const { games } = useGameStore();
  const { reviews } = useReviewStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPublisher, setSelectedPublisher] = useState<string | null>(null);
  const [sortField, setSortField] = useState<'currentDiscount' | 'currentPrice' | 'historicalLow' | 'name' | 'rating'>('currentDiscount');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<'library' | 'database'>('database');

  /* ── 按发行商分组统计 ── */
  const publisherStats = useMemo(() => {
    const priceMap = new Map(prices.map((p) => [p.appId, p]));
    const reviewMap = new Map(reviews.map((r) => [r.appId, r]));
    const publisherMap = new Map<string, PublisherStats>();

    if (viewMode === 'database') {
      // 使用 GAME_DB 默认供应商分类数据
      const dbPublishers = flattenGameDB();
      const gameMap = new Map(games.map((g) => [g.appId, g]));

      for (const [publisher, dbGames] of dbPublishers.entries()) {
        if (!publisherMap.has(publisher)) {
          publisherMap.set(publisher, {
            publisher,
            gameCount: 0,
            discountedCount: 0,
            discountRate: 0,
            avgPrice: 0,
            minPrice: Infinity,
            maxDiscount: 0,
            games: [],
          });
        }

        const stats = publisherMap.get(publisher)!;

        // 去重：同一 appId 可能出现在多个系列中
        const seen = new Set(stats.games.map((g) => g.appId));

        for (const dbGame of dbGames) {
          if (seen.has(dbGame.appId)) continue;
          seen.add(dbGame.appId);

          const price = priceMap.get(dbGame.appId);
          const game = gameMap.get(dbGame.appId);
          const review = reviewMap.get(dbGame.appId);
          const currentPrice = price?.currentPrice ?? null;
          const discount = price?.currentDiscount ?? 0;
          const rating = review?.positiveRate ?? game?.rating ?? 0;

          stats.gameCount++;
          if (discount > 0) stats.discountedCount++;
          if (currentPrice !== null && currentPrice < stats.minPrice) stats.minPrice = currentPrice;
          if (discount > stats.maxDiscount) stats.maxDiscount = discount;

          stats.games.push({
            appId: dbGame.appId,
            name: game?.name?.cn || game?.name?.en || dbGame.name,
            currentPrice,
            discount,
            rating,
          });
        }
      }
    } else {
      // 使用用户游戏库数据
      games.forEach((game) => {
        const publisher = game.publisher || '未知';
        const price = priceMap.get(game.appId);
        const currentPrice = price?.currentPrice ?? null;
        const discount = price?.currentDiscount ?? 0;

        if (!publisherMap.has(publisher)) {
          publisherMap.set(publisher, {
            publisher,
            gameCount: 0,
            discountedCount: 0,
            discountRate: 0,
            avgPrice: 0,
            minPrice: Infinity,
            maxDiscount: 0,
            games: [],
          });
        }

        const stats = publisherMap.get(publisher)!;
        stats.gameCount++;

        if (discount > 0) {
          stats.discountedCount++;
        }

        if (currentPrice !== null) {
          if (currentPrice < stats.minPrice) stats.minPrice = currentPrice;
        }

        if (discount > stats.maxDiscount) stats.maxDiscount = discount;

        stats.games.push({
          appId: game.appId,
          name: game.name?.cn || game.name?.en || `App ${game.appId}`,
          currentPrice,
          discount,
          rating: game.rating ?? 0,
        });
      });
    }

    // 计算折扣率和平均价格
    const result = Array.from(publisherMap.values());
    result.forEach((stats) => {
      stats.discountRate = stats.gameCount > 0
        ? Math.round((stats.discountedCount / stats.gameCount) * 100)
        : 0;
      const pricesWithValues = stats.games.filter((g) => g.currentPrice !== null);
      stats.avgPrice = pricesWithValues.length > 0
        ? Math.round(pricesWithValues.reduce((s, g) => s + (g.currentPrice ?? 0), 0) / pricesWithValues.length)
        : 0;
      if (stats.minPrice === Infinity) stats.minPrice = 0;

      // 排序游戏：折扣高的排前面
      stats.games.sort((a, b) => b.discount - a.discount);
    });

    // 排序发行商：按游戏数量降序
    result.sort((a, b) => b.gameCount - a.gameCount);

    return result.filter((s) => s.gameCount >= 2);
  }, [games, prices, reviews, viewMode]);

  /* ── 搜索筛选 ── */
  const filteredPublishers = useMemo(() => {
    if (!searchQuery) return publisherStats;
    const q = searchQuery.toLowerCase();
    return publisherStats.filter((p) => p.publisher.toLowerCase().includes(q));
  }, [publisherStats, searchQuery]);

  /* ── 折扣频率排行（折扣率最高的发行商） ── */
  const topDiscountPublishers = useMemo(() => {
    return [...publisherStats]
      .filter((p) => p.discountedCount > 0)
      .sort((a, b) => b.discountRate - a.discountRate)
      .slice(0, 10);
  }, [publisherStats]);

  /* ── 选中发行商的趋势数据 ── */
  const trendData = useMemo(() => {
    if (!selectedPublisher) return null;

    const priceMap = new Map(prices.map((p) => [p.appId, p]));
    const reviewMap = new Map(reviews.map((r) => [r.appId, r]));
    const publisherGames = games.filter((g) => g.publisher === selectedPublisher);

    if (publisherGames.length === 0) return null;

    const gameEntries = publisherGames.map((game) => {
      const price = priceMap.get(game.appId);
      const review = reviewMap.get(game.appId);
      const currentPrice = price?.currentPrice ?? null;
      const historicalLow = price?.historicalLow ?? null;
      const currentDiscount = price?.currentDiscount ?? 0;
      const region = price?.historicalLowRegion || 'CN';
      const rating = review?.positiveRate ?? game.rating ?? 0;
      const isHistoricalLow = currentPrice !== null && historicalLow !== null && currentPrice <= historicalLow;

      return {
        appId: game.appId,
        name: game.name?.cn || game.name?.en || `App ${game.appId}`,
        currentPrice,
        historicalLow,
        currentDiscount,
        rating,
        region,
        isHistoricalLow,
        hasDiscount: currentDiscount > 0,
      };
    });

    // 统计
    const discountedGames = gameEntries.filter((g) => g.hasDiscount).length;
    const discountValues = gameEntries.filter((g) => g.hasDiscount).map((g) => g.currentDiscount);
    const avgDiscount = discountValues.length > 0
      ? Math.round(discountValues.reduce((s, d) => s + d, 0) / discountValues.length)
      : 0;

    const totalSavings = gameEntries.reduce((sum, g) => {
      if (g.currentPrice !== null && g.historicalLow !== null && g.currentPrice > g.historicalLow) {
        return sum + (g.currentPrice - g.historicalLow);
      }
      return sum;
    }, 0);

    const bestDeal = gameEntries.reduce<typeof gameEntries[0] | null>((best, g) => {
      if (!g.hasDiscount) return best;
      if (!best || g.currentDiscount > best.currentDiscount) return g;
      return best;
    }, null);

    return {
      publisher: selectedPublisher,
      totalGames: publisherGames.length,
      discountedGames,
      avgDiscount,
      totalSavings,
      bestDeal,
      games: gameEntries,
    };
  }, [selectedPublisher, games, prices, reviews]);

  /* ── 检查是否有评测数据 ── */
  const hasReviewData = useMemo(() => {
    if (!trendData) return false;
    return trendData.games.some((g) => g.rating > 0);
  }, [trendData]);

  /* ── 排序后的游戏列表 ── */
  const sortedTrendGames = useMemo(() => {
    if (!trendData) return [];
    const sorted = [...trendData.games];
    sorted.sort((a, b) => {
      const aVal = a[sortField] ?? (sortDir === 'asc' ? Infinity : -Infinity);
      const bVal = b[sortField] ?? (sortDir === 'asc' ? Infinity : -Infinity);
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortDir === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });
    return sorted;
  }, [trendData, sortField, sortDir]);

  /* ── 排序切换 ── */
  const handleSort = (field: typeof sortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  /* ── 价格趋势图（柱状图：当前价 vs 史低价） ── */
  const priceChartOption = useMemo<EChartsOption>(() => {
    if (!trendData || trendData.games.length === 0) return {};

    const withPrice = trendData.games
      .filter((g) => g.currentPrice !== null || g.historicalLow !== null)
      .sort((a, b) => (a.currentPrice ?? 0) - (b.currentPrice ?? 0));

    if (withPrice.length === 0) return {};

    return {
      tooltip: {
        trigger: 'axis',
        ...CHART_THEME.tooltip,
        formatter: (params: any) => {
          if (!Array.isArray(params) || params.length === 0) return '';
          const idx = params[0].dataIndex;
          const game = withPrice[idx];
          if (!game) return '';
          const lines = [
            `<div style="font-weight:600;margin-bottom:4px">${game.name}</div>`,
            `<div style="display:flex;align-items:center;gap:6px">`,
            `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#3b82f6"></span>`,
            `当前价格: <b>¥${(game.currentPrice ?? 0).toFixed(0)}</b></div>`,
            `<div style="display:flex;align-items:center;gap:6px">`,
            `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#10b981"></span>`,
            `历史低价: <b>¥${(game.historicalLow ?? 0).toFixed(0)}</b></div>`,
          ];
          if (game.currentDiscount > 0) {
            lines.push(`<div style="color:#f59e0b;margin-top:2px">折扣: -${game.currentDiscount}%</div>`);
          }
          lines.push(`<div style="color:#55606d;font-size:11px;margin-top:2px">区域: ${game.region}</div>`);
          return lines.join('');
        },
      },
      grid: { ...CHART_THEME.grid, bottom: 50 },
      xAxis: {
        type: 'category',
        data: withPrice.map((g) => g.name),
        axisLabel: {
          color: CHART_THEME.axisLabelColor,
          fontSize: 10,
          rotate: 30,
          interval: 0,
          formatter: (val: string) => (val.length > 8 ? val.slice(0, 8) + '...' : val),
        },
        axisLine: { lineStyle: { color: 'rgba(102,192,244,0.1)' } },
      },
      yAxis: {
        type: 'value',
        name: '价格 (CNY)',
        nameTextStyle: { color: CHART_THEME.axisLabelColor, fontSize: 11 },
        axisLabel: { color: CHART_THEME.axisLabelColor, fontSize: 11, formatter: '¥{value}' },
        splitLine: { lineStyle: { color: CHART_THEME.splitLineColor } },
      },
      series: [
        {
          name: '当前价格',
          type: 'bar',
          data: withPrice.map((g) => g.currentPrice ?? 0),
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: '#3b82f6' },
                { offset: 1, color: '#1d4ed8' },
              ],
            },
          },
          barMaxWidth: 24,
        },
        {
          name: '历史低价',
          type: 'bar',
          data: withPrice.map((g) => g.historicalLow ?? 0),
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: '#10b981' },
                { offset: 1, color: '#047857' },
              ],
            },
          },
          barMaxWidth: 24,
        },
      ],
    };
  }, [trendData]);

  /* ── 折扣分布饼图 ── */
  const discountPieOption = useMemo<EChartsOption>(() => {
    if (!trendData) return {};

    const segments = [
      { name: '无折扣', range: [0, 0], color: '#4b5563' },
      { name: '1-25%', range: [1, 25], color: '#3b82f6' },
      { name: '26-50%', range: [26, 50], color: '#8b5cf6' },
      { name: '51-75%', range: [51, 75], color: '#f59e0b' },
      { name: '76%+', range: [76, 100], color: '#ef4444' },
    ];

    const data = segments.map((seg) => {
      const count = trendData.games.filter((g) => {
        if (seg.range[0] === 0 && seg.range[1] === 0) return g.currentDiscount === 0;
        return g.currentDiscount >= seg.range[0] && g.currentDiscount <= seg.range[1];
      }).length;
      return { name: seg.name, value: count, itemStyle: { color: seg.color } };
    }).filter((d) => d.value > 0);

    return {
      tooltip: {
        ...CHART_THEME.tooltip,
        trigger: 'item',
        formatter: '{b}: {c} 款 ({d}%)',
      },
      legend: {
        orient: 'vertical',
        right: 10,
        top: 'center',
        textStyle: { color: CHART_THEME.axisLabelColor, fontSize: 11 },
        itemWidth: 12,
        itemHeight: 12,
        itemGap: 8,
      },
      series: [
        {
          type: 'pie',
          radius: ['45%', '70%'],
          center: ['35%', '50%'],
          avoidLabelOverlap: false,
          itemStyle: { borderRadius: 6, borderColor: 'transparent', borderWidth: 2 },
          label: { show: false },
          emphasis: {
            label: { show: true, fontSize: 14, fontWeight: 'bold', color: '#c7d5e0' },
            itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.3)' },
          },
          labelLine: { show: false },
          data,
        },
      ],
    };
  }, [trendData]);

  /* ── ECharts: 发行商游戏数量分布 ── */
  const chartOption: EChartsOption = useMemo(() => {
    const top10 = publisherStats.slice(0, 10);

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: 'rgba(22,32,44,0.95)',
        borderColor: 'rgba(102,192,244,0.2)',
        textStyle: { color: '#c7d5e0', fontSize: 12 },
      },
      grid: { top: 10, right: 20, bottom: 60, left: 50 },
      xAxis: {
        type: 'category',
        data: top10.map((p) => p.publisher),
        axisLabel: {
          color: '#55606d',
          fontSize: 10,
          rotate: 30,
          interval: 0,
        },
        axisLine: { lineStyle: { color: 'rgba(102,192,244,0.1)' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#55606d', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(102,192,244,0.06)' } },
      },
      series: [
        {
          name: '游戏数量',
          type: 'bar',
          data: top10.map((p) => p.gameCount),
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: '#3b82f6' },
                { offset: 1, color: '#1d4ed8' },
              ],
            },
          },
          barMaxWidth: 30,
        },
        {
          name: '打折游戏',
          type: 'bar',
          data: top10.map((p) => p.discountedCount),
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: '#10b981' },
                { offset: 1, color: '#047857' },
              ],
            },
          },
          barMaxWidth: 30,
        },
      ],
    };
  }, [publisherStats]);

  return (
    <div className="space-y-6">
      {/* 搜索 + 视图切换 */}
      <ScrollReveal>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索发行商..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-border bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary transition-colors"
            />
          </div>
          <div className="flex items-center gap-2">
            {viewMode === 'database' && (
              <Badge variant="secondary" className="text-[10px]">
                {GAME_COUNT} 款游戏
              </Badge>
            )}
            <div className="flex rounded-lg border border-border bg-card p-1">
              <button
                onClick={() => { setViewMode('database'); setSelectedPublisher(null); }}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  viewMode === 'database'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Database size={13} />
                供应商分类 ({PUBLISHER_COUNT})
              </button>
              <button
                onClick={() => { setViewMode('library'); setSelectedPublisher(null); }}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  viewMode === 'library'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Library size={13} />
                我的游戏库
              </button>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* 发行商排行图 */}
      <ScrollReveal delay={0.05}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 size={18} className="text-primary" />
              发行商游戏数量 TOP 10
            </CardTitle>
          </CardHeader>
          <CardContent>
            {publisherStats.length > 0 ? (
              <ReactECharts option={chartOption} style={{ height: 280 }} opts={{ renderer: 'svg' }} />
            ) : (
              <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                暂无发行商数据
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* 折扣频率排行 */}
      <ScrollReveal delay={0.1}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Percent size={18} className="text-success" />
              发行商折扣频率排行 TOP {topDiscountPublishers.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {topDiscountPublishers.length > 0 ? (
              <div className="space-y-3">
                {topDiscountPublishers.map((pub, i) => {
                  const maxRate = topDiscountPublishers[0]?.discountRate || 1;
                  return (
                    <div key={pub.publisher}>
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              'flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                              i < 3
                                ? 'bg-primary/15 text-primary'
                                : 'bg-secondary text-muted-foreground',
                            )}
                          >
                            {i + 1}
                          </span>
                          <span className="truncate font-medium">{pub.publisher}</span>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <span className="text-xs text-muted-foreground">
                            {pub.discountedCount}/{pub.gameCount} 款
                          </span>
                          <Badge variant="success" className="text-[10px]">
                            {pub.discountRate}%
                          </Badge>
                        </div>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                        <div
                          className={cn('h-full rounded-full transition-all duration-700', GRADIENTS[i % GRADIENTS.length])}
                          style={{ width: `${(pub.discountRate / maxRate) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 text-center text-sm text-muted-foreground">
                暂无折扣频率数据
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* 发行商列表 */}
      <ScrollReveal delay={0.15}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 size={18} className="text-chart-5" />
              按发行商分类的低价游戏
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {filteredPublishers.slice(0, 20).map((pub) => (
                <div key={pub.publisher}>
                  {/* 发行商标题 */}
                  <button
                    onClick={() => setSelectedPublisher(
                      selectedPublisher === pub.publisher ? null : pub.publisher,
                    )}
                    className={cn(
                      'w-full flex items-center justify-between rounded-lg border p-3 text-left transition-colors',
                      selectedPublisher === pub.publisher
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-border bg-background/50 hover:border-primary/30',
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-blue">
                        <Building2 size={14} className="text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{pub.publisher}</p>
                        <p className="text-xs text-muted-foreground">
                          {pub.gameCount} 款游戏 · {pub.discountedCount} 款打折
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right hidden sm:block">
                        <p className="text-xs text-muted-foreground">平均价格</p>
                        <p className="text-sm font-medium">¥{pub.avgPrice}</p>
                      </div>
                      <div className="text-right hidden sm:block">
                        <p className="text-xs text-muted-foreground">折扣率</p>
                        <p className="text-sm font-medium text-success">{pub.discountRate}%</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-muted-foreground">最低</p>
                        <p className="text-sm font-bold text-primary">¥{pub.minPrice.toFixed(0)}</p>
                      </div>
                    </div>
                  </button>

                  {/* 展开的游戏列表 */}
                  {selectedPublisher === pub.publisher && (
                    <div className="mt-2 space-y-1 pl-4">
                      {pub.games.slice(0, 10).map((game) => (
                        <div
                          key={game.appId}
                          className="card-hover flex items-center gap-3 rounded-lg border border-border bg-card/50 p-2.5"
                        >
                          <img
                            src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`}
                            alt={game.name}
                            className="h-8 w-14 rounded object-cover flex-shrink-0"
                            loading="lazy"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium">{game.name}</p>
                            {game.rating > 0 && (
                              <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
                                <Star size={8} className="text-warning fill-warning" />
                                {game.rating}%
                              </span>
                            )}
                          </div>
                          {game.discount > 0 && (
                            <Badge variant="success" className="text-[9px]">
                              -{game.discount}%
                            </Badge>
                          )}
                          <p className="text-xs font-semibold text-primary">
                            ¥{(game.currentPrice ?? 0).toFixed(0)}
                          </p>
                          <a
                            href={`https://store.steampowered.com/app/${game.appId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-shrink-0 text-muted-foreground hover:text-primary transition-colors"
                          >
                            <ExternalLink size={12} />
                          </a>
                        </div>
                      ))}
                      {pub.games.length > 10 && (
                        <p className="py-2 text-center text-xs text-muted-foreground">
                          还有 {pub.games.length - 10} 款游戏...
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {filteredPublishers.length === 0 && (
                searchQuery ? (
                  <div className="py-12 text-center text-sm text-muted-foreground">
                    未找到匹配的发行商
                  </div>
                ) : (
                  <Card className="border-dashed">
                    <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                      <Building2 className="mb-4 h-12 w-12 text-muted-foreground/30" />
                      <h3 className="mb-2 text-lg font-medium text-foreground">暂无发行商数据</h3>
                      <p className="mb-4 max-w-md text-sm text-muted-foreground">
                        发行商低价分析需要游戏库和价格数据支持。请先前往「数据同步」页面同步游戏数据和价格信息。
                      </p>
                      <div className="flex gap-2">
                        <a
                          href="/sync"
                          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:brightness-110"
                        >
                          <RefreshCw size={14} />
                          前往数据同步
                        </a>
                      </div>
                    </CardContent>
                  </Card>
                )
              )}
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* ══════════════════════════════════════════════════════════════
          趋势分析区域（选中发行商后显示）
         ══════════════════════════════════════════════════════════════ */}
      {selectedPublisher && trendData && (
        <>
          {/* 趋势分析标题 */}
          <ScrollReveal delay={0.2}>
            <div className="flex items-center gap-3 pt-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-purple">
                <TrendingDown size={20} className="text-white" />
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  趋势分析 - {selectedPublisher}
                </h2>
                <p className="text-sm text-muted-foreground">
                  价格对比、折扣分布与游戏详情
                </p>
              </div>
            </div>
          </ScrollReveal>

          {/* 统计摘要卡片 */}
          <ScrollReveal delay={0.22}>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[0])}>
                <div className="flex items-center gap-2 mb-2">
                  <Package size={14} className="text-blue-400" />
                  <span className="text-xs text-muted-foreground">总游戏数</span>
                </div>
                <AnimatedCounter to={trendData.totalGames} className="text-2xl font-bold text-foreground" />
              </div>

              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[1])}>
                <div className="flex items-center gap-2 mb-2">
                  <Percent size={14} className="text-emerald-400" />
                  <span className="text-xs text-muted-foreground">打折游戏</span>
                </div>
                <AnimatedCounter to={trendData.discountedGames} className="text-2xl font-bold text-foreground" />
              </div>

              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[2])}>
                <div className="flex items-center gap-2 mb-2">
                  <TrendingDown size={14} className="text-purple-400" />
                  <span className="text-xs text-muted-foreground">平均折扣</span>
                </div>
                <div className="flex items-baseline gap-1">
                  <AnimatedCounter to={trendData.avgDiscount} className="text-2xl font-bold text-foreground" />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              </div>

              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[3])}>
                <div className="flex items-center gap-2 mb-2">
                  <PiggyBank size={14} className="text-amber-400" />
                  <span className="text-xs text-muted-foreground">潜在节省</span>
                </div>
                <div className="flex items-baseline gap-0.5">
                  <span className="text-sm text-muted-foreground">¥</span>
                  <AnimatedCounter to={Math.round(trendData.totalSavings)} className="text-2xl font-bold text-foreground" />
                </div>
              </div>

              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[4])}>
                <div className="flex items-center gap-2 mb-2">
                  <Trophy size={14} className="text-rose-400" />
                  <span className="text-xs text-muted-foreground">最佳折扣</span>
                </div>
                {trendData.bestDeal ? (
                  <div>
                    <div className="flex items-baseline gap-1">
                      <AnimatedCounter to={trendData.bestDeal.currentDiscount} className="text-2xl font-bold text-foreground" />
                      <span className="text-sm text-muted-foreground">%</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                      {trendData.bestDeal.name}
                    </p>
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">-</span>
                )}
              </div>
            </div>
          </ScrollReveal>

          {/* 价格对比图 */}
          <ScrollReveal delay={0.25}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 size={18} className="text-primary" />
                  价格对比 (当前价 vs 史低价)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {priceChartOption && Object.keys(priceChartOption).length > 0 ? (
                  <ReactECharts option={priceChartOption} style={{ height: 320 }} opts={{ renderer: 'svg' }} />
                ) : (
                  <div className="flex h-[320px] items-center justify-center text-sm text-muted-foreground">
                    暂无价格数据
                  </div>
                )}
              </CardContent>
            </Card>
          </ScrollReveal>

          {/* 折扣分布 + 最佳交易 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ScrollReveal delay={0.28}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Percent size={18} className="text-success" />
                    折扣分布
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {discountPieOption && Object.keys(discountPieOption).length > 0 ? (
                    <ReactECharts option={discountPieOption} style={{ height: 260 }} opts={{ renderer: 'svg' }} />
                  ) : (
                    <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
                      暂无折扣数据
                    </div>
                  )}
                </CardContent>
              </Card>
            </ScrollReveal>

            <ScrollReveal delay={0.3}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Trophy size={18} className="text-warning" />
                    最佳交易
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {trendData.bestDeal ? (
                    <div className="space-y-4">
                      <div className="flex items-center gap-4">
                        <img
                          src={`https://cdn.akamai.steamstatic.com/steam/apps/${trendData.bestDeal.appId}/header.jpg`}
                          alt={trendData.bestDeal.name}
                          className="h-16 w-28 rounded-lg object-cover flex-shrink-0"
                          loading="lazy"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        <div className="min-w-0">
                          <p className="font-medium truncate">{trendData.bestDeal.name}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <Badge variant="success" className="text-xs">
                              -{trendData.bestDeal.currentDiscount}%
                            </Badge>
                            {trendData.bestDeal.isHistoricalLow && (
                              <Badge variant="warning" className="text-[10px]">
                                <ArrowDownRight size={10} className="mr-0.5" />
                                史低
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg bg-background/50 p-3">
                          <p className="text-xs text-muted-foreground">当前价格</p>
                          <p className="text-lg font-bold text-primary">
                            ¥{(trendData.bestDeal.currentPrice ?? 0).toFixed(0)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-background/50 p-3">
                          <p className="text-xs text-muted-foreground">历史低价</p>
                          <p className="text-lg font-bold text-success">
                            ¥{(trendData.bestDeal.historicalLow ?? 0).toFixed(0)}
                          </p>
                        </div>
                      </div>
                      <a
                        href={`https://store.steampowered.com/app/${trendData.bestDeal.appId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                      >
                        <ExternalLink size={12} />
                        在 Steam 商店查看
                      </a>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                      <TrendingUp size={32} className="mb-2 opacity-30" />
                      <p className="text-sm">暂无折扣交易</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </ScrollReveal>
          </div>

          {/* 游戏价格详细表格 */}
          <ScrollReveal delay={0.32}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DollarSign size={18} className="text-chart-5" />
                  游戏价格详情 ({sortedTrendGames.length} 款)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-[180px]">
                          <button
                            onClick={() => handleSort('name')}
                            className="flex items-center gap-1 hover:text-foreground transition-colors"
                          >
                            游戏名
                            {sortField === 'name' && (
                              <span className="text-[10px]">{sortDir === 'asc' ? '↑' : '↓'}</span>
                            )}
                          </button>
                        </TableHead>
                        <TableHead className="text-right">
                          <button
                            onClick={() => handleSort('currentPrice')}
                            className="flex items-center gap-1 hover:text-foreground transition-colors ml-auto"
                          >
                            当前价格
                            {sortField === 'currentPrice' && (
                              <span className="text-[10px]">{sortDir === 'asc' ? '↑' : '↓'}</span>
                            )}
                          </button>
                        </TableHead>
                        <TableHead className="text-right">
                          <button
                            onClick={() => handleSort('historicalLow')}
                            className="flex items-center gap-1 hover:text-foreground transition-colors ml-auto"
                          >
                            史低价
                            {sortField === 'historicalLow' && (
                              <span className="text-[10px]">{sortDir === 'asc' ? '↑' : '↓'}</span>
                            )}
                          </button>
                        </TableHead>
                        <TableHead className="text-right">
                          <button
                            onClick={() => handleSort('currentDiscount')}
                            className="flex items-center gap-1 hover:text-foreground transition-colors ml-auto"
                          >
                            折扣
                            {sortField === 'currentDiscount' && (
                              <span className="text-[10px]">{sortDir === 'asc' ? '↑' : '↓'}</span>
                            )}
                          </button>
                        </TableHead>
                        {hasReviewData && (
                          <TableHead className="text-right">
                            <button
                              onClick={() => handleSort('rating')}
                              className="flex items-center gap-1 hover:text-foreground transition-colors ml-auto"
                            >
                              好评率
                              {sortField === 'rating' && (
                                <span className="text-[10px]">{sortDir === 'asc' ? '↑' : '↓'}</span>
                              )}
                            </button>
                          </TableHead>
                        )}
                        <TableHead className="text-center">区域</TableHead>
                        <TableHead className="text-center w-[50px]">链接</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedTrendGames.map((game) => (
                        <TableRow
                          key={game.appId}
                          className={cn(
                            'transition-colors',
                            game.isHistoricalLow && 'bg-success/5 hover:bg-success/10',
                          )}
                        >
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <img
                                src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`}
                                alt={game.name}
                                className="h-7 w-12 rounded object-cover flex-shrink-0"
                                loading="lazy"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).style.display = 'none';
                                }}
                              />
                              <span className="truncate text-xs font-medium max-w-[160px]">
                                {game.name}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <span className={cn(
                              'text-xs font-semibold',
                              game.isHistoricalLow ? 'text-success' : 'text-primary',
                            )}>
                              {game.currentPrice !== null ? `¥${game.currentPrice.toFixed(0)}` : '-'}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <span className="text-xs text-success">
                              {game.historicalLow !== null ? `¥${game.historicalLow.toFixed(0)}` : '-'}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            {game.hasDiscount ? (
                              <Badge variant="success" className="text-[10px]">
                                -{game.currentDiscount}%
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          {hasReviewData && (
                            <TableCell className="text-right">
                              {game.rating > 0 ? (
                                <span className="inline-flex items-center gap-0.5 text-xs">
                                  <Star size={10} className="text-warning fill-warning" />
                                  {game.rating}%
                                </span>
                              ) : (
                                <span className="text-xs text-muted-foreground">-</span>
                              )}
                            </TableCell>
                          )}
                          <TableCell className="text-center">
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                              <MapPin size={10} />
                              {game.region}
                            </span>
                          </TableCell>
                          <TableCell className="text-center">
                            <a
                              href={`https://store.steampowered.com/app/${game.appId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex text-muted-foreground hover:text-primary transition-colors"
                            >
                              <ExternalLink size={12} />
                            </a>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {sortedTrendGames.length === 0 && (
                  <div className="py-8 text-center text-sm text-muted-foreground">
                    暂无游戏数据
                  </div>
                )}
              </CardContent>
            </Card>
          </ScrollReveal>
        </>
      )}
    </div>
  );
}
