import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { usePriceStore, useGameStore } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { HoverCard } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import {
  Trophy,
  TrendingDown,
  TrendingUp,
  Star,
  Search,
  ExternalLink,
  Percent,
  DollarSign,
  BarChart3,
  RefreshCw,
  Globe,
} from 'lucide-react';
import { REGION_FLAG_MAP, REGION_NAME_MAP } from '@/services/csv-price-import';

type SortMode = 'price' | 'discount' | 'value';

const SORT_OPTIONS: { value: SortMode; label: string; icon: typeof Trophy }[] = [
  { value: 'price', label: '价格排行', icon: DollarSign },
  { value: 'discount', label: '折扣力度', icon: Percent },
  { value: 'value', label: '性价比', icon: Star },
];



/* ── 主组件 ── */
export function PriceRanking() {
  const { prices } = usePriceStore();
  const { games } = useGameStore();
  const [sortMode, setSortMode] = useState<SortMode>('price');
  const [searchQuery, setSearchQuery] = useState('');

  /* ── 构建价格数据 ── */
  const priceData = useMemo(() => {
    const priceMap = new Map(prices.map((p) => [p.appId, p]));

    return games
      .map((game) => {
        const price = priceMap.get(game.appId);
        const currentPrice = price?.currentPrice ?? null;
        const discount = price?.currentDiscount ?? 0;
        const historicalLow = price?.historicalLow ?? null;
        const rating = game.rating ?? 0;
        const playtime = game.playtime ?? 0;

        // 多区域数据
        const regionPrices = price?.regionPrices || {};
        const regionCount = Object.keys(regionPrices).length;
        const cheapestRegionCode = price?.historicalLowRegion || '';

        // 性价比评分 = (rating * 0.4 + discount * 0.3 + min(playtime/100, 1) * 30) / log(price+1)
        const priceForCalc = currentPrice ?? 999;
        const valueScore =
          priceForCalc > 0
            ? Math.round(((rating * 0.4 + discount * 0.3 + Math.min(playtime / 100, 1) * 30) / Math.log(priceForCalc + 1)) * 100) / 100
            : 0;

        return {
          appId: game.appId,
          name: game.name?.cn || game.name?.en || `App ${game.appId}`,
          currentPrice,
          discount,
          historicalLow,
          historicalLowRegion: price?.historicalLowRegion || '',
          rating,
          playtime,
          valueScore,
          publisher: game.publisher || '',
          regionCount,
          cheapestRegionCode,
        };
      })
      .filter((item) => item.currentPrice !== null);
  }, [games, prices]);

  /* ── 筛选与排序 ── */
  const rankedData = useMemo(() => {
    let data = [...priceData];

    // 搜索筛选
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      data = data.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.publisher.toLowerCase().includes(q) ||
          item.appId.toString().includes(q),
      );
    }

    // 排序
    switch (sortMode) {
      case 'price':
        data.sort((a, b) => (a.currentPrice ?? 999) - (b.currentPrice ?? 999));
        break;
      case 'discount':
        data.sort((a, b) => b.discount - a.discount);
        break;
      case 'value':
        data.sort((a, b) => b.valueScore - a.valueScore);
        break;
    }

    return data.slice(0, 50);
  }, [priceData, sortMode, searchQuery]);

  /* ── 统计概览 ── */
  const overview = useMemo(() => {
    const discounted = priceData.filter((p) => p.discount > 0);
    const avgDiscount = discounted.length > 0
      ? Math.round(discounted.reduce((s, p) => s + p.discount, 0) / discounted.length)
      : 0;
    const minPrice = priceData.length > 0
      ? Math.min(...priceData.map((p) => p.currentPrice ?? 999))
      : 0;
    const maxDiscount = priceData.length > 0
      ? Math.max(...priceData.map((p) => p.discount))
      : 0;

    return {
      totalGames: priceData.length,
      discountedCount: discounted.length,
      avgDiscount,
      minPrice: Math.round(minPrice),
      maxDiscount,
    };
  }, [priceData]);

  /* ── ECharts: 价格分布 ── */
  const distributionOption: EChartsOption = useMemo(() => {
    const ranges = [
      { label: '免费', min: 0, max: 0 },
      { label: '0-30', min: 0.01, max: 30 },
      { label: '30-60', min: 30, max: 60 },
      { label: '60-100', min: 60, max: 100 },
      { label: '100-200', min: 100, max: 200 },
      { label: '200+', min: 200, max: Infinity },
    ];

    const counts = ranges.map((r) => ({
      label: r.label,
      count: priceData.filter((p) => {
        const price = p.currentPrice ?? 0;
        return r.max === 0 ? price === 0 : price > r.min && price <= r.max;
      }).length,
    }));

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(22,32,44,0.95)',
        borderColor: 'rgba(102,192,244,0.2)',
        textStyle: { color: '#c7d5e0', fontSize: 12 },
      },
      grid: { top: 20, right: 20, bottom: 30, left: 50 },
      xAxis: {
        type: 'category',
        data: counts.map((c) => c.label),
        axisLabel: { color: '#55606d', fontSize: 11 },
        axisLine: { lineStyle: { color: 'rgba(102,192,244,0.1)' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#55606d', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(102,192,244,0.06)' } },
      },
      series: [
        {
          type: 'bar',
          data: counts.map((c) => c.count),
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
          barMaxWidth: 40,
        },
      ],
    };
  }, [priceData]);

  return (
    <div className="space-y-6">
      {/* 概览卡片 */}
      <ScrollReveal>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {[
            { label: '游戏总数', value: overview.totalGames, gradient: 'bg-gradient-blue' },
            { label: '打折中', value: overview.discountedCount, gradient: 'bg-gradient-emerald' },
            { label: '平均折扣', value: `-${overview.avgDiscount}%`, gradient: 'bg-gradient-purple' },
            { label: '最低价', value: `¥${overview.minPrice}`, gradient: 'bg-gradient-amber' },
            { label: '最大折扣', value: `-${overview.maxDiscount}%`, gradient: 'bg-gradient-rose' },
          ].map((card) => (
            <HoverCard key={card.label} glowColor="rgba(102,192,244,0.1)">
              <div className="p-4 text-center">
                <div className={cn('mx-auto flex h-9 w-9 items-center justify-center rounded-lg', card.gradient)}>
                  <TrendingDown size={16} className="text-white" />
                </div>
                <p className="mt-2 text-xl font-bold">{card.value}</p>
                <p className="text-xs text-muted-foreground">{card.label}</p>
              </div>
            </HoverCard>
          ))}
        </div>
      </ScrollReveal>

      {/* 搜索 + 排序切换 */}
      <ScrollReveal delay={0.05}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索游戏名称或发行商..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-border bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary transition-colors"
            />
          </div>
          <div className="flex rounded-lg border border-border bg-card p-1">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setSortMode(opt.value)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  sortMode === opt.value
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <opt.icon size={13} />
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </ScrollReveal>

      {/* 价格分布图 */}
      <ScrollReveal delay={0.1}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 size={18} className="text-primary" />
              价格分布
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ReactECharts option={distributionOption} style={{ height: 220 }} opts={{ renderer: 'svg' }} />
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* 排行列表 */}
      <ScrollReveal delay={0.15}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy size={18} className="text-warning" />
              {SORT_OPTIONS.find((o) => o.value === sortMode)?.label} TOP {rankedData.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {rankedData.length > 0 ? (
              <div className="space-y-2">
                {rankedData.map((item, i) => (
                  <div
                    key={item.appId}
                    className="card-hover flex items-center gap-3 rounded-lg border border-border bg-background/50 p-3"
                  >
                    {/* 排名 */}
                    <span
                      className={cn(
                        'flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold',
                        i < 3
                          ? 'bg-warning/15 text-warning'
                          : 'bg-secondary text-muted-foreground',
                      )}
                    >
                      {i + 1}
                    </span>

                    {/* 游戏封面 */}
                    <img
                      src={`https://cdn.akamai.steamstatic.com/steam/apps/${item.appId}/header.jpg`}
                      alt={item.name}
                      className="h-10 w-16 rounded object-cover flex-shrink-0"
                      loading="lazy"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />

                    {/* 游戏信息 */}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {item.rating > 0 && (
                          <span className="flex items-center gap-0.5">
                            <Star size={10} className="text-warning fill-warning" />
                            {item.rating}%
                          </span>
                        )}
                        {item.publisher && <span>{item.publisher}</span>}
                      </div>
                    </div>

                    {/* 折扣 */}
                    {item.discount > 0 && (
                      <Badge variant="success" className="text-[10px]">
                        -{item.discount}%
                      </Badge>
                    )}

                    {/* 史低 */}
                    {item.historicalLow !== null && item.historicalLow < (item.currentPrice ?? Infinity) && (
                      <div className="text-right hidden sm:block">
                        <p className="text-[10px] text-muted-foreground">史低</p>
                        <p className="text-xs text-warning">¥{item.historicalLow.toFixed(0)}</p>
                        {item.cheapestRegionCode && (
                          <p className="text-[10px] text-muted-foreground">
                            {REGION_FLAG_MAP[item.cheapestRegionCode] || ''} {REGION_NAME_MAP[item.cheapestRegionCode] || item.cheapestRegionCode}
                          </p>
                        )}
                      </div>
                    )}

                    {/* 多区域标记 */}
                    {item.regionCount > 1 && (
                      <Badge variant="secondary" className="text-[10px] gap-0.5">
                        <Globe size={9} />
                        {item.regionCount}区
                      </Badge>
                    )}

                    {/* 当前价格 */}
                    <div className="text-right min-w-[60px]">
                      <p className="text-sm font-bold text-primary">
                        ¥{(item.currentPrice ?? 0).toFixed(0)}
                      </p>
                      {sortMode === 'value' && (
                        <p className="text-[10px] text-muted-foreground">性价比 {item.valueScore}</p>
                      )}
                    </div>

                    {/* Steam 链接 */}
                    <a
                      href={`https://store.steampowered.com/app/${item.appId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-shrink-0 text-muted-foreground hover:text-primary transition-colors"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </div>
                ))}
              </div>
            ) : searchQuery ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                未找到匹配的游戏
              </div>
            ) : (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                  <TrendingUp className="mb-4 h-12 w-12 text-muted-foreground/30" />
                  <h3 className="mb-2 text-lg font-medium text-foreground">暂无价格数据</h3>
                  <p className="mb-4 max-w-md text-sm text-muted-foreground">
                    价格数据需要通过 Steam API 同步获取。请前往「数据同步」页面执行价格同步，或导入包含价格数据的 CSV 文件。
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
            )}
          </CardContent>
        </Card>
      </ScrollReveal>
    </div>
  );
}
