/**
 * 战绩 / 游戏人生 双大卡
 *
 * 布局:grid-cols-2(移动端 1 列)
 * - 战绩总览(紫调):已游玩 / 完成度 / 平均时长
 * - 游戏人生(蓝调):总时长 / 成就数 + 还有 N 款未游玩
 */

import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Trophy, Sparkles, Gift, ChevronRight } from 'lucide-react';
import { Card } from '../ui/card';
import { ROUTES } from '../../router';
import { cn } from '../../lib/utils';

export interface GameLifeStats {
  playedGames: number;
  completeRate: number; // 0-100
  avgHours: number;
  totalHours: number;
  achievementCount: number;
  unplayedGames: number;
}

export function GameLifeFeatureGrid({
  stats,
  className,
}: {
  stats: GameLifeStats;
  className?: string;
}) {
  const navigate = useNavigate();
  const totalHoursDisplay = stats.totalHours >= 1000
    ? `${(stats.totalHours / 1000).toFixed(1)}k`
    : `${stats.totalHours}`;

  return (
    <div className={cn('grid grid-cols-1 gap-2.5 sm:grid-cols-2', className)}>
      {/* 战绩总览(紫调) */}
      <FeatureCard
        variant="primary"
        icon={Trophy}
        title="战绩总览"
        sub="Battle Stats"
        onClick={() => navigate(ROUTES.PLAYTIME)}
        stats={[
          { label: '已游玩', value: stats.playedGames, color: 'text-blue-300' },
          { label: '完成度', value: `${stats.completeRate}%`, color: 'text-emerald-300' },
          { label: '平均时长', value: `${stats.avgHours}h`, color: 'text-amber-300', span: 2 },
        ]}
      />
      {/* 游戏人生(蓝调) */}
      <FeatureCard
        variant="alt"
        icon={Sparkles}
        title="游戏人生"
        sub="Gamer Profile"
        onClick={() => navigate(ROUTES.PROFILE)}
        stats={[
          { label: '总时长', value: `${totalHoursDisplay}h`, color: 'text-violet-300' },
          { label: '成就数', value: stats.achievementCount, color: 'text-blue-300' },
        ]}
        extra={
          <div className="mt-2 flex items-center gap-1.5 rounded-md bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-muted-foreground">
            <Gift size={11} className="text-red-400" />
            {stats.unplayedGames > 0
              ? `还有 ${stats.unplayedGames} 款游戏未游玩`
              : '所有游戏都已游玩'}
          </div>
        }
      />
    </div>
  );
}

interface FeatureCardProps {
  icon: typeof Trophy;
  title: string;
  sub: string;
  variant: 'primary' | 'alt';
  stats: Array<{ label: string; value: string | number; color: string; span?: number }>;
  extra?: React.ReactNode;
  onClick?: () => void;
}

function FeatureCard({ icon: Icon, title, sub, variant, stats, extra, onClick }: FeatureCardProps) {
  const isAlt = variant === 'alt';
  return (
    <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.25 }}>
      <Card
        onClick={onClick}
        className={cn(
          'group relative cursor-pointer overflow-hidden border p-3 transition-all hover:shadow-lg',
          isAlt
            ? 'border-indigo-500/20 bg-gradient-to-br from-indigo-500/[0.12] via-blue-500/[0.04] to-[#0f0d20]/60'
            : 'border-violet-500/20 bg-gradient-to-br from-violet-500/[0.12] via-indigo-500/[0.04] to-[#0f0d20]/60',
        )}
      >
        {/* 右上光晕 */}
        <div
          className={cn(
            'pointer-events-none absolute -top-10 -right-[30px] h-[120px] w-[120px] rounded-full',
            isAlt
              ? 'bg-[radial-gradient(circle,rgba(99,102,241,0.2)_0%,transparent_60%)]'
              : 'bg-[radial-gradient(circle,rgba(139,92,246,0.2)_0%,transparent_60%)]',
          )}
        />
        {/* 底部渐变线 */}
        <div
          className={cn(
            'pointer-events-none absolute bottom-0 left-[10%] right-[10%] h-[1.5px] bg-gradient-to-r from-transparent to-transparent',
            isAlt ? 'via-indigo-500/50' : 'via-violet-500/50',
          )}
        />

        <div className="relative z-10">
          <div className="mb-3 flex items-center gap-2.5">
            <div
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]',
                isAlt
                  ? 'bg-gradient-to-br from-indigo-500/22 to-blue-500/12 shadow-[0_2px_6px_rgba(99,102,241,0.15)]'
                  : 'bg-gradient-to-br from-violet-500/22 to-indigo-500/12 shadow-[0_2px_6px_rgba(139,92,246,0.15)]',
              )}
            >
              <Icon size={18} className={isAlt ? 'text-indigo-300' : 'text-violet-300'} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-bold leading-tight text-white">{title}</div>
              <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {sub}
              </div>
            </div>
            <ChevronRight
              size={18}
              className="text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-violet-300"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {stats.map((s, i) => (
              <div
                key={i}
                className={cn(
                  'rounded-md border border-white/[0.05] bg-gradient-to-br from-white/[0.04] to-white/[0.01] px-1.5 py-1.5 text-center',
                  s.span === 2 && 'col-span-2',
                )}
              >
                <div className="mb-0.5 text-[9px] font-medium tracking-wide text-muted-foreground">
                  {s.label}
                </div>
                <div className={cn('text-[14px] font-bold leading-tight', s.color)}>
                  {s.value}
                </div>
              </div>
            ))}
          </div>
          {extra}
        </div>
      </Card>
    </motion.div>
  );
}
