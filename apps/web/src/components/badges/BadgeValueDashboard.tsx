/**
 * 徽章价值分析仪表板
 *
 * - 等级分布条形图(可通过 showDistribution 控制显隐)
 * - Top N 高价值徽章 + 价值分(高/中/低三色)
 * - 悬停展开 4 维度条形分布
 */

import { motion } from 'motion/react';
import { BarChart3, Zap, Crown, CheckCircle2 } from 'lucide-react';
import { Card } from '../ui/card';
import {
  type BadgeScore,
  getTopValueBadges,
  getBadgeLevelDistribution,
  scoreColor,
} from '../../services/badgeValueEngine';
import type { BadgeRecord } from '../../db/types';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { cn } from '../../lib/utils';

const numFmt = new Intl.NumberFormat('zh-CN');

/** 等级 → 渐变色(与 SteamSpecialAwardsPanel 保持一致) */
const LEVEL_BAR_COLORS: Record<number, string> = {
  1: 'from-slate-400 to-slate-500',
  2: 'from-emerald-400 to-emerald-500',
  3: 'from-blue-400 to-blue-500',
  4: 'from-violet-400 to-violet-500',
  5: 'from-amber-400 to-amber-500',
};

/** 价值分等级 → 卡片背景 + 文字色(静态,避免 Tailwind 动态类无法生成) */
const SCORE_CARD_STYLES: Record<'high' | 'mid' | 'low', { bg: string; text: string }> = {
  high: { bg: 'from-amber-500/20 to-amber-700/8', text: 'text-amber-300' },
  mid: { bg: 'from-blue-500/20 to-blue-700/8', text: 'text-blue-300' },
  low: { bg: 'from-slate-500/15 to-slate-700/5', text: 'text-slate-300' },
};

interface BadgeValueDashboardProps {
  badges: BadgeRecord[];
  scores?: BadgeScore[];
  onBadgeClick?: (appId: number) => void;
  className?: string;
  /** 是否显示等级分布条形图(默认 true,Demo 页保持原样) */
  showDistribution?: boolean;
  /** Top N 展示数量 */
  topN?: number;
  /** 额外操作(如查看全部链接),不传则不显示 */
  action?: React.ReactNode;
}

export function BadgeValueDashboard({
  badges,
  scores: externalScores,
  onBadgeClick,
  className,
  showDistribution = true,
  topN = 6,
  action,
}: BadgeValueDashboardProps) {
  const reduced = useReducedMotion();
  const scores = externalScores ?? [];
  const top = getTopValueBadges(scores, topN);
  const distribution = getBadgeLevelDistribution(badges);
  const maxLvCount = Math.max(...Object.values(distribution), 1);

  return (
    <div className={cn('space-y-3', className)}>
      {/* 等级分布条形图 */}
      {showDistribution && (
        <Card className="p-4">
          <div className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
            <BarChart3 size={14} className="text-violet-300" aria-hidden="true" />
            徽章等级分布
          </div>
          <div className="space-y-1.5">
            {([1, 2, 3, 4, 5] as const).map((lv) => {
              const count = distribution[lv] || 0;
              const pct = Math.max(2, (count / maxLvCount) * 100);
              return (
                <div key={lv} className="flex items-center gap-2 text-xs">
                  <div className="w-10 text-muted-foreground">Lv.{lv}</div>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <motion.div
                      initial={reduced ? false : { width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: reduced ? 0 : 0.8, delay: reduced ? 0 : lv * 0.06 }}
                      className={cn('h-full rounded-full bg-gradient-to-r', LEVEL_BAR_COLORS[lv])}
                    />
                  </div>
                  <div className="w-8 text-right font-medium tabular-nums">{count}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Top N 高价值徽章 */}
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Crown size={14} className="text-amber-400" aria-hidden="true" />
            价值分析 Top {top.length}
          </div>
          {action}
        </div>

        {top.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            暂无可分析的游戏勋章(需要先获取游戏库数据)
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {top.map((s, i) => (
              <ValueBadgeCard
                key={s.appId}
                score={s}
                rank={i + 1}
                reduced={reduced}
                onClick={onBadgeClick ? () => onBadgeClick(s.appId) : undefined}
              />
            ))}
          </div>
        )}

        {top.length > 0 && (
          <div className="mt-3 text-center text-[10px] text-muted-foreground">
            价值评分 = XP(25%) + 等级(20%) + 卡价(30%) + 完成度(15%) + 等级上限(10%)
          </div>
        )}
      </Card>
    </div>
  );
}

function ValueBadgeCard({
  score, rank, onClick, reduced,
}: {
  score: BadgeScore;
  rank: number;
  onClick?: () => void;
  reduced: boolean;
}) {
  const colorCls = scoreColor(score.score);
  const style = SCORE_CARD_STYLES[colorCls];
  const market = score.marketData;
  const avgDisplay =
    market && market.avgPrice > 0
      ? `¥${numFmt.format(market.avgPrice / 100)}`
      : '—';
  const cardCount = market ? `${market.cardCount} 张` : '加载中';

  const rankCls =
    rank === 1
      ? 'bg-amber-500/20 text-amber-300'
      : rank === 2
      ? 'bg-slate-400/20 text-slate-200'
      : rank === 3
      ? 'bg-orange-500/20 text-orange-300'
      : 'bg-muted text-muted-foreground';

  const cardWithIcon = market?.cards?.find((c) => c.iconUrl);
  const imgSrc =
    cardWithIcon?.iconUrl ||
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${score.appId}/capsule_184x69.jpg`;

  const content = (
    <>
      <div className="flex items-center gap-2.5">
        {/* 排名 */}
        <div className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold', rankCls)}>
          {rank}
        </div>

        {/* 游戏图(优先用卡牌封面) */}
        <div className="h-9 w-16 shrink-0 overflow-hidden rounded-md bg-[#1b2838]">
          <img
            src={imgSrc}
            alt={score.gameName}
            width={64}
            height={36}
            loading="lazy"
            className="h-full w-full object-cover opacity-90"
            onError={(e) => {
              (e.target as HTMLImageElement).style.opacity = '0.2';
            }}
          />
        </div>

        {/* 名称 + 元信息 */}
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-white" title={score.gameName}>
            {score.gameName}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <Zap size={9} className="text-amber-400" aria-hidden="true" />
            <span className="tabular-nums">Lv.{score.level}</span>
            <span className="opacity-50">·</span>
            <span className="tabular-nums">{score.xp} XP</span>
            {score.completed && (
              <CheckCircle2 size={9} className="ml-0.5 text-emerald-400" aria-hidden="true" />
            )}
          </div>
          <div className="mt-0.5 text-[9px] text-muted-foreground">
            {cardCount} · {avgDisplay}
          </div>
        </div>

        {/* 价值分 */}
        <div className="shrink-0 text-center">
          <div className={cn('text-lg font-bold tabular-nums leading-none', style.text)}>
            {score.score}
          </div>
          <div className="text-[9px] text-muted-foreground">价值</div>
        </div>
      </div>

      {/* 4 维度条形分布 */}
      <div className="mt-2 grid grid-cols-4 gap-1.5 text-[9px]">
        <BreakdownBar label="XP" value={score.breakdown.xp} />
        <BreakdownBar label="等级" value={score.breakdown.level} />
        <BreakdownBar label="卡价" value={score.breakdown.cardPrice} />
        <BreakdownBar label="完成" value={score.breakdown.completion} />
      </div>
    </>
  );

  if (onClick) {
    return (
      <motion.button
        type="button"
        whileHover={reduced ? undefined : { y: -2 }}
        transition={{ duration: 0.2 }}
        onClick={onClick}
        className={cn(
          'group relative w-full cursor-pointer overflow-hidden rounded-lg border border-white/5 p-2.5 text-left',
          'transition-[border-color,transform] hover:border-violet-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'bg-gradient-to-br',
          style.bg,
        )}
      >
        {content}
      </motion.button>
    );
  }

  return (
    <motion.div
      whileHover={reduced ? undefined : { y: -2 }}
      transition={{ duration: 0.2 }}
      className={cn(
        'group relative overflow-hidden rounded-lg border border-white/5 p-2.5',
        'transition-[border-color] hover:border-violet-500/30',
        'bg-gradient-to-br',
        style.bg,
      )}
    >
      {content}
    </motion.div>
  );
}

function BreakdownBar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums text-muted-foreground">{value}</span>
      </div>
      <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/[0.05]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-400 to-blue-400 transition-[width] duration-500"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}
