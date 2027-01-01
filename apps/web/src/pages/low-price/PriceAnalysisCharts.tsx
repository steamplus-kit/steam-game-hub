/**
 * 低价分析图表组
 *
 * 使用 ECharts 展示三个维度的可视化：
 *   1. 折扣力度分布直方图
 *   2. 价格稳定性散点图 (CV vs 分位)
 *   3. 交易状态饼图
 */

import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import { ScrollReveal } from '@/components/animations';
import { BarChart3, ScatterChart, PieChart } from 'lucide-react';
import type { DealStatus, MarketStatus } from '@steam/data-core';

// ---------------------------------------------------------------------------
// 类型
// ---------------------------------------------------------------------------

export interface ChartGameData {
  appId: number;
  name: string;
  discount: number;
  price: number;
  originalPrice: number;
  cv: number;
  pricePercentile: number | null;
  dealStatus: DealStatus;
  marketStatus: MarketStatus;
  valueScore: number;
}

interface PriceAnalysisChartsProps {
  games: ChartGameData[];
}

// ---------------------------------------------------------------------------
// 主题色
// ---------------------------------------------------------------------------

const COLORS = {
  primary: '#6366f1',
  accent: '#a3e635',
  success: '#10b981',
  warn: '#f59e0b',
  danger: '#f87171',
  text: '#e6edf3',
  textMuted: '#8b98a5',
  splitLine: '#2d3748',
  bg: '#161b22',
};

// ---------------------------------------------------------------------------
// 主组件
// ---------------------------------------------------------------------------

export function PriceAnalysisCharts({ games }: PriceAnalysisChartsProps) {
  if (games.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        暂无数据用于图表展示
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <ScrollReveal delay={0.05}>
        <DiscountHistogramChart games={games} />
      </ScrollReveal>
      <ScrollReveal delay={0.1}>
        <StabilityScatterChart games={games} />
      </ScrollReveal>
      <ScrollReveal delay={0.15}>
        <DealStatusPieChart games={games} />
      </ScrollReveal>
      <ScrollReveal delay={0.2}>
        <MarketStatusBarChart games={games} />
      </ScrollReveal>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   1. 折扣力度分布直方图
   ══════════════════════════════════════════════════════════ */

function DiscountHistogramChart({ games }: { games: ChartGameData[] }) {
  const option = useMemo(() => {
    // 分桶: 0-25%, 25-50%, 50-75%, 75-90%, 90%+
    const buckets = [
      { range: '0-25%', min: 0, max: 25, count: 0 },
      { range: '25-50%', min: 25, max: 50, count: 0 },
      { range: '50-75%', min: 50, max: 75, count: 0 },
      { range: '75-90%', min: 75, max: 90, count: 0 },
      { range: '90%+', min: 90, max: 200, count: 0 },
    ];
    games.forEach((g) => {
      const b = buckets.find((b) => g.discount >= b.min && g.discount < b.max);
      if (b) b.count++;
    });

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: COLORS.bg,
        borderColor: COLORS.splitLine,
        textStyle: { color: COLORS.text, fontSize: 12 },
      },
      grid: { left: '3%', right: '4%', bottom: '3%', top: '10%', containLabel: true },
      xAxis: {
        type: 'category',
        data: buckets.map((b) => b.range),
        axisLine: { lineStyle: { color: COLORS.splitLine } },
        axisLabel: { color: COLORS.textMuted, fontSize: 11 },
        name: '折扣范围',
        nameTextStyle: { color: COLORS.textMuted },
      },
      yAxis: {
        type: 'value',
        axisLine: { show: false },
        axisLabel: { color: COLORS.textMuted, fontSize: 11 },
        splitLine: { lineStyle: { color: COLORS.splitLine } },
      },
      series: [
        {
          type: 'bar',
          data: buckets.map((b, i) => ({
            value: b.count,
            itemStyle: {
              color: i < 2 ? COLORS.primary : i < 4 ? COLORS.warn : COLORS.danger,
              borderRadius: [4, 4, 0, 0],
            },
          })),
          barWidth: '60%',
          label: {
            show: true,
            position: 'top',
            color: COLORS.text,
            fontSize: 12,
            fontWeight: 'bold',
          },
        },
      ],
    };
  }, [games]);

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <BarChart3 size={16} className="text-primary" />
        <h3 className="text-sm font-bold">折扣力度分布</h3>
      </div>
      <ReactECharts option={option} notMerge style={{ height: 240, width: '100%' }} />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   2. 价格稳定性散点图 (CV vs 价格分位)
   ══════════════════════════════════════════════════════════ */

function StabilityScatterChart({ games }: { games: ChartGameData[] }) {
  const option = useMemo(() => {
    const validGames = games.filter(
      (g) => g.cv > 0 && g.pricePercentile !== null,
    );

    // 按市场状态分组
    const groups: Record<string, typeof validGames> = {
      STABLE: [],
      FALLING: [],
      RISING: [],
      CHAOS: [],
      UNKNOWN: [],
    };
    validGames.forEach((g) => {
      const key = g.marketStatus in groups ? g.marketStatus : 'UNKNOWN';
      groups[key].push(g);
    });

    const colorMap: Record<string, string> = {
      STABLE: COLORS.success,
      FALLING: COLORS.primary,
      RISING: COLORS.warn,
      CHAOS: COLORS.danger,
      UNKNOWN: COLORS.textMuted,
    };

    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: COLORS.bg,
        borderColor: COLORS.splitLine,
        textStyle: { color: COLORS.text, fontSize: 12 },
        formatter: (p: any) => {
          return `${p.data[2] || ''}<br/>CV: ${p.data[0]?.toFixed(3)}<br/>分位: ${p.data[1]?.toFixed(2)}`;
        },
      },
      grid: { left: '3%', right: '4%', bottom: '8%', top: '10%', containLabel: true },
      xAxis: {
        type: 'value',
        name: 'CV (波动率)',
        nameTextStyle: { color: COLORS.textMuted, fontSize: 11 },
        axisLine: { lineStyle: { color: COLORS.splitLine } },
        axisLabel: { color: COLORS.textMuted, fontSize: 11 },
        splitLine: { lineStyle: { color: COLORS.splitLine } },
        max: 0.5,
      },
      yAxis: {
        type: 'value',
        name: '价格分位',
        nameTextStyle: { color: COLORS.textMuted, fontSize: 11 },
        axisLine: { show: false },
        axisLabel: { color: COLORS.textMuted, fontSize: 11 },
        splitLine: { lineStyle: { color: COLORS.splitLine } },
        min: 0,
        max: 1,
      },
      legend: {
        data: ['稳定', '下行', '上行', '混乱', '数据不足'],
        textStyle: { color: COLORS.textMuted, fontSize: 11 },
        top: 0,
        right: 0,
        itemWidth: 8,
        itemHeight: 8,
      },
      series: [
        { name: '稳定', type: 'scatter', symbolSize: 8, itemStyle: { color: colorMap.STABLE }, data: groups.STABLE.map((g) => [g.cv, g.pricePercentile, g.name]) },
        { name: '下行', type: 'scatter', symbolSize: 8, itemStyle: { color: colorMap.FALLING }, data: groups.FALLING.map((g) => [g.cv, g.pricePercentile, g.name]) },
        { name: '上行', type: 'scatter', symbolSize: 8, itemStyle: { color: colorMap.RISING }, data: groups.RISING.map((g) => [g.cv, g.pricePercentile, g.name]) },
        { name: '混乱', type: 'scatter', symbolSize: 8, itemStyle: { color: colorMap.CHAOS }, data: groups.CHAOS.map((g) => [g.cv, g.pricePercentile, g.name]) },
        { name: '数据不足', type: 'scatter', symbolSize: 6, itemStyle: { color: colorMap.UNKNOWN, opacity: 0.4 }, data: groups.UNKNOWN.map((g) => [g.cv, g.pricePercentile, g.name]) },
      ],
    };
  }, [games]);

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <ScatterChart size={16} className="text-primary" />
        <h3 className="text-sm font-bold">价格稳定性分布</h3>
        <span className="text-xs text-muted-foreground">(CV vs 分位)</span>
      </div>
      <ReactECharts option={option} notMerge style={{ height: 240, width: '100%' }} />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   3. 交易状态饼图
   ══════════════════════════════════════════════════════════ */

function DealStatusPieChart({ games }: { games: ChartGameData[] }) {
  const option = useMemo(() => {
    const counts: Record<DealStatus, number> = {
      NEW_LOW: 0,
      MATCH_LOW: 0,
      REGULAR: 0,
    };
    games.forEach((g) => {
      counts[g.dealStatus]++;
    });

    const data = [
      { value: counts.NEW_LOW, name: '新史低', itemStyle: { color: COLORS.success } },
      { value: counts.MATCH_LOW, name: '平史低', itemStyle: { color: COLORS.primary } },
      { value: counts.REGULAR, name: '普通折扣', itemStyle: { color: COLORS.textMuted } },
    ].filter((d) => d.value > 0);

    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: COLORS.bg,
        borderColor: COLORS.splitLine,
        textStyle: { color: COLORS.text, fontSize: 12 },
        formatter: '{b}: {c} ({d}%)',
      },
      legend: {
        orient: 'vertical',
        right: 10,
        top: 'center',
        textStyle: { color: COLORS.textMuted, fontSize: 11 },
        itemWidth: 8,
        itemHeight: 8,
      },
      series: [
        {
          type: 'pie',
          radius: ['40%', '70%'],
          center: ['35%', '50%'],
          avoidLabelOverlap: false,
          itemStyle: { borderRadius: 6, borderColor: COLORS.bg, borderWidth: 2 },
          label: {
            show: true,
            color: COLORS.text,
            fontSize: 12,
            formatter: '{b}\n{c}',
          },
          emphasis: {
            label: { show: true, fontSize: 14, fontWeight: 'bold' },
          },
          data,
        },
      ],
    };
  }, [games]);

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <PieChart size={16} className="text-primary" />
        <h3 className="text-sm font-bold">交易状态分布</h3>
      </div>
      <ReactECharts option={option} notMerge style={{ height: 240, width: '100%' }} />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   4. 市场状态柱状图
   ══════════════════════════════════════════════════════════ */

function MarketStatusBarChart({ games }: { games: ChartGameData[] }) {
  const option = useMemo(() => {
    const counts: Record<MarketStatus, number> = {
      STABLE: 0,
      RISING: 0,
      FALLING: 0,
      CHAOS: 0,
      UNKNOWN: 0,
    };
    games.forEach((g) => {
      counts[g.marketStatus]++;
    });

    const labels: Record<MarketStatus, string> = {
      STABLE: '稳定',
      RISING: '上行',
      FALLING: '下行',
      CHAOS: '混乱',
      UNKNOWN: '数据不足',
    };

    const colorMap: Record<MarketStatus, string> = {
      STABLE: COLORS.success,
      RISING: COLORS.warn,
      FALLING: COLORS.primary,
      CHAOS: COLORS.danger,
      UNKNOWN: COLORS.textMuted,
    };

    const statuses: MarketStatus[] = ['STABLE', 'FALLING', 'RISING', 'CHAOS', 'UNKNOWN'];

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: COLORS.bg,
        borderColor: COLORS.splitLine,
        textStyle: { color: COLORS.text, fontSize: 12 },
      },
      grid: { left: '3%', right: '4%', bottom: '3%', top: '10%', containLabel: true },
      xAxis: {
        type: 'category',
        data: statuses.map((s) => labels[s]),
        axisLine: { lineStyle: { color: COLORS.splitLine } },
        axisLabel: { color: COLORS.textMuted, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        axisLine: { show: false },
        axisLabel: { color: COLORS.textMuted, fontSize: 11 },
        splitLine: { lineStyle: { color: COLORS.splitLine } },
      },
      series: [
        {
          type: 'bar',
          data: statuses.map((s) => ({
            value: counts[s],
            itemStyle: {
              color: colorMap[s],
              borderRadius: [4, 4, 0, 0],
            },
          })),
          barWidth: '50%',
          label: {
            show: true,
            position: 'top',
            color: COLORS.text,
            fontSize: 12,
            fontWeight: 'bold',
          },
        },
      ],
    };
  }, [games]);

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <BarChart3 size={16} className="text-primary" />
        <h3 className="text-sm font-bold">市场状态统计</h3>
      </div>
      <ReactECharts option={option} notMerge style={{ height: 240, width: '100%' }} />
    </div>
  );
}
