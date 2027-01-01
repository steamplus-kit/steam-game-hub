/**
 * Steam XP 等级进度卡片
 *
 * 特性:
 *   - 琥珀渐变进度条 + box-shadow glow + 顶部高光
 *   - 满级显示 MAX + 100%
 *   - 段间公式精确计算
 */

import { motion } from 'motion/react';
import { Zap } from 'lucide-react';
import { computeXpProgress, type XpProgress } from '../../lib/steamLevelXp';
import { cn } from '../../lib/utils';

interface XpProgressCardProps {
  totalXp: number;
  fallbackLevel?: number;
  className?: string;
  compact?: boolean;
}

export function XpProgressCard({ totalXp, fallbackLevel, className, compact }: XpProgressCardProps) {
  const p: XpProgress = computeXpProgress(totalXp, fallbackLevel);

  if (p.level === 0) {
    return (
      <div className={cn(
        'relative overflow-hidden rounded-xl border border-border/50 bg-card p-4 text-center',
        className,
      )}>
        <div className="text-xs text-muted-foreground">Steam 等级进度</div>
        <div className="mt-2 text-sm">未配置 Steam API Key</div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border border-white/5 p-4',
        'bg-gradient-to-br from-white/[0.035] to-[#0f1123]/50',
        className,
      )}
    >
      {/* 底部渐变线 */}
      <div className="pointer-events-none absolute bottom-0 left-[10%] right-[10%] h-[1.5px] bg-gradient-to-r from-transparent via-amber-500/60 to-transparent" />

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <div className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-amber-400 to-amber-500 shadow-[0_2px_8px_rgba(245,158,11,0.4)]">
            <Zap size={12} className="text-white" />
          </div>
          经验值 · 等级进度
        </div>
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <span className="text-amber-400">Lv.{p.level}</span>
          <span className="text-muted-foreground">→</span>
          {p.isMaxLevel ? (
            <span className="text-amber-400">MAX</span>
          ) : (
            <span className="text-violet-300">Lv.{p.level + 1}</span>
          )}
        </div>
      </div>

      {/* 进度条 */}
      <div className="relative mt-2.5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-orange-600 shadow-[0_0_12px_rgba(245,158,11,0.4)]"
          initial={{ width: 0 }}
          animate={{ width: `${p.xpPercent.toFixed(1)}%` }}
          transition={{ duration: 0.8, ease: [0.4, 0, 0.2, 1] }}
        >
          <div className="absolute inset-x-0 top-0 h-1/2 rounded-t-full bg-gradient-to-b from-white/30 to-transparent" />
        </motion.div>
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[10px]">
        {p.isMaxLevel ? (
          <>
            <div className="font-semibold text-amber-400">
              <b>已达成</b> · 满级
            </div>
            <div className="font-semibold text-amber-400">100%</div>
          </>
        ) : (
          <>
            <div className="text-amber-400 font-semibold">
              <b>{p.currentIntoLevel.toLocaleString()}</b> / {p.xpDelta.toLocaleString()} XP · 还差{' '}
              <b>{p.xpToNext.toLocaleString()}</b> XP
            </div>
            <div className="font-semibold text-muted-foreground">
              {p.xpPercent.toFixed(0)}%
            </div>
          </>
        )}
      </div>

      {!compact && (
        <div className="mt-2 flex items-center justify-between border-t border-white/5 pt-2 text-[10px] text-muted-foreground">
          <div>
            累计经验
            {totalXp === 0 && fallbackLevel ? (
              <span className="ml-1 opacity-50">(估算)</span>
            ) : null}
          </div>
          <div className="text-violet-300">
            <b className="font-bold">{p.effectiveXp.toLocaleString()}</b> XP
            {p.effectiveXp >= 1000 && ` (${(p.effectiveXp / 1000).toFixed(1)}k)`}
          </div>
        </div>
      )}
    </div>
  );
}
