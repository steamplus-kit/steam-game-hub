import { useMemo, useState, useCallback } from 'react';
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
import {
  TrendingDown, DollarSign, Percent, Star, ExternalLink,
  MapPin, Search, ArrowDownRight, TrendingUp, Building2,
  Package, PiggyBank, Trophy,
} from 'lucide-react';

/* ── 接口定义 ── */
interface GamePriceEntry {
  appId: number;
  name: string;
  currentPrice: number | null;
  historicalLow: number | null;
  historicalLowRegion: string;
  currentDiscount: number;
  rating: number;
  region: string;
  isHistoricalLow: boolean;
  hasDiscount: boolean;
}

interface PublisherTrendStats {
  publisher: string;
  totalGames: number;
  discountedGames: number;
  avgDiscount: number;
  totalSavings: number;
  bestDeal: GamePriceEntry | null;
  games: GamePriceEntry[];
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

/* ── 组件 ── */
interface PublisherTrendProps {
  /** 外部传入的选中发行商（可选） */
  initialPublisher?: string | null;
}

export function PublisherTrend({ initialPublisher = null }: PublisherTrendProps) {
  const { prices } = usePriceStore();
  const { games } = useGameStore();
  const { reviews } = useReviewStore();
  const [selectedPublisher, setSelectedPublisher] = useState<string | null>(initialPublisher);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<keyof GamePriceEntry>('currentDiscount');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  /* ── 发行商列表 ── */
  const publishers = useMemo(() => {
    const publisherMap = new Map<string, number>();
    games.forEach((game) => {
      const pub = game.publisher || '未知';
      if (pub !== '未知') {
        publisherMap.set(pub, (publisherMap.get(pub) || 0) + 1);
      }
    });
    return Array.from(publisherMap.entries())
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
  }, [games]);

  /* ── 搜索筛选发行商 ── */
  const filteredPublishers = useMemo(() => {
    if (!searchQuery) return publishers;
    const q = searchQuery.toLowerCase();
    return publishers.filter((p) => p.name.toLowerCase().includes(q));
  }, [publishers, searchQuery]);

  /* ── 选中发行商的趋势数据 ── */
  const trendStats = useMemo<PublisherTrendStats | null>(() => {
    if (!selectedPublisher) return null;

    const priceMap = new Map(prices.map((p) => [p.appId, p]));
    const reviewMap = new Map(reviews.map((r) => [r.appId, r]));
    const publisherGames = games.filter((g) => g.publisher === selectedPublisher);

    if (publisherGames.length === 0) return null;

    const gameEntries: GamePriceEntry[] = publisherGames.map((game) => {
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
        historicalLowRegion: region,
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

    const bestDeal = gameEntries.reduce<GamePriceEntry | null>((best, g) => {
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
    if (!trendStats) return false;
    return trendStats.games.some((g) => g.rating > 0);
  }, [trendStats]);

  /* ── 排序后的游戏列表 ── */
  const sortedGames = useMemo(() => {
    if (!trendStats) return [];
    const sorted = [...trendStats.games];
    sorted.sort((a, b) => {
      const aVal = a[sortField] ?? (sortDir === 'asc' ? Infinity : -Infinity);
      const bVal = b[sortField] ?? (sortDir === 'asc' ? Infinity : -Infinity);
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortDir === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });
    return sorted;
  }, [trendStats, sortField, sortDir]);

  /* ── 排序切换 ── */
  const handleSort = useCallback((field: keyof GamePriceEntry) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  }, [sortField]);

  /* ── 价格趋势图（柱状图：当前价 vs 史低价） ── */
  const priceChartOption = useMemo<EChartsOption>(() => {
    if (!trendStats || trendStats.games.length === 0) return {};

    const withPrice = trendStats.games
      .filter((g) => g.currentPrice !== null || g.historicalLow !== null)
      .sort((a, b) => (a.currentPrice ?? 0) - (b.currentPrice ?? 0));

    return {
      ...CHART_THEME.tooltip,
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
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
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
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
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
  }, [trendStats]);

  /* ── 折扣分布饼图 ── */
  const discountPieOption = useMemo<EChartsOption>(() => {
    if (!trendStats) return {};

    const segments = [
      { name: '无折扣', range: [0, 0], color: '#4b5563' },
      { name: '1-25%', range: [1, 25], color: '#3b82f6' },
      { name: '26-50%', range: [26, 50], color: '#8b5cf6' },
      { name: '51-75%', range: [51, 75], color: '#f59e0b' },
      { name: '76%+', range: [76, 100], color: '#ef4444' },
    ];

    const data = segments.map((seg) => {
      const count = trendStats.games.filter((g) => {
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
  }, [trendStats]);

  /* ── 无数据降级 ── */
  if (games.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Package size={48} className="mb-4 opacity-30" />
        <p className="text-sm">暂无发行商数据，请先导入游戏库</p>
      </div>
    );
  }

  if (prices.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <DollarSign size={48} className="mb-4 opacity-30" />
        <p className="text-sm">暂无价格数据，请先同步价格</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── 发行商选择器 ── */}
      <ScrollReveal>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 size={18} className="text-primary" />
              选择发行商
            </CardTitle>
          </CardHeader>
          <CardContent>
            {/* 搜索 */}
            <div className="relative mb-4 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="搜索发行商..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-border bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary transition-colors"
              />
            </div>

            {/* 发行商按钮组 */}
            <div className="flex flex-wrap gap-2 max-h-[200px] overflow-y-auto pr-1">
              {filteredPublishers.slice(0, 50).map((pub) => (
                <button
                  key={pub.name}
                  onClick={() => setSelectedPublisher(
                    selectedPublisher === pub.name ? null : pub.name,
                  )}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                    selectedPublisher === pub.name
                      ? 'border-primary bg-primary/10 text-primary shadow-sm shadow-primary/20'
                      : 'border-border bg-background/50 text-muted-foreground hover:border-primary/30 hover:text-foreground',
                  )}
                >
                  <span className="truncate max-w-[120px]">{pub.name}</span>
                  <span className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px]',
                    selectedPublisher === pub.name
                      ? 'bg-primary/20 text-primary'
                      : 'bg-secondary text-muted-foreground',
                  )}>
                    {pub.count}
                  </span>
                </button>
              ))}
              {filteredPublishers.length === 0 && (
                <p className="text-xs text-muted-foreground py-2">未找到匹配的发行商</p>
              )}
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* ── 趋势数据（选中发行商后显示） ── */}
      {selectedPublisher && trendStats && (
        <>
          {/* 统计摘要卡片 */}
          <ScrollReveal delay={0.05}>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {/* 总游戏数 */}
              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[0])}>
                <div className="flex items-center gap-2 mb-2">
                  <Package size={14} className="text-blue-400" />
                  <span className="text-xs text-muted-foreground">总游戏数</span>
                </div>
                <AnimatedCounter
                  to={trendStats.totalGames}
                  className="text-2xl font-bold text-foreground"
                />
              </div>

              {/* 打折游戏数 */}
              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[1])}>
                <div className="flex items-center gap-2 mb-2">
                  <Percent size={14} className="text-emerald-400" />
                  <span className="text-xs text-muted-foreground">打折游戏</span>
                </div>
                <AnimatedCounter
                  to={trendStats.discountedGames}
                  className="text-2xl font-bold text-foreground"
                />
              </div>

              {/* 平均折扣 */}
              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[2])}>
                <div className="flex items-center gap-2 mb-2">
                  <TrendingDown size={14} className="text-purple-400" />
                  <span className="text-xs text-muted-foreground">平均折扣</span>
                </div>
                <div className="flex items-baseline gap-1">
                  <AnimatedCounter
                    to={trendStats.avgDiscount}
                    className="text-2xl font-bold text-foreground"
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              </div>

              {/* 潜在节省 */}
              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[3])}>
                <div className="flex items-center gap-2 mb-2">
                  <PiggyBank size={14} className="text-amber-400" />
                  <span className="text-xs text-muted-foreground">潜在节省</span>
                </div>
                <div className="flex items-baseline gap-0.5">
                  <span className="text-sm text-muted-foreground">¥</span>
                  <AnimatedCounter
                    to={Math.round(trendStats.totalSavings)}
                    className="text-2xl font-bold text-foreground"
                  />
                </div>
              </div>

              {/* 最佳折扣 */}
              <div className={cn('rounded-xl border border-border p-4 bg-gradient-to-br', STAT_GRADIENTS[4])}>
                <div className="flex items-center gap-2 mb-2">
                  <Trophy size={14} className="text-rose-400" />
                  <span className="text-xs text-muted-foreground">最佳折扣</span>
                </div>
                {trendStats.bestDeal ? (
                  <div>
                    <div className="flex items-baseline gap-1">
                      <AnimatedCounter
                        to={trendStats.bestDeal.currentDiscount}
                        className="text-2xl font-bold text-foreground"
                      />
                      <span className="text-sm text-muted-foreground">%</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                      {trendStats.bestDeal.name}
                    </p>
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">-</span>
                )}
              </div>
            </div>
          </ScrollReveal>

          {/* 价格趋势图 */}
          <ScrollReveal delay={0.1}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BarChart3Icon size={18} className="text-primary" />
                  {selectedPublisher} - 价格对比 (当前价 vs 史低价)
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
            {/* 折扣分布饼图 */}
            <ScrollReveal delay={0.15}>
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

            {/* 最佳交易卡片 */}
            <ScrollReveal delay={0.2}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Trophy size={18} className="text-warning" />
                    最佳交易
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {trendStats.bestDeal ? (
                    <div className="space-y-4">
                      <div className="flex items-center gap-4">
                        <img
                          src={`https://cdn.akamai.steamstatic.com/steam/apps/${trendStats.bestDeal.appId}/header.jpg`}
                          alt={trendStats.bestDeal.name}
                          className="h-16 w-28 rounded-lg object-cover flex-shrink-0"
                          loading="lazy"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        <div className="min-w-0">
                          <p className="font-medium truncate">{trendStats.bestDeal.name}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <Badge variant="success" className="text-xs">
                              -{trendStats.bestDeal.currentDiscount}%
                            </Badge>
                            {trendStats.bestDeal.isHistoricalLow && (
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
                            ¥{(trendStats.bestDeal.currentPrice ?? 0).toFixed(0)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-background/50 p-3">
                          <p className="text-xs text-muted-foreground">历史低价</p>
                          <p className="text-lg font-bold text-success">
                            ¥{(trendStats.bestDeal.historicalLow ?? 0).toFixed(0)}
                          </p>
                        </div>
                      </div>
                      <a
                        href={`https://store.steampowered.com/app/${trendStats.bestDeal.appId}`}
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
          <ScrollReveal delay={0.25}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DollarSign size={18} className="text-chart-5" />
                  {selectedPublisher} - 游戏价格详情 ({sortedGames.length} 款)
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
                      {sortedGames.map((game) => (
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
                {sortedGames.length === 0 && (
                  <div className="py-8 text-center text-sm text-muted-foreground">
                    暂无游戏数据
                  </div>
                )}
              </CardContent>
            </Card>
          </ScrollReveal>
        </>
      )}

      {/* 未选中发行商时的提示 */}
      {!selectedPublisher && (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <TrendingDown size={40} className="mb-3 opacity-30" />
          <p className="text-sm">请从上方选择一个发行商查看趋势分析</p>
        </div>
      )}
    </div>
  );
}

/* ── 简单的柱状图图标（避免额外导入） ── */
function BarChart3Icon({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 3v18h18" />
      <path d="M18 17V9" />
      <path d="M13 17V5" />
      <path d="M8 17v-3" />
    </svg>
  );
}
