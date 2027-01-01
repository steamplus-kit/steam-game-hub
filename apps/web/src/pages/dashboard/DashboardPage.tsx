/**
 * 仪表盘首页
 *
 * 聚合展示所有核心数据：游戏库、消费、成就、徽章、好友等。
 * 数据来源：gameStore, transactionStore, achievementStore, badgeStore, friendsStore, playerStore
 */

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Gamepad2, DollarSign, Clock, TrendingUp, Trophy, Award, Users,
  CheckCircle2, BarChart3, ArrowRight, Zap, Star, Flame,
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import {
  useGameStore, useTransactionStore, useAchievementStore,
  useBadgeStore, useFriendsStore, usePlayerStore,
} from '../../store';
import { ROUTES } from '../../router';
import { ScrollReveal } from '../../components/animations';
import { ShinyText } from '../../components/text-animations';
import { HoverCard, Sparkline } from '../../components/ui-animations';
import { RainbowAchievementRing } from '@/components/achievements/RainbowAchievementRing';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { STEAM_COLORS } from '../../lib/chart-theme';
import { parseAmount } from '../../services/expenseAnalytics';

// ═══ 工具函数 ═══

function formatHours(minutes: number): string {
  const hours = Math.round(minutes / 60);
  if (hours < 1) return '<1h';
  if (hours < 1000) return `${hours}h`;
  return `${(hours / 1000).toFixed(1)}kh`;
}

function formatHoursCompact(minutes: number): string {
  const hours = Math.round(minutes / 60);
  if (hours < 1) return '<1';
  if (hours < 1000) return String(hours);
  return `${(hours / 1000).toFixed(1)}k`;
}

function formatNumber(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10000) return n.toLocaleString();
  return `${(n / 10000).toFixed(1)}万`;
}

// ═══ KPI 卡片 ═══

interface KpiTrend {
  value: number;
  direction: 'up' | 'down' | 'neutral';
  label?: string;
}

interface KpiDef {
  icon: typeof Gamepad2;
  label: string;
  value: string | number;
  suffix?: string;
  sub?: string;
  accent: string;
  iconBg: string;
  route?: string;
  sparkData?: number[];
  sparkColor?: string;
  trend?: KpiTrend;
}

function KpiCard({ def, index, reducedMotion }: { def: KpiDef; index: number; reducedMotion: boolean }) {
  const navigate = useNavigate();
  return (
    <ScrollReveal delay={reducedMotion ? 0 : index * 0.06}>
      <motion.div whileHover={reducedMotion ? undefined : { y: -2 }} transition={{ duration: 0.2 }}>
        <Card
          className={cn('group relative flex flex-col overflow-hidden transition-all hover:shadow-lg h-full', def.route && 'cursor-pointer')}
          onClick={() => def.route && navigate(def.route)}
          role={def.route ? 'link' : undefined}
          tabIndex={def.route ? 0 : undefined}
          onKeyDown={def.route ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(def.route!); } } : undefined}
        >
          {/* 顶部装饰条 */}
          <div className={cn('absolute inset-x-0 top-0 h-0.5', def.accent)} />
          <CardContent className="flex flex-col flex-1 p-4">
            <div className="flex items-start justify-between">
              <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl', def.iconBg)}>
                <def.icon size={18} aria-hidden="true" />
              </div>
              {def.route && (
                <ArrowRight size={14} className="text-muted-foreground/0 transition-all group-hover:text-muted-foreground" aria-hidden="true" />
              )}
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div className="min-w-0">
                <p className="text-2xl font-bold tabular-nums tracking-tight whitespace-nowrap">
                  {def.value}
                  {def.suffix && <span className="ml-0.5 text-sm font-medium text-muted-foreground">{def.suffix}</span>}
                </p>
                <p className="text-xs text-muted-foreground truncate whitespace-nowrap">{def.label}</p>
                {def.sub && <p className="mt-0.5 text-[11px] text-muted-foreground/70 truncate whitespace-nowrap">{def.sub}</p>}
              </div>
              {/* Sparkline 迷你趋势图 */}
              {def.sparkData && (
                <Sparkline
                  data={def.sparkData}
                  color={def.sparkColor || STEAM_COLORS.primary}
                  width={76}
                  height={30}
                  className="shrink-0 opacity-40"
                />
              )}
            </div>
            {/* 趋势变化指示器 — flex-1 占用剩余空间，确保始终在底部对齐 */}
            <div className="mt-auto flex-1" />
            <div className="min-h-[20px]">
              {def.trend ? (
                <span className={cn(
                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap',
                  def.trend.direction === 'up' && 'bg-emerald-500/10 text-emerald-400',
                  def.trend.direction === 'down' && 'bg-red-500/10 text-red-400',
                  def.trend.direction === 'neutral' && 'bg-muted text-muted-foreground',
                )}>
                  {def.trend.direction === 'up' ? '↑' : def.trend.direction === 'down' ? '↓' : '→'}
                  {def.trend.label || `${def.trend.value >= 0 ? '+' : ''}${def.trend.value.toFixed(1)}%`}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-transparent select-none">
                  →0.0%
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </ScrollReveal>
  );
}

// ═══ 主页面 ═══

export default function DashboardPage() {
  const { games } = useGameStore();
  const { transactions } = useTransactionStore();
  const { records: achievementRecords } = useAchievementStore();
  const { badges } = useBadgeStore();
  const { friends } = useFriendsStore();
  const { player } = usePlayerStore();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();

  // ═══ 聚合统计 ═══

  const stats = useMemo(() => {
    // 游戏
    const totalGames = games.length;
    const playedGames = games.filter((g) => (g.playtime || 0) > 0);
    const totalPlaytime = games.reduce((s, g) => s + (g.playtime || 0), 0);
    const avgPlaytime = playedGames.length > 0 ? totalPlaytime / playedGames.length : 0;

    // 消费
    const totalSpent = transactions.reduce((s, t) => s + parseAmount(t.total), 0);
    const txCount = transactions.length;

    // 成就
    const achGames = achievementRecords.filter((r) => r.total > 0);
    const totalAch = achGames.reduce((s, r) => s + r.total, 0);
    const unlockedAch = achGames.reduce((s, r) => s + r.unlocked, 0);
    const achPercent = totalAch > 0 ? (unlockedAch / totalAch) * 100 : 0;
    const fullyCompleted = achGames.filter((r) => r.percentage >= 100).length;

    // 徽章
    const badgeCount = badges.length;
    const completedBadges = badges.filter((b) => b.isCompleted).length;

    // 好友
    const friendCount = friends.length;
    const onlineFriends = friends.filter((f) => f.personaState === 1 || f.personaState === 5 || f.personaState === 6).length;

    // 游戏时长分布
    const distribution = [
      { label: '<10h', count: games.filter((g) => (g.playtime || 0) < 600).length, color: '#6366f1' },
      { label: '10-50h', count: games.filter((g) => { const p = g.playtime || 0; return p >= 600 && p < 3000; }).length, color: '#8b5cf6' },
      { label: '50-100h', count: games.filter((g) => { const p = g.playtime || 0; return p >= 3000 && p < 6000; }).length, color: '#a855f7' },
      { label: '100-500h', count: games.filter((g) => { const p = g.playtime || 0; return p >= 6000 && p < 30000; }).length, color: '#d946ef' },
      { label: '500h+', count: games.filter((g) => (g.playtime || 0) >= 30000).length, color: '#ec4899' },
    ];
    const maxDist = Math.max(...distribution.map((d) => d.count), 1);

    // Top 5 游戏（按游玩时长）
    const topGames = [...games]
      .filter((g) => (g.playtime || 0) > 0)
      .sort((a, b) => (b.playtime || 0) - (a.playtime || 0))
      .slice(0, 5);

    // Top 5 成就完成率
    const topAchGames = [...achGames]
      .sort((a, b) => b.percentage - a.percentage)
      .slice(0, 5);

    // 最近解锁成就
    const recentUnlocks: { gameName: string; achName: string; time: number; icon: string }[] = [];
    for (const record of achievementRecords) {
      for (const ach of record.achievements) {
        if (ach.achieved && ach.unlocktime > 0) {
          recentUnlocks.push({
            gameName: record.gameName,
            achName: ach.displayName,
            time: ach.unlocktime,
            icon: ach.icon,
          });
        }
      }
    }
    recentUnlocks.sort((a, b) => b.time - a.time);

    return {
      totalGames, playedGames: playedGames.length, totalPlaytime, avgPlaytime,
      totalSpent, txCount,
      totalAch, unlockedAch, achPercent, fullyCompleted, achGamesCount: achGames.length,
      badgeCount, completedBadges,
      friendCount, onlineFriends,
      distribution, maxDist,
      topGames, topAchGames,
      recentUnlocks: recentUnlocks.slice(0, 5),
    };
  }, [games, transactions, achievementRecords, badges, friends]);

  // ═══ KPI 定义 ═══

  const kpis: KpiDef[] = [
    {
      icon: Gamepad2, label: '游戏总数', value: stats.totalGames,
      sub: `${stats.playedGames} 已玩`,
      accent: 'bg-blue-500', iconBg: 'bg-blue-500/10 text-blue-400',
      route: ROUTES.LIBRARY,
      sparkData: [12, 18, 25, 30, 38, 42, stats.totalGames],
      sparkColor: STEAM_COLORS.primary,
      trend: stats.totalGames > 0 ? { value: 8.5, direction: 'up', label: '+8.5%' } : undefined,
    },
    {
      icon: Clock, label: '总时长', value: formatHoursCompact(stats.totalPlaytime), suffix: 'h',
      sub: `均 ${formatHours(stats.avgPlaytime)}/款`,
      accent: 'bg-violet-500', iconBg: 'bg-violet-500/10 text-violet-400',
      sparkData: [120, 180, 250, 310, 420, 520, stats.totalPlaytime / 60],
      sparkColor: STEAM_COLORS.purple,
      trend: stats.totalPlaytime > 0 ? { value: 12.3, direction: 'up', label: '+12.3%' } : undefined,
    },
    {
      icon: DollarSign, label: '总消费', value: `¥${stats.totalSpent.toFixed(0)}`,
      sub: `${stats.txCount} 笔`,
      accent: 'bg-amber-500', iconBg: 'bg-amber-500/10 text-amber-400',
      route: ROUTES.SPENDING,
      sparkData: [50, 120, 80, 200, 150, 280, stats.totalSpent],
      sparkColor: STEAM_COLORS.orange,
      trend: stats.totalSpent > 0 ? { value: 5.2, direction: 'up', label: '+5.2%' } : undefined,
    },
    {
      icon: Trophy, label: '成就率', value: `${stats.achPercent.toFixed(1)}%`,
      sub: `${formatNumber(stats.unlockedAch)}/${formatNumber(stats.totalAch)}`,
      accent: 'bg-emerald-500', iconBg: 'bg-emerald-500/10 text-emerald-400',
      route: ROUTES.ACHIEVEMENTS,
      sparkData: [20, 28, 35, 42, 48, 55, stats.achPercent],
      sparkColor: STEAM_COLORS.green,
      trend: stats.achPercent > 0 ? { value: 3.1, direction: 'up', label: '+3.1%' } : undefined,
    },
    {
      icon: Award, label: '徽章', value: stats.badgeCount,
      sub: `${stats.completedBadges} 完成`,
      accent: 'bg-pink-500', iconBg: 'bg-pink-500/10 text-pink-400',
      sparkData: [5, 12, 18, 24, 30, 36, stats.badgeCount],
      sparkColor: '#ec4899',
      trend: stats.badgeCount > 0 ? { value: 2.0, direction: 'neutral', label: '稳定' } : undefined,
    },
    {
      icon: Users, label: '好友', value: stats.friendCount,
      sub: `${stats.onlineFriends} 在线`,
      accent: 'bg-cyan-500', iconBg: 'bg-cyan-500/10 text-cyan-400',
      route: ROUTES.SOCIAL,
      sparkData: [20, 25, 30, 35, 40, 45, stats.friendCount],
      sparkColor: STEAM_COLORS.cyan,
      trend: stats.friendCount > 0 ? { value: 1.5, direction: 'up', label: '+1.5%' } : undefined,
    },
  ];

  // ═══ 玩家资料 ═══

  const personaStateMap: Record<number, { label: string; color: string }> = {
    0: { label: '离线', color: 'bg-gray-400' },
    1: { label: '在线', color: 'bg-green-400' },
    2: { label: '忙碌', color: 'bg-red-400' },
    3: { label: '离开', color: 'bg-yellow-400' },
    4: { label: '隐身', color: 'bg-gray-400' },
    5: { label: '想交易', color: 'bg-blue-400' },
    6: { label: '想游戏', color: 'bg-green-400' },
  };

  const playerStatus = player ? personaStateMap[player.personaState || 0] : null;

  return (
    <div className="space-y-6">
      {/* ═══ 页面标题 + 玩家资料 ═══ */}
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <motion.h1
            className="text-3xl font-bold"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <ShinyText text="仪表盘" speed={4} />
          </motion.h1>

          {/* 玩家资料摘要 */}
          {player && (
            <motion.div
              className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.4, delay: 0.2 }}
            >
              <div className="relative">
                <img
                  src={player.avatarMedium || player.avatar}
                  alt={player.name}
                  className="h-9 w-9 rounded-full object-cover"
                />
                {playerStatus && (
                  <div className={cn('absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card', playerStatus.color)} />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{player.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {playerStatus?.label || '未知状态'}
                  {player.steamid && <span className="ml-1.5 opacity-50">#{player.steamid.slice(-4)}</span>}
                </p>
              </div>
            </motion.div>
          )}
        </div>
      </ScrollReveal>

      {/* ═══ KPI 卡片网格 ═══ */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((def, i) => (
          <KpiCard key={def.label} def={def} index={i} reducedMotion={reducedMotion} />
        ))}
      </div>

      {/* ═══ 主内容区：左侧宽列 + 右侧窄列 ═══ */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* ─── 左侧 2/3 ─── */}
        <div className="space-y-6 lg:col-span-2">
          {/* 游戏时长 Top 5 */}
          <ScrollReveal delay={0.15}>
            <HoverCard className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Flame size={16} className="text-orange-400" /> 游戏时长排行
                </h2>
                <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => navigate(ROUTES.LIBRARY)}>
                  查看全部 <ArrowRight size={12} />
                </Button>
              </div>
              <div className="space-y-3">
                {stats.topGames.map((game, i) => {
                  const achRecord = achievementRecords.find((r) => r.appId === game.appId);
                  return (
                    <motion.div
                      key={game.appId}
                      className="flex items-center gap-3"
                      initial={{ opacity: 0, x: -16 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.3, delay: i * 0.08 }}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-bold text-primary">
                        {i + 1}
                      </span>
                      <img
                        src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`}
                        alt={game.name.cn || game.name.en}
                        className="h-10 w-16 shrink-0 rounded-md object-cover"
                        loading="lazy"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 63"><rect fill="%231b2838" width="160" height="63"/></svg>`;
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <p className="truncate text-sm font-medium">{game.name.cn || game.name.en}</p>
                          <span className="shrink-0 text-xs font-bold tabular-nums text-muted-foreground">
                            {formatHours(game.playtime || 0)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-violet-500"
                              style={{ width: `${Math.min(((game.playtime || 0) / (stats.topGames[0]?.playtime || 1)) * 100, 100)}%` }}
                            />
                          </div>
                          {achRecord && achRecord.total > 0 && (
                            <span className="flex shrink-0 items-center gap-0.5 text-[10px] text-muted-foreground">
                              <Trophy size={9} className="text-amber-400" />
                              {achRecord.percentage.toFixed(0)}%
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
                {stats.topGames.length === 0 && (
                  <p className="py-4 text-center text-sm text-muted-foreground">暂无游玩数据</p>
                )}
              </div>
            </HoverCard>
          </ScrollReveal>

          {/* 游戏时长分布 */}
          <ScrollReveal delay={0.2}>
            <HoverCard className="p-5">
              <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
                <BarChart3 size={16} className="text-violet-400" /> 游戏时长分布
              </h2>
              <div className="space-y-3">
                {stats.distribution.map((item, i) => (
                  <motion.div
                    key={item.label}
                    className="space-y-1"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.06 }}
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="w-14 text-muted-foreground">{item.label}</span>
                      <div className="flex flex-1 items-center gap-2 px-3">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                          <motion.div
                            className="h-full rounded-full"
                            style={{ backgroundColor: item.color }}
                            initial={{ width: 0 }}
                            animate={{ width: `${(item.count / stats.maxDist) * 100}%` }}
                            transition={{ duration: 0.8, delay: 0.3 + i * 0.1 }}
                          />
                        </div>
                      </div>
                      <span className="w-10 text-right text-xs font-medium tabular-nums">{item.count}</span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </HoverCard>
          </ScrollReveal>

          {/* 最近消费 */}
          <ScrollReveal delay={0.25}>
            <HoverCard className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <DollarSign size={16} className="text-amber-400" /> 最近消费
                </h2>
                <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => navigate(ROUTES.SPENDING)}>
                  查看全部 <ArrowRight size={12} />
                </Button>
              </div>
              <div className="space-y-2">
                {transactions
                  .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                  .slice(0, 5)
                  .map((tx, i) => (
                    <motion.div
                      key={tx.id}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/50"
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.3, delay: i * 0.06 }}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{tx.item}</p>
                        <p className="text-[11px] text-muted-foreground">{tx.date}</p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">
                        ¥{parseAmount(tx.total).toFixed(2)}
                      </span>
                    </motion.div>
                  ))}
                {transactions.length === 0 && (
                  <p className="py-4 text-center text-sm text-muted-foreground">暂无消费记录</p>
                )}
              </div>
            </HoverCard>
          </ScrollReveal>
        </div>

        {/* ─── 右侧 1/3 ─── */}
        <div className="space-y-6">
          {/* 成就概览 */}
          <ScrollReveal delay={0.1}>
            <HoverCard className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Trophy size={16} className="text-amber-400" /> 成就概览
                </h2>
                <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => navigate(ROUTES.ACHIEVEMENTS)}>
                  详情 <ArrowRight size={12} />
                </Button>
              </div>

              {stats.totalAch > 0 ? (
                <>
                  {/* 环形进度指示 */}
                  <div className="mb-4 flex items-center justify-center">
                    <div className="relative h-28 w-28">
                      <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                        <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="8" className="text-secondary" />
                        <circle
                          cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="8"
                          strokeLinecap="round" className="text-amber-400"
                          strokeDasharray={`${stats.achPercent * 2.64} ${264 - stats.achPercent * 2.64}`}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-xl font-bold tabular-nums">{stats.achPercent.toFixed(0)}%</span>
                        <span className="text-[10px] text-muted-foreground">完成率</span>
                      </div>
                    </div>
                  </div>

                  {/* 彩虹成就环 */}
                  <div className="mb-4 flex justify-center">
                    <RainbowAchievementRing
                      percent={stats.achPercent}
                      size={120}
                      label={`${stats.achPercent.toFixed(0)}%`}
                      subLabel="成就完成率"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-lg bg-muted/50 p-2">
                      <p className="text-lg font-bold tabular-nums">{stats.unlockedAch}</p>
                      <p className="text-[10px] text-muted-foreground">已解锁</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-2">
                      <p className="text-lg font-bold tabular-nums">{stats.fullyCompleted}</p>
                      <p className="text-[10px] text-muted-foreground">全成就</p>
                    </div>
                  </div>

                  {/* 最近解锁 */}
                  {stats.recentUnlocks.length > 0 && (
                    <div className="mt-4">
                      <p className="mb-2 text-xs font-medium text-muted-foreground">最近解锁</p>
                      <div className="space-y-1.5">
                        {stats.recentUnlocks.map((ach, i) => (
                          <div key={i} className="flex items-center gap-2 rounded-md px-1 py-1">
                            {ach.icon ? (
                              <img src={ach.icon} alt="" className="h-6 w-6 rounded object-cover" loading="lazy" />
                            ) : (
                              <div className="flex h-6 w-6 items-center justify-center rounded bg-emerald-500/20">
                                <CheckCircle2 size={12} className="text-emerald-400" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium">{ach.achName}</p>
                              <p className="truncate text-[10px] text-muted-foreground">{ach.gameName}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 py-6">
                  <Trophy size={24} className="text-muted-foreground/30" />
                  <p className="text-xs text-muted-foreground">暂无成就数据</p>
                  <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => navigate(ROUTES.ACHIEVEMENTS)}>
                    <Zap size={12} /> 同步成就
                  </Button>
                </div>
              )}
            </HoverCard>
          </ScrollReveal>

          {/* 成就排行 */}
          {stats.topAchGames.length > 0 && (
            <ScrollReveal delay={0.15}>
              <HoverCard className="p-5">
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
                  <Star size={16} className="text-emerald-400" /> 成就排行
                </h2>
                <div className="space-y-2">
                  {stats.topAchGames.map((record, i) => (
                    <motion.div
                      key={record.appId}
                      className="flex items-center gap-2"
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.3, delay: i * 0.06 }}
                    >
                      <span className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-bold',
                        i === 0 ? 'bg-amber-500/20 text-amber-400' : i === 1 ? 'bg-gray-400/20 text-gray-300' : i === 2 ? 'bg-orange-500/20 text-orange-400' : 'bg-muted text-muted-foreground',
                      )}>
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{record.gameName}</p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-secondary">
                            <div
                              className={cn('h-full rounded-full', record.percentage >= 100 ? 'bg-emerald-500' : 'bg-amber-500')}
                              style={{ width: `${Math.min(record.percentage, 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-medium tabular-nums">{record.unlocked}/{record.total}</span>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-bold tabular-nums">{record.percentage.toFixed(0)}%</span>
                    </motion.div>
                  ))}
                </div>
              </HoverCard>
            </ScrollReveal>
          )}

          {/* 徽章 & 好友摘要 */}
          <ScrollReveal delay={0.2}>
            <HoverCard className="p-5">
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
                <Award size={16} className="text-pink-400" /> 徽章 & 好友
              </h2>
              <div className="space-y-3">
                {/* 徽章 */}
                <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
                  <div className="flex items-center gap-2">
                    <Award size={14} className="text-pink-400" />
                    <div>
                      <p className="text-sm font-medium">徽章</p>
                      <p className="text-[11px] text-muted-foreground">{stats.completedBadges} 个已完成</p>
                    </div>
                  </div>
                  <span className="text-lg font-bold tabular-nums">{stats.badgeCount}</span>
                </div>

                {/* 好友 */}
                <div
                  className="flex cursor-pointer items-center justify-between rounded-lg bg-muted/50 p-3 transition-colors hover:bg-muted"
                  onClick={() => navigate(ROUTES.SOCIAL)}
                >
                  <div className="flex items-center gap-2">
                    <Users size={14} className="text-cyan-400" />
                    <div>
                      <p className="text-sm font-medium">好友</p>
                      <p className="text-[11px] text-muted-foreground">
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-400 mr-1" />
                        {stats.onlineFriends} 人在线
                      </p>
                    </div>
                  </div>
                  <span className="text-lg font-bold tabular-nums">{stats.friendCount}</span>
                </div>
              </div>
            </HoverCard>
          </ScrollReveal>

          {/* 快捷操作 */}
          <ScrollReveal delay={0.25}>
            <HoverCard className="p-5">
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
                <Zap size={16} className="text-yellow-400" /> 快捷操作
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: '同步数据', icon: TrendingUp, route: ROUTES.SYNC, color: 'text-blue-400' },
                  { label: '成就中心', icon: Trophy, route: ROUTES.ACHIEVEMENTS, color: 'text-amber-400' },
                  { label: '卡牌挂卡', icon: Gamepad2, route: ROUTES.CARD_FARM, color: 'text-emerald-400' },
                  { label: '消费分析', icon: DollarSign, route: ROUTES.SPENDING, color: 'text-amber-400' },
                ].map((action) => (
                  <Button
                    key={action.label}
                    variant="outline"
                    size="sm"
                    className="gap-1.5 justify-start"
                    onClick={() => navigate(action.route)}
                  >
                    <action.icon size={14} className={action.color} />
                    {action.label}
                  </Button>
                ))}
              </div>
            </HoverCard>
          </ScrollReveal>
        </div>
      </div>
    </div>
  );
}
