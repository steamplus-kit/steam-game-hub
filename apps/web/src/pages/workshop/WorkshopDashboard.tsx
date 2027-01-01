/**
 * 工坊总览面板
 *
 * KPI 卡片 + DLC 类型分布饼图 + DLC 拥有率 TOP 10 横向柱状图 + 游戏 DLC 概览列表
 */

import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import {
  Package, Layers, Music, DollarSign, RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { HoverCard, AnimatedCounter } from '@/components/ui-animations';
import { useDLCStore, useGameStore } from '@/store';
import {
  STEAM_CHART_UI, steamTooltipConfig, steamGridConfig,
} from '@/lib/chart-theme';
import type { DLCRecord } from '@/db/types';

/* ── 工具函数 ── */

function headerImage(appId: number): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`;
}

function capsuleImage(appId: number): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/capsule_231x87.jpg`;
}

function formatPrice(price: number | null): string {
  if (price === null || price === 0) return '免费';
  return `¥${(price / 100).toFixed(2)}`;
}

/* ── 类型映射 ── */

const TYPE_LABELS: Record<DLCRecord['type'], string> = {
  dlc: 'DLC',
  expansion: '资料片',
  season_pass: '季票',
  soundtrack: '原声带',
  artbook: '艺术设定集',
  cosmetic: '外观/皮肤',
  character: '角色包',
  map: '地图/关卡',
  bundle: '捆绑包',
  demo: '试玩版',
};

const TYPE_COLORS: Record<DLCRecord['type'], string> = {
  dlc: '#66c0f4',
  expansion: '#a855f7',
  season_pass: '#f59e0b',
  soundtrack: '#10b981',
  artbook: '#ec4899',
  cosmetic: '#f43f5e',
  character: '#8b5cf6',
  map: '#06b6d4',
  bundle: '#eab308',
  demo: '#64748b',
};

/* ── KPI 卡片组件 ── */

interface KpiItem {
  label: string;
  value: number;
  decimals: number;
  prefix: string;
  suffix: string;
  icon: typeof Package;
  gradient: string;
}

function KpiCard({ item, index }: { item: KpiItem; index: number }) {
  return (
    <ScrollReveal delay={index * 0.05}>
      <HoverCard glowColor="rgba(102,192,244,0.15)" hoverY={-2}>
        <div className="relative overflow-hidden p-4">
          <div className={cn('absolute inset-x-0 top-0 h-0.5', item.gradient)} />
          <div className="flex items-start justify-between">
            <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl', item.gradient)}>
              <item.icon size={18} className="text-white" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold tabular-nums tracking-tight">
              <AnimatedCounter
                to={item.value}
                decimals={item.decimals}
                prefix={item.prefix}
                suffix={item.suffix}
              />
            </p>
            <p className="text-xs text-muted-foreground">{item.label}</p>
          </div>
        </div>
      </HoverCard>
    </ScrollReveal>
  );
}

/* ── 主组件 ── */

export function WorkshopDashboard() {
  const { dlcs, isSyncing, syncDLCsForGames } = useDLCStore();
  const { games } = useGameStore();

  /* ── 统计数据 ── */
  const stats = useMemo(() => {
    // 按 baseGameAppId 分组
    const gameDlcMap = new Map<number, DLCRecord[]>();
    for (const dlc of dlcs) {
      const list = gameDlcMap.get(dlc.baseGameAppId) ?? [];
      list.push(dlc);
      gameDlcMap.set(dlc.baseGameAppId, list);
    }

    const gamesWithDlc = gameDlcMap.size;
    const totalDlc = dlcs.length;
    const gamesWithSoundtrack = new Set(
      dlcs.filter((d) => d.type === 'soundtrack').map((d) => d.baseGameAppId),
    ).size;
    const totalValue = dlcs.reduce((sum, d) => sum + (d.currentPrice ?? 0), 0);

    // 类型分布
    const typeCount: Record<string, number> = {};
    for (const dlc of dlcs) {
      typeCount[dlc.type] = (typeCount[dlc.type] ?? 0) + 1;
    }

    // 各游戏 DLC 统计
    const gameDlcStats: Array<{
      appId: number;
      name: string;
      total: number;
      owned: number;
      completionPercent: number;
      totalValue: number;
    }> = [];

    const gameMap = new Map(games.map((g) => [g.appId, g]));

    for (const [baseAppId, dlcList] of gameDlcMap) {
      const total = dlcList.length;
      const owned = dlcList.filter((d) => d.isOwned).length;
      const completionPercent = total > 0 ? Math.round((owned / total) * 100) : 0;
      const totalVal = dlcList.reduce((sum, d) => sum + (d.currentPrice ?? 0), 0);
      const game = gameMap.get(baseAppId);
      const name = game?.name?.cn || game?.name?.en || `App ${baseAppId}`;
      gameDlcStats.push({ appId: baseAppId, name, total, owned, completionPercent, totalValue: totalVal });
    }

    gameDlcStats.sort((a, b) => b.total - a.total);

    // TOP 10 拥有率（至少有 1 个 DLC）
    const top10Ownership = [...gameDlcStats]
      .filter((g) => g.total > 0)
      .sort((a, b) => b.completionPercent - a.completionPercent)
      .slice(0, 10);

    return { gamesWithDlc, totalDlc, gamesWithSoundtrack, totalValue, typeCount, gameDlcStats, top10Ownership };
  }, [dlcs, games]);

  /* ── 饼图配置 ── */
  const pieOption: EChartsOption = useMemo(() => ({
    tooltip: {
      ...steamTooltipConfig(),
      trigger: 'item',
      formatter: '{b}: {c} ({d}%)',
    },
    legend: {
      bottom: 10,
      textStyle: { color: STEAM_CHART_UI.textDim, fontSize: 11 },
      itemWidth: 12,
      itemHeight: 12,
      itemGap: 16,
    },
    series: [
      {
        type: 'pie',
        radius: ['40%', '70%'],
        center: ['50%', '45%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 6,
          borderColor: 'rgba(22,32,44,0.8)',
          borderWidth: 2,
        },
        label: { show: false },
        emphasis: {
          label: { show: true, fontSize: 14, fontWeight: 'bold', color: STEAM_CHART_UI.text },
        },
        data: (Object.keys(TYPE_LABELS) as DLCRecord['type'][]).map((t) => ({
          name: TYPE_LABELS[t],
          value: stats.typeCount[t] ?? 0,
          itemStyle: { color: TYPE_COLORS[t] },
        })),
      },
    ],
  }), [stats.typeCount]);

  /* ── 横向柱状图配置 ── */
  const barOption: EChartsOption = useMemo(() => {
    const reversed = [...stats.top10Ownership].reverse();
    return {
      tooltip: {
        ...steamTooltipConfig(),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = params as Array<{ name: string; value: number }>;
          if (!Array.isArray(list) || list.length === 0) return '';
          const item = list[0];
          const game = stats.top10Ownership.find((g) => g.name === item.name);
          return `<div style="font-size:12px">
            <div style="font-weight:600;margin-bottom:4px">${item.name}</div>
            <div>拥有率: <span style="color:#66c0f4;font-weight:600">${item.value}%</span></div>
            ${game ? `<div>已拥有: ${game.owned} / ${game.total}</div>` : ''}
          </div>`;
        },
      },
      grid: { ...steamGridConfig({ left: 140, right: 50 }) },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: STEAM_CHART_UI.textDim, fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
      },
      yAxis: {
        type: 'category',
        data: reversed.map((g) => g.name),
        axisLabel: {
          color: STEAM_CHART_UI.textDim,
          fontSize: 11,
          width: 120,
          overflow: 'truncate',
        },
        axisLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
      },
      series: [
        {
          type: 'bar',
          data: reversed.map((g) => g.completionPercent),
          barWidth: 16,
          itemStyle: {
            borderRadius: [0, 4, 4, 0],
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 1, y2: 0,
              colorStops: [
                { offset: 0, color: '#66c0f4' },
                { offset: 1, color: '#3b82f6' },
              ],
            },
          },
          label: {
            show: true,
            position: 'right',
            formatter: '{c}%',
            color: STEAM_CHART_UI.textDim,
            fontSize: 11,
          },
        },
      ],
    };
  }, [stats.top10Ownership]);

  /* ── 空数据处理 ── */
  const isEmpty = dlcs.length === 0 && !isSyncing;

  const handleSyncAll = async () => {
    const gameIds = games.map((g) => g.appId);
    if (gameIds.length > 0) {
      await syncDLCsForGames(gameIds);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI 卡片 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          item={{ label: '有DLC的游戏', value: stats.gamesWithDlc, decimals: 0, prefix: '', suffix: '', icon: Package, gradient: 'bg-gradient-blue' }}
          index={0}
        />
        <KpiCard
          item={{ label: 'DLC总数', value: stats.totalDlc, decimals: 0, prefix: '', suffix: '', icon: Layers, gradient: 'bg-gradient-emerald' }}
          index={1}
        />
        <KpiCard
          item={{ label: '有音乐的游戏', value: stats.gamesWithSoundtrack, decimals: 0, prefix: '', suffix: '', icon: Music, gradient: 'bg-gradient-purple' }}
          index={2}
        />
        <KpiCard
          item={{ label: 'DLC总价值', value: stats.totalValue / 100, decimals: 2, prefix: '¥', suffix: '', icon: DollarSign, gradient: 'bg-gradient-amber' }}
          index={3}
        />
      </div>

      {/* 空数据提示 */}
      {isEmpty && (
        <ScrollReveal delay={0.2}>
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-16">
              <Package size={48} className="mb-4 text-muted-foreground/40" />
              <p className="text-lg font-medium text-muted-foreground">暂无 DLC 数据</p>
              <p className="mt-1 text-sm text-muted-foreground/70">请先同步 DLC 数据以查看统计信息</p>
              <Button
                variant="accent"
                className="mt-4"
                onClick={handleSyncAll}
                disabled={isSyncing}
              >
                <RefreshCw size={16} className={cn(isSyncing && 'animate-spin')} />
                {isSyncing ? '同步中...' : '同步数据'}
              </Button>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* 图表区域 */}
      {!isEmpty && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ScrollReveal delay={0.15}>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">DLC 类型分布</CardTitle>
              </CardHeader>
              <CardContent>
                <ReactECharts
                  option={pieOption}
                  style={{ height: 300 }}
                  opts={{ renderer: 'canvas' }}
                />
              </CardContent>
            </Card>
          </ScrollReveal>

          <ScrollReveal delay={0.2}>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">DLC 拥有率 TOP 10 游戏</CardTitle>
              </CardHeader>
              <CardContent>
                {stats.top10Ownership.length > 0 ? (
                  <ReactECharts
                    option={barOption}
                    style={{ height: 300 }}
                    opts={{ renderer: 'canvas' }}
                  />
                ) : (
                  <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
                    暂无拥有率数据
                  </div>
                )}
              </CardContent>
            </Card>
          </ScrollReveal>
        </div>
      )}

      {/* 游戏 DLC 概览列表 */}
      {!isEmpty && stats.gameDlcStats.length > 0 && (
        <ScrollReveal delay={0.25}>
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">游戏 DLC 概览</CardTitle>
                <Badge variant="secondary">{stats.gameDlcStats.length} 款游戏</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {stats.gameDlcStats.map((item, idx) => (
                  <ScrollReveal key={item.appId} delay={idx * 0.03}>
                    <div className="group flex items-center gap-4 rounded-lg border border-transparent px-3 py-2.5 transition-colors hover:border-border hover:bg-white/[0.02]">
                      {/* 游戏封面 */}
                      <img
                        src={capsuleImage(item.appId)}
                        alt={item.name}
                        className="h-[40px] w-[60px] flex-shrink-0 rounded-md object-cover"
                        loading="lazy"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = headerImage(item.appId);
                        }}
                      />

                      {/* 游戏信息 */}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.total} 个 DLC · {item.owned} 已拥有
                        </p>
                      </div>

                      {/* 进度条 */}
                      <div className="w-32 flex-shrink-0">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">拥有率</span>
                          <span className="font-medium tabular-nums">{item.completionPercent}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              item.completionPercent >= 80
                                ? 'bg-success'
                                : item.completionPercent >= 50
                                  ? 'bg-warning'
                                  : 'bg-danger',
                            )}
                            style={{ width: `${Math.min(100, item.completionPercent)}%` }}
                          />
                        </div>
                      </div>

                      {/* 总价值 */}
                      <div className="w-20 flex-shrink-0 text-right text-sm tabular-nums text-muted-foreground">
                        {formatPrice(item.totalValue)}
                      </div>
                    </div>
                  </ScrollReveal>
                ))}
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}
