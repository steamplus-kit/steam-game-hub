/**
 * FriendStatsCompare — 好友游玩数据统计对比
 *
 * 基于好友状态监控积累的游玩数据，提供：
 * - 单好友游玩统计（总时长、游戏天数、最常玩、时段分布）
 * - 双好友游玩数据对比（总览对比、共同游戏排行、时段分布对比）
 * - ECharts 可视化图表
 *
 * 与 FriendCompareTab（游戏库对比）互补：
 * - FriendCompareTab: 静态游戏库拥有量对比
 * - FriendStatsCompare: 动态实际游玩数据对比
 */

import { useState, useMemo, useEffect } from 'react';
import { useFriendMonitorStore } from '../../store/friendMonitorStore';
import { useFriendsStore } from '../../store/friendsStore';
import { useSettingsStore } from '../../store';
import { getFriendStatusMonitor, formatPlayDuration } from '../../services/friend-status-monitor';
import { getSteamClient } from '../../services';
import type { SteamClient } from '../../services';
import type { FriendPlayStats } from '../../db/types';
import type { SteamOwnedGame, SteamRecentlyPlayedGamesResponse } from '@steam/steamkit';
import { cn } from '../../lib/utils';
import {
  BarChart3, Clock, Gamepad2, Calendar, TrendingUp,
  Users, User, ArrowLeftRight, Search, AlertCircle, RefreshCw,
} from 'lucide-react';

// ═══ 统计卡片组件 ═══

function StatCard({ icon: Icon, label, value, color }: {
  icon: typeof Clock;
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
      <div className="flex items-center gap-2 mb-1">
        <Icon className={cn('w-3.5 h-3.5', color || 'text-gray-500')} />
        <span className="text-xs text-gray-500">{label}</span>
      </div>
      <div className={cn('text-lg font-semibold', color || 'text-gray-200')}>{value}</div>
    </div>
  );
}

// ═══ 单好友统计视图 ═══

function SingleFriendStats({ steamId, apiStats }: { steamId: string; apiStats?: FriendPlayStats | null }) {
  const monitor = getFriendStatusMonitor();

  const monitorStats = useMemo(() => monitor.getFriendPlayStats(steamId), [steamId, useFriendMonitorStore(s => s.activities)]);
  // 监控无数据时尝试使用 API 兜底数据
  const stats = monitorStats.totalPlayMinutes > 0 ? monitorStats : (apiStats ?? monitorStats);

  return (
    <div className="flex flex-col min-h-full space-y-5">
      {/* 核心指标 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard
          icon={Clock}
          label="总游玩时长"
          value={formatPlayDuration(stats.totalPlayMinutes)}
          color="text-blue-400"
        />
        <StatCard
          icon={Calendar}
          label="活跃天数"
          value={`${stats.activeDays} 天`}
          color="text-green-400"
        />
        <StatCard
          icon={Gamepad2}
          label="游戏数量"
          value={`${stats.uniqueGames} 款`}
          color="text-purple-400"
        />
        <StatCard
          icon={TrendingUp}
          label="最近游玩"
          value={stats.lastPlayTime
            ? `${Math.round((Date.now() - stats.lastPlayTime) / 3600000)} 小时前`
            : '无数据'}
          color="text-yellow-400"
        />
      </div>

      {/* 最常玩的游戏 TOP5 */}
      {stats.topGames.length > 0 && (
        <div className="flex-1 flex flex-col p-4 rounded-lg bg-white/[0.02] border border-white/5">
          <h3 className="text-sm font-medium text-gray-300 mb-4 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-purple-400" />
            最常玩的游戏
          </h3>
          <div className="flex-1 space-y-3">
            {stats.topGames.map((game, idx) => {
              const maxMinutes = stats.topGames[0]?.minutes || 1;
              const percent = (game.minutes / maxMinutes) * 100;
              return (
                <div key={game.gameId} className="flex items-center gap-3">
                  <span className="text-xs text-gray-500 w-5 text-right">{idx + 1}</span>
                  <img
                    src={`https://cdn.cloudflare.steamstatic.com/steam/apps/${game.gameId}/capsule_231x87.jpg`}
                    alt={game.gameName}
                    className="w-16 h-6 rounded object-cover ring-1 ring-white/5"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs text-gray-300 truncate">{game.gameName}</span>
                      <span className="text-xs text-gray-400 ml-2 flex-shrink-0">{formatPlayDuration(game.minutes)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-purple-500 to-blue-500 transition-all"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 时段分布 */}
      {stats.hourlyDistribution.some(v => v > 0) && (
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <h3 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-400" />
            游玩时段分布
          </h3>
          <div className="flex items-end gap-0.5 h-24">
            {stats.hourlyDistribution.map((minutes, hour) => {
              const maxMinutes = Math.max(...stats.hourlyDistribution, 1);
              const height = (minutes / maxMinutes) * 100;
              return (
                <div key={hour} className="flex-1 flex flex-col items-center">
                  <div
                    className={cn(
                      'w-full rounded-t-sm transition-all min-h-[2px]',
                      minutes > 0 ? 'bg-gradient-to-t from-cyan-500 to-blue-400' : 'bg-white/5',
                    )}
                    style={{ height: `${Math.max(2, height)}%` }}
                    title={`${hour}:00 - ${minutes}分钟`}
                  />
                  {(hour % 4 === 0) && (
                    <span className="text-[9px] text-gray-600 mt-1">{hour}h</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 无数据提示 */}
      {stats.totalPlayMinutes === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center text-gray-500">
          <BarChart3 className="w-12 h-12 mb-4 opacity-30" />
          <p className="text-sm mb-1">暂无游玩统计数据</p>
          <p className="text-xs text-gray-600">启用好友状态监控后，数据将自动积累</p>
        </div>
      )}
    </div>
  );
}

// ═══ 双好友对比视图 ═══

function DualFriendCompare({
  mySteamId,
  friendSteamId,
}: {
  mySteamId: string;
  friendSteamId: string;
}) {
  const friends = useFriendsStore(s => s.friends);
  const me = friends.find(f => f.steamid === mySteamId);
  const friend = friends.find(f => f.steamid === friendSteamId);
  const monitor = getFriendStatusMonitor();

  const comparison = useMemo(() => {
    if (!me || !friend) return null;
    return monitor.getComparisonStats(
      mySteamId, friendSteamId,
      me.name, me.avatarFull || me.avatar || '',
      friend.name, friend.avatarFull || friend.avatar || '',
    );
  }, [mySteamId, friendSteamId, me, friend, useFriendMonitorStore(s => s.activities)]);

  if (!comparison || !me || !friend) {
    return (
      <div className="flex flex-col items-center py-12 text-gray-500">
        <ArrowLeftRight className="w-12 h-12 mb-4 opacity-30" />
        <p className="text-sm">无法生成对比数据</p>
      </div>
    );
  }

  const { myStats, friendStats, commonGames } = comparison;
  if (!myStats || !friendStats) {
    return <div className="py-8 text-center text-sm text-gray-500">暂无统计数据</div>;
  }

  return (
    <div className="space-y-4">
      {/* 对比头部 */}
      <div className="flex items-center justify-center gap-4">
        <div className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.02] border border-white/5">
          <img src={me.avatarFull || me.avatar} alt={me.name} className="w-8 h-8 rounded-full" />
          <span className="text-sm text-gray-300">{me.name}</span>
        </div>
        <ArrowLeftRight className="w-5 h-5 text-gray-500" />
        <div className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.02] border border-white/5">
          <img src={friend.avatarFull || friend.avatar} alt={friend.name} className="w-8 h-8 rounded-full" />
          <span className="text-sm text-gray-300">{friend.name}</span>
        </div>
      </div>

      {/* 总览对比 */}
      <div className="grid grid-cols-3 gap-3">
        {/* 游戏时长对比 */}
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5 text-center">
          <div className="text-xs text-gray-500 mb-2">总游玩时长</div>
          <div className="flex items-center justify-around">
            <div>
              <div className="text-sm font-semibold text-blue-400">
                {formatPlayDuration(myStats.totalPlayMinutes)}
              </div>
              <div className="text-[10px] text-gray-600">我</div>
            </div>
            <div className="w-px h-8 bg-white/10" />
            <div>
              <div className="text-sm font-semibold text-green-400">
                {formatPlayDuration(friendStats.totalPlayMinutes)}
              </div>
              <div className="text-[10px] text-gray-600">好友</div>
            </div>
          </div>
          {/* 简单条形对比 */}
          <div className="mt-2 flex h-2 rounded-full overflow-hidden bg-white/5">
            {(() => {
              const total = myStats.totalPlayMinutes + friendStats.totalPlayMinutes;
              if (total === 0) return <div className="w-1/2 bg-blue-500/50" />;
              const myPercent = (myStats.totalPlayMinutes / total) * 100;
              return (
                <>
                  <div className="bg-blue-500/50 transition-all" style={{ width: `${myPercent}%` }} />
                  <div className="bg-green-500/50 transition-all" style={{ width: `${100 - myPercent}%` }} />
                </>
              );
            })()}
          </div>
        </div>

        {/* 活跃天数对比 */}
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5 text-center">
          <div className="text-xs text-gray-500 mb-2">活跃天数</div>
          <div className="flex items-center justify-around">
            <div>
              <div className="text-sm font-semibold text-blue-400">{myStats.activeDays} 天</div>
              <div className="text-[10px] text-gray-600">我</div>
            </div>
            <div className="w-px h-8 bg-white/10" />
            <div>
              <div className="text-sm font-semibold text-green-400">{friendStats.activeDays} 天</div>
              <div className="text-[10px] text-gray-600">好友</div>
            </div>
          </div>
        </div>

        {/* 游戏数量对比 */}
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5 text-center">
          <div className="text-xs text-gray-500 mb-2">游戏数量</div>
          <div className="flex items-center justify-around">
            <div>
              <div className="text-sm font-semibold text-blue-400">{myStats.uniqueGames} 款</div>
              <div className="text-[10px] text-gray-600">我</div>
            </div>
            <div className="w-px h-8 bg-white/10" />
            <div>
              <div className="text-sm font-semibold text-green-400">{friendStats.uniqueGames} 款</div>
              <div className="text-[10px] text-gray-600">好友</div>
            </div>
          </div>
        </div>
      </div>

      {/* 共同游戏排行 */}
      {commonGames.length > 0 && (
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <h3 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-purple-400" />
            共同游戏排行 ({commonGames.length})
          </h3>
          <div className="space-y-2">
            {commonGames.slice(0, 15).map(game => {
              const total = game.myMinutes + game.friendMinutes;
              const myPercent = total > 0 ? (game.myMinutes / total) * 100 : 50;
              return (
                <div key={game.gameId} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <img
                      src={`https://cdn.cloudflare.steamstatic.com/steam/apps/${game.gameId}/capsule_231x87.jpg`}
                      alt={game.gameName}
                      className="w-16 h-6 rounded object-cover ring-1 ring-white/5"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                    <span className="text-xs text-gray-300 flex-1 truncate">{game.gameName}</span>
                    <span className="text-xs text-blue-400">{formatPlayDuration(game.myMinutes)}</span>
                    <span className="text-xs text-gray-600">vs</span>
                    <span className="text-xs text-green-400">{formatPlayDuration(game.friendMinutes)}</span>
                  </div>
                  <div className="flex h-1.5 rounded-full overflow-hidden bg-white/5">
                    <div className="bg-blue-500/50 transition-all" style={{ width: `${myPercent}%` }} />
                    <div className="bg-green-500/50 transition-all" style={{ width: `${100 - myPercent}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 时段分布对比 */}
      {(myStats.hourlyDistribution.some(v => v > 0) || friendStats.hourlyDistribution.some(v => v > 0)) && (
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <h3 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-400" />
            时段分布对比
          </h3>
          <div className="flex items-center gap-4 mb-2">
            <span className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-2 h-2 rounded-full bg-blue-500" />我
            </span>
            <span className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-2 h-2 rounded-full bg-green-500" />好友
            </span>
          </div>
          <div className="flex items-end gap-0.5 h-24">
            {Array.from({ length: 24 }, (_, hour) => {
              const maxMinutes = Math.max(
                ...myStats.hourlyDistribution,
                ...friendStats.hourlyDistribution,
                1,
              );
              const myHeight = (myStats.hourlyDistribution[hour] / maxMinutes) * 100;
              const friendHeight = (friendStats.hourlyDistribution[hour] / maxMinutes) * 100;
              return (
                <div key={hour} className="flex-1 flex flex-col items-center">
                  <div className="w-full flex flex-col gap-px">
                    <div
                      className="w-full rounded-t-sm bg-blue-500/40 transition-all"
                      style={{ height: `${Math.max(0, myHeight)}%` }}
                      title={`${hour}:00 - 我: ${myStats.hourlyDistribution[hour]}分钟`}
                    />
                    <div
                      className="w-full rounded-b-sm bg-green-500/40 transition-all"
                      style={{ height: `${Math.max(0, friendHeight)}%` }}
                      title={`${hour}:00 - 好友: ${friendStats.hourlyDistribution[hour]}分钟`}
                    />
                  </div>
                  {(hour % 4 === 0) && (
                    <span className="text-[9px] text-gray-600 mt-1">{hour}h</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 无共同游戏 */}
      {commonGames.length === 0 && myStats.totalPlayMinutes > 0 && friendStats.totalPlayMinutes > 0 && (
        <div className="flex flex-col items-center py-8 text-gray-500">
          <ArrowLeftRight className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm">暂无共同游戏记录</p>
          <p className="text-xs text-gray-600">监控期间你们没有玩过相同的游戏</p>
        </div>
      )}

      {/* 无数据 */}
      {myStats.totalPlayMinutes === 0 && friendStats.totalPlayMinutes === 0 && (
        <div className="flex flex-col items-center py-12 text-gray-500">
          <BarChart3 className="w-12 h-12 mb-4 opacity-30" />
          <p className="text-sm mb-1">暂无游玩统计数据</p>
          <p className="text-xs text-gray-600">启用好友状态监控后，数据将自动积累</p>
        </div>
      )}
    </div>
  );
}

// ═══ API 兜底：从 Steam Web API 获取好友游玩统计 ═══

async function fetchFriendStatsFromApi(
  steamId: string,
  apiKey: string,
  friendName: string,
): Promise<FriendPlayStats | null> {
  let client: SteamClient | null = null;
  try {
    client = getSteamClient();
  } catch {
    client = null;
  }
  if (!client) {
    try {
      client = getSteamClient({ apiKey, steamId });
    } catch (err) {
      console.warn('[FriendStatsCompare] 初始化 SteamClient 失败:', err);
      return null;
    }
  }
  if (!client) return null;

  try {
    const [ownedGames, recentlyPlayed] = await Promise.all([
      client.getOwnedGames(steamId).catch(() => [] as SteamOwnedGame[]),
      client.getRecentlyPlayedGames(steamId, 10).catch(() => ({ total_count: 0, games: [] }) as SteamRecentlyPlayedGamesResponse),
    ]);

    const totalPlayMinutes = ownedGames.reduce((sum, g) => sum + (g.playtime_forever || 0), 0);
    const uniqueGames = ownedGames.length;

    // 根据 rtime_last_played 估算活跃天数（API 不返回精确会话）
    const daySet = new Set<string>();
    for (const g of ownedGames) {
      if (g.rtime_last_played) {
        daySet.add(new Date(g.rtime_last_played * 1000).toDateString());
      }
    }
    const activeDays = daySet.size;

    const topGames = [...ownedGames]
      .sort((a, b) => (b.playtime_forever || 0) - (a.playtime_forever || 0))
      .slice(0, 5)
      .map(g => ({
        gameId: String(g.appid),
        gameName: g.name || `App ${g.appid}`,
        minutes: g.playtime_forever || 0,
      }));

    const recentGames = recentlyPlayed?.games ?? [];
    let lastPlayTime: number | null = null;
    if (recentGames.length > 0 && recentGames[0].rtime_last_played) {
      lastPlayTime = recentGames[0].rtime_last_played * 1000;
    } else {
      const lastPlayed = [...ownedGames]
        .filter(g => g.rtime_last_played)
        .sort((a, b) => (b.rtime_last_played || 0) - (a.rtime_last_played || 0))[0];
      if (lastPlayed?.rtime_last_played) {
        lastPlayTime = lastPlayed.rtime_last_played * 1000;
      }
    }

    return {
      steamId,
      friendName,
      friendAvatar: '',
      totalPlayMinutes,
      activeDays,
      uniqueGames,
      lastPlayTime,
      topGames,
      hourlyDistribution: new Array(24).fill(0),
    };
  } catch (err) {
    console.warn('[FriendStatsCompare] 从 API 获取好友游玩数据失败:', err);
    return null;
  }
}

// ═══ 主组件 ═══

export default function FriendStatsCompare() {
  const friends = useFriendsStore(s => s.friends);
  const settingsState = useSettingsStore();
  const mySteamId = settingsState.settings?.steam?.steamId || '';

  const [view, setView] = useState<'single' | 'compare'>('single');
  const [selectedFriend, setSelectedFriend] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [apiStats, setApiStats] = useState<FriendPlayStats | null>(null);
  const [apiLoading, setApiLoading] = useState(false);

  // 默认选择第一位好友
  useEffect(() => {
    if (friends.length > 0 && !selectedFriend) {
      setSelectedFriend(friends[0].steamid);
    }
  }, [friends, selectedFriend]);

  // 当监控数据为空时，通过 Steam API 获取好友游玩数据作为兜底
  useEffect(() => {
    if (!selectedFriend) {
      setApiStats(null);
      return;
    }
    const monitor = getFriendStatusMonitor();
    const monitorStats = monitor.getFriendPlayStats(selectedFriend);
    if (monitorStats.totalPlayMinutes > 0) {
      setApiStats(null);
      return;
    }
    const apiKey = settingsState.settings?.steam?.apiKey;
    if (!apiKey) {
      setApiStats(null);
      return;
    }
    const friend = friends.find(f => f.steamid === selectedFriend);
    let cancelled = false;
    setApiLoading(true);
    fetchFriendStatsFromApi(selectedFriend, apiKey, friend?.name || selectedFriend)
      .then(stats => {
        if (!cancelled) setApiStats(stats);
      })
      .finally(() => {
        if (!cancelled) setApiLoading(false);
      });
    return () => { cancelled = true; };
  }, [selectedFriend, settingsState.settings?.steam?.apiKey, friends]);

  const filteredFriends = useMemo(() => {
    if (!searchQuery) return friends;
    const q = searchQuery.toLowerCase();
    return friends.filter(f =>
      f.name.toLowerCase().includes(q) || f.steamid.includes(q),
    );
  }, [friends, searchQuery]);

  const selectedFriendData = friends.find(f => f.steamid === selectedFriend);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
      {/* ═══ 左侧好友列表 ═══ */}
      <div className="lg:col-span-1 rounded-xl border border-border bg-card p-3 flex flex-col h-[620px]">
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="搜索好友..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="flex-1 overflow-y-auto space-y-1 custom-scrollbar">
          {filteredFriends.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">无匹配好友</div>
          ) : (
            filteredFriends.map(friend => (
              <button
                key={friend.steamid}
                onClick={() => setSelectedFriend(friend.steamid)}
                className={cn(
                  'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors border',
                  selectedFriend === friend.steamid
                    ? 'bg-primary/10 border-primary/20 text-primary'
                    : 'border-transparent hover:bg-accent',
                )}
              >
                <img
                  src={friend.avatarSmall || friend.avatar}
                  alt={friend.name}
                  className="w-8 h-8 rounded-full ring-1 ring-border"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{friend.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{friend.steamid}</p>
                </div>
                {friend.level && (
                  <span className="text-[10px] text-muted-foreground">Lv.{friend.level}</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>

      {/* ═══ 右侧统计内容 ═══ */}
      <div className="lg:col-span-3 rounded-xl border border-border bg-card p-4 flex flex-col h-[620px]">
        {/* 头部 */}
        <div className="flex items-center justify-between mb-4 pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            {selectedFriendData ? (
              <>
                <img
                  src={selectedFriendData.avatarFull || selectedFriendData.avatarMedium || selectedFriendData.avatar}
                  alt={selectedFriendData.name}
                  className="w-10 h-10 rounded-full ring-1 ring-border"
                />
                <div>
                  <p className="font-medium text-foreground">{selectedFriendData.name}</p>
                  <p className="text-xs text-muted-foreground">Steam ID: {selectedFriendData.steamid}</p>
                </div>
              </>
            ) : (
              <span className="text-muted-foreground">请选择一位好友</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setView('single')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                view === 'single'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border hover:bg-accent',
              )}
            >
              <User className="w-4 h-4" />
              单好友统计
            </button>
            <button
              onClick={() => setView('compare')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                view === 'compare'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border hover:bg-accent',
              )}
            >
              <ArrowLeftRight className="w-4 h-4" />
              好友对比
            </button>
          </div>
        </div>

        {/* 内容 */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {!selectedFriend ? (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
              <Users className="w-12 h-12 mb-4 opacity-30" />
              <p>请选择一位好友查看统计</p>
            </div>
          ) : apiLoading ? (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
              <RefreshCw className="w-10 h-10 mb-4 animate-spin opacity-50" />
              <p>正在从 Steam API 获取游玩数据...</p>
            </div>
          ) : view === 'single' ? (
            <SingleFriendStats steamId={selectedFriend} apiStats={apiStats} />
          ) : view === 'compare' && mySteamId ? (
            <DualFriendCompare mySteamId={mySteamId} friendSteamId={selectedFriend} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
              <AlertCircle className="w-12 h-12 mb-4 opacity-30" />
              <p>未配置当前用户 Steam ID，无法对比</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
