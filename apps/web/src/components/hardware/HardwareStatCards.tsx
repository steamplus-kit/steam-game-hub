/**
 * 硬件分析统计卡片
 *
 * 展示游戏库兼容性分析的汇总数据：
 * 总游戏数、有需求数据、各画质档位数量、平均分、主要瓶颈。
 */

import {
  Gamepad2,
  FileText,
  Trophy,
  Gauge,
  AlertTriangle,
  TrendingUp,
  AlertCircle,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { HardwareStats, BottleneckType } from '@/types/hardware';

interface HardwareStatCardsProps {
  stats: HardwareStats;
}

type Tone = 'success' | 'warning' | 'error' | 'primary' | 'default';

const toneStyles: Record<Tone, { icon: string; value: string; ring: string }> = {
  success: {
    icon: 'text-emerald-500',
    value: 'text-emerald-500',
    ring: 'bg-emerald-500/10',
  },
  warning: {
    icon: 'text-amber-500',
    value: 'text-amber-500',
    ring: 'bg-amber-500/10',
  },
  error: {
    icon: 'text-red-500',
    value: 'text-red-500',
    ring: 'bg-red-500/10',
  },
  primary: {
    icon: 'text-primary',
    value: 'text-primary',
    ring: 'bg-primary/10',
  },
  default: {
    icon: 'text-muted-foreground',
    value: 'text-foreground',
    ring: 'bg-muted',
  },
};

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  subText?: string;
  tone?: Tone;
}

function StatCard({ icon: Icon, label, value, subText, tone = 'default' }: StatCardProps) {
  const styles = toneStyles[tone];
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-2">
        <div className={cn('flex h-8 w-8 items-center justify-center rounded-lg', styles.ring)}>
          <Icon className={cn('h-4 w-4', styles.icon)} />
        </div>
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className={cn('text-2xl font-bold tabular-nums', styles.value)}>{value}</span>
        {subText && <span className="text-xs text-muted-foreground">{subText}</span>}
      </div>
    </div>
  );
}

const BOTTLENECK_LABELS: Record<BottleneckType, string> = {
  gpu: 'GPU 瓶颈',
  cpu: 'CPU 瓶颈',
  ram: '内存瓶颈',
  storage: '存储瓶颈',
  none: '无显著瓶颈',
};

function getBottleneckTone(bottleneck: BottleneckType): Tone {
  if (bottleneck === 'none') return 'success';
  if (bottleneck === 'gpu' || bottleneck === 'cpu') return 'error';
  return 'warning';
}

function getScoreTone(score: number): Tone {
  if (score >= 80) return 'success';
  if (score >= 60) return 'primary';
  if (score >= 40) return 'warning';
  return 'error';
}

export function HardwareStatCards({ stats }: HardwareStatCardsProps) {
  const ultraPlusHigh = stats.ultraCount + stats.highCount;
  const lowPlusUnplayable = stats.lowCount + stats.unplayableCount;
  const scoreTone = getScoreTone(stats.avgScore);
  const bottleneckTone = getBottleneckTone(stats.topBottleneck);

  const cards: StatCardProps[] = [
    {
      icon: Gamepad2,
      label: '已分析游戏',
      value: stats.totalGames,
      subText: '款',
      tone: 'primary',
    },
    {
      icon: FileText,
      label: '有需求数据',
      value: stats.gamesWithRequirements,
      subText: `/${stats.totalGames}`,
      tone: 'default',
    },
    {
      icon: Trophy,
      label: '极致 / 高画质',
      value: ultraPlusHigh,
      subText: '款',
      tone: 'success',
    },
    {
      icon: Gauge,
      label: '中等画质',
      value: stats.mediumCount,
      subText: '款',
      tone: 'primary',
    },
    {
      icon: AlertTriangle,
      label: '低画质 / 不可玩',
      value: lowPlusUnplayable,
      subText: '款',
      tone: lowPlusUnplayable > 0 ? 'error' : 'default',
    },
    {
      icon: TrendingUp,
      label: '平均兼容分',
      value: stats.avgScore,
      subText: '/100',
      tone: scoreTone,
    },
    {
      icon: AlertCircle,
      label: '主要瓶颈',
      value: BOTTLENECK_LABELS[stats.topBottleneck],
      tone: bottleneckTone,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((card, index) => (
        <StatCard key={index} {...card} />
      ))}
    </div>
  );
}
