/**
 * 稀有度徽章
 *
 * 5 级:史诗 / 极稀有 / 稀有 / 少见 / 普通
 * 基于 scarcity(score) 自动分级
 */

import { rarityLabel } from '../../services/badgeValueEngine';
import { cn } from '../../lib/utils';

export function RarityBadge({
  score,
  className,
  size = 'sm',
}: {
  score: number;
  className?: string;
  size?: 'sm' | 'xs';
}) {
  const r = rarityLabel(score);
  if (!r) return null;
  const colorMap: Record<string, string> = {
    r5: 'bg-gradient-to-r from-amber-500/25 to-orange-500/15 text-amber-300 border-amber-400/30',
    r4: 'bg-gradient-to-r from-violet-500/25 to-fuchsia-500/15 text-violet-300 border-violet-400/30',
    r3: 'bg-gradient-to-r from-blue-500/25 to-cyan-500/15 text-blue-300 border-blue-400/30',
    r2: 'bg-gradient-to-r from-emerald-500/20 to-green-500/10 text-emerald-300 border-emerald-400/30',
    r1: 'bg-gradient-to-r from-slate-500/20 to-slate-700/10 text-slate-300 border-slate-400/30',
  };
  return (
    <span
      role="img"
      aria-label={`稀有度:${r.label}(评分 ${score})`}
      title={`稀有度 ${r.label} · 评分 ${score}`}
      className={cn(
        'inline-flex items-center rounded border font-semibold',
        size === 'xs' ? 'px-1 py-0 text-[9px]' : 'px-1.5 py-0.5 text-[10px]',
        colorMap[r.cls],
        className,
      )}
    >
      {r.label}
    </span>
  );
}
