import { useState, useEffect, useCallback } from 'react';

import { isTauri } from '../lib/tauri.js';
import { getIdleStatus } from '../lib/idle-commands.js';
import type { IdleStatus } from '../types/idle.js';

/** 状态轮询间隔（毫秒） */
const POLL_INTERVAL_MS = 5000;

const DEFAULT_STATUS: IdleStatus = {
  state: 'Idle',
  currentAppId: null,
  queueLength: 0,
};

export interface UseIdleStatusResult {
  /** 当前调度状态 */
  status: IdleStatus;
  /** 是否正在刷新状态 */
  loading: boolean;
  /** 最近一次刷新错误 */
  error: string | null;
  /** 手动刷新状态 */
  refresh: () => Promise<void>;
}

/**
 * 挂卡状态轮询 Hook
 *
 * 每 5 秒调用一次 `getIdleStatus` 获取调度引擎状态，
 * 非 Tauri 环境下返回默认状态并不发起轮询。
 */
export function useIdleStatus(): UseIdleStatusResult {
  const [status, setStatus] = useState<IdleStatus>(DEFAULT_STATUS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isTauri()) return;

    setLoading(true);
    setError(null);
    try {
      const next = await getIdleStatus();
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isTauri()) return;

    // 使用 setTimeout 将首次刷新放到 effect 外部回调，避免在 effect 体内同步 setState
    const immediate = setTimeout(refresh, 0);
    const timer = setInterval(refresh, POLL_INTERVAL_MS);

    return () => {
      clearTimeout(immediate);
      clearInterval(timer);
    };
  }, [refresh]);

  return { status, loading, error, refresh };
}
