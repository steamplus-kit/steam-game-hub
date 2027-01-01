/**
 * Nintendo 状态 Store
 *
 * 职责：持有 sidecar 上报的 presence 快照与健康状态，并对外暴露
 * hydrate / refresh / reset 三个动作。
 *
 * 关键约束：
 * - 严格对齐 runningStatusStore 的风格：zustand create + 显式接口 + 中文注释。
 * - hydrate() 只做轻量初始化（置 hydrated），**不发网络请求**：presence 是瞬态数据，
 *   由 useNintendoPresence 的定时器驱动刷新。
 * - refresh() 永远不抛异常：sidecar 没启动是常态，失败只写 error 文案。
 * - 主应用不持有任天堂凭据，这里流转的全是 sidecar 已经脱敏后的只读数据。
 */

import { create } from 'zustand';
import {
  getNintendoProvider,
  getNintendoProviderLastError,
} from '../services/nintendo/nintendoProvider';
import { ensureNintendoPlatformUser } from '../services/nintendo/platform-user';
import type { NintendoKitHealth, NintendoPresence } from '../services/nintendo/types';

export interface NintendoStoreState {
  /** 最近一次采样到的 presence；sidecar 未运行时为 null */
  presence: NintendoPresence | null;
  /** 最近一次取到的 sidecar 健康状态；sidecar 未运行时为 null */
  health: NintendoKitHealth | null;
  hydrated: boolean;
  isLoading: boolean;
  /** 最近一次错误的中文描述；无错误时为 null */
  error: string | null;
  /** 最近一次成功同步的时间（epoch ms） */
  lastSyncAt: number | null;
  /** 轻量初始化：只标记 hydrated，不发起任何网络请求 */
  hydrate: () => Promise<void>;
  /** 拉取 sidecar 的 presence + 健康状态 */
  refresh: () => Promise<void>;
  /** 重置状态 */
  reset: () => void;
}

/** sidecar 不可达时的兜底提示 */
const SIDECAR_UNAVAILABLE_MESSAGE = '无法连接 nintendo-kit，请确认 sidecar 已启动';

export const useNintendoStore = create<NintendoStoreState>((set) => ({
  presence: null,
  health: null,
  hydrated: false,
  isLoading: false,
  error: null,
  lastSyncAt: null,

  hydrate: async () => {
    // presence 为瞬态数据，启动时保持空状态；后续如接入本地缓存可在此恢复
    set({ hydrated: true });
  },

  refresh: async () => {
    set({ isLoading: true, error: null });
    try {
      const provider = getNintendoProvider();

      // 先取健康状态：它决定 sidecar 是否可达，也决定要不要注册平台用户
      const health = await provider.fetchHealth();
      if (!health) {
        const detail = getNintendoProviderLastError();
        set({
          presence: null,
          health: null,
          error: detail ?? SIDECAR_UNAVAILABLE_MESSAGE,
        });
        return;
      }

      // 再取 presence：sidecar 未登录 / 没有活跃 presence 时返回 null，属正常状态
      const presence = await provider.fetchPresence();
      // presence 请求本身失败时，provider 会记录错误；这里把它透出给用户
      const presenceError = getNintendoProviderLastError();

      set({ presence, health, error: presenceError, lastSyncAt: Date.now() });

      // 只有 sidecar 自身健康（ok）才认为「已接入」，避免未启动时留下假象
      if (health.ok) {
        await ensureNintendoPlatformUser(presence?.friendName || 'Nintendo Switch');
      }
    } catch (err) {
      // refresh 永不抛错：sidecar 异常不应影响页面渲染
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[NintendoStore] 刷新 Nintendo 状态失败', err);
      set({ error: message, presence: null, health: null });
    } finally {
      set({ isLoading: false });
    }
  },

  reset: () => {
    set({ presence: null, health: null, error: null, lastSyncAt: null });
  },
}));
