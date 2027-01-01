/**
 * 玩家统计页面
 *
 * 展示玩家的游戏统计数据，包括：
 * - 玩家基础信息（头像、名称、等级、注册日期、国家）
 * - 统计卡片网格（总游戏数、总游玩时长、总成就数、完美游戏数、平均游玩时长）
 * - 最常玩游戏展示（前 5 名，含游玩时长条形图）
 * - 年度游玩时长图表（简单的柱状图，用 div 实现）
 * - 活动热力图（简化版，显示最近 30 天的活动）
 *
 * 使用 FeatureGate 包裹，需要 "player-statistics" 功能开关
 */

import { useMemo } from 'react';
import {
  usePlayerStore,
  useGameStore,
  useAchievementStore,
  usePlaytimeStore,
} from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import { FeatureGate } from '@/components/FeatureGate';
import { cn } from '@/lib/utils';
import {
  Gamepad2,
  Clock,
  Trophy,
  Star,
  Calendar,
  Globe,
  Shield,
  TrendingUp,
  Activity,
  BarChart3,
} from 'lucide-react';
import {
  buildPlayerStatsOverview,
  formatPlaytime,
  formatSteamLevel,
  formatDateCN,
  calculateAccountAge,
  toPlaytimeRecords,
} from '@/services/player-statistics';
import type { PlayerStatsOverview } from '@/services/player-statistics';

/* ── 在线状态映射 ── */
const PERSONA_STATES: Record<number, { label: string; color: string }> = {
  0: { label: '离线', color: 'text-muted-foreground' },
  1: { label: '在线', color: 'text-success' },
  2: { label: '忙碌', color: 'text-warning' },
  3: { label: '离开', color: 'text-warning' },
  4: { label: '打盹', color: 'text-warning' },
  5: { label: '想交易', color: 'text-primary' },
  6: { label: '想游玩', color: 'text-success' },
};

/* ── 主组件 ── */
export default function PlayerStatistics() {
  return (
    <FeatureGate feature="player-statistics">
      <PlayerStatisticsContent />
    </FeatureGate>
  );
}

/* ── 内容组件 ── */
function PlayerStatisticsContent() {
  const { player } = usePlayerStore();
  const { games } = useGameStore();
  const achievementRecords = useAchievementStore((s) => s.records);
  const { summaryRecords } = usePlaytimeStore();

  /* ── 统计数据计算 ── */
  const stats: PlayerStatsOverview = useMemo(() => {
    return buildPlayerStatsOverview(player, games, achievementRecords, toPlaytimeRecords(summaryRecords));
  }, [player, games, achievementRecords, summaryRecords]);

  /* ── 玩家状态 ── */
  const personaState = PERSONA_STATES[player?.personaState ?? 0] ?? PERSONA_STATES[0];

  /* ── 年度游玩时长最大值（用于柱状图高度计算） ── */
  const maxYearlyPlaytime = useMemo(() => {
    if (stats.yearlyPlaytime.length === 0) return 0;
    return Math.max(...stats.yearlyPlaytime.map(y => y.minutes));
  }, [stats.yearlyPlaytime]);

  return (
    <div className="space-y-6">
      {/* ═══ 顶部：玩家信息卡片 ═══ */}
      <ScrollReveal>
        <Card className="overflow-hidden">
          {/* Banner 背景 */}
          <div className="relative h-32 bg-gradient-to-r from-blue-600/30 via-purple-600/20 to-cyan-600/30">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(59,130,246,0.15),transparent_50%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_50%,rgba(168,85,247,0.1),transparent_50%)]" />
          </div>

          <CardContent className="relative px-6 pb-6">
            {/* 头像 - 覆盖在 banner 底部 */}
            <div className="relative -mt-16 mb-4 flex items-end gap-5">
              <div className="relative">
                {stats.avatarUrl ? (
                  <img
                    src={stats.avatarUrl}
                    alt={stats.personaName}
                    className="h-24 w-24 rounded-xl border-4 border-background object-cover shadow-xl"
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-xl border-4 border-background bg-gradient-to-br from-blue-500 to-purple-600 text-3xl font-bold text-white shadow-xl">
                    {stats.personaName?.charAt(0)?.toUpperCase() || '?'}
                  </div>
                )}
                {/* 在线状态指示灯 */}
                <div className={cn(
                  'absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-4 border-background',
                  (player?.personaState ?? 0) >= 1 ? 'bg-success' : 'bg-muted-foreground',
                )} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-3">
                  <h1 className="truncate text-2xl font-bold">
                    {stats.personaName}
                  </h1>
                  <Badge variant={(player?.personaState ?? 0) >= 1 ? 'success' : 'secondary'} className="text-xs">
                    {personaState.label}
                  </Badge>
                  {stats.level !== undefined && (
                    <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/20">
                      {formatSteamLevel(stats.level)}
                    </Badge>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Shield size={13} />
                    {stats.steamId}
                  </span>
                  {stats.memberSince && (
                    <span className="flex items-center gap-1">
                      <Calendar size={13} />
                      注册于 {formatDateCN(stats.memberSince)}
                    </span>
                  )}
                  {player?.timeCreated && (
                    <span className="flex items-center gap-1">
                      <TrendingUp size={13} />
                      账号 {calculateAccountAge(player.timeCreated)} 年
                    </span>
                  )}
                  {stats.country && (
                    <span className="flex items-center gap-1">
                      <Globe size={13} />
                      {stats.country}
                    </span>
                  )}
                  {stats.vacBanned && (
                    <Badge variant="danger" className="text-xs">
                      VAC 封禁
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* ═══ 统计卡片网格 ═══ */}
      <ScrollReveal delay={0.05}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <HoverCard glowColor="rgba(59,130,246,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-blue mb-2">
                <Gamepad2 size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={stats.totalGames} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">总游戏数</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(20,184,166,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-emerald mb-2">
                <Clock size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={Math.round(stats.totalPlaytime / 60)} suffix="h" duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">总游玩时长</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(245,158,11,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-amber mb-2">
                <Trophy size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={stats.totalAchievements} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">总成就数</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(168,85,247,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-purple mb-2">
                <Star size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={stats.perfectGames} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">完美游戏</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(16,185,129,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 mb-2">
                <Activity size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={Math.round(stats.averagePlaytimePerGame / 60)} suffix="h" duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">平均时长</p>
            </div>
          </HoverCard>
        </div>
      </ScrollReveal>

      {/* ═══ 中部：详细数据 ═══ */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 最常玩游戏 Top 5 */}
        <ScrollReveal delay={0.1}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gamepad2 size={18} className="text-cyan-400" />
                最常玩游戏
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.mostPlayedGame ? (
                <div className="space-y-3">
                  {/* Top 5 游戏列表 */}
                  {[stats.mostPlayedGame, ...games
                    .filter(g => (g.playtime ?? 0) > 0 && g.appId !== stats.mostPlayedGame?.appId)
                    .sort((a, b) => (b.playtime ?? 0) - (a.playtime ?? 0))
                    .slice(0, 4)
                    .map(g => ({
                      appId: g.appId,
                      name: g.name?.cn || g.name?.en || `游戏 ${g.appId}`,
                      playtime: g.playtime ?? 0,
                    }))
                  ].map((game, i) => {
                    const maxPlaytime = stats.mostPlayedGame?.playtime ?? 1;
                    const pct = Math.round((game.playtime / maxPlaytime) * 100);
                    const medals = ['🥇', '🥈', '🥉'];

                    return (
                      <div key={game.appId} className="flex items-center gap-3">
                        <span className="w-5 text-center text-sm">{medals[i] ?? `${i + 1}`}</span>
                        <img
                          src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`}
                          alt={game.name}
                          className="h-10 w-16 rounded object-cover flex-shrink-0"
                          loading="lazy"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {game.name}
                          </p>
                          <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <span className="flex-shrink-0 text-xs font-medium text-muted-foreground">
                          {formatPlaytime(game.playtime)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Gamepad2 className="mb-3 h-12 w-12 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">暂无游戏数据</p>
                  <p className="text-xs text-muted-foreground">同步游戏库后即可查看</p>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>

        {/* 年度游玩时长图表 */}
        <ScrollReveal delay={0.15}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 size={18} className="text-purple-400" />
                年度游玩时长
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.yearlyPlaytime.length > 0 ? (
                <div className="space-y-4">
                  {/* 简单的柱状图 */}
                  <div className="flex items-end justify-between gap-2 h-40">
                    {stats.yearlyPlaytime.map(({ year, minutes }) => {
                      const heightPct = maxYearlyPlaytime > 0
                        ? (minutes / maxYearlyPlaytime) * 100
                        : 0;
                      const hours = Math.round(minutes / 60);

                      return (
                        <div key={year} className="flex flex-col items-center flex-1">
                          <div className="w-full flex flex-col items-center">
                            <span className="text-xs text-muted-foreground mb-1">{hours}h</span>
                            <div
                              className="w-full max-w-[60px] rounded-t-lg bg-gradient-to-t from-purple-500 to-purple-400 transition-all duration-500"
                              style={{ height: `${Math.max(heightPct, 5)}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground mt-2">{year}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <BarChart3 className="mb-3 h-12 w-12 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">暂无年度数据</p>
                  <p className="text-xs text-muted-foreground">同步游戏时长后自动分析</p>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      </div>

      {/* ═══ 活动热力图 + 类型偏好 ═══ */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 活动热力图 */}
        <ScrollReveal delay={0.2}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity size={18} className="text-emerald-400" />
                最近 30 天活动
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.recentActivity.length > 0 ? (
                <div className="space-y-4">
                  {/* 热力图：使用 CSS grid 固定布局，避免 flex-wrap 重排 */}
                  <div
                    className="grid gap-1"
                    style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(12px, 1fr))' }}
                  >
                    {stats.recentActivity.map(({ date, minutesPlayed }) => {
                      // 根据游玩时长计算颜色强度
                      const intensity = minutesPlayed > 0
                        ? Math.min(Math.ceil(minutesPlayed / 30), 4)
                        : 0;
                      const bgColors = [
                        'bg-muted',
                        'bg-emerald-900/30',
                        'bg-emerald-700/40',
                        'bg-emerald-500/50',
                        'bg-emerald-400/70',
                      ];

                      return (
                        <div
                          key={date}
                          className={cn(
                            'h-3 w-3 rounded-sm',
                            bgColors[intensity],
                          )}
                          title={`${date}: ${minutesPlayed > 0 ? formatPlaytime(minutesPlayed) : '无活动'}`}
                        />
                      );
                    })}
                  </div>

                  {/* 图例 */}
                  <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
                    <span>少</span>
                    <div className="flex gap-1">
                      <div className="h-3 w-3 rounded-sm bg-muted" />
                      <div className="h-3 w-3 rounded-sm bg-emerald-900/30" />
                      <div className="h-3 w-3 rounded-sm bg-emerald-700/40" />
                      <div className="h-3 w-3 rounded-sm bg-emerald-500/50" />
                      <div className="h-3 w-3 rounded-sm bg-emerald-400/70" />
                    </div>
                    <span>多</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Activity className="mb-3 h-12 w-12 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">暂无活动数据</p>
                  <p className="text-xs text-muted-foreground">开始游戏后自动记录</p>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>

        {/* 游戏类型偏好 */}
        <ScrollReveal delay={0.25}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe size={18} className="text-rose-400" />
                游戏类型偏好
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.topGenres.length > 0 ? (
                <div className="space-y-3">
                  {stats.topGenres.slice(0, 5).map(({ genre, count }, i) => {
                    const pct = Math.round((count / stats.totalGames) * 100);
                    const colors = [
                      'from-blue-500 to-cyan-500',
                      'from-purple-500 to-pink-500',
                      'from-amber-500 to-orange-500',
                      'from-emerald-500 to-teal-500',
                      'from-rose-500 to-red-500',
                    ];

                    return (
                      <div key={genre}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span>{genre}</span>
                          <span className="text-muted-foreground">{count} 款 ({pct}%)</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-muted">
                          <div
                            className={cn('h-full rounded-full bg-gradient-to-r transition-all duration-1000', colors[i % colors.length])}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Globe className="mb-3 h-12 w-12 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">暂无类型数据</p>
                  <p className="text-xs text-muted-foreground">同步游戏库后自动分析</p>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      </div>
    </div>
  );
}
