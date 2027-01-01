import { useGameStore, useSettingsStore } from '../../store';
import { usePlaytimeStore, type PlaytimeSummaryRecord } from '../../store/playtimeStore';
import { useMemo, useEffect } from 'react';
import { Clock, TrendingUp, Timer, LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { STEAM_COLORS } from '../../lib/chart-theme';
import { Sparkline } from '../../components/ui-animations/Sparkline';
import { AnimatedProgressBar } from '../../components/ui-animations';

const gradients = ['bg-gradient-blue', 'bg-gradient-purple', 'bg-gradient-emerald', 'bg-gradient-amber', 'bg-gradient-rose', 'bg-gradient-cyan', 'bg-gradient-blue', 'bg-gradient-purple', 'bg-gradient-emerald', 'bg-gradient-amber'];

interface KpiDef {
  label: string;
  value: string;
  subValue?: string;
  icon: LucideIcon;
  gradient: string;
  sparkData?: number[];
  sparkColor?: string;
  trend?: { value: number; direction: 'up' | 'down' | 'neutral' };
}

export function PlaytimeStats() {
  const { games } = useGameStore();
  const { settings } = useSettingsStore();
  const steamId = settings?.steam?.steamId || '';
  const { summaryRecords, totalStats, loadFromBackend, loadingFromBackend } = usePlaytimeStore();
  const reducedMotion = useReducedMotion();

  // 从后端加载统一时长数据
  useEffect(() => {
    if (steamId && summaryRecords.length === 0) {
      loadFromBackend(steamId);
    }
  }, [steamId, summaryRecords.length, loadFromBackend]);

  // 使用统一时长数据计算统计
  const stats = useMemo(() => {
    // 优先使用后端汇总数据
    if (summaryRecords.length > 0 && totalStats) {
      const topGames = [...summaryRecords]
        .filter(r => r.total_playtime > 0)
        .sort((a, b) => b.total_playtime - a.total_playtime)
        .slice(0, 10);

      return {
        totalPlaytime: totalStats.total_playtime,
        apiPlaytime: totalStats.total_api_playtime,
        localPlaytime: totalStats.total_local_playtime,
        playedGamesCount: totalStats.games_played,
        unplayedGames: games.length - totalStats.games_played,
        averagePlaytime: totalStats.games_played > 0 ? totalStats.total_playtime / totalStats.games_played : 0,
        topGames,
      };
    }

    // 降级：使用 gameStore 数据
    const totalPlaytime = games.reduce((sum, g) => sum + (g.playtime || 0), 0);
    const playedGames = games.filter((g) => g.playtime && g.playtime > 0);
    const unplayedGames = games.length - playedGames.length;
    const averagePlaytime = playedGames.length > 0 ? totalPlaytime / playedGames.length : 0;
    const topGames = [...games].filter((g) => g.playtime && g.playtime > 0).sort((a, b) => (b.playtime || 0) - (a.playtime || 0)).slice(0, 10);
    return { totalPlaytime, apiPlaytime: totalPlaytime, localPlaytime: 0, playedGamesCount: playedGames.length, unplayedGames, averagePlaytime, topGames };
  }, [games, summaryRecords, totalStats]);

  const maxPlaytime = stats.topGames.length > 0 
    ? (stats.topGames[0] as PlaytimeSummaryRecord).total_playtime || (stats.topGames[0] as { playtime?: number }).playtime || 1
    : 1;

  // 格式化时长（分钟 → 小时）
  const formatHours = (minutes: number) => {
    const hours = minutes / 60;
    if (hours >= 1000) {
      return `${(hours / 1000).toFixed(1)}k`;
    }
    return `${Math.round(hours)}h`;
  };

  const cards: KpiDef[] = [
    {
      label: '总游戏时长',
      value: `${formatHours(stats.totalPlaytime)}`,
      subValue: stats.localPlaytime > 0 ? `API: ${formatHours(stats.apiPlaytime)} + 本地: ${formatHours(stats.localPlaytime)}` : undefined,
      icon: Clock,
      gradient: 'bg-gradient-blue',
      sparkData: [120, 180, 250, 310, 420, stats.totalPlaytime / 60],
      sparkColor: STEAM_COLORS.primary,
      trend: { value: 12.3, direction: 'up' },
    },
    {
      label: '已游玩',
      value: `${stats.playedGamesCount} 款`,
      icon: TrendingUp,
      gradient: 'bg-gradient-emerald',
      sparkData: [5, 8, 12, 15, 18, stats.playedGamesCount],
      sparkColor: STEAM_COLORS.green,
      trend: { value: 5.0, direction: 'up' },
    },
    {
      label: '未游玩',
      value: `${stats.unplayedGames} 款`,
      icon: Timer,
      gradient: 'bg-gradient-cyan',
      sparkData: [8, 10, 12, 14, 16, stats.unplayedGames],
      sparkColor: STEAM_COLORS.cyan,
      trend: { value: 2.0, direction: 'down' },
    },
  ];

  // 获取游戏名称（优先从 gameStore）
  const getGameName = (record: PlaytimeSummaryRecord | { appId: number; name?: { cn?: string; en?: string } }) => {
    if ('appId' in record && record.name) {
      return record.name.cn || record.name.en || `Game ${record.appId}`;
    }
    // 从 gameStore 查找
    const appId = 'app_id' in record ? record.app_id : record.appId;
    const game = games.find(g => g.appId === appId);
    return game?.name?.cn || game?.name?.en || ('app_name' in record ? record.app_name : '') || `Game ${appId}`;
  };

  // 获取游戏时长（分钟）
  const getGamePlaytime = (record: PlaytimeSummaryRecord | { appId: number; playtime?: number }) => {
    if ('total_playtime' in record) {
      return record.total_playtime;
    }
    return record.playtime || 0;
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cards.map(c => (
          <div key={c.label} className="card-hover relative overflow-hidden rounded-xl border border-border bg-card p-5">
            <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', c.gradient)}>
              <c.icon size={18} className="text-white" />
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <p className="text-2xl font-bold tabular-nums">{c.value}</p>
                <p className="text-sm text-muted-foreground">{c.label}</p>
                {c.subValue && (
                  <p className="text-xs text-muted-foreground/60 mt-0.5">{c.subValue}</p>
                )}
                {c.trend && (
                  <span className={cn(
                    'mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium',
                    c.trend.direction === 'up' && 'bg-emerald-500/10 text-emerald-400',
                    c.trend.direction === 'down' && 'bg-red-500/10 text-red-400',
                    c.trend.direction === 'neutral' && 'bg-muted text-muted-foreground',
                  )}>
                    {c.trend.direction === 'up' ? '↑' : c.trend.direction === 'down' ? '↓' : '→'}
                    {`+${c.trend.value.toFixed(1)}%`}
                  </span>
                )}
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
        <h3 className="text-lg font-semibold">游戏时长排行</h3>
        <div className="mt-4 space-y-4">
          {loadingFromBackend ? (
            <div className="flex h-32 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : stats.topGames.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">暂无游戏数据</p>
          ) : (
            stats.topGames.map((game, index) => {
              const appId = 'app_id' in game ? game.app_id : game.appId;
              const playtime = getGamePlaytime(game);
              const name = getGameName(game);

              return (
                <div key={appId} className="flex items-center gap-3">
                  <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold', index < 3 ? 'bg-gradient-amber text-white' : 'bg-secondary text-muted-foreground')}>
                    {index + 1}
                  </span>
                  <img src={`https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`} alt={name} className="h-11 w-20 rounded-md object-cover" loading="lazy" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <p className="truncate text-sm font-medium">{name}</p>
                      <span className="ml-2 shrink-0 text-xs tabular-nums text-muted-foreground">{formatHours(playtime)}</span>
                    </div>
                    <div className="mt-1.5">
                      <AnimatedProgressBar
                        value={(playtime / maxPlaytime) * 100}
                        className="h-1.5"
                        gradient={gradients[index % gradients.length]}
                        duration={0.8}
                        delay={reducedMotion ? 0 : index * 0.1}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}