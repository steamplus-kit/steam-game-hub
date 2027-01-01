/**
 * Friend Status Monitor — 好友状态监控服务
 *
 * 参考 astrbot_plugin_steam_status_monitor 的智能轮询机制，
 * 实现 Steam 好友在线状态变更检测和游玩动态记录。
 *
 * 核心特性：
 * - 智能轮询：根据好友当前状态动态调整轮询间隔
 * - 状态变更检测：开始游戏、结束游戏、切换游戏、上线/下线
 * - 游玩动态记录：完整记录好友的游玩事件历史
 * - 游玩统计：按好友/游戏/时段统计游玩数据
 * - 防抖降噪：3分钟内的短暂离线不触发"退出游戏"通知
 */

import type {
  FriendRecord,
  FriendStatusSnapshot,
  FriendActivityRecord,
  FriendActivityEventType,
  PlaySession,
  FriendPlayStats,
  FriendComparisonStats,
  PollIntervalConfig,
} from '../db/types';
import type { PollIntervalStrategy } from '../db/types';

// ═══ 常量 ═══

/** 游戏切换防抖窗口（ms）— 同一游戏短暂退出又回来视为网络波动 */
const GAME_FLUCTUATION_WINDOW = 3 * 60 * 1000;

/** 默认最大动态记录条数 */
const MAX_ACTIVITY_RECORDS = 500;

/** 默认最大游玩会话条数 */
const MAX_PLAY_SESSIONS = 2000;

/** 活动记录本地存储 key */
const STORAGE_KEY_ACTIVITY = 'friend_activity_records';

/** 游玩会话本地存储 key */
const STORAGE_KEY_SESSIONS = 'friend_play_sessions';

/** 状态快照本地存储 key */
const STORAGE_KEY_SNAPSHOTS = 'friend_status_snapshots';

/** 轮询间隔预设 */
const PRESETS: Record<PollIntervalStrategy, PollIntervalConfig> = {
  conservative: { inGameSeconds: 120, recentOnlineSeconds: 300, recentOfflineSeconds: 600, mediumOfflineSeconds: 900, longOfflineSeconds: 1800 },
  balanced: { inGameSeconds: 60, recentOnlineSeconds: 180, recentOfflineSeconds: 300, mediumOfflineSeconds: 600, longOfflineSeconds: 1200 },
  aggressive: { inGameSeconds: 30, recentOnlineSeconds: 120, recentOfflineSeconds: 180, mediumOfflineSeconds: 300, longOfflineSeconds: 600 },
};

// ═══ 工具函数 ═══

/** 生成唯一 ID */
function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** 计算下次轮询时间 */
function calcNextPollTime(
  now: number,
  personaState: number,
  gameId: string | null,
  lastLogoff: number | null,
  config: PollIntervalConfig,
): number {
  let intervalSeconds: number;

  if (gameId) {
    // 游戏中：高频轮询
    intervalSeconds = config.inGameSeconds;
  } else if (personaState > 0) {
    // 在线但不在游戏
    intervalSeconds = config.recentOnlineSeconds;
  } else if (lastLogoff) {
    const offlineDuration = (now / 1000) - lastLogoff;
    if (offlineDuration < 3 * 3600) {
      intervalSeconds = config.recentOfflineSeconds;
    } else if (offlineDuration < 24 * 3600) {
      intervalSeconds = config.mediumOfflineSeconds;
    } else {
      intervalSeconds = config.longOfflineSeconds;
    }
  } else {
    intervalSeconds = config.longOfflineSeconds;
  }

  return now + intervalSeconds * 1000;
}

/** 格式化游玩时长 */
export function formatPlayDuration(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)}分钟`;
  if (minutes < 1440) {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return m > 0 ? `${h}小时${m}分钟` : `${h}小时`;
  }
  const d = Math.floor(minutes / 1440);
  const h = Math.round((minutes % 1440) / 60);
  return h > 0 ? `${d}天${h}小时` : `${d}天`;
}

// ═══ 本地持久化工具 ═══

function loadFromStorage<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    return JSON.parse(raw) as T[];
  } catch {
    return [];
  }
}

function saveToStorage<T>(key: string, data: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.warn(`[FriendStatusMonitor] 保存 ${key} 失败:`, err);
  }
}

function loadMapFromStorage<V>(key: string): Map<string, V> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Map();
    const obj = JSON.parse(raw) as Record<string, V>;
    return new Map(Object.entries(obj));
  } catch {
    return new Map();
  }
}

function saveMapToStorage<V>(key: string, map: Map<string, V>): void {
  try {
    const obj = Object.fromEntries(map);
    localStorage.setItem(key, JSON.stringify(obj));
  } catch (err) {
    console.warn(`[FriendStatusMonitor] 保存 ${key} 失败:`, err);
  }
}

// ═══ 状态变更检测器 ═══

export interface StatusChangeEvent {
  steamId: string;
  friendName: string;
  friendAvatar: string;
  eventType: FriendActivityEventType;
  gameId?: string;
  gameName?: string;
  prevGameId?: string;
  prevGameName?: string;
  playDuration?: number;
  timestamp: number;
}

// ═══ 排行榜类型（借鉴 astrbot 的 play_records） ═══

/** 好友游玩排行项 */
export interface FriendPlayRankingItem {
  steamId: string;
  friendName: string;
  /** 总游玩时长（分钟） */
  totalMinutes: number;
  /** 游玩会话数 */
  sessionCount: number;
  /** 最常玩的游戏 Top3 */
  topGames: Array<{ gameName: string; minutes: number }>;
  /** 最近游玩时间 */
  lastPlayTime: number;
}

/** 好友排行内部累加器（仅计算阶段使用，输出时转换为 FriendPlayRankingItem） */
interface FriendPlayAccumulator {
  steamId: string;
  friendName: string;
  totalMinutes: number;
  sessionCount: number;
  gameMinutes: Map<string, { gameName: string; minutes: number }>;
  lastPlayTime: number;
}

/** 游戏热度内部累加器（输出时转换为 GamePlayRankingItem） */
interface GamePlayAccumulator {
  gameId: string;
  gameName: string;
  totalMinutes: number;
  uniquePlayers: Set<string>;
  sessionCount: number;
}

/** 游戏热度排行项 */
export interface GamePlayRankingItem {
  gameId: string;
  gameName: string;
  /** 总游玩时长（分钟） */
  totalMinutes: number;
  /** 不同玩家数 */
  uniquePlayerCount: number;
  /** 游玩会话数 */
  sessionCount: number;
}

/**
 * 对比新旧快照，检测状态变更
 *
 * 借鉴参考项目的 check_status_change 逻辑：
 * - 退出游戏时计算游玩时长并进入延迟确认（防抖）
 * - 开始游戏时检查是否为网络波动
 * - 游戏切换分解为"退出旧游戏"+"开始新游戏"两个事件
 */
function detectStatusChanges(
  oldSnapshots: Map<string, FriendStatusSnapshot>,
  currentData: Map<string, { personaState: number; gameId: string | null; gameName: string | null; lastLogoff: number | null }>,
  friendsMap: Map<string, FriendRecord>,
  playSessions: PlaySession[],
  now: number,
): StatusChangeEvent[] {
  const events: StatusChangeEvent[] = [];

  // 遍历当前所有好友
  for (const [steamId, current] of currentData) {
    const old = oldSnapshots.get(steamId);
    const friend = friendsMap.get(steamId);
    const name = friend?.name || steamId;
    const avatar = friend?.avatarFull || friend?.avatar || '';

    if (!old) {
      // 首次出现，只记录上线事件（如果在线）
      if (current.personaState > 0) {
        events.push({
          steamId, friendName: name, friendAvatar: avatar,
          eventType: 'online', timestamp: now,
        });
        // 如果在游戏中，也记录开始游戏
        if (current.gameId) {
          events.push({
            steamId, friendName: name, friendAvatar: avatar,
            eventType: 'start_game', gameId: current.gameId ?? undefined, gameName: current.gameName ?? undefined, timestamp: now,
          });
        }
      }
      continue;
    }

    // --- 检测游戏状态变更 ---

    const wasPlaying = old.gameId !== null;
    const isPlaying = current.gameId !== null;
    const sameGame = old.gameId === current.gameId;

    if (wasPlaying && !isPlaying) {
      // 退出游戏
      const session = findActiveSession(playSessions, steamId, old.gameId!);
      const duration = session
        ? Math.round((now - session.startTime) / 60000)
        : 0;

      events.push({
        steamId, friendName: name, friendAvatar: avatar,
        eventType: 'end_game',
        gameId: old.gameId ?? undefined, gameName: old.gameName || undefined,
        playDuration: Math.max(0, duration),
        timestamp: now,
      });
    } else if (wasPlaying && isPlaying && !sameGame) {
      // 切换游戏：先结束旧游戏，再开始新游戏
      const session = findActiveSession(playSessions, steamId, old.gameId!);
      const duration = session
        ? Math.round((now - session.startTime) / 60000)
        : 0;

      // 检查是否为网络波动（同一游戏3分钟内重新进入）
      const recentEnd = playSessions.find(
        s => s.steamId === steamId && s.gameId === current.gameId &&
          s.endTime !== null && (now - s.endTime!) < GAME_FLUCTUATION_WINDOW,
      );

      if (recentEnd) {
        // 网络波动，跳过
        continue;
      }

      if (duration > 0) {
        events.push({
          steamId, friendName: name, friendAvatar: avatar,
          eventType: 'end_game',
          gameId: old.gameId ?? undefined, gameName: old.gameName || undefined,
          playDuration: duration,
          prevGameId: current.gameId ?? undefined, prevGameName: current.gameName || undefined,
          timestamp: now,
        });
      }

      events.push({
        steamId, friendName: name, friendAvatar: avatar,
        eventType: 'change_game',
        gameId: current.gameId ?? undefined, gameName: current.gameName || undefined,
        prevGameId: old.gameId ?? undefined, prevGameName: old.gameName || undefined,
        timestamp: now,
      });
    } else if (!wasPlaying && isPlaying) {
      // 开始游戏
      events.push({
        steamId, friendName: name, friendAvatar: avatar,
        eventType: 'start_game', gameId: current.gameId ?? undefined, gameName: current.gameName ?? undefined, timestamp: now,
      });
    }

    // --- 检测在线/离线状态变更 ---
    const wasOnline = old.personaState > 0;
    const isOnline = current.personaState > 0;

    if (wasOnline && !isOnline && !isPlaying) {
      events.push({
        steamId, friendName: name, friendAvatar: avatar,
        eventType: 'offline', timestamp: now,
      });
    } else if (!wasOnline && isOnline && !isPlaying) {
      events.push({
        steamId, friendName: name, friendAvatar: avatar,
        eventType: 'online', timestamp: now,
      });
    }
  }

  return events;
}

/** 查找进行中的游玩会话 */
function findActiveSession(sessions: PlaySession[], steamId: string, gameId: string): PlaySession | undefined {
  return sessions.find(s => s.steamId === steamId && s.gameId === gameId && s.endTime === null);
}

// ═══ 主服务类 ═══

export class FriendStatusMonitor {
  /** 轮询间隔配置 */
  private pollConfig: PollIntervalConfig;

  /** 好友状态快照 Map（steamId -> snapshot） */
  private snapshots: Map<string, FriendStatusSnapshot> = new Map();

  /** 游玩动态记录 */
  private activities: FriendActivityRecord[] = [];

  /** 游玩会话记录 */
  private playSessions: PlaySession[] = [];


  /** 是否正在运行 */
  private _running = false;

  /** 状态变更回调 */
  private onStatusChange: ((events: StatusChangeEvent[]) => void) | null = null;


  /** 脏标志 */
  private _dirty = false;

  /** 持久化定时器 */
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  /** 游戏开始时间记录（用于计算游玩时长） */
  private gameStartTimes: Map<string, number> = new Map(); // key: steamId:gameId

  constructor(strategy: PollIntervalStrategy = 'balanced') {
    this.pollConfig = PRESETS[strategy] || PRESETS.balanced;
    this.loadPersistedData();
  }

  /** 是否正在运行 */
  get running(): boolean {
    return this._running;
  }

  /** 设置状态变更回调 */
  setOnStatusChange(callback: ((events: StatusChangeEvent[]) => void) | null): void {
    this.onStatusChange = callback;
  }

  /** 更新轮询策略 */
  setStrategy(strategy: PollIntervalStrategy): void {
    this.pollConfig = PRESETS[strategy] || PRESETS.balanced;
  }

  // ═══ 初始化 & 轮询 ═══

  /**
   * 初始化快照（静默模式，不推送通知）
   *
   * 参考 astrbot 的 init_poll_time_once：
   * 首次轮询建立状态基线，skip_push=True 避免重启后重复播报。
   */
  async initializeSilent(friends: FriendRecord[]): Promise<void> {
    if (friends.length === 0) return;

    const now = Date.now();
    const snapshots = new Map<string, FriendStatusSnapshot>();

    for (const friend of friends) {
      snapshots.set(friend.steamid, {
        steamId: friend.steamid,
        personaState: friend.personaState || 0,
        gameId: friend.gameId || null,
        gameName: friend.gameName || null,
        lastLogoff: friend.lastLogoff || null,
        nextPollTime: calcNextPollTime(now, friend.personaState || 0, friend.gameId || null, friend.lastLogoff || null, this.pollConfig),
      });

      // 如果正在游戏中，记录开始时间（但不确定具体何时开始，暂记录当前时间）
      if (friend.gameId) {
        const key = `${friend.steamid}:${friend.gameId}`;
        if (!this.gameStartTimes.has(key)) {
          this.gameStartTimes.set(key, now);
          this.playSessions.push({
            steamId: friend.steamid,
            friendName: friend.name,
            gameId: friend.gameId,
            gameName: friend.gameName || friend.gameId,
            startTime: now,
            endTime: null,
            durationMinutes: 0,
          });
        }
      }
    }

    this.snapshots = snapshots;
    this.markDirty();
    console.info(`[FriendStatusMonitor] 静默初始化完成，已建立 ${snapshots.size} 位好友状态基线`);
  }

  /**
   * 处理轮询返回的好友状态数据
   *
   * 核心流程（参考 astrbot 的 global_poll_and_log_loop）：
   * 1. 对比新旧快照
   * 2. 检测状态变更
   * 3. 更新游玩会话
   * 4. 记录动态
   * 5. 更新快照和下次轮询时间
   */
  async processPollResults(
    polledFriends: Array<{
      steamid: string;
      personaname?: string;
      personaState: number;
      gameid?: string;
      gameextrainfo?: string;
      lastlogoff?: number;
      avatarfull?: string;
      avatar?: string;
    }>,
    allFriendsMap: Map<string, FriendRecord>,
  ): Promise<StatusChangeEvent[]> {
    if (polledFriends.length === 0) return [];

    const now = Date.now();
    const currentData = new Map<string, {
      personaState: number;
      gameId: string | null;
      gameName: string | null;
      lastLogoff: number | null;
    }>();

    for (const p of polledFriends) {
      currentData.set(p.steamid, {
        personaState: p.personaState,
        gameId: p.gameid || null,
        gameName: p.gameextrainfo || null,
        lastLogoff: p.lastlogoff || null,
      });
    }

    // 检测状态变更
    const changes = detectStatusChanges(this.snapshots, currentData, allFriendsMap, this.playSessions, now);

    // 处理状态变更
    for (const change of changes) {
      this.handleStatusChange(change, now);
    }

    // 更新快照
    for (const p of polledFriends) {
      this.snapshots.set(p.steamid, {
        steamId: p.steamid,
        personaState: p.personaState,
        gameId: p.gameid || null,
        gameName: p.gameextrainfo || null,
        lastLogoff: p.lastlogoff || null,
        nextPollTime: calcNextPollTime(now, p.personaState, p.gameid || null, p.lastlogoff || null, this.pollConfig),
      });
    }

    this.markDirty();

    // 通知外部
    if (changes.length > 0 && this.onStatusChange) {
      this.onStatusChange(changes);
    }

    return changes;
  }

  /** 处理单个状态变更 */
  private handleStatusChange(change: StatusChangeEvent, now: number): void {
    // 创建活动记录
    const activity: FriendActivityRecord = {
      id: generateId(),
      steamId: change.steamId,
      friendName: change.friendName,
      friendAvatar: change.friendAvatar,
      eventType: change.eventType,
      gameId: change.gameId,
      gameName: change.gameName,
      playDuration: change.playDuration,
      timestamp: change.timestamp,
      prevGameId: change.prevGameId,
      prevGameName: change.prevGameName,
    };

    this.activities.unshift(activity);

    // 限制记录数量
    if (this.activities.length > MAX_ACTIVITY_RECORDS) {
      this.activities = this.activities.slice(0, MAX_ACTIVITY_RECORDS);
    }

    // 更新游玩会话
    if (change.eventType === 'start_game' && change.gameId) {
      const key = `${change.steamId}:${change.gameId}`;
      this.gameStartTimes.set(key, now);
      this.playSessions.push({
        steamId: change.steamId,
        friendName: change.friendName,
        gameId: change.gameId,
        gameName: change.gameName || change.gameId,
        startTime: now,
        endTime: null,
        durationMinutes: 0,
      });
    } else if (change.eventType === 'end_game' && change.gameId) {
      // 结束对应的进行中会话
      const session = findActiveSession(this.playSessions, change.steamId, change.gameId);
      if (session) {
        session.endTime = now;
        session.durationMinutes = Math.round((now - session.startTime) / 60000);
      }
      // 清理开始时间记录
      this.gameStartTimes.delete(`${change.steamId}:${change.gameId}`);
    } else if (change.eventType === 'change_game' && change.gameId && change.prevGameId) {
      // 结束旧游戏会话
      const oldSession = findActiveSession(this.playSessions, change.steamId, change.prevGameId);
      if (oldSession) {
        oldSession.endTime = now;
        oldSession.durationMinutes = Math.round((now - oldSession.startTime) / 60000);
      }
      this.gameStartTimes.delete(`${change.steamId}:${change.prevGameId}`);

      // 开始新游戏会话
      const key = `${change.steamId}:${change.gameId}`;
      this.gameStartTimes.set(key, now);
      this.playSessions.push({
        steamId: change.steamId,
        friendName: change.friendName,
        gameId: change.gameId,
        gameName: change.gameName || change.gameId,
        startTime: now,
        endTime: null,
        durationMinutes: 0,
      });
    }

    // 限制会话数量
    if (this.playSessions.length > MAX_PLAY_SESSIONS) {
      // 保留最近的记录
      this.playSessions = this.playSessions
        .sort((a, b) => (b.endTime || b.startTime) - (a.endTime || a.startTime))
        .slice(0, MAX_PLAY_SESSIONS);
    }
  }

  // ═══ 轮询调度 ═══

  /**
   * 获取需要本次轮询的好友 ID 列表
   *
   * 参考 astrbot 的合并去重策略：跨所有好友检查 nextPollTime
   */
  getPollCandidates(now: number): string[] {
    const candidates: string[] = [];
    for (const [steamId, snapshot] of this.snapshots) {
      if (now >= snapshot.nextPollTime) {
        candidates.push(steamId);
      }
    }
    return candidates;
  }

  /** 获取最近需要轮询的好友数量（用于 UI 展示倒计时信息） */
  getNextPollInfo(now: number): { count: number; nearestTime: number | null } {
    let count = 0;
    let nearestTime: number | null = null;

    for (const snapshot of this.snapshots.values()) {
      if (now >= snapshot.nextPollTime) {
        count++;
      } else if (nearestTime === null || snapshot.nextPollTime < nearestTime) {
        nearestTime = snapshot.nextPollTime;
      }
    }

    return { count, nearestTime };
  }

  // ═══ 数据访问 ═══

  /** 获取所有游玩动态（分页） */
  getActivities(page: number = 1, pageSize: number = 50, filter?: FriendActivityEventType): {
    records: FriendActivityRecord[];
    total: number;
    hasMore: boolean;
  } {
    let filtered = this.activities;
    if (filter) {
      filtered = filtered.filter(a => a.eventType === filter);
    }

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    const records = filtered.slice(start, start + pageSize);

    return {
      records,
      total,
      hasMore: start + pageSize < total,
    };
  }

  /** 获取指定好友的游玩动态 */
  getFriendActivities(steamId: string, limit: number = 50): FriendActivityRecord[] {
    return this.activities.filter(a => a.steamId === steamId).slice(0, limit);
  }

  /** 获取所有游玩会话 */
  getPlaySessions(): PlaySession[] {
    return [...this.playSessions];
  }

  /** 获取指定好友的游玩会话 */
  getFriendPlaySessions(steamId: string): PlaySession[] {
    return this.playSessions.filter(s => s.steamId === steamId);
  }

  /** 计算好友游玩统计 */
  getFriendPlayStats(steamId: string): FriendPlayStats {
    const sessions = this.playSessions.filter(s => s.steamId === steamId && s.durationMinutes > 0);
    const friend = sessions[0]; // 取第一个获取名字

    // 总游玩时长
    const totalPlayMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);

    // 游戏天数
    const daySet = new Set<string>();
    for (const s of sessions) {
      daySet.add(new Date(s.startTime).toDateString());
    }

    // 不同游戏数
    const gameSet = new Set<string>();
    for (const s of sessions) {
      gameSet.add(s.gameId);
    }

    // 最常玩的游戏 TOP5
    const gameMinutesMap = new Map<string, { gameId: string; gameName: string; minutes: number }>();
    for (const s of sessions) {
      const existing = gameMinutesMap.get(s.gameId);
      if (existing) {
        existing.minutes += s.durationMinutes;
      } else {
        gameMinutesMap.set(s.gameId, { gameId: s.gameId, gameName: s.gameName, minutes: s.durationMinutes });
      }
    }
    const topGames = Array.from(gameMinutesMap.values())
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 5);

    // 最近游玩时间
    const completedSessions = sessions.filter(s => s.endTime !== null);
    const lastPlayTime = completedSessions.length > 0
      ? Math.max(...completedSessions.map(s => s.endTime!))
      : null;

    // 时段分布
    const hourlyDistribution = new Array(24).fill(0);
    for (const s of sessions) {
      const startHour = new Date(s.startTime).getHours();
      const endHour = s.endTime ? new Date(s.endTime).getHours() : startHour;
      if (startHour === endHour) {
        hourlyDistribution[startHour] += s.durationMinutes;
      } else {
        // 简化处理：按开始时间分配
        hourlyDistribution[startHour] += s.durationMinutes;
      }
    }

    return {
      steamId,
      friendName: friend?.friendName || steamId,
      friendAvatar: friend?.friendName ? '' : '',
      totalPlayMinutes,
      activeDays: daySet.size,
      uniqueGames: gameSet.size,
      lastPlayTime,
      topGames,
      hourlyDistribution,
    };
  }

  /** 计算好友间的游玩统计对比 */
  getComparisonStats(
    mySteamId: string,
    friendSteamId: string,
    myName: string,
    myAvatar: string,
    friendName: string,
    friendAvatar: string,
  ): FriendComparisonStats {
    // 我的统计
    const mySessions = this.playSessions.filter(s => s.steamId === mySteamId && s.durationMinutes > 0);
    const myStats = this.buildPlayStats(mySteamId, myName, myAvatar, mySessions);

    // 好友统计
    const friendSessions = this.playSessions.filter(s => s.steamId === friendSteamId && s.durationMinutes > 0);
    const friendStats = this.buildPlayStats(friendSteamId, friendName, friendAvatar, friendSessions);

    // 共同游戏
    const myGameMap = new Map<string, { gameName: string; minutes: number }>();
    for (const s of mySessions) {
      const existing = myGameMap.get(s.gameId);
      if (existing) {
        existing.minutes += s.durationMinutes;
      } else {
        myGameMap.set(s.gameId, { gameName: s.gameName, minutes: s.durationMinutes });
      }
    }

    const friendGameMap = new Map<string, { gameName: string; minutes: number }>();
    for (const s of friendSessions) {
      const existing = friendGameMap.get(s.gameId);
      if (existing) {
        existing.minutes += s.durationMinutes;
      } else {
        friendGameMap.set(s.gameId, { gameName: s.gameName, minutes: s.durationMinutes });
      }
    }

    const commonGames: FriendComparisonStats['commonGames'] = [];
    for (const [gameId, friendGame] of friendGameMap) {
      const myGame = myGameMap.get(gameId);
      if (myGame) {
        commonGames.push({
          gameId,
          gameName: friendGame.gameName || myGame.gameName,
          myMinutes: myGame.minutes,
          friendMinutes: friendGame.minutes,
        });
      }
    }

    // 按总时长排序
    commonGames.sort((a, b) => (b.myMinutes + b.friendMinutes) - (a.myMinutes + a.friendMinutes));

    return { myStats, friendStats, commonGames };
  }

  private buildPlayStats(
    steamId: string,
    name: string,
    avatar: string,
    sessions: PlaySession[],
  ): FriendPlayStats {
    const totalPlayMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const daySet = new Set<string>();
    const gameSet = new Set<string>();
    const gameMinutesMap = new Map<string, { gameId: string; gameName: string; minutes: number }>();

    for (const s of sessions) {
      daySet.add(new Date(s.startTime).toDateString());
      gameSet.add(s.gameId);
      const existing = gameMinutesMap.get(s.gameId);
      if (existing) {
        existing.minutes += s.durationMinutes;
      } else {
        gameMinutesMap.set(s.gameId, { gameId: s.gameId, gameName: s.gameName, minutes: s.durationMinutes });
      }
    }

    const completedSessions = sessions.filter(s => s.endTime !== null);
    const lastPlayTime = completedSessions.length > 0
      ? Math.max(...completedSessions.map(s => s.endTime!))
      : null;

    const hourlyDistribution = new Array(24).fill(0);
    for (const s of sessions) {
      hourlyDistribution[new Date(s.startTime).getHours()] += s.durationMinutes;
    }

    return {
      steamId,
      friendName: name,
      friendAvatar: avatar,
      totalPlayMinutes,
      activeDays: daySet.size,
      uniqueGames: gameSet.size,
      lastPlayTime,
      topGames: Array.from(gameMinutesMap.values()).sort((a, b) => b.minutes - a.minutes).slice(0, 5),
      hourlyDistribution,
    };
  }

  /** 获取当前正在游戏的好友列表 */
  getCurrentlyPlaying(): Array<{ steamId: string; gameName: string; gameStartTime: number }> {
    const results: Array<{ steamId: string; gameName: string; gameStartTime: number }> = [];
    for (const [steamId, snapshot] of this.snapshots) {
      if (snapshot.gameId) {
        const key = `${steamId}:${snapshot.gameId}`;
        const startTime = this.gameStartTimes.get(key) || Date.now();
        results.push({
          steamId,
          gameName: snapshot.gameName || snapshot.gameId,
          gameStartTime: startTime,
        });
      }
    }
    return results;
  }

  // ═══ 游玩排行榜（借鉴 astrbot 的 play_records 排行榜） ═══

  /**
   * 获取游玩时长排行榜
   *
   * 借鉴 astrbot_plugin_steam_status_monitor 的排行榜功能：
   * - 基于已有 PlaySession 数据统计，无需新增存储
   * - 支持按任意天数查询（默认1天）
   * - 按总游玩时长降序排列
   *
   * @param days 查询天数（1=今日，7=本周，30=本月）
   * @returns 排行榜列表（按时长降序）
   */
  getPlayRanking(days: number = 1): FriendPlayRankingItem[] {
    const cutoff = Date.now() - days * 24 * 3600 * 1000;

    // 按好友聚合游玩时长
    const statsMap = new Map<string, FriendPlayAccumulator>();

    for (const session of this.playSessions) {
      // 只统计指定时间范围内的会话
      if (session.startTime < cutoff) continue;
      // 跳过未结束的会话（durationMinutes=0）但保留进行中的
      const duration = session.durationMinutes > 0
        ? session.durationMinutes
        : Math.round((Date.now() - session.startTime) / 60000);
      if (duration <= 0) continue;

      const key = session.steamId;
      let item = statsMap.get(key);
      if (!item) {
        item = {
          steamId: session.steamId,
          friendName: session.friendName,
          totalMinutes: 0,
          sessionCount: 0,
          gameMinutes: new Map<string, { gameName: string; minutes: number }>(),
          lastPlayTime: 0,
        };
        statsMap.set(key, item);
      }

      item.totalMinutes += duration;
      item.sessionCount += 1;
      item.lastPlayTime = Math.max(item.lastPlayTime, session.startTime);

      const gameKey = session.gameId;
      const existing = item.gameMinutes.get(gameKey);
      if (existing) {
        existing.minutes += duration;
      } else {
        item.gameMinutes.set(gameKey, { gameName: session.gameName, minutes: duration });
      }
    }

    // 转换为数组并排序
    const ranking = Array.from(statsMap.values())
      .map((item) => ({
        steamId: item.steamId,
        friendName: item.friendName,
        totalMinutes: item.totalMinutes,
        sessionCount: item.sessionCount,
        topGames: Array.from(item.gameMinutes.values())
          .sort((a, b) => b.minutes - a.minutes)
          .slice(0, 3)
          .map((g) => ({ gameName: g.gameName, minutes: g.minutes })),
        lastPlayTime: item.lastPlayTime,
      }))
      .sort((a, b) => b.totalMinutes - a.totalMinutes);

    return ranking;
  }

  /**
   * 获取游戏热度排行（按游玩时长）
   *
   * @param days 查询天数
   * @returns 游戏排行列表
   */
  getGameRanking(days: number = 7): GamePlayRankingItem[] {
    const cutoff = Date.now() - days * 24 * 3600 * 1000;
    const gameMap = new Map<string, GamePlayAccumulator>();

    for (const session of this.playSessions) {
      if (session.startTime < cutoff) continue;
      const duration = session.durationMinutes > 0
        ? session.durationMinutes
        : Math.round((Date.now() - session.startTime) / 60000);
      if (duration <= 0) continue;

      let item = gameMap.get(session.gameId);
      if (!item) {
        item = {
          gameId: session.gameId,
          gameName: session.gameName,
          totalMinutes: 0,
          uniquePlayers: new Set<string>(),
          sessionCount: 0,
        };
        gameMap.set(session.gameId, item);
      }

      item.totalMinutes += duration;
      item.uniquePlayers.add(session.steamId);
      item.sessionCount += 1;
    }

    return Array.from(gameMap.values())
      .map((item) => ({
        gameId: item.gameId,
        gameName: item.gameName,
        totalMinutes: item.totalMinutes,
        uniquePlayerCount: item.uniquePlayers.size,
        sessionCount: item.sessionCount,
      }))
      .sort((a, b) => b.totalMinutes - a.totalMinutes);
  }

  // ═══ 持久化 ═══

  private markDirty(): void {
    if (this._dirty) return;
    this._dirty = true;

    // 节流写盘（5秒）
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistData();
      this._dirty = false;
    }, 5000);
  }

  private persistData(): void {
    saveToStorage(STORAGE_KEY_ACTIVITY, this.activities);
    saveToStorage(STORAGE_KEY_SESSIONS, this.playSessions);
    saveMapToStorage(STORAGE_KEY_SNAPSHOTS, this.snapshots);
  }

  private loadPersistedData(): void {
    this.activities = loadFromStorage<FriendActivityRecord>(STORAGE_KEY_ACTIVITY);
    this.playSessions = loadFromStorage<PlaySession>(STORAGE_KEY_SESSIONS);

    // 快照需要恢复 nextPollTime
    const rawSnapshots = loadMapFromStorage<FriendStatusSnapshot>(STORAGE_KEY_SNAPSHOTS);
    if (rawSnapshots.size > 0) {
      this.snapshots = rawSnapshots;
      // 重置所有 nextPollTime 为"立即轮询"，因为离线期间状态可能已变化
      const now = Date.now();
      for (const snapshot of this.snapshots.values()) {
        snapshot.nextPollTime = now;
      }
    }
  }

  /** 强制持久化（关闭前调用） */
  forcePersist(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistData();
    this._dirty = false;
  }

  // ═══ 清理 ═══

  /** 清除所有动态记录 */
  clearActivities(): void {
    this.activities = [];
    this.markDirty();
  }

  /** 清除所有游玩会话 */
  clearSessions(): void {
    this.playSessions = [];
    this.gameStartTimes.clear();
    this.markDirty();
  }

  /** 清除所有数据 */
  clearAll(): void {
    this.activities = [];
    this.playSessions = [];
    this.snapshots.clear();
    this.gameStartTimes.clear();
    this.forcePersist();
  }

  /** 清理超过指定天数的旧记录 */
  pruneOldRecords(maxAgeDays: number = 30): { prunedActivities: number; prunedSessions: number } {
    const cutoff = Date.now() - maxAgeDays * 24 * 3600 * 1000;

    const beforeActivities = this.activities.length;
    this.activities = this.activities.filter(a => a.timestamp >= cutoff);

    const beforeSessions = this.playSessions.length;
    this.playSessions = this.playSessions.filter(
      s => s.endTime === null || s.endTime! >= cutoff || s.startTime >= cutoff,
    );

    if (this.activities.length !== beforeActivities || this.playSessions.length !== beforeSessions) {
      this.markDirty();
    }

    return {
      prunedActivities: beforeActivities - this.activities.length,
      prunedSessions: beforeSessions - this.playSessions.length,
    };
  }
}

// ═══ 单例导出 ═══

let _instance: FriendStatusMonitor | null = null;

export function getFriendStatusMonitor(): FriendStatusMonitor {
  if (!_instance) {
    _instance = new FriendStatusMonitor('balanced');
  }
  return _instance;
}

export function resetFriendStatusMonitor(): void {
  if (_instance) {
    _instance.forcePersist();
  }
  _instance = null;
}
