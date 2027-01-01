import { create } from 'zustand';
import type { SteamLocalStatus } from '../types/app-status';
import { isTauri, getTauriInvoke } from '../lib/tauri';

export interface RunningStatusStoreState {
  /** 当前 Steam 客户端运行状态（Tauri 形态下由 Rust 端 steam_process.rs 提供） */
  localStatus: SteamLocalStatus | null;
  hydrated: boolean;
  isLoading: boolean;
  error: string | null;
  lastSyncAt: number | null;
  /** 启动时恢复状态（当前为内存态，后续可接入持久化） */
  hydrate: () => Promise<void>;
  /** 刷新 Steam 运行状态：Tauri 形态调用 Rust 命令，Web 形态返回 null */
  refresh: () => Promise<void>;
  /** 手动设置状态（供 Rust 事件推送或测试使用） */
  setStatus: (status: SteamLocalStatus | null) => void;
  /** 重置状态 */
  reset: () => void;
}

const defaultStatus: SteamLocalStatus = {
  isRunning: false,
  runningApps: [],
  libraryFolders: [],
  installedCount: 0,
  totalApps: 0,
  totalSizeOnDisk: 0,
  lastChecked: 0,
};

export const useRunningStatusStore = create<RunningStatusStoreState>((set, _get) => ({
  localStatus: null,
  hydrated: false,
  isLoading: false,
  error: null,
  lastSyncAt: null,

  hydrate: async () => {
    // 运行状态为瞬态，启动时默认为空；后续如接入本地缓存可在此恢复
    set({ hydrated: true });
  },

  refresh: async () => {
    set({ isLoading: true, error: null });
    try {
      if (!isTauri()) {
        // Web 形态：暂无法获取本地进程状态，保持空状态，不报错
        set({ localStatus: null, lastSyncAt: Date.now() });
        return;
      }

      const invoke = await getTauriInvoke();
      if (!invoke) {
        set({ error: '无法初始化 Tauri invoke', localStatus: null });
        return;
      }

      const status = (await invoke('get_steam_status')) as SteamLocalStatus | null;
      set({
        localStatus: status || { ...defaultStatus, lastChecked: Date.now() },
        lastSyncAt: Date.now(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[RunningStatusStore] 刷新 Steam 运行状态失败', err);
      set({ error: message, localStatus: null });
    } finally {
      set({ isLoading: false });
    }
  },

  setStatus: (status) => {
    set({ localStatus: status, lastSyncAt: Date.now() });
  },

  reset: () => {
    set({ localStatus: null, error: null, lastSyncAt: null });
  },
}));
