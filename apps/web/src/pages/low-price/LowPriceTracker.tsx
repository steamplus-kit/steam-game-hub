import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { usePriceStore, useGameStore } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import {
  TrendingDown,
  MapPin,
  Trophy,
  ExternalLink,
  Search,
  Bell,
  ArrowDown,
  Star,
  RefreshCw,
} from 'lucide-react';
import { REGION_CODE_NAME, REGION_FLAGS } from '@/lib/regionMapping';

/* ── 主组件 ── */
export function LowPriceTracker() {
  const { prices } = usePriceStore();
  const { games } = useGameStore();
  const [searchQuery, setSearchQuery] = useState('');

  /* ── 构建数据 ── */
  const priceData = useMemo(() => {
    const priceMap = new Map(prices.map((p) => [p.appId, p]));

    return games
      .map((game) => {
        const price = priceMap.get(game.appId);
        return {
          appId: game.appId,
          name: game.name?.cn || game.name?.en || `App ${game.appId}`,
          currentPrice: price?.currentPrice ?? null,
          historicalLow: price?.historicalLow ?? null,
          historicalLowRegion: price?.historicalLowRegion || '',
          historicalLowDate: price?.historicalLowDate || '',
          discount: price?.currentDiscount ?? 0,
          rating: game.rating ?? 0,
          playtime: game.playtime ?? 0,
          publisher: game.publisher || '',
          isAtHistoricalLow:
            price?.currentPrice != null &&
            price?.historicalLow != null &&
            price.currentPrice <= price.historicalLow,
        };
      })
      .filter((item) => item.historicalLow !== null);
  }, [games, prices]);

  /* ── 史低游戏 ── */
  const historicalLowGames = useMemo(() => {
    return priceData
      .filter((item) => item.isAtHistoricalLow)
      .sort((a, b) => (a.currentPrice ?? 999) - (b.currentPrice ?? 999));
  }, [priceData]);

  /* ── 接近史低的游戏 (价格 < 史低 * 1.1) ── */
  const nearLowGames = useMemo(() => {
    return priceData
      .filter((item) => {
        if (!item.isAtHistoricalLow && item.currentPrice !== null && item.historicalLow !== null) {
          return item.currentPrice <= item.historicalLow * 1.1;
        }
        return false;
      })
      .sort((a, b) => (a.currentPrice ?? 999) / (a.historicalLow ?? 1) - (b.currentPrice ?? 999) / (b.historicalLow ?? 1));
  }, [priceData]);

  /* ── 搜索筛选 ── */
  const filteredData = useMemo(() => {
    if (!searchQuery) return priceData;
    const q = searchQuery.toLowerCase();
    return priceData.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.publisher.toLowerCase().includes(q),
    );
  }, [priceData, searchQuery]);

  /* ── 统计概览 ── */
  const stats = useMemo(() => {
    const totalWithHistory = priceData.length;
    const atLowCount = historicalLowGames.length;
    const nearLowCount = nearLowGames.length;
    const totalSavings = priceData.reduce((sum, item) => {
      if (item.currentPrice !== null && item.historicalLow !== null && item.currentPrice > item.historicalLow) {
        return sum + (item.currentPrice - item.historicalLow);
      }
      return sum;
    }, 0);

    return {
      totalWithHistory,
      atLowCount,
      nearLowCount,
      totalSavings: Math.round(totalSavings),
    };
  }, [priceData, historicalLowGames, nearLowGames]);

  /* ── ECharts: 史低分布图 ── */
  const chartOption: EChartsOption = useMemo(() => {
    const regions = new Map<string, number>();
    priceData.forEach((item) => {
      if (item.historicalLowRegion) {
        regions.set(item.historicalLowRegion, (regions.get(item.historicalLowRegion) || 0) + 1);
      }
    });

    const sorted = Array.from(regions.entries())
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10);

    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(22,32,44,0.95)',
        borderColor: 'rgba(102,192,244,0.2)',
        textStyle: { color: '#c7d5e0', fontSize: 12 },
      },
      series: [
        {
          type: 'pie',
          radius: ['45%', '72%'],
          center: ['50%', '50%'],
          padAngle: 2,
          itemStyle: { borderRadius: 6 },
          label: {
            show: true,
            color: '#8b939c',
            fontSize: 11,
            formatter: '{b}\n{c} 款',
          },
          data: sorted.map(([region, count]) => {
            const flag = REGION_FLAGS[region] || '❓';
            const name = REGION_CODE_NAME[region] || region;
            return {
              value: count,
              name: region === 'Unknown' ? '❓ 未知' : `${flag} ${name}`,
            };
          }),
          color: ['#66c0f4', '#10b981', '#a855f7', '#f59e0b', '#f43f5e', '#06b6d4', '#3b82f6', '#84cc16', '#ec4899', '#14b8a6'],
        },
      ],
    };
  }, [priceData]);

  return (
    <div className="space-y-6">
      {/* KPI 卡片 */}
      <ScrollReveal>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <HoverCard glowColor="rgba(16,185,129,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-emerald">
                  <Trophy size={18} className="text-white" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold">
                <AnimatedCounter to={stats.atLowCount} suffix=" 款" duration={1.5} />
              </p>
              <p className="text-sm text-muted-foreground">当前史低</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(245,158,11,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-amber">
                  <Bell size={18} className="text-white" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold">
                <AnimatedCounter to={stats.nearLowCount} suffix=" 款" duration={1.5} />
              </p>
              <p className="text-sm text-muted-foreground">接近史低</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(102,192,244,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-blue">
                  <TrendingDown size={18} className="text-white" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold">
                <AnimatedCounter to={stats.totalWithHistory} suffix=" 款" duration={1.5} />
              </p>
              <p className="text-sm text-muted-foreground">有史低记录</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(244,63,94,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-rose">
                  <ArrowDown size={18} className="text-white" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold text-primary">
                <AnimatedCounter to={stats.totalSavings} prefix="¥" duration={1.5} />
              </p>
              <p className="text-sm text-muted-foreground">可节省金额</p>
            </div>
          </HoverCard>
        </div>
      </ScrollReveal>

      {/* 史低地区分布图 */}
      <ScrollReveal delay={0.1}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin size={18} className="text-primary" />
              史低地区分布
            </CardTitle>
          </CardHeader>
          <CardContent>
            {priceData.some((p) => p.historicalLowRegion) ? (
              <ReactECharts option={chartOption} style={{ height: 280 }} opts={{ renderer: 'svg' }} />
            ) : (
              <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                暂无史低地区数据
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* 当前史低游戏列表 */}
      <ScrollReveal delay={0.15}>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Trophy size={18} className="text-success" />
                当前史低游戏 ({historicalLowGames.length})
              </CardTitle>
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="搜索游戏..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background py-1.5 pl-9 pr-3 text-xs outline-none focus:border-primary transition-colors"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {historicalLowGames.length > 0 ? (
              <div className="space-y-2">
                {(searchQuery ? filteredData.filter((d) => d.isAtHistoricalLow) : historicalLowGames).map((item) => (
                  <div
                    key={item.appId}
                    className="card-hover flex items-center gap-3 rounded-lg border border-success/20 bg-success/5 p-3"
                  >
                    <img
                      src={`https://cdn.akamai.steamstatic.com/steam/apps/${item.appId}/header.jpg`}
                      alt={item.name}
                      className="h-10 w-16 rounded object-cover flex-shrink-0"
                      loading="lazy"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {item.rating > 0 && (
                          <span className="flex items-center gap-0.5">
                            <Star size={10} className="text-warning fill-warning" />
                            {item.rating}%
                          </span>
                        )}
                        {item.historicalLowRegion && (
                          <span className="flex items-center gap-0.5">
                            <MapPin size={10} />
                            {item.historicalLowRegion}
                          </span>
                        )}
                        {item.historicalLowDate && (
                          <span>{item.historicalLowDate}</span>
                        )}
                      </div>
                    </div>
                    <Badge variant="success" className="text-[10px]">
                      史低
                    </Badge>
                    <div className="text-right min-w-[60px]">
                      <p className="text-sm font-bold text-success">
                        ¥{(item.currentPrice ?? 0).toFixed(0)}
                      </p>
                    </div>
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
            ) : (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                  <TrendingDown className="mb-4 h-12 w-12 text-muted-foreground/30" />
                  <h3 className="mb-2 text-lg font-medium text-foreground">暂无价格追踪数据</h3>
                  <p className="mb-4 max-w-md text-sm text-muted-foreground">
                    低价追踪需要历史价格数据支持。请前往「数据同步」页面执行价格同步，完成后即可查看史低价格和低价趋势。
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

      {/* 接近史低游戏 */}
      {nearLowGames.length > 0 && (
        <ScrollReveal delay={0.2}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell size={18} className="text-warning" />
                接近史低游戏 ({nearLowGames.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {nearLowGames.slice(0, 15).map((item) => {
                  const priceRatio = (item.currentPrice ?? 0) / (item.historicalLow ?? 1);
                  const abovePercent = Math.round((priceRatio - 1) * 100);
                  return (
                    <div
                      key={item.appId}
                      className="card-hover flex items-center gap-3 rounded-lg border border-border bg-background/50 p-3"
                    >
                      <img
                        src={`https://cdn.akamai.steamstatic.com/steam/apps/${item.appId}/header.jpg`}
                        alt={item.name}
                        className="h-10 w-16 rounded object-cover flex-shrink-0"
                        loading="lazy"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>高于史低 {abovePercent}%</span>
                          {item.historicalLowRegion && (
                            <span className="flex items-center gap-0.5">
                              <MapPin size={10} />
                              {item.historicalLowRegion}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">
                          ¥{(item.currentPrice ?? 0).toFixed(0)}
                        </p>
                        <p className="text-xs text-warning">
                          史低 ¥{(item.historicalLow ?? 0).toFixed(0)}
                        </p>
                      </div>
                      <a
                        href={`https://store.steampowered.com/app/${item.appId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-shrink-0 text-muted-foreground hover:text-primary transition-colors"
                      >
                        <ExternalLink size={14} />
                      </a>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}
