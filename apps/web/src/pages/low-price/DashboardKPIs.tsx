/**
 * 低价分析仪表板 KPI 瓦片组
 *
 * 展示价格分析的核心 KPI：
 *   - 折扣游戏总数
 *   - 新史低数量
 *   - 平均折扣
 *   - 价格稳定性分布
 *   - 累计节省金额
 *   - 最佳性价比评分
 */

import { useMemo } from 'react';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import { ScrollReveal } from '@/components/animations';
import { cn } from '@/lib/utils';
import {
  TrendingDown,
  Zap,
  Percent,
  BarChart3,
  DollarSign,
  Trophy,
  Activity,
  Target,
} from 'lucide-react';
import type { DealStatus, MarketStatus } from '@steam/data-core';

export interface DashboardKPIData {
  totalOnSale: number;
  newLowCount: number;
  matchLowCount: number;
  avgDiscount: number;
  totalSavings: number;
  bestValueScore: number;
  stableCount: number;
  risingCount: number;
  fallingCount: number;
  chaosCount: number;
  totalGames: number;
}

interface DashboardKPIsProps {
  data: DashboardKPIData;
}

export function DashboardKPIs({ data }: DashboardKPIsProps) {
  const kpis = useMemo(() => {
    const stabilityTotal =
      data.stableCount + data.risingCount + data.fallingCount + data.chaosCount;
    const stablePct = stabilityTotal > 0
      ? Math.round((data.stableCount / stabilityTotal) * 100)
      : 0;

    return [
      {
        label: '折扣游戏',
        value: data.totalOnSale,
        suffix: ` / ${data.totalGames}`,
        icon: Percent,
        color: 'text-sky-400',
        bg: 'bg-sky-500/10',
        border: 'border-sky-500/20',
      },
      {
        label: '新史低',
        value: data.newLowCount,
        suffix: ' 款',
        icon: Zap,
        color: 'text-emerald-400',
        bg: 'bg-emerald-500/10',
        border: 'border-emerald-500/20',
        subtitle: data.matchLowCount > 0 ? `平史低 ${data.matchLowCount} 款` : undefined,
      },
      {
        label: '平均折扣',
        value: data.avgDiscount,
        suffix: '%',
        icon: TrendingDown,
        color: 'text-amber-400',
        bg: 'bg-amber-500/10',
        border: 'border-amber-500/20',
        decimals: 1,
      },
      {
        label: '累计节省',
        value: data.totalSavings,
        prefix: '¥',
        icon: DollarSign,
        color: 'text-violet-400',
        bg: 'bg-violet-500/10',
        border: 'border-violet-500/20',
        decimals: 0,
      },
      {
        label: '最佳性价比',
        value: data.bestValueScore,
        suffix: ' 分',
        icon: Trophy,
        color: 'text-rose-400',
        bg: 'bg-rose-500/10',
        border: 'border-rose-500/20',
        decimals: 1,
      },
      {
        label: '价格稳定占比',
        value: stablePct,
        suffix: '%',
        icon: Activity,
        color: 'text-teal-400',
        bg: 'bg-teal-500/10',
        border: 'border-teal-500/20',
        subtitle: `稳${data.stableCount} 涨${data.risingCount} 跌${data.fallingCount}`,
      },
    ];
  }, [data]);

  return (
    <ScrollReveal>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <HoverCard
              key={kpi.label}
              glowColor="rgba(102,192,244,0.06)"
            >
              <div className={cn('rounded-xl border p-4', kpi.bg, kpi.border)}>
                <div className="mb-2 flex items-center justify-between">
                  <Icon size={16} className={kpi.color} />
                  <span className="text-xs text-muted-foreground">{kpi.label}</span>
                </div>
                <div className="flex items-baseline gap-0.5">
                  {kpi.prefix && (
                    <span className={cn('text-sm font-bold', kpi.color)}>{kpi.prefix}</span>
                  )}
                  <AnimatedCounter
                    to={kpi.value}
                    decimals={kpi.decimals ?? 0}
                    className={cn('text-2xl font-bold', kpi.color)}
                  />
                  {kpi.suffix && (
                    <span className="text-xs text-muted-foreground">{kpi.suffix}</span>
                  )}
                </div>
                {kpi.subtitle && (
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {kpi.subtitle}
                  </p>
                )}
              </div>
            </HoverCard>
          );
        })}
      </div>
    </ScrollReveal>
  );
}

/* ══════════════════════════════════════════════════════════
   市场状态分布面板
   ══════════════════════════════════════════════════════════ */

interface MarketStatusDistributionProps {
  stable: number;
  rising: number;
  falling: number;
  chaos: number;
  unknown: number;
}

const STATUS_CONFIG: Record<
  MarketStatus,
  { label: string; color: string; bg: string; icon: typeof Activity; desc: string }
> = {
  STABLE: {
    label: '稳定',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
    icon: Activity,
    desc: '波动小、趋势平稳，适合买入',
  },
  RISING: {
    label: '上行',
    color: 'text-amber-400',
    bg: 'bg-amber-500/10',
    icon: TrendingDown,
    desc: '价格正在上涨，建议观望',
  },
  FALLING: {
    label: '下行',
    color: 'text-sky-400',
    bg: 'bg-sky-500/10',
    icon: TrendingDown,
    desc: '价格正在下降，可等更低',
  },
  CHAOS: {
    label: '混乱',
    color: 'text-rose-400',
    bg: 'bg-rose-500/10',
    icon: Zap,
    desc: '波动剧烈，建议规避',
  },
  UNKNOWN: {
    label: '数据不足',
    color: 'text-muted-foreground',
    bg: 'bg-muted/20',
    icon: BarChart3,
    desc: '样本量不足，无法判定',
  },
};

export function MarketStatusDistribution({
  stable,
  rising,
  falling,
  chaos,
  unknown,
}: MarketStatusDistributionProps) {
  const total = stable + rising + falling + chaos + unknown;
  const segments = [
    { status: 'STABLE' as MarketStatus, count: stable },
    { status: 'FALLING' as MarketStatus, count: falling },
    { status: 'RISING' as MarketStatus, count: rising },
    { status: 'CHAOS' as MarketStatus, count: chaos },
    { status: 'UNKNOWN' as MarketStatus, count: unknown },
  ].filter((s) => s.count > 0);

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="mb-4 flex items-center gap-2">
        <BarChart3 size={18} className="text-primary" />
        <h3 className="text-sm font-bold">市场状态分布</h3>
      </div>

      {/* 堆叠条形图 */}
      <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-muted/20">
        {segments.map((seg) => {
          const cfg = STATUS_CONFIG[seg.status];
          const pct = total > 0 ? (seg.count / total) * 100 : 0;
          return (
            <div
              key={seg.status}
              className={cn('h-full transition-all', cfg.bg)}
              style={{ width: `${pct}%` }}
              title={`${cfg.label}: ${seg.count} (${pct.toFixed(0)}%)`}
            />
          );
        })}
      </div>

      {/* 图例 */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {segments.map((seg) => {
          const cfg = STATUS_CONFIG[seg.status];
          const Icon = cfg.icon;
          const pct = total > 0 ? Math.round((seg.count / total) * 100) : 0;
          return (
            <div
              key={seg.status}
              className={cn('rounded-lg border p-2.5', cfg.bg, 'border-transparent')}
            >
              <div className="flex items-center gap-1.5">
                <Icon size={12} className={cfg.color} />
                <span className={cn('text-xs font-bold', cfg.color)}>{cfg.label}</span>
                <span className="ml-auto text-xs text-muted-foreground">{pct}%</span>
              </div>
              <p className="mt-0.5 text-right text-lg font-bold">{seg.count}</p>
            </div>
          );
        })}
      </div>

      {total === 0 && (
        <p className="py-4 text-center text-xs text-muted-foreground">
          暂无市场状态数据，请先同步价格历史
        </p>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   交易状态徽章
   ══════════════════════════════════════════════════════════ */

const DEAL_STATUS_CONFIG: Record<
  DealStatus,
  { label: string; color: string; bg: string; border: string; icon: typeof Zap }
> = {
  NEW_LOW: {
    label: '新史低',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-500/30',
    icon: Zap,
  },
  MATCH_LOW: {
    label: '平史低',
    color: 'text-sky-400',
    bg: 'bg-sky-500/15',
    border: 'border-sky-500/30',
    icon: Target,
  },
  REGULAR: {
    label: '普通折扣',
    color: 'text-muted-foreground',
    bg: 'bg-muted/20',
    border: 'border-border',
    icon: Percent,
  },
};

export function DealStatusBadge({ status }: { status: DealStatus }) {
  const cfg = DEAL_STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold',
        cfg.bg,
        cfg.color,
        cfg.border,
      )}
    >
      <Icon size={10} />
      {cfg.label}
    </span>
  );
}

/* ══════════════════════════════════════════════════════════
   市场状态徽章
   ══════════════════════════════════════════════════════════ */

export function MarketStatusBadge({ status }: { status: MarketStatus }) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold',
        cfg.bg,
        cfg.color,
        'border-transparent',
      )}
      title={cfg.desc}
    >
      <Icon size={10} />
      {cfg.label}
    </span>
  );
}
