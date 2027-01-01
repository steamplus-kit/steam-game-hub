import { create } from 'zustand';

import {
  onIdleCompleted,
  onIdleError,
  onIdleProgress,
} from '../lib/idle-events.js';
import type {
  IdleErrorPayload,
  IdleProgressPayload,
  IdleState,
  UnlistenFn,
} from '../types/idle.js';

export type IdleLogType = 'progress' | 'completed' | 'error' | 'info';

export interface IdleLogEntry {
  id: string;
  timestamp: number;
  type: IdleLogType;
  appid?: number;
  message: string;
}

/** 队列中的游戏项 */
export interface QueueGameItem {
  appid: number;
  name: string;
  cardDropRemaining: number;
  addedAt: number;
}

/** 挂卡设置 */
export interface IdleSettings {
  maxConcurrent: number;    // 最大同时挂卡数（默认 3）
  switchInterval: number;   // 切换间隔秒数（默认 30）
  autoRotate: boolean;      // 自动轮换（默认 true）
}

export interface IdleStoreState {
  schedulerState: IdleState;
  currentAppId: number | null;
  queue: number[];
  queuePosition: number;
  totalCompleted: number;
  totalCount: number;
  progress: IdleProgressPayload | null;
  progressHistory: Map<number, IdleProgressPayload[]>;
  logs: IdleLogEntry[];
  lastError: IdleErrorPayload | null;
  isListening: boolean;
  isControlling: boolean;

  // 新增：队列管理
  idleQueue: QueueGameItem[];
  activeAppIds: number[];     // 当前正在挂卡的游戏 ID 列表
  idleSettings: IdleSettings;
  switchTimerId: number | null;

  initEventListeners: () => Promise<void>;
  cleanupEventListeners: () => void;
  addLog: (entry: Omit<IdleLogEntry, 'id' | 'timestamp'> & { timestamp?: number }) => void;
  clearLogs: () => void;
  clearLastError: () => void;
  setControlling: (isControlling: boolean) => void;
  markBatchStarted: (appids: number[]) => void;
  markSingleStarted: (appid: number) => void;
  markStopped: (appid?: number) => void;
  reset: () => void;

  // 新增：队列操作方法
  addToQueue: (game: QueueGameItem) => void;
  removeFromQueue: (appid: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  isInQueue: (appid: number) => boolean;

  // 新增：设置操作方法
  updateIdleSettings: (settings: Partial<IdleSettings>) => void;

  // 新增：活跃游戏管理
  setActiveGames: (appids: number[]) => void;
  getQueueSlice: () => QueueGameItem[];
}

const MAX_LOGS = 100;
const MAX_HISTORY_PER_GAME = 20;

let logId = 0;
let unlisteners: UnlistenFn[] = [];
let listenerInitPromise: Promise<void> | null = null;

const defaultIdleSettings: IdleSettings = {
  maxConcurrent: 3,
  switchInterval: 30,
  autoRotate: true,
};

const initialState = {
  schedulerState: 'Idle' as IdleState,
  currentAppId: null,
  queue: [] as number[],
  queuePosition: 0,
  totalCompleted: 0,
  totalCount: 0,
  progress: null as IdleProgressPayload | null,
  progressHistory: new Map<number, IdleProgressPayload[]>(),
  logs: [] as IdleLogEntry[],
  lastError: null as IdleErrorPayload | null,
  isListening: false,
  isControlling: false,

  // 新增状态
  idleQueue: [] as QueueGameItem[],
  activeAppIds: [] as number[],
  idleSettings: defaultIdleSettings,
  switchTimerId: null as number | null,
};

function createLog(
  entry: Omit<IdleLogEntry, 'id' | 'timestamp'> & { timestamp?: number },
): IdleLogEntry {
  return {
    id: `idle-log-${Date.now()}-${++logId}`,
    timestamp: entry.timestamp ?? Date.now(),
    type: entry.type,
    appid: entry.appid,
    message: entry.message,
  };
}

export function appendLog(
  logs: IdleLogEntry[],
  entry: Omit<IdleLogEntry, 'id' | 'timestamp'> & { timestamp?: number },
): IdleLogEntry[] {
  return [...logs, createLog(entry)].slice(-MAX_LOGS);
}

export function updateProgressHistory(
  history: Map<number, IdleProgressPayload[]>,
  payload: IdleProgressPayload,
): Map<number, IdleProgressPayload[]> {
  const next = new Map(history);
  const previous = next.get(payload.appid) ?? [];
  next.set(payload.appid, [...previous, payload].slice(-MAX_HISTORY_PER_GAME));
  return next;
}

function formatGameLabel(appid?: number, name?: string | null): string {
  if (name) return name;
  return appid ? `App ${appid}` : 'Unknown game';
}

export const useIdleStore = create<IdleStoreState>((set, get) => ({
  ...initialState,

  initEventListeners: async () => {
    if (get().isListening) return;
    if (listenerInitPromise) return listenerInitPromise;

    listenerInitPromise = (async () => {
      try {
        const [unProgress, unCompleted, unError] = await Promise.all([
          onIdleProgress((payload) => {
            set((state) => ({
              schedulerState: payload.isCompleted ? 'Completed' : 'Running',
              currentAppId: payload.appid,
              // Rust 端 queueIndex = inner.total_completed（当前游戏之前已完成的游戏数），
              // 因此它既是队列位置，也等于已完成数量。
              queuePosition: payload.queueIndex,
              totalCompleted: payload.queueIndex,
              totalCount: payload.queueLength,
              progress: payload,
              progressHistory: updateProgressHistory(state.progressHistory, payload),
              logs: appendLog(state.logs, {
                type: 'progress',
                appid: payload.appid,
                timestamp: payload.timestamp,
                message: `${formatGameLabel(payload.appid, payload.name)} progress ${payload.cardsDropped}/${payload.totalCards}, ${payload.cardsRemaining} cards remaining`,
              }),
            }));
          }),
          onIdleCompleted((payload) => {
            set((state) => ({
              schedulerState: payload.allCompleted ? 'Completed' : 'Running',
              currentAppId: payload.allCompleted ? null : state.currentAppId,
              queuePosition: payload.totalCompleted,
              totalCompleted: payload.totalCompleted,
              totalCount: payload.totalCount,
              logs: appendLog(state.logs, {
                type: 'completed',
                appid: payload.appid,
                timestamp: payload.timestamp,
                message: `${formatGameLabel(payload.appid, payload.name)} completed (${payload.totalCompleted}/${payload.totalCount})`,
              }),
            }));
          }),
          onIdleError((payload) => {
            set((state) => ({
              // recoverable=false 表示不可恢复，调度引擎进入 Error 态；可恢复错误保持当前状态
              schedulerState: !payload.recoverable ? 'Error' : state.schedulerState,
              lastError: payload,
              logs: appendLog(state.logs, {
                type: 'error',
                appid: payload.appid,
                timestamp: payload.timestamp,
                message: payload.message,
              }),
            }));
          }),
        ]);

        unlisteners = [unProgress, unCompleted, unError];
        set({ isListening: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        set((state) => ({
          isListening: false,
          lastError: {
            message,
            recoverable: true,
            timestamp: Date.now(),
          },
          logs: appendLog(state.logs, {
            type: 'error',
            message: `Failed to initialize idle event listeners: ${message}`,
          }),
        }));
      } finally {
        listenerInitPromise = null;
      }
    })();

    return listenerInitPromise;
  },

  cleanupEventListeners: () => {
    unlisteners.forEach((unlisten) => unlisten());
    unlisteners = [];
    listenerInitPromise = null;
    set({ isListening: false });
  },

  addLog: (entry) => {
    set((state) => ({
      logs: appendLog(state.logs, entry),
    }));
  },

  clearLogs: () => set({ logs: [] }),

  clearLastError: () => set({ lastError: null }),

  setControlling: (isControlling) => set({ isControlling }),

  markBatchStarted: (appids) => {
    set((state) => ({
      schedulerState: 'Running',
      currentAppId: appids[0] ?? null,
      queue: appids,
      queuePosition: 0,
      totalCompleted: 0,
      totalCount: appids.length,
      lastError: null,
      logs: appendLog(state.logs, {
        type: 'info',
        appid: appids[0],
        message: `Started batch card farming for ${appids.length} games`,
      }),
    }));
  },

  markSingleStarted: (appid) => {
    set((state) => ({
      schedulerState: 'Running',
      currentAppId: appid,
      queue: [appid],
      queuePosition: 0,
      totalCompleted: 0,
      totalCount: 1,
      lastError: null,
      logs: appendLog(state.logs, {
        type: 'info',
        appid,
        message: `Started card farming for App ${appid}`,
      }),
    }));
  },

  markStopped: (appid) => {
    set((state) => ({
      schedulerState: 'Idle',
      currentAppId: state.currentAppId === appid || appid === undefined ? null : state.currentAppId,
      queue: appid === undefined ? [] : state.queue.filter((item) => item !== appid),
      logs: appendLog(state.logs, {
        type: 'info',
        appid,
        message: appid ? `Stopped card farming for App ${appid}` : 'Stopped all card farming tasks',
      }),
    }));
  },

  // 队列操作方法
  addToQueue: (game) => {
    set((state) => {
      if (state.idleQueue.some((item) => item.appid === game.appid)) {
        return state; // 已在队列中，不重复添加
      }
      const newQueue = [...state.idleQueue, game];
      return {
        idleQueue: newQueue,
        logs: appendLog(state.logs, {
          type: 'info',
          appid: game.appid,
          message: `Added ${game.name} to idle queue (${newQueue.length} games in queue)`,
        }),
      };
    });
  },

  removeFromQueue: (appid) => {
    set((state) => ({
      idleQueue: state.idleQueue.filter((item) => item.appid !== appid),
      logs: appendLog(state.logs, {
        type: 'info',
        appid,
        message: `Removed App ${appid} from idle queue`,
      }),
    }));
  },

  reorderQueue: (fromIndex, toIndex) => {
    set((state) => {
      const newQueue = [...state.idleQueue];
      const [moved] = newQueue.splice(fromIndex, 1);
      newQueue.splice(toIndex, 0, moved);
      return { idleQueue: newQueue };
    });
  },

  clearQueue: () => {
    set((state) => ({
      idleQueue: [],
      logs: appendLog(state.logs, {
        type: 'info',
        message: 'Cleared idle queue',
      }),
    }));
  },

  isInQueue: (appid) => {
    return get().idleQueue.some((item) => item.appid === appid);
  },

  // 设置操作方法
  updateIdleSettings: (settings) => {
    set((state) => ({
      idleSettings: { ...state.idleSettings, ...settings },
    }));
  },

  // 活跃游戏管理
  setActiveGames: (appids) => {
    set({ activeAppIds: appids });
  },

  getQueueSlice: () => {
    const { idleQueue, idleSettings } = get();
    return idleQueue.slice(0, idleSettings.maxConcurrent);
  },

  reset: () => {
    if (get().switchTimerId) {
      clearInterval(get().switchTimerId!);
    }
    set({ ...initialState, progressHistory: new Map<number, IdleProgressPayload[]>() });
  },
}));
