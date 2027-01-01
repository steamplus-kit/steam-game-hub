/**
 * 应用状态管理 Store
 *
 * 管理 Steam 本地应用运行状态，监听 Rust 后端推送的运行应用事件，
 * 自动记录游戏运行会话并同步到 IndexedDB。
 */

import { create } from 'zustand';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { isTauri, getTauriInvoke } from '../lib/tauri';
import { getDB } from '../db/database';
import type { SteamLocalStatus, RunningApp, LocalAppsSummary, LocalGame } from '../types/app-status';
import type { PlaytimeSessionRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext } from './persist';

/** 运行应用事件 payload（与 Rust 端 RunningAppsPayload 对应） */
interface RunningAppsPayload {
  apps: RunningApp[];
  timestamp: number;
}

/** 活跃会话（正在运行的游戏） */
interface ActiveSession {
  appId: number;
  appName: string;
  startTime: number;
  /** 最后更新时间（用于检测超时） */
  lastUpdated: number;
}

export interface AppStatusStoreState {
  /** Steam 本地状态汇总 */
  localStatus: SteamLocalStatus | null;
  /** 当前运行中的应用列表 */
  runningApps: RunningApp[];
  /** 活跃会话记录（appId -> session） */
  activeSessions: Map<number, ActiveSession>;
  /** 本地应用列表（扫描结果） */
  localApps: LocalGame[];
  /** 本地应用汇总统计 */
  localAppsSummary: LocalAppsSummary | null;
  /** 是否正在扫描本地应用 */
  scanning: boolean;
  /** 是否已初始化（事件监听已启动） */
  initialized: boolean;
  /** 最后同步时间 */
  lastSyncAt: number | null;
  /** 错误信息 */
  error: string | null;

  /** 初始化：启动事件监听 */
  initialize: () => Promise<void>;
  /** 销毁：停止事件监听 */
  destroy: () => void;
  /** 刷新 Steam 状态（轻量级） */
  refreshStatus: () => Promise<void>;
  /** 刷新 Steam 状态汇总（包含本地应用统计） */
  refreshStatusWithSummary: () => Promise<void>;
  /** 扫描本地应用 */
  scanLocalApps: () => Promise<void>;
  /** 手动设置运行应用列表（供测试使用） */
  setRunningApps: (apps: RunningApp[]) => void;
  /** 获取指定游戏的活跃会话 */
  getActiveSession: (appId: number) => ActiveSession | undefined;
  /** 获取所有活跃会话 */
  getAllActiveSessions: () => ActiveSession[];
  /** 获取今日游玩时长（秒） */
  getTodayPlaytime: () => Promise<number>;
  /** 获取本周游玩时长（秒） */
  getWeekPlaytime: () => Promise<number>;
}

/** 默认状态 */
const defaultLocalStatus: SteamLocalStatus = {
  isRunning: false,
  runningApps: [],
  libraryFolders: [],
  installedCount: 0,
  totalApps: 0,
  totalSizeOnDisk: 0,
  lastChecked: 0,
};

/** 事件监听器清理函数 */
let unlistenRunningApps: UnlistenFn | null = null;

export const useAppStatusStore = create<AppStatusStoreState>((set, get) => ({
  localStatus: null,
  runningApps: [],
  activeSessions: new Map(),
  localApps: [],
  localAppsSummary: null,
  scanning: false,
  initialized: false,
  lastSyncAt: null,
  error: null,

  initialize: async () => {
    if (get().initialized) return;
    if (!isTauri()) {
      set({ initialized: true });
      return;
    }

    try {
      // 监听 Rust 后端推送的运行应用事件
      unlistenRunningApps = await listen<RunningAppsPayload>('app-status:running-apps', (event) => {
        const { apps, timestamp } = event.payload;
        handleRunningAppsChange(apps, timestamp, set, get);
      });

      // 初始化时获取一次状态
      await get().refreshStatus();

      // 如果已有运行中的应用，为它们建立活跃会话
      const status = get().localStatus;
      if (status?.runningApps && status.runningApps.length > 0) {
        handleRunningAppsChange(status.runningApps, Date.now(), set, get);
      }

      set({ initialized: true, error: null });

      // 初始化完成后自动同步一次本地应用到 SQLite
      // 这样首次进入页面就能看到应用列表,后续只做增量更新
      // 不阻塞初始化流程
      get().scanLocalApps().catch((err) => {
        console.warn('[AppStatusStore] 初始化时自动扫描本地应用失败:', err);
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[AppStatusStore] 初始化失败:', err);
      set({ error: message, initialized: true });
    }
  },

  destroy: () => {
    if (unlistenRunningApps) {
      unlistenRunningApps();
      unlistenRunningApps = null;
    }
    set({ initialized: false });
  },

  refreshStatus: async () => {
    if (!isTauri()) {
      set({ localStatus: null, lastSyncAt: Date.now() });
      return;
    }

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) {
        set({ error: '无法初始化 Tauri invoke' });
        return;
      }

      const status = (await invoke('get_steam_status')) as SteamLocalStatus;
      set({
        localStatus: status || { ...defaultLocalStatus, lastChecked: Date.now() },
        lastSyncAt: Date.now(),
        error: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[AppStatusStore] 刷新状态失败:', err);
      set({ error: message });
    }
  },

  refreshStatusWithSummary: async () => {
    if (!isTauri()) {
      set({ localStatus: null, lastSyncAt: Date.now() });
      return;
    }

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) {
        set({ error: '无法初始化 Tauri invoke' });
        return;
      }

      const status = (await invoke('get_steam_status_with_summary')) as SteamLocalStatus;
      set({
        localStatus: status || { ...defaultLocalStatus, lastChecked: Date.now() },
        lastSyncAt: Date.now(),
        error: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[AppStatusStore] 刷新状态汇总失败:', err);
      set({ error: message });
    }
  },

  scanLocalApps: async () => {
    set({ scanning: true, error: null });
    try {
      if (!isTauri()) {
        set({ scanning: false });
        return;
      }

      const invoke = await getTauriInvoke();
      if (!invoke) {
        set({ error: '无法初始化 Tauri invoke', scanning: false });
        return;
      }

      // 优先调增量同步命令（持久化到 SQLite，下次只对比变化部分）
      // 失败时降级到全量扫描命令（不持久化）
      let summary: LocalAppsSummary;
      try {
        summary = (await invoke('db_sync_local_apps')) as LocalAppsSummary;
      } catch (syncErr) {
        console.warn('[AppStatusStore] 增量同步失败,降级到全量扫描:', syncErr);
        summary = (await invoke('scan_local_apps_with_summary')) as LocalAppsSummary;
      }

      set({
        localApps: summary.games ?? [],
        localAppsSummary: summary,
        scanning: false,
        lastSyncAt: Date.now(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[AppStatusStore] 扫描本地应用失败:', err);
      set({ error: message, scanning: false });
    }
  },

  setRunningApps: (apps) => {
    const timestamp = Date.now();
    handleRunningAppsChange(apps, timestamp, set, get);
  },

  getActiveSession: (appId) => get().activeSessions.get(appId),

  getAllActiveSessions: () => Array.from(get().activeSessions.values()),

  getTodayPlaytime: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) return 0;
    const db = getDB();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const startMs = todayStart.getTime();

    const sessions = await db.playtime_sessions
      .where('[platform+userId]')
      .equals([ctx.platform, ctx.userId])
      .and(s => s.startTime >= startMs)
      .toArray();

    return sessions.reduce((sum, s) => sum + s.duration, 0);
  },

  getWeekPlaytime: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) return 0;
    const db = getDB();
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - 7);
    weekStart.setHours(0, 0, 0, 0);
    const startMs = weekStart.getTime();

    const sessions = await db.playtime_sessions
      .where('[platform+userId]')
      .equals([ctx.platform, ctx.userId])
      .and(s => s.startTime >= startMs)
      .toArray();

    return sessions.reduce((sum, s) => sum + s.duration, 0);
  },
}));

/**
 * 处理运行应用列表变化
 *
 * 当检测到新应用开始运行时，创建活跃会话；
 * 当应用停止运行时，结束会话并写入 IndexedDB。
 */
function handleRunningAppsChange(
  newApps: RunningApp[],
  timestamp: number,
  set: (partial: Partial<AppStatusStoreState>) => void,
  get: () => AppStatusStoreState
): void {
  const currentSessions = get().activeSessions;
  const newAppIds = new Set(newApps.map((a) => a.appId));
  const currentAppIds = new Set(currentSessions.keys());

  // 检测新启动的应用
  const startedApps = newApps.filter((app) => !currentAppIds.has(app.appId));

  // 检测停止的应用
  const stoppedAppIds = Array.from(currentAppIds).filter((id) => !newAppIds.has(id));

  // 创建新会话
  const updatedSessions = new Map(currentSessions);
  for (const app of startedApps) {
    updatedSessions.set(app.appId, {
      appId: app.appId,
      appName: app.name || `App ${app.appId}`,
      startTime: timestamp,
      lastUpdated: timestamp,
    });
  }

  // 结束旧会话并写入数据库
  const completedSessions: PlaytimeSessionRecord[] = [];
  for (const appId of stoppedAppIds) {
    const session = currentSessions.get(appId);
    if (session) {
      const duration = Math.floor((timestamp - session.startTime) / 1000); // 秒
      // 只记录超过 30 秒的会话（避免短暂启动）
      if (duration >= 30) {
        completedSessions.push({
          appId,
          steamId: get().localStatus?.activeUser || '',
          appName: session.appName,
          startTime: session.startTime,
          endTime: timestamp,
          duration,
          source: 'local-monitor',
          updatedAt: timestamp,
        });
      }
      updatedSessions.delete(appId);
    }
  }

  // 更新活跃会话的最后更新时间
  for (const app of newApps) {
    const session = updatedSessions.get(app.appId);
    if (session) {
      session.lastUpdated = timestamp;
    }
  }

  // 批量写入数据库
  if (completedSessions.length > 0) {
    writeSessionsToDB(completedSessions);
  }

  // 更新状态
  set({
    runningApps: newApps,
    activeSessions: updatedSessions,
    lastSyncAt: timestamp,
  });
}

/** 将完成的会话写入 IndexedDB */
async function writeSessionsToDB(sessions: PlaytimeSessionRecord[]): Promise<void> {
  try {
    const ctx = requirePlatformContext();
    const db = getDB();
    const taggedSessions = sessions.map(s => ({ ...s, platform: ctx.platform, userId: ctx.userId }));
    await db.playtime_sessions.bulkAdd(taggedSessions);
    console.log('[AppStatusStore] 写入游玩会话:', sessions.length, '条');
  } catch (err) {
    console.error('[AppStatusStore] 写入游玩会话失败:', err);
  }
}