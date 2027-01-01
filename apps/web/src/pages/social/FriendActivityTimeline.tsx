/**
 * FriendActivityTimeline — 好友游玩动态时间线
 *
 * 展示好友的最近游玩动态，包括：
 * - 开始游戏、结束游戏、切换游戏、上线、下线事件
 * - 时间线视图，带头像和游戏信息
 * - 支持按事件类型筛选
 * - 分页加载
 *
 * 参考 astrbot_plugin_steam_status_monitor 的动态推送逻辑，
 * 在前端以时间线形式可视化展示。
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useFriendMonitorStore } from '../../store/friendMonitorStore';
import { useFriendsStore } from '../../store/friendsStore';
import type { FriendActivityRecord, FriendActivityEventType } from '../../db/types';
import { formatPlayDuration } from '../../services/friend-status-monitor';
import { cn } from '../../lib/utils';
import { Gamepad2, LogIn, LogOut, ArrowLeftRight, Clock, Filter, ChevronDown, ChevronUp, Trash2, RefreshCw, Activity } from 'lucide-react';

// ═══ 事件类型配置 ═══

const EVENT_TYPE_CONFIG: Record<FriendActivityEventType, {
  label: string;
  icon: typeof Gamepad2;
  color: string;
  bg: string;
  border: string;
}> = {
  start_game: {
    label: '开始游戏',
    icon: Gamepad2,
    color: 'text-green-400',
    bg: 'bg-green-500/10',
    border: 'border-green-500/20',
  },
  end_game: {
    label: '结束游戏',
    icon: LogOut,
    color: 'text-red-400',
    bg: 'bg-red-500/10',
    border: 'border-red-500/20',
  },
  change_game: {
    label: '切换游戏',
    icon: ArrowLeftRight,
    color: 'text-yellow-400',
    bg: 'bg-yellow-500/10',
    border: 'border-yellow-500/20',
  },
  online: {
    label: '上线',
    icon: LogIn,
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
    border: 'border-blue-500/20',
  },
  offline: {
    label: '下线',
    icon: LogOut,
    color: 'text-gray-400',
    bg: 'bg-gray-500/10',
    border: 'border-gray-500/20',
  },
};

// ═══ 工具函数 ═══

/** 格式化动态时间 */
function formatActivityTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;

  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;

  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) {
    return `今天 ${date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return `昨天 ${date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
  }

  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** 格式化日期分组标题 */
function formatGroupDate(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return '今天';
  if (date.toDateString() === yesterday.toDateString()) return '昨天';

  return date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });
}

/** 生成事件描述文本 */
function getEventDescription(record: FriendActivityRecord): string {
  const friendName = record.friendName;

  switch (record.eventType) {
    case 'start_game':
      return `${friendName} 开始游玩 ${record.gameName || '未知游戏'}`;
    case 'end_game':
      return `${friendName} 结束了 ${record.gameName || '未知游戏'}${record.playDuration ? `（游玩 ${formatPlayDuration(record.playDuration)}）` : ''}`;
    case 'change_game':
      return `${friendName} 从 ${record.prevGameName || '未知'} 切换到 ${record.gameName || '未知游戏'}`;
    case 'online':
      return `${friendName} 上线了`;
    case 'offline':
      return `${friendName} 下线了`;
    default:
      return `${friendName} 状态变更`;
  }
}

// ═══ 子组件 ═══

/** 动态事件卡片 */
function ActivityCard({ record }: { record: FriendActivityRecord }) {
  const config = EVENT_TYPE_CONFIG[record.eventType];
  const Icon = config.icon;

  return (
    <div className="flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-white/[0.03] transition-colors group">
      {/* 头像 */}
      <img
        src={record.friendAvatar}
        alt={record.friendName}
        className="w-9 h-9 rounded-full flex-shrink-0 ring-1 ring-white/10"
        onError={(e) => {
          (e.target as HTMLImageElement).src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" fill="%236b7280"><rect width="36" height="36" rx="18"/><text x="18" y="22" text-anchor="middle" font-size="14" fill="white">?</text></svg>';
        }}
      />

      {/* 事件内容 */}
      <div className="flex-1 min-w-0">
        {/* 事件描述 */}
        <div className="flex items-start gap-2">
          <span className={cn('inline-flex items-center justify-center w-5 h-5 rounded flex-shrink-0 mt-0.5', config.bg, config.border, 'border')}>
            <Icon className={cn('w-3 h-3', config.color)} />
          </span>
          <p className="text-sm text-gray-200 leading-relaxed truncate">
            {getEventDescription(record)}
          </p>
        </div>

        {/* 游戏信息（仅开始/结束/切换游戏） */}
        {(record.eventType === 'start_game' || record.eventType === 'change_game') && record.gameId && (
          <div className="ml-7 mt-1.5 flex items-center gap-2">
            <img
              src={`https://cdn.cloudflare.steamstatic.com/steam/apps/${record.gameId}/capsule_231x87.jpg`}
              alt={record.gameName}
              className="w-16 h-6 rounded object-cover ring-1 ring-white/5"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>
        )}

        {/* 退出游戏时的游玩时长高亮 */}
        {record.eventType === 'end_game' && record.playDuration && record.playDuration > 0 && (
          <div className="ml-7 mt-1">
            <span className="text-xs text-gray-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              游玩 {formatPlayDuration(record.playDuration)}
            </span>
          </div>
        )}

        {/* 切换游戏的旧游戏信息 */}
        {record.eventType === 'change_game' && record.prevGameId && (
          <div className="ml-7 mt-1 flex items-center gap-2">
            <ArrowLeftRight className="w-3 h-3 text-gray-500" />
            <span className="text-xs text-gray-500">来自</span>
            <img
              src={`https://cdn.cloudflare.steamstatic.com/steam/apps/${record.prevGameId}/capsule_231x87.jpg`}
              alt={record.prevGameName}
              className="w-16 h-6 rounded object-cover ring-1 ring-white/5"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
            <span className="text-xs text-gray-500 truncate">{record.prevGameName}</span>
          </div>
        )}
      </div>

      {/* 时间戳 */}
      <span className="text-xs text-gray-500 flex-shrink-0 mt-0.5">
        {formatActivityTime(record.timestamp)}
      </span>
    </div>
  );
}

/** 当前正在游戏面板 */
function CurrentlyPlayingPanel() {
  const friends = useFriendsStore(s => s.friends);
  const playingFriends = useMemo(
    () => friends.filter(f => f.gameName).sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [friends],
  );

  if (playingFriends.length === 0) {
    return null;
  }

  return (
    <div className="mb-4 p-3 rounded-lg bg-blue-500/5 border border-blue-500/10">
      <div className="flex items-center gap-2 mb-2">
        <Gamepad2 className="w-4 h-4 text-blue-400" />
        <span className="text-sm font-medium text-blue-300">
          当前正在游戏 ({playingFriends.length})
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {playingFriends.map(friend => (
          <div key={friend.steamid} className="flex items-center gap-2.5 p-2 rounded-md bg-white/[0.02]">
            <img
              src={friend.avatarFull || friend.avatarMedium || friend.avatar}
              alt={friend.name}
              className="w-7 h-7 rounded-full ring-1 ring-white/10"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-gray-200 truncate">{friend.name}</p>
              <p className="text-xs text-gray-400 truncate">{friend.gameName}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══ 主组件 ═══

export default function FriendActivityTimeline() {
  const {
    activities,
    activityTotal,
    activityHasMore,
    activityFilter,
    activityPage,
    enabled,
    polling,
    todayEventCount,
    currentlyPlayingCount,
    lastPollTime,
    nextPollCountdown,
    pollError,
    loadActivities,
    clearActivities,
    triggerPoll,
    enableMonitor,
    disableMonitor,
  } = useFriendMonitorStore();

  const [showFilter, setShowFilter] = useState(false);

  // 初始化加载
  useEffect(() => {
    loadActivities(1, 'all');
  }, []);

  // 监控启用后自动刷新动态
  useEffect(() => {
    if (enabled) {
      loadActivities(1, activityFilter);
    }
  }, [enabled, todayEventCount]);

  // 筛选变更
  const handleFilterChange = useCallback((filter: FriendActivityEventType | 'all') => {
    loadActivities(1, filter);
  }, [loadActivities]);

  // 加载更多
  const handleLoadMore = useCallback(() => {
    loadActivities(activityPage + 1, activityFilter);
  }, [loadActivities, activityPage, activityFilter]);

  // 按日期分组
  const groupedActivities = useMemo(() => {
    const groups: Array<{ date: string; records: FriendActivityRecord[] }> = [];
    let currentDate = '';

    for (const record of activities) {
      const date = formatGroupDate(record.timestamp);
      if (date !== currentDate) {
        currentDate = date;
        groups.push({ date, records: [] });
      }
      groups[groups.length - 1].records.push(record);
    }

    return groups;
  }, [activities]);

  // 各事件类型统计
  const eventStats = useMemo(() => {
    const stats = { start_game: 0, end_game: 0, change_game: 0, online: 0, offline: 0 };
    for (const a of activities) {
      stats[a.eventType]++;
    }
    return stats;
  }, [activities]);

  return (
    <div className="space-y-4">
      {/* ═══ 控制面板 ═══ */}
      <div className="flex flex-wrap items-center gap-3">
        {/* 监控开关 */}
        {enabled ? (
          <button
            onClick={disableMonitor}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors text-sm"
          >
            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
            停止监控
          </button>
        ) : (
          <button
            onClick={enableMonitor}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-green-500/10 text-green-400 border border-green-500/20 hover:bg-green-500/20 transition-colors text-sm"
          >
            <Activity className="w-4 h-4" />
            启用监控
          </button>
        )}

        {/* 手动轮询 */}
        <button
          onClick={triggerPoll}
          disabled={polling || !enabled}
          className={cn(
            'flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-colors',
            polling
              ? 'bg-white/5 text-gray-500 border-white/5 cursor-wait'
              : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10',
          )}
        >
          <RefreshCw className={cn('w-4 h-4', polling && 'animate-spin')} />
          {polling ? '轮询中...' : '立即轮询'}
        </button>

        {/* 轮询状态 */}
        {enabled && (
          <div className="flex items-center gap-3 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {polling ? '轮询中...' : nextPollCountdown > 0 ? `${nextPollCountdown}s 后下次` : '就绪'}
            </span>
            {lastPollTime && (
              <span>
                上次: {formatActivityTime(lastPollTime)}
              </span>
            )}
          </div>
        )}

        {/* 右侧操作 */}
        <div className="flex-1" />
        <button
          onClick={() => setShowFilter(!showFilter)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 text-gray-300 border border-white/10 hover:bg-white/10 text-sm"
        >
          <Filter className="w-4 h-4" />
          筛选
          {showFilter ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
        {activityTotal > 0 && (
          <button
            onClick={clearActivities}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 text-gray-400 border border-white/10 hover:bg-white/10 hover:text-red-400 text-sm"
          >
            <Trash2 className="w-4 h-4" />
            清空
          </button>
        )}
      </div>

      {/* 筛选面板 */}
      {showFilter && (
        <div className="flex flex-wrap gap-2 p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <button
            onClick={() => handleFilterChange('all')}
            className={cn(
              'px-3 py-1 rounded-md text-xs transition-colors',
              activityFilter === 'all'
                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                : 'bg-white/5 text-gray-400 border border-white/5 hover:bg-white/10',
            )}
          >
            全部 ({activityTotal})
          </button>
          {(Object.keys(EVENT_TYPE_CONFIG) as FriendActivityEventType[]).map(type => (
            <button
              key={type}
              onClick={() => handleFilterChange(type)}
              className={cn(
                'px-3 py-1 rounded-md text-xs transition-colors flex items-center gap-1.5',
                activityFilter === type
                  ? `${EVENT_TYPE_CONFIG[type].bg} ${EVENT_TYPE_CONFIG[type].color} border ${EVENT_TYPE_CONFIG[type].border}`
                  : 'bg-white/5 text-gray-400 border border-white/5 hover:bg-white/10',
              )}
            >
              {(() => { const Icon = EVENT_TYPE_CONFIG[type].icon; return <Icon className="w-3 h-3" /> })()}
              {EVENT_TYPE_CONFIG[type].label} ({eventStats[type]})
            </button>
          ))}
        </div>
      )}

      {/* 错误提示 */}
      {pollError && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {pollError}
        </div>
      )}

      {/* ═══ 统计概览 ═══ */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <div className="text-xs text-gray-500 mb-1">今日动态</div>
          <div className="text-lg font-semibold text-gray-200">{todayEventCount}</div>
        </div>
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <div className="text-xs text-gray-500 mb-1">当前游戏中</div>
          <div className="text-lg font-semibold text-blue-400">{currentlyPlayingCount}</div>
        </div>
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <div className="text-xs text-gray-500 mb-1">总记录数</div>
          <div className="text-lg font-semibold text-gray-200">{activityTotal}</div>
        </div>
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5">
          <div className="text-xs text-gray-500 mb-1">监控状态</div>
          <div className={cn('text-lg font-semibold', enabled ? 'text-green-400' : 'text-gray-500')}>
            {enabled ? '运行中' : '未启用'}
          </div>
        </div>
      </div>

      {/* ═══ 当前正在游戏面板 ═══ */}
      <CurrentlyPlayingPanel />

      {/* ═══ 动态时间线 ═══ */}
      {activities.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-500">
          <Activity className="w-12 h-12 mb-4 opacity-30" />
          <p className="text-sm mb-2">暂无游玩动态</p>
          {!enabled && (
            <p className="text-xs text-gray-600">
              启用监控后，好友的上线、开始游戏等动态将显示在这里
            </p>
          )}
          {enabled && (
            <p className="text-xs text-gray-600">
              监控运行中，等待好友状态变更...
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedActivities.map(group => (
            <div key={group.date}>
              {/* 日期标题 */}
              <div className="sticky top-0 z-10 py-1.5 px-1 text-xs font-medium text-gray-500 bg-inherit backdrop-blur-sm">
                {group.date}
              </div>

              {/* 时间线 */}
              <div className="relative space-y-1">
                <div className="absolute left-[1.15rem] top-2 bottom-2 w-px bg-white/5" />
                {group.records.map(record => (
                  <ActivityCard key={record.id} record={record} />
                ))}
              </div>
            </div>
          ))}

          {/* 加载更多 */}
          {activityHasMore && (
            <div className="flex justify-center pt-4">
              <button
                onClick={handleLoadMore}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/5 text-gray-400 border border-white/10 hover:bg-white/10 text-sm transition-colors"
              >
                <ChevronDown className="w-4 h-4" />
                加载更多
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
