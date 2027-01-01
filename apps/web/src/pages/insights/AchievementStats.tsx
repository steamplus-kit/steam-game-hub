import { useAchievementStore } from '../../store';
import { useMemo } from 'react';
import { Trophy, Award, CheckCircle2, Target, LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { STEAM_COLORS } from '../../lib/chart-theme';
import { Sparkline } from '../../components/ui-animations/Sparkline';
import { AnimatedProgressBar } from '../../components/ui-animations';

interface KpiDef {
  label: string;
  value: string;
  icon: LucideIcon;
  gradient: string;
  sparkData?: number[];
  sparkColor?: string;
  trend?: { value: number; direction: 'up' | 'down' | 'neutral' };
}

export function AchievementStats() {
  const { records } = useAchievementStore();
  const reducedMotion = useReducedMotion();

  const stats = useMemo(() => {
    const withAch = records.filter((r) => r.total > 0);
    const total = withAch.reduce((s, r) => s + r.total, 0);
    const unlocked = withAch.reduce((s, r) => s + r.unlocked, 0);
    const rate = total > 0 ? (unlocked / total) * 100 : 0;
    const fullyCompleted = withAch.filter((r) => r.percentage >= 100).length;
    const topGames = [...withAch].sort((a, b) => b.unlocked - a.unlocked).slice(0, 5);
    return { gamesWithAchCount: withAch.length, total, unlocked, rate, fullyCompleted, topGames };
  }, [records]);

  const cards: KpiDef[] = [
    {
      label: '总成就数',
      value: `${stats.total}`,
      icon: Award,
      gradient: 'bg-gradient-purple',
      sparkData: [100, 200, 350, 500, 700, stats.total],
      sparkColor: STEAM_COLORS.orange,
    },
    {
      label: '已解锁',
      value: `${stats.unlocked}`,
      icon: CheckCircle2,
      gradient: 'bg-gradient-emerald',
      sparkData: [50, 100, 180, 280, 400, stats.unlocked],
      sparkColor: STEAM_COLORS.green,
    },
    {
      label: '完成率',
      value: `${stats.rate.toFixed(1)}%`,
      icon: Target,
      gradient: 'bg-gradient-blue',
      sparkData: [20, 28, 35, 42, 48, stats.rate],
      sparkColor: STEAM_COLORS.cyan,
    },
    {
      label: '全成就游戏',
      value: `${stats.fullyCompleted}`,
      icon: Trophy,
      gradient: 'bg-gradient-amber',
      sparkData: [1, 2, 3, 5, 7, stats.fullyCompleted],
      sparkColor: '#ec4899',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(c => (
          <div key={c.label} className="card-hover relative overflow-hidden rounded-xl border border-border bg-card p-5">
            <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', c.gradient)}>
              <c.icon size={18} className="text-white" />
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <p className="text-2xl font-bold tabular-nums">{c.value}</p>
                <p className="text-sm text-muted-foreground">{c.label}</p>
              </div>
              {c.sparkData && (
                <Sparkline
                  data={c.sparkData}
                  color={c.sparkColor || STEAM_COLORS.primary}
                  width={76}
                  height={30}
                  className="shrink-0 opacity-40"
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <h3 className="text-lg font-semibold">成就排行</h3>
        <div className="mt-4 space-y-4">
          {stats.topGames.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">暂无成就数据，请前往成就中心同步</p>
          ) : stats.topGames.map((record, i) => {
            const rate = (record.unlocked / record.total) * 100;
            const isCompleted = rate >= 100;
            return (
              <div key={record.appId} className="flex items-center gap-3">
                <img src={`https://cdn.akamai.steamstatic.com/steam/apps/${record.appId}/header.jpg`} alt={record.gameName} className="h-11 w-20 rounded-md object-cover" loading="lazy" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <p className="truncate text-sm font-medium">{record.gameName}</p>
                    <span className="ml-2 shrink-0 text-xs tabular-nums text-muted-foreground">{record.unlocked} / {record.total}</span>
                  </div>
                  <div className="mt-1.5">
                    <AnimatedProgressBar
                      value={rate}
                      className="h-1.5"
                      gradient={isCompleted ? 'bg-gradient-emerald' : 'bg-gradient-amber'}
                      duration={0.8}
                      delay={reducedMotion ? 0 : i * 0.1}
                    />
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{rate.toFixed(0)}%</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
