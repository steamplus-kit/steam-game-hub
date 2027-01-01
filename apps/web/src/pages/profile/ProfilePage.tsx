/**
 * 个人中心页面
 *
 * 展示用户个人数据仪表板：
 * - 玩家基础信息（头像、昵称、SteamID、在线状态、等级）
 * - 数据概览（游戏数、总时长、成就、好友、消费）
 * - 成就进度与最近解锁
 * - 快捷操作入口
 */

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  usePlayerStore,
  useGameStore,
  useAchievementStore,
  useFriendsStore,
  usePriceStore,
  useReviewStore,
  useBadgeStore,
} from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/router';
import {
  Gamepad2,
  Clock,
  Trophy,
  Users,
  Star,
  BarChart3,
  Globe,
  Heart,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { PlayerHero, type PlayerHeroStats } from '@/components/profile/PlayerHero';
import { XpProgressCard } from '@/components/profile/XpProgressCard';
import { GameLifeFeatureGrid, type GameLifeStats } from '@/components/profile/GameLifeFeatureGrid';
import { AiPersonaPanel } from '@/components/profile/AiPersonaPanel';
import { SelfAchievementsPanel } from '@/components/profile/SelfAchievementsPanel';
import { QuickLinksPanel, buildSteamProfileLinks } from '@/components/profile/QuickLinksPanel';

/* ── 工具函数 ── */
function formatPlaytime(minutes: number): string {
  if (minutes < 60) return `${minutes}分钟`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}小时${mins}分钟` : `${hours}小时`;
}

/* ── 主组件 ── */
export default function ProfilePage() {
  const navigate = useNavigate();
  const { player } = usePlayerStore();
  const { games } = useGameStore();
  const { friends } = useFriendsStore();
  const { prices } = usePriceStore();
  const { reviews } = useReviewStore();
  const { badges } = useBadgeStore();
  const achievementRecords = useAchievementStore((s) => s.records);
  const achievementSummary = useMemo(() => {
    const withAchievements = achievementRecords.filter((r) => r.total > 0);
    const totalAchievements = withAchievements.reduce((s, r) => s + r.total, 0);
    const totalUnlocked = withAchievements.reduce((s, r) => s + r.unlocked, 0);
    const overallPercentage = totalAchievements > 0 ? (totalUnlocked / totalAchievements) * 100 : 0;
    const fullyCompletedGames = withAchievements.filter((r) => r.percentage >= 100).length;
    const inProgressGames = withAchievements.filter((r) => r.unlocked > 0 && r.percentage < 100).length;

    const allAchieved: { icon?: string; displayName: string; unlocktime: number }[] = [];
    for (const record of achievementRecords) {
      for (const ach of record.achievements) {
        if (ach.achieved && ach.unlocktime > 0) {
          allAchieved.push(ach);
        }
      }
    }
    allAchieved.sort((a, b) => b.unlocktime - a.unlocktime);
    const recentUnlocks = allAchieved.slice(0, 10);

    const topGames = [...withAchievements]
      .sort((a, b) => b.percentage - a.percentage || b.unlocked - a.unlocked)
      .slice(0, 10)
      .map((r) => ({ appId: r.appId, gameName: r.gameName, percentage: r.percentage, unlocked: r.unlocked, total: r.total }));

    return {
      gamesWithAchievements: withAchievements.length,
      totalAchievements,
      totalUnlocked,
      overallPercentage,
      fullyCompletedGames,
      inProgressGames,
      recentUnlocks,
      topGames,
    };
  }, [achievementRecords]);

  /* ── 统计数据计算 ── */
  const stats = useMemo(() => {
    const totalGames = games.length;
    const favoriteGames = games.filter((g) => g.isFavorite).length;
    const totalPlaytimeMinutes = games.reduce((sum, g) => sum + (g.playtime ?? 0), 0);
    const totalPlaytimeHours = Math.round(totalPlaytimeMinutes / 60);
    const gamesWithPlaytime = games.filter((g) => (g.playtime ?? 0) > 0).length;

    // 最常玩的游戏 Top 3
    const topGames = [...games]
      .filter((g) => (g.playtime ?? 0) > 0)
      .sort((a, b) => (b.playtime ?? 0) - (a.playtime ?? 0))
      .slice(0, 3);

    // 价格统计
    const pricesWithDiscount = prices.filter((p) => p.currentDiscount > 0);
    const avgDiscount = pricesWithDiscount.length > 0
      ? Math.round(pricesWithDiscount.reduce((s, p) => s + p.currentDiscount, 0) / pricesWithDiscount.length)
      : 0;

    // 评测统计
    const positiveReviews = reviews.filter((r) => r.positiveRate >= 70).length;

    // 好友在线
    const onlineFriends = friends.filter((f) => (f.personaState ?? 0) >= 1 && (f.personaState ?? 0) <= 6).length;

    // 游戏类型分布
    const genreMap = new Map<string, number>();
    for (const game of games) {
      if (game.genres) {
        for (const genre of game.genres) {
          genreMap.set(genre, (genreMap.get(genre) ?? 0) + 1);
        }
      }
    }
    const topGenres = [...genreMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    // 账号年龄
    const accountAge = player?.timeCreated
      ? Math.floor((Date.now() / 1000 - player.timeCreated) / (365.25 * 24 * 3600))
      : null;

    return {
      totalGames,
      favoriteGames,
      totalPlaytimeMinutes,
      totalPlaytimeHours,
      gamesWithPlaytime,
      topGames,
      avgDiscount,
      positiveReviews,
      onlineFriends,
      topGenres,
      accountAge,
    };
  }, [games, prices, reviews, friends, player]);

  /* ── 新组件数据计算 ── */
  const heroStats: PlayerHeroStats = useMemo(() => ({
    gameCount: stats.totalGames,
    badgeCount: achievementSummary.totalAchievements,
    friendCount: stats.onlineFriends > 0 ? `${stats.onlineFriends}/${friends.length}` : friends.length,
    totalHours: stats.totalPlaytimeHours,
  }), [stats, player, achievementSummary, friends]);

  const gameLifeStats: GameLifeStats = useMemo(() => ({
    playedGames: stats.gamesWithPlaytime,
    completeRate: achievementSummary.overallPercentage,
    avgHours: stats.gamesWithPlaytime > 0 ? Math.round(stats.totalPlaytimeHours / stats.gamesWithPlaytime) : 0,
    totalHours: stats.totalPlaytimeHours,
    achievementCount: achievementSummary.totalUnlocked,
    unplayedGames: stats.totalGames - stats.gamesWithPlaytime,
  }), [stats, achievementSummary]);

  /* 累计 XP 来自徽章总和;若 0 则 XpProgressCard 用 fallbackLevel 估算 */
  const totalXp = useMemo(
    () => badges.reduce((s, b) => s + (b.xp || 0), 0),
    [badges],
  );

  const steamProfileLinks = useMemo(
    () => buildSteamProfileLinks(player?.steamid, player?.profileUrl),
    [player?.steamid, player?.profileUrl],
  );

  return (
    <div className="space-y-6">
      {/* ═══ PlayerHero 档案卡片 ═══ */}
      <PlayerHero
        personaName={player?.name || player?.steamid || '未配置用户'}
        avatarUrl={player?.avatarFull || player?.avatar || ''}
        steamId={player?.steamid}
        level={player?.level ?? 1}
        profileUrl={player?.profileUrl}
        stats={heroStats}
        onRefresh={() => navigate(ROUTES.SYNC)}
      />

      {/* ═══ XP 进度卡片 ═══ */}
      {player?.level != null && (
        <XpProgressCard totalXp={totalXp} fallbackLevel={player.level} />
      )}

      {/* ═══ 数据概览 KPI 卡片 ═══ */}
      <ScrollReveal delay={0.05}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <HoverCard glowColor="rgba(59,130,246,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-blue mb-2">
                <Gamepad2 size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={stats.totalGames} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">游戏总数</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(20,184,166,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-emerald mb-2">
                <Clock size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={stats.totalPlaytimeHours} suffix="h" duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">总游戏时长</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(245,158,11,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-amber mb-2">
                <Trophy size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={achievementSummary.totalUnlocked} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">已解锁成就</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(239,68,68,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-rose mb-2">
                <Users size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={friends.length} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">好友数量</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(16,185,129,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 mb-2">
                <Star size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={stats.positiveReviews} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">好评游戏</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(168,85,247,0.15)">
            <div className="p-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-purple mb-2">
                <Heart size={16} className="text-white" />
              </div>
              <p className="text-xl font-bold">
                <AnimatedCounter to={stats.favoriteGames} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">收藏游戏</p>
            </div>
          </HoverCard>
        </div>
      </ScrollReveal>

      {/* ═══ 战绩 / 游戏人生 双大卡 ═══ */}
      <GameLifeFeatureGrid stats={gameLifeStats} />

      {/* ═══ AI 玩家画像 + 自定义成就 ═══ */}
      <div className="grid gap-6 lg:grid-cols-2">
        <AiPersonaPanel
          games={games}
          personaName={player?.name}
          level={player?.level}
        />
        <SelfAchievementsPanel games={games} />
      </div>

      {/* ═══ 中部：详细数据 ═══ */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 成就进度 */}
        <ScrollReveal delay={0.1}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy size={18} className="text-amber-400" />
                成就总览
              </CardTitle>
            </CardHeader>
            <CardContent>
              {achievementSummary.totalAchievements > 0 ? (
                <div className="space-y-4">
                  {/* 总进度条 */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">全局完成率</span>
                      <span className="font-medium">{achievementSummary.overallPercentage.toFixed(1)}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-1000"
                        style={{ width: `${Math.min(achievementSummary.overallPercentage, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* 统计网格 */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg bg-muted/50 p-3 text-center">
                      <p className="text-lg font-bold">{achievementSummary.fullyCompletedGames}</p>
                      <p className="text-xs text-muted-foreground">全成就游戏</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-3 text-center">
                      <p className="text-lg font-bold">{achievementSummary.inProgressGames}</p>
                      <p className="text-xs text-muted-foreground">进行中</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-3 text-center">
                      <p className="text-lg font-bold">{achievementSummary.totalUnlocked}/{achievementSummary.totalAchievements}</p>
                      <p className="text-xs text-muted-foreground">已解锁/总数</p>
                    </div>
                  </div>

                  {/* 最近解锁 */}
                  {achievementSummary.recentUnlocks.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-muted-foreground">最近解锁</p>
                      <div className="space-y-1.5">
                        {achievementSummary.recentUnlocks.slice(0, 4).map((ach, i) => (
                          <div key={i} className="flex items-center gap-2 rounded-lg bg-muted/30 px-3 py-1.5">
                            {ach.icon && (
                              <img src={ach.icon} alt="" className="h-5 w-5 rounded" loading="lazy" />
                            )}
                            <span className="min-w-0 flex-1 truncate text-xs">{ach.displayName}</span>
                            <span className="flex-shrink-0 text-[10px] text-muted-foreground">
                              {new Date(ach.unlocktime * 1000).toLocaleDateString('zh-CN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Trophy className="mb-3 h-12 w-12 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">暂无成就数据</p>
                  <button
                    onClick={() => navigate(ROUTES.ACHIEVEMENTS)}
                    className="mt-2 text-xs text-primary hover:underline"
                  >
                    前往成就中心同步 →
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>

        {/* 最常玩的游戏 */}
        <ScrollReveal delay={0.15}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles size={18} className="text-cyan-400" />
                最常玩的游戏
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.topGames.length > 0 ? (
                <div className="space-y-3">
                  {stats.topGames.map((game, i) => {
                    const maxPlaytime = stats.topGames[0]?.playtime ?? 1;
                    const pct = Math.round(((game.playtime ?? 0) / maxPlaytime) * 100);
                    const medals = ['🥇', '🥈', '🥉'];

                    return (
                      <div key={game.appId} className="flex items-center gap-3">
                        <span className="w-5 text-center text-sm">{medals[i] ?? `${i + 1}`}</span>
                        <img
                          src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`}
                          alt={game.name?.cn || game.name?.en || ''}
                          className="h-10 w-16 rounded object-cover flex-shrink-0"
                          loading="lazy"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {game.name?.cn || game.name?.en || `App ${game.appId}`}
                          </p>
                          <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <span className="flex-shrink-0 text-xs font-medium text-muted-foreground">
                          {formatPlaytime(game.playtime ?? 0)}
                        </span>
                      </div>
                    );
                  })}

                  <button
                    onClick={() => navigate(ROUTES.PLAYTIME)}
                    className="flex w-full items-center justify-center gap-1 pt-2 text-xs text-primary hover:underline"
                  >
                    查看完整时长统计 <ChevronRight size={12} />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Clock className="mb-3 h-12 w-12 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">暂无游戏时长数据</p>
                  <p className="text-xs text-muted-foreground">同步游戏库后即可查看</p>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      </div>

      {/* ═══ 游戏类型偏好 + 好友概览 ═══ */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 游戏类型偏好 */}
        <ScrollReveal delay={0.2}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 size={18} className="text-purple-400" />
                游戏类型偏好
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.topGenres.length > 0 ? (
                <div className="space-y-3">
                  {stats.topGenres.map(([genre, count]) => {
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
                            className={cn('h-full rounded-full bg-gradient-to-r transition-all duration-1000', colors[stats.topGenres.indexOf(stats.topGenres.find((g) => g[0] === genre)!) % colors.length])}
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

        {/* 好友与社交 */}
        <ScrollReveal delay={0.25}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users size={18} className="text-rose-400" />
                好友与社交
              </CardTitle>
            </CardHeader>
            <CardContent>
              {friends.length > 0 ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-muted/50 p-3 text-center">
                      <p className="text-2xl font-bold">{friends.length}</p>
                      <p className="text-xs text-muted-foreground">好友总数</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-3 text-center">
                      <p className="text-2xl font-bold text-success">{stats.onlineFriends}</p>
                      <p className="text-xs text-muted-foreground">当前在线</p>
                    </div>
                  </div>

                  {/* 最近好友 */}
                  <div>
                    <p className="mb-2 text-xs font-medium text-muted-foreground">最近活跃好友</p>
                    <div className="space-y-1.5">
                      {friends
                        .filter((f) => f.lastLogoff)
                        .sort((a, b) => (b.lastLogoff ?? 0) - (a.lastLogoff ?? 0))
                        .slice(0, 5)
                        .map((friend) => (
                          <div key={friend.steamid} className="flex items-center gap-2.5 rounded-lg bg-muted/30 px-3 py-2">
                            {friend.avatar ? (
                              <img src={friend.avatar} alt="" className="h-7 w-7 rounded" loading="lazy" />
                            ) : (
                              <div className="flex h-7 w-7 items-center justify-center rounded bg-muted text-xs">
                                {friend.name?.charAt(0) || '?'}
                              </div>
                            )}
                            <span className="min-w-0 flex-1 truncate text-sm">{friend.name || `玩家 ${friend.steamid.slice(-6)}`}</span>
                            <span className={cn('text-xs', (friend.personaState ?? 0) >= 1 ? 'text-success' : 'text-muted-foreground')}>
                              {(friend.personaState ?? 0) >= 1 ? '在线' : '离线'}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>

                  <button
                    onClick={() => navigate(ROUTES.SOCIAL)}
                    className="flex w-full items-center justify-center gap-1 text-xs text-primary hover:underline"
                  >
                    查看全部好友 <ChevronRight size={12} />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Users className="mb-3 h-12 w-12 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">暂无好友数据</p>
                  <button
                    onClick={() => navigate(ROUTES.SYNC)}
                    className="mt-2 text-xs text-primary hover:underline"
                  >
                    前往数据同步 →
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      </div>

      {/* ═══ Steam 快捷链接 ═══ */}
      <QuickLinksPanel links={steamProfileLinks} />
    </div>
  );
}
