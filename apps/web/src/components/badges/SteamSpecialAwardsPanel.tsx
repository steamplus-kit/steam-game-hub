/**
 * Steam 徽章专项 UI 组件集
 *
 * 子组件可独立使用,便于 GameBadgesPage 按标签页组合:
 *   - LevelProgressCard: Steam 等级 + XP 进度
 *   - AwardsShowcase: Steam 大奖卡片
 *   - LevelDistribution: 等级分布条形图
 *   - CategoryOverview: 分类统计(节日/大奖/游戏/社区)
 *   - CollapsibleGroup: 可折叠徽章分组(受控 expanded)
 *   - GameBadgeGroups: 游戏勋章分组列表
 *   - EventBadgeGroups: 节日活动分组列表
 *   - CommunityBadgesView: 社区勋章列表
 *
 * 
 */

import { useMemo, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Trophy, Award, Gift, Sparkles, ChevronRight,
  TrendingUp, Calendar, Medal, Layers,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge as UIBadge } from '../ui/badge';
import type { BadgeRecord } from '../../db/types';
import {
  classifyBadges, computeBadgeStats,
  type ClassifiedBadges,
} from '../../lib/steamBadgeClassifier';
import { computeXpProgress } from '../../lib/steamLevelXp';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { cn } from '../../lib/utils';

/* ── 工具 ── */

const numFmt = new Intl.NumberFormat('zh-CN');

function formatTime(ts: string): string {
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      year: '2-digit', month: '2-digit', day: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export const RARITY_CONFIG: Record<string, { label: string; cls: string }> = {
  r1: { label: '普通', cls: 'bg-slate-500/20 text-slate-300' },
  r2: { label: '少见', cls: 'bg-blue-500/20 text-blue-300' },
  r3: { label: '稀有', cls: 'bg-violet-500/20 text-violet-300' },
  r4: { label: '极稀有', cls: 'bg-pink-500/20 text-pink-300' },
  r5: { label: '史诗', cls: 'bg-amber-500/20 text-amber-300' },
};

export const LEVEL_COLORS = [
  'from-slate-500 to-slate-600',
  'from-blue-500 to-cyan-500',
  'from-violet-500 to-purple-500',
  'from-pink-500 to-rose-500',
  'from-amber-500 to-orange-500',
];

/* ── 等级进度卡 ── */
export function LevelProgressCard({
  level, xp, badgeCount, completedCount,
}: {
  level: number;
  xp: number;
  badgeCount: number;
  completedCount: number;
}) {
  const reduced = useReducedMotion();
  const prog = computeXpProgress(xp, level);
  const pct = prog.xpPercent;

  return (
    <Card className="overflow-hidden border-amber-500/20">
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(251,191,36,0.08),transparent_50%)]" aria-hidden="true" />
        <CardContent className="relative p-5">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div
                className={cn(
                  'flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br shadow-lg',
                  LEVEL_COLORS[Math.min(level - 1, 4) % 5],
                )}
                aria-hidden="true"
              >
                <Trophy size={24} className="text-white drop-shadow-sm" />
              </div>
              <div className="absolute -bottom-1.5 -right-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white shadow-md">
                {level}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">Steam 等级 {level}</p>
              <div className="mt-2 h-2 w-full rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="升级进度">
                <motion.div
                  initial={reduced ? false : { width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: reduced ? 0 : 0.7 }}
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400"
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                <span className="tabular-nums">{numFmt.format(prog.effectiveXp)} XP</span>
                <span>{Math.round(pct)}%</span>
              </div>
            </div>

            <div className="hidden flex-col items-end gap-0.5 text-right sm:flex">
              <div className="text-lg font-bold tabular-nums">{badgeCount}</div>
              <div className="text-[10px] text-muted-foreground">总勋章</div>
              <div className="text-xs font-medium tabular-nums text-success">{completedCount} 已合成</div>
            </div>
          </div>

          {!prog.isMaxLevel && prog.xpToNext > 0 && (
            <p className="mt-2 text-[10px] text-muted-foreground">
              距下一级还需 {numFmt.format(prog.xpToNext)} XP
            </p>
          )}
        </CardContent>
      </div>
    </Card>
  );
}

/* ── 可折叠分组(受控) ── */
export function CollapsibleGroup({
  icon, title, subtitle, badges, defaultExpanded = false, expanded, onToggle,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  badges: BadgeRecord[];
  defaultExpanded?: boolean;
  /** 受控展开状态(用于 URL 同步) */
  expanded?: boolean;
  onToggle?: (expanded: boolean) => void;
}) {
  const reduced = useReducedMotion();
  const completedN = badges.filter((b) => b.isCompleted).length;
  const totalXp = badges.reduce((s, b) => s + (b.xp || 0), 0);

  const isExpanded = expanded ?? defaultExpanded;
  const handleToggle = () => onToggle?.(!isExpanded);

  return (
    <div className="overflow-hidden rounded-xl border border-border/50 bg-card/50 transition-[border-color] hover:border-border">
      <button
        onClick={handleToggle}
        aria-expanded={isExpanded}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-[background-color] hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="shrink-0 text-muted-foreground" aria-hidden="true">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          {subtitle && <span className="block text-[10px] text-muted-foreground">{subtitle}</span>}
        </span>
        <span className="hidden items-center gap-3 text-xs text-muted-foreground sm:flex">
          <span className="tabular-nums">{badges.length} 枚</span>
          <span className="tabular-nums">{numFmt.format(totalXp)} XP</span>
        </span>
        <ChevronRight
          size={16}
          className={cn('shrink-0 text-muted-foreground transition-transform', isExpanded && 'rotate-90')}
        />
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2 }}
            className="overflow-hidden"
          >
            <div className="border-t border-border/30 px-4 py-2">
              <div className="space-y-1">
                {badges.map((b, i) => {
                  const lvColor = LEVEL_COLORS[Math.min((b.level || 1) - 1, 4) % 5];
                  const timeStr = b.unlockTime ? formatTime(b.unlockTime) : '';
                  return (
                    <div key={b.uid || `${b.appId}-${i}`} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-[background-color] hover:bg-muted/30">
                      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br', lvColor)} aria-hidden="true">
                        <Award size={14} className="text-white" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">{b.badgeName || b.gameName || `徽章 #${b.appId || b.uid}`}</span>
                        <span className="flex items-center gap-2 text-[10px] text-muted-foreground">
                          <span className="tabular-nums">Lv.{b.level || 1}</span>
                          <span className="tabular-nums">{numFmt.format(b.xp || 0)} XP</span>
                          {b.isCompleted && <span className="text-success">已合成</span>}
                        </span>
                      </span>
                      {timeStr && <span className="shrink-0 text-[10px] text-muted-foreground">{timeStr}</span>}
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 border-t border-border/20 pt-2 pb-1 text-center text-[10px] text-muted-foreground tabular-nums">
                {completedN}/{badges.length} 已合成
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── 大奖卡片展示 ── */
export function AwardsShowcase({ classified }: { classified: ClassifiedBadges }) {
  const awardNames = Object.keys(classified.awardGroups);
  if (awardNames.length === 0) {
    return (
      <Card className="p-6 text-center">
        <Trophy size={28} className="mx-auto mb-2 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">暂无 Steam 大奖徽章</p>
        <p className="mt-1 text-xs text-muted-foreground">参与 Steam 大奖投票即可获取</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Sparkles size={16} className="text-amber-400" aria-hidden="true" />
        Steam 大奖
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {awardNames.map((name) => {
          const list = classified.awardGroups[name];
          const completed = list.filter((b) => b.isCompleted).length;
          const allDone = completed === list.length;
          return (
            <div
              key={name}
              className={cn(
                'relative overflow-hidden rounded-xl border p-3 transition-[border-color,background-color]',
                allDone
                  ? 'border-amber-500/30 bg-gradient-to-br from-amber-500/10 to-orange-500/5'
                  : 'border-border/50 bg-card/50 hover:border-border',
              )}
            >
              {allDone && (
                <div className="absolute -right-3 -top-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/15" aria-hidden="true">
                  <Trophy size={16} className="text-amber-400" />
                </div>
              )}
              <div className="flex items-center gap-2">
                <Gift size={14} className={allDone ? 'text-amber-400' : 'text-muted-foreground'} aria-hidden="true" />
                <span className="truncate text-sm font-semibold">{name}</span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <UIBadge variant={allDone ? 'success' : 'secondary'} className="text-[10px]">
                  <span className="tabular-nums">{completed}/{list.length}</span> 完成
                </UIBadge>
                <span className="tabular-nums text-muted-foreground">
                  {numFmt.format(list.reduce((s, b) => s + (b.xp || 0), 0))} XP
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── 等级分布条 ── */
export function LevelDistribution({ levelDist }: { levelDist: Record<number, number> }) {
  const reduced = useReducedMotion();
  const maxCount = Math.max(...Object.values(levelDist), 1);
  return (
    <div className="space-y-1.5">
      {[1, 2, 3, 4, 5].map((lv) => {
        const count = levelDist[lv] || 0;
        const pct = Math.max(2, (count / maxCount) * 100);
        const lvColor = LEVEL_COLORS[lv - 1];
        return (
          <div key={lv} className="flex items-center gap-3">
            <span className="w-10 text-right text-[10px] text-muted-foreground">Lv.{lv}</span>
            <div className="h-2 flex-1 rounded-full bg-muted">
              <motion.div
                initial={reduced ? false : { width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: reduced ? 0 : 0.7, delay: reduced ? 0 : lv * 0.06 }}
                className={cn('h-full rounded-full bg-gradient-to-r', lvColor)}
              />
            </div>
            <span className="w-6 text-right text-[10px] tabular-nums text-muted-foreground">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ── 分类统计 ── */
export function CategoryOverview({ classified, stats }: {
  classified: ClassifiedBadges;
  stats: ReturnType<typeof computeBadgeStats>;
}) {
  const { eventBadges, gameBadges, communityBadges, awardBadges } = classified;
  return (
    <div className="grid grid-cols-2 gap-3">
      <StatItem icon={<Gift size={14} className="text-rose-400" />} label="节日活动" value={eventBadges.length} />
      <StatItem icon={<Award size={14} className="text-amber-400" />} label="大奖" value={awardBadges.length} />
      <StatItem icon={<Trophy size={14} className="text-blue-400" />} label="游戏勋章" value={gameBadges.length} />
      <StatItem icon={<Sparkles size={14} className="text-purple-400" />} label="社区勋章" value={communityBadges.length} />
    </div>
  );
}

function StatItem({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-muted/40 p-2.5">
      <span className="shrink-0" aria-hidden="true">{icon}</span>
      <div>
        <p className="text-lg font-bold tabular-nums">{value}</p>
        <p className="text-[10px] text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

/* ── 游戏勋章分组 ── */
export function GameBadgeGroups({ classified }: { classified: ClassifiedBadges }) {
  const { gameBadges } = classified;

  const gameGroups = useMemo(() => {
    const groups: Record<string, { name: string; appId: number; badges: BadgeRecord[] }> = {};
    gameBadges.forEach((b) => {
      const gname = b.gameName || `游戏 #${b.appId}`;
      if (!groups[gname]) groups[gname] = { name: gname, appId: b.appId || 0, badges: [] };
      groups[gname].badges.push(b);
    });
    return groups;
  }, [gameBadges]);

  const gameNames = Object.keys(gameGroups)
    .sort((a, b) => gameGroups[b].badges.length - gameGroups[a].badges.length)
    .slice(0, 20);

  if (gameNames.length === 0) {
    return (
      <Card className="p-6 text-center">
        <Trophy size={28} className="mx-auto mb-2 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">暂无游戏勋章</p>
        <p className="mt-1 text-xs text-muted-foreground">合成游戏卡牌即可获取游戏勋章</p>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Trophy size={16} className="text-cyan-400" aria-hidden="true" />
        <span>游戏勋章</span>
        <span className="text-xs font-normal text-muted-foreground tabular-nums">
          ({gameNames.length} 个游戏 · {gameBadges.length} 枚)
        </span>
      </h3>
      {gameNames.map((name) => {
        const g = gameGroups[name];
        return (
          <CollapsibleGroup
            key={g.appId || name}
            icon={<Award size={16} className="text-blue-400" />}
            title={g.name}
            subtitle={`AppID: ${g.appId}`}
            badges={g.badges}
          />
        );
      })}
    </div>
  );
}

/* ── 节日活动分组 ── */
export function EventBadgeGroups({ classified }: { classified: ClassifiedBadges }) {
  const { eventGroups } = classified;
  const eventNames = Object.keys(eventGroups).sort((a, b) => b.localeCompare(a, 'zh-CN'));

  if (eventNames.length === 0) {
    return (
      <Card className="p-6 text-center">
        <Calendar size={28} className="mx-auto mb-2 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">暂无节日活动徽章</p>
        <p className="mt-1 text-xs text-muted-foreground">参与 Steam 季节特卖活动即可获取</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Calendar size={16} className="text-emerald-400" aria-hidden="true" />
        <span>节日活动</span>
        <span className="text-xs font-normal text-muted-foreground tabular-nums">({eventNames.length})</span>
      </h3>
      <div className="space-y-2">
        {eventNames.map((name) => (
          <CollapsibleGroup
            key={name}
            icon={<Gift size={16} className="text-rose-400" />}
            title={name}
            subtitle="Steam 限定徽章"
            badges={eventGroups[name]}
          />
        ))}
      </div>
    </div>
  );
}

/* ── 社区勋章 ── */
export function CommunityBadgesView({ classified }: { classified: ClassifiedBadges }) {
  const { communityBadges } = classified;

  if (communityBadges.length === 0) {
    return (
      <Card className="p-6 text-center">
        <Medal size={28} className="mx-auto mb-2 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">暂无社区勋章</p>
        <p className="mt-1 text-xs text-muted-foreground">完成 Steam 社区任务即可获取</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Sparkles size={16} className="text-purple-400" aria-hidden="true" />
        <span>社区勋章</span>
        <span className="text-xs font-normal text-muted-foreground tabular-nums">({communityBadges.length})</span>
      </h3>
      <CollapsibleGroup
        icon={<Medal size={16} className="text-violet-400" />}
        title="社区勋章"
        subtitle="Steam 社区授予的成就"
        badges={communityBadges.slice(0, 12)}
        defaultExpanded
      />
    </div>
  );
}

/* ── 主组件(向后兼容,聚合全部子组件) ── */
export function SteamSpecialAwardsPanel({
  badges,
  playerLevel = 0,
  playerXp = 0,
  className,
}: {
  badges: BadgeRecord[];
  playerLevel?: number;
  playerXp?: number;
  className?: string;
}) {
  const classified = useMemo(() => classifyBadges(badges), [badges]);
  const stats = useMemo(() => computeBadgeStats(badges), [badges]);

  if (badges.length === 0) {
    return (
      <Card className={cn('p-6 text-center', className)}>
        <Medal size={36} className="mx-auto mb-3 text-muted-foreground/30" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">暂无勋章数据</p>
        <p className="mt-1 text-xs text-muted-foreground">同步 Steam 徽章后即可查看</p>
      </Card>
    );
  }

  return (
    <div className={cn('space-y-5', className)}>
      <LevelProgressCard
        level={playerLevel}
        xp={playerXp}
        badgeCount={stats.total}
        completedCount={stats.completed}
      />

      {classified.awardBadges.length > 0 && <AwardsShowcase classified={classified} />}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <TrendingUp size={16} className="text-violet-400" aria-hidden="true" />
              等级分布
            </CardTitle>
          </CardHeader>
          <CardContent>
            <LevelDistribution levelDist={stats.levelDist} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Layers size={16} className="text-cyan-400" aria-hidden="true" />
              徽章总览
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CategoryOverview classified={classified} stats={stats} />
          </CardContent>
        </Card>
      </div>

      <EventBadgeGroups classified={classified} />
      <GameBadgeGroups classified={classified} />
      <CommunityBadgesView classified={classified} />
    </div>
  );
}
