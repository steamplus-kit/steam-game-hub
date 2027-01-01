/**
 * Nintendo presence 轮询 Hook
 *
 * 职责：把 nintendoStore 的状态透传给组件，并按固定间隔驱动 refresh()，
 * 让页面上的 presence 保持「近实时」。
 *
 * 关键约束：
 * - 定时器在组件卸载时必须清理，否则会泄漏（react-hooks 规则要求）。
 * - 组件卸载后不再写 state，避免对已卸载组件 setState。
 * - 轮询间隔来自 NINTENDO_KIT_POLL_INTERVAL_MS，与 sidecar 自身的轮询频率解耦：
 *   sidecar 负责采集，本应用只负责展示。
 */

import { useEffect, useRef } from 'react';
import { useNintendoStore } from '../store/nintendoStore';
import { NINTENDO_KIT_POLL_INTERVAL_MS } from '../services/nintendo/types';
import type { NintendoKitHealth, NintendoPresence } from '../services/nintendo/types';

/** Hook 返回值 */
export interface UseNintendoPresenceResult {
  /** 最近一次采样到的 presence；sidecar 未运行时为 null */
  presence: NintendoPresence | null;
  /** sidecar 健康状态；sidecar 未运行时为 null */
  health: NintendoKitHealth | null;
  /** 是否正在请求中 */
  isLoading: boolean;
  /** 最近一次错误的中文描述；无错误时为 null */
  error: string | null;
  /** 手动触发一次刷新 */
  refresh: () => Promise<void>;
  /** 最近一次成功同步的时间（epoch ms） */
  lastSyncAt: number | null;
}

/**
 * 使用 Nintendo presence 状态
 *
 * 挂载时立即拉取一次，之后每 NINTENDO_KIT_POLL_INTERVAL_MS 拉取一次。
 */
export function useNintendoPresence(): UseNintendoPresenceResult {
  const presence = useNintendoStore((s) => s.presence);
  const health = useNintendoStore((s) => s.health);
  const isLoading = useNintendoStore((s) => s.isLoading);
  const error = useNintendoStore((s) => s.error);
  const lastSyncAt = useNintendoStore((s) => s.lastSyncAt);
  const refresh = useNintendoStore((s) => s.refresh);

  // 组件是否仍挂载：卸载后停止一切写状态的操作
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    // 首次挂载立即取一次，避免页面长时间空白
    void refresh();

    const timer = setInterval(() => {
      if (!mountedRef.current) return;
      void refresh();
    }, NINTENDO_KIT_POLL_INTERVAL_MS);

    return () => {
      clearInterval(timer);
    };
  }, [refresh]);

  return { presence, health, isLoading, error, refresh, lastSyncAt };
}
