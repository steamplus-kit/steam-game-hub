/**
 * 12 项预制成就面板
 *
 * 基于本地游戏库数据计算:
 *   collector_50/100/500/1000 (游戏数)
 *   playtime_1k/5k/10k (总时长)
 *   completionist (完美游戏)
 *   diverse_10 (类型多样性)
 *   early_bird (早鸟入库)
 *   night_owl (夜猫子)
 *   patron (老用户)
 */

import { useMemo } from 'react';
import { motion } from 'motion/react';
import { Trophy, CheckCircle2 } from 'lucide-react';
import { Card } from '../ui/card';
import { AchievementIcon } from '../achievements/AchievementSvgIcons';
import {
  computePlayerAchievements,
  type PlayerAchievement,
} from '../../services/aiPersonaService';
import type { GameRecord } from '../../db/types';
import { cn } from '../../lib/utils';

interface SelfAchievementsPanelProps {
  games: GameRecord[];
  className?: string;
}

export function SelfAchievementsPanel({ games, className }: SelfAchievementsPanelProps) {
  const achievements = useMemo(() => computePlayerAchievements(games), [games]);
  const unlocked = achievements.filter((a) => a.unlocked);
  const locked = achievements.filter((a) => !a.unlocked);
  const unlockRate = achievements.length
    ? Math.round((unlocked.length / achievements.length) * 100)
    : 0;

  return (
    <Card className={cn('p-4', className)}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <Trophy size={14} className="text-amber-400" />
          成就总览
        </div>
        <div className="text-[10px] text-muted-foreground tabular-nums">
          {unlocked.length} / {achievements.length} · {unlockRate}%
        </div>
      </div>

      {/* 已解锁 */}
      {unlocked.length > 0 && (
        <div className="mb-3">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            ✅ 已解锁 ({unlocked.length})
          </div>
          <div className="space-y-1.5">
            {unlocked.map((a) => (
              <AchievementRow key={a.id} ach={a} />
            ))}
          </div>
        </div>
      )}

      {/* 未解锁 */}
      {locked.length > 0 && (
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            🔒 未解锁 ({locked.length})
          </div>
          <div className="space-y-1.5">
            {locked.map((a) => (
              <AchievementRow key={a.id} ach={a} />
            ))}
          </div>
        </div>
      )}

      <div className="mt-2 text-center text-[10px] text-muted-foreground">
        成就系统基于本地游戏库数据计算 · AI 分析需配置 AI API Key
      </div>
    </Card>
  );
}

function AchievementRow({ ach }: { ach: PlayerAchievement }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -4 }}
      animate={{ opacity: 1, x: 0 }}
      className={cn(
        'flex items-center gap-2 rounded-md border p-2 transition-all',
        ach.unlocked
          ? 'border-emerald-500/20 bg-emerald-500/[0.04]'
          : 'border-white/5 bg-white/[0.02] opacity-60',
      )}
    >
      <div
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-md',
          ach.unlocked
            ? 'bg-gradient-to-br from-amber-400/15 to-amber-600/8'
            : 'grayscale',
        )}
      >
        <AchievementIcon name={ach.icon} size={28} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-white">{ach.name}</div>
        <div className="text-[10px] text-muted-foreground">{ach.desc}</div>
        {!ach.unlocked && (
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${ach.progress}%` }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="h-full rounded-full bg-gradient-to-r from-violet-400 to-blue-400"
            />
          </div>
        )}
      </div>
      <div className="shrink-0 text-right text-[10px]">
        {ach.unlocked ? (
          <CheckCircle2 size={14} className="ml-auto text-emerald-400" />
        ) : (
          <>
            <div className="text-muted-foreground tabular-nums">
              {formatMetric(ach.current)} / {formatMetric(ach.threshold)}
            </div>
            <div className="text-muted-foreground tabular-nums">{Math.round(ach.progress)}%</div>
          </>
        )}
      </div>
    </motion.div>
  );
}

function formatMetric(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10000) return n.toLocaleString();
  return `${(n / 1000).toFixed(1)}k`;
}
