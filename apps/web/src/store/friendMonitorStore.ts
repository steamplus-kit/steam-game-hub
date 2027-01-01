/**
 * Friend Status Monitor Store — 好友状态监控状态管理
 *
 * 管理好友状态监控的轮询引擎、活动记录和 UI 状态。
 * 对接 FriendStatusMonitor 服务，提供 React 组件使用的数据接口。
 *
 * 轮询引擎参考 astrbot_plugin_steam_status_monitor：
 * - 智能间隔：游戏中1分钟、在线3分钟、离线5-30分钟
 * - 合并去重：跨好友合并为一次批量 API 请求
 * - 静默初始化：首次不推送通知，建立状态基线
 */

import { create } from 'zustand';
import type { FriendRecord, FriendActivityRecord, FriendActivityEventType } from '../db/types';
import type { PollIntervalStrategy } from '../db/types';
import { getFriendStatusMonitor, resetFriendStatusMonitor } from '../services/friend-status-monitor';
import type { StatusChangeEvent } from '../services/friend-status-monitor';
import { getFriendAchievementMonitor, resetFriendAchievementMonitor } from '../services/friend-achievement-monitor';

// ═══ 常量 ═══

/** 轮询引擎主循环间隔（ms） */
const POLL_LOOP_INTERVAL = 60 * 1000; // 1分钟

/** 每批最多查询的好友数（Steam API 限制） */
const BATCH_SIZE = 100;

/** API 请求间隔（ms），防止频率限制 */
const API_REQUEST_DELAY = 1000;

// ═══ Store 接口 ═══

export interface FriendMonitorStoreState {
  /** 监控是否已启用 */
  enabled: boolean;
  /** 是否已初始化（建立过基线） */
  initialized: boolean;
  /** 是否正在轮询中 */
  polling: boolean;
  /** 轮询策略 */
  strategy: PollIntervalStrategy;
  /** 上次轮询时间 */
  lastPollTime: number | null;
  /** 下次轮询倒计时（秒） */
  nextPollCountdown: number;
  /** 最近一次检测到的状态变更事件 */
  recentEvents: StatusChangeEvent[];
  /** 动态记录（分页数据） */
  activities: FriendActivityRecord[];
  /** 动态记录总数 */
  activityTotal: number;
  /** 是否有更多动态 */
  activityHasMore: boolean;
  /** 动态事件筛选 */
  activityFilter: FriendActivityEventType | 'all';
  /** 当前动态页码 */
  activityPage: number;
  /** 当前正在游戏的好友数 */
  currentlyPlayingCount: number;
  /** 今日动态事件数 */
  todayEventCount: number;
  /** 轮询错误信息 */
  pollError: string | null;

  // ═══ Actions ═══

  /** 启用监控 */
  enableMonitor: () => Promise<void>;
  /** 停用监控 */
  disableMonitor: () => void;
  /** 手动触发一次轮询 */
  triggerPoll: () => Promise<void>;
  /** 设置轮询策略 */
  setStrategy: (strategy: PollIntervalStrategy) => void;
  /** 加载动态记录（分页） */
  loadActivities: (page?: number, filter?: FriendActivityEventType | 'all') => void;
  /** 清除动态记录 */
  clearActivities: () => void;
  /** 清除所有监控数据 */
  clearAllData: () => void;
}

// ═══ Steam API 调用辅助 ═══

/**
 * 批量获取好友状态摘要
 *
 * 调用 ISteamUser/GetPlayerSummaries/v2
 */
async function fetchPlayerSummaries(
  steamIds: string[],
): Promise<Array<{
  steamid: string;
  personaname: string;
  personaState: number;
  gameid?: string;
  gameextrainfo?: string;
  lastlogoff?: number;
  avatarfull?: string;
  avatar?: string;
}>> {
  if (steamIds.length === 0) return [];

  const results: Array<{
    steamid: string;
    personaname: string;
    personaState: number;
    gameid?: string;
    gameextrainfo?: string;
    lastlogoff?: number;
    avatarfull?: string;
    avatar?: string;
  }> = [];

  // 分批请求
  for (let i = 0; i < steamIds.length; i += BATCH_SIZE) {
    const batch = steamIds.slice(i, i + BATCH_SIZE);

    try {
      const response = await fetch(
        `/api/steam/ISteamUser/GetPlayerSummaries/v2/?steamids=${batch.join(',')}`,
      );

      if (!response.ok) {
        console.warn(`[FriendMonitorStore] GetPlayerSummaries 请求失败: ${response.status}`);
        continue;
      }

      const data = await response.json();
      const players = data?.response?.players || [];
      results.push(...players);

      // 批次间延迟
      if (i + BATCH_SIZE < steamIds.length) {
        await new Promise(resolve => setTimeout(resolve, API_REQUEST_DELAY));
      }
    } catch (err) {
      console.warn('[FriendMonitorStore] GetPlayerSummaries 请求异常:', err);
    }
  }

  return results;
}

// ═══ Store 实现 ═══

export const useFriendMonitorStore = create<FriendMonitorStoreState>((set, get) => {
  let pollLoopTimer: ReturnType<typeof setInterval> | null = null;
  let countdownTimer: ReturnType<typeof setInterval> | null = null;

  /** 执行一轮轮询 */
  async function doPoll(): Promise<void> {
    const { enabled, polling } = get();
    if (!enabled || polling) return;

    set({ polling: true, pollError: null });

    try {
      const monitor = getFriendStatusMonitor();
      const now = Date.now();

      // 获取需要轮询的好友
      const candidates = monitor.getPollCandidates(now);

      if (candidates.length === 0) {
        set({ polling: false, lastPollTime: now });
        return;
      }

      // 获取好友列表
      const friendsStore = await import('./friendsStore').then(m => m.useFriendsStore.getState());
      const friendsMap = new Map<string, FriendRecord>();
      for (const f of friendsStore.friends) {
        friendsMap.set(f.steamid, f);
      }

      // 批量 API 请求
      const summaries = await fetchPlayerSummaries(candidates);

      // 处理结果
      const events = await monitor.processPollResults(summaries, friendsMap);

      // 将状态变更事件转发给成就监控（建立快照/调度冗余检查）
      if (events.length > 0) {
        const achievementMonitor = getFriendAchievementMonitor();
        achievementMonitor.handleStatusChanges(events).catch((err) => {
          console.warn('[FriendMonitorStore] 成就监控处理状态变更失败:', err);
        });
      }

      // 更新好友 Store 的在线状态（同步最新数据）
      const statusUpdates = summaries
        .filter(s => friendsMap.has(s.steamid))
        .map(s => ({
          steam_id: s.steamid,
          persona_state: s.personaState,
          last_logoff: s.lastlogoff,
        }));

      if (statusUpdates.length > 0) {
        friendsStore.updateOnlineStatus(statusUpdates).catch(() => {});
      }

      // 更新 UI 状态
      const recentEvents = events.slice(0, 10);
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEvents = events.filter(e => e.timestamp >= todayStart.getTime());

      set(state => ({
        polling: false,
        lastPollTime: now,
        recentEvents,
        todayEventCount: state.todayEventCount + todayEvents.length,
        currentlyPlayingCount: monitor.getCurrentlyPlaying().length,
      }));

      console.info(`[FriendMonitorStore] 轮询完成: 查询${candidates.length}人, 检测到${events.length}个变更`);
    } catch (err) {
      console.error('[FriendMonitorStore] 轮询失败:', err);
      set({
        polling: false,
        pollError: err instanceof Error ? err.message : '轮询失败',
      });
    }
  }

  /** 启动轮询主循环 */
  function startPollLoop(): void {
    if (pollLoopTimer) return;

    pollLoopTimer = setInterval(() => {
      const { enabled } = get();
      if (enabled) {
        doPoll().catch(() => {});
      }
    }, POLL_LOOP_INTERVAL);
  }

  /** 停止轮询主循环 */
  function stopPollLoop(): void {
    if (pollLoopTimer) {
      clearInterval(pollLoopTimer);
      pollLoopTimer = null;
    }
  }

  /** 启动倒计时更新 */
  function startCountdown(): void {
    if (countdownTimer) return;

    countdownTimer = setInterval(() => {
      const { enabled } = get();
      if (!enabled) {
        set({ nextPollCountdown: 0 });
        return;
      }

      const monitor = getFriendStatusMonitor();
      const { nearestTime } = monitor.getNextPollInfo(Date.now());
      if (nearestTime) {
        const countdown = Math.max(0, Math.round((nearestTime - Date.now()) / 1000));
        set({ nextPollCountdown: countdown });
      } else {
        set({ nextPollCountdown: 0 });
      }
    }, 1000);
  }

  /** 停止倒计时 */
  function stopCountdown(): void {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  return {
    // ═══ 初始状态 ═══
    enabled: false,
    initialized: false,
    polling: false,
    strategy: 'balanced',
    lastPollTime: null,
    nextPollCountdown: 0,
    recentEvents: [],
    activities: [],
    activityTotal: 0,
    activityHasMore: false,
    activityFilter: 'all',
    activityPage: 1,
    currentlyPlayingCount: 0,
    todayEventCount: 0,
    pollError: null,

    // ═══ Actions ═══

    enableMonitor: async () => {
      const monitor = getFriendStatusMonitor();
      const { strategy } = get();
      monitor.setStrategy(strategy);

      try {
        // 获取好友列表
        const friendsStore = await import('./friendsStore').then(m => m.useFriendsStore.getState());
        if (friendsStore.friends.length === 0) {
          console.warn('[FriendMonitorStore] 好友列表为空，无法启动监控');
          return;
        }

        // 静默初始化（建立状态基线）
        await monitor.initializeSilent(friendsStore.friends);

        // 设置状态变更回调
        monitor.setOnStatusChange((events: StatusChangeEvent[]) => {
          set(state => ({
            recentEvents: events.slice(0, 10).concat(state.recentEvents.slice(0, 40)),
            todayEventCount: state.todayEventCount + events.length,
            currentlyPlayingCount: monitor.getCurrentlyPlaying().length,
          }));
        });

        set({
          enabled: true,
          initialized: true,
          currentlyPlayingCount: monitor.getCurrentlyPlaying().length,
        });

        // 启动轮询循环和倒计时
        startPollLoop();
        startCountdown();

        // 启动好友成就监控
        const achievementMonitor = getFriendAchievementMonitor();
        achievementMonitor.start();

        // 立即执行一次轮询
        doPoll().catch(() => {});

        console.info('[FriendMonitorStore] 好友状态监控已启用');
      } catch (err) {
        console.error('[FriendMonitorStore] 启用监控失败:', err);
        set({ pollError: err instanceof Error ? err.message : '启动失败' });
      }
    },

    disableMonitor: () => {
      stopPollLoop();
      stopCountdown();
      const monitor = getFriendStatusMonitor();
      monitor.forcePersist();
      monitor.setOnStatusChange(null);

      // 停止好友成就监控
      const achievementMonitor = getFriendAchievementMonitor();
      achievementMonitor.stop();

      set({
        enabled: false,
        polling: false,
        nextPollCountdown: 0,
        pollError: null,
      });

      console.info('[FriendMonitorStore] 好友状态监控已停用');
    },

    triggerPoll: async () => {
      if (!get().enabled) {
        // 如果未启用，先启用
        await get().enableMonitor();
      } else {
        await doPoll();
      }
    },

    setStrategy: (strategy: PollIntervalStrategy) => {
      const monitor = getFriendStatusMonitor();
      monitor.setStrategy(strategy);
      set({ strategy });
    },

    loadActivities: (page: number = 1, filter: FriendActivityEventType | 'all' = 'all') => {
      const monitor = getFriendStatusMonitor();
      const filterType = filter === 'all' ? undefined : filter;
      const result = monitor.getActivities(page, 30, filterType);

      set({
        activities: result.records,
        activityTotal: result.total,
        activityHasMore: result.hasMore,
        activityFilter: filter,
        activityPage: page,
      });
    },

    clearActivities: () => {
      const monitor = getFriendStatusMonitor();
      monitor.clearActivities();
      set({
        activities: [],
        activityTotal: 0,
        activityHasMore: false,
        activityPage: 1,
      });
    },

    clearAllData: () => {
      stopPollLoop();
      stopCountdown();
      resetFriendStatusMonitor();
      resetFriendAchievementMonitor();

      set({
        enabled: false,
        initialized: false,
        polling: false,
        lastPollTime: null,
        nextPollCountdown: 0,
        recentEvents: [],
        activities: [],
        activityTotal: 0,
        activityHasMore: false,
        activityFilter: 'all',
        activityPage: 1,
        currentlyPlayingCount: 0,
        todayEventCount: 0,
        pollError: null,
      });
    },
  };
});
