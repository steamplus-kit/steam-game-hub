import { useState, useCallback } from 'react';

import * as idleCommands from '../lib/idle-commands.js';
import type { BatchIdleResponse } from '../types/idle.js';
import type { StartBatchIdleOptions } from '../lib/idle-commands.js';

export interface UseIdleControlResult {
  /** 是否有命令正在执行 */
  loading: boolean;
  /** 最近一次错误信息 */
  error: string | null;
  /** 启动单个游戏挂卡 */
  startIdle: (appid: number) => Promise<void>;
  /** 停止单个游戏挂卡 */
  stopIdle: (appid: number) => Promise<void>;
  /** 启动批量挂卡 */
  startBatch: (appids: number[], options?: StartBatchIdleOptions) => Promise<BatchIdleResponse | undefined>;
  /** 停止所有挂卡 */
  stopAll: () => Promise<void>;
  /** 暂停批量挂卡 */
  pause: () => Promise<void>;
  /** 恢复批量挂卡 */
  resume: () => Promise<void>;
  /** 取消批量挂卡 */
  cancel: () => Promise<void>;
  /** 清除错误信息 */
  clearError: () => void;
}

/**
 * 挂卡控制 Hook
 *
 * 封装所有挂卡命令的调用，并统一管理 loading / error 状态。
 * 命令失败时通过 `error` 暴露，不会向上抛出未捕获异常。
 */
export function useIdleControl(): UseIdleControlResult {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const execute = useCallback(
    async <T,>(fn: () => Promise<T>, onSuccess?: (result: T) => void): Promise<T | undefined> => {
      setLoading(true);
      setError(null);
      try {
        const result = await fn();
        onSuccess?.(result);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        return undefined;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const startIdle = useCallback(
    async (appid: number) => {
      await execute(() => idleCommands.startIdle(appid));
    },
    [execute],
  );

  const stopIdle = useCallback(
    async (appid: number) => {
      await execute(() => idleCommands.stopIdle(appid));
    },
    [execute],
  );

  const startBatch = useCallback(
    async (appids: number[], options?: StartBatchIdleOptions) => {
      return execute(() => idleCommands.startBatchIdle(appids, options));
    },
    [execute],
  );

  const stopAll = useCallback(async () => {
    await execute(() => idleCommands.stopAllIdle());
  }, [execute]);

  const pause = useCallback(async () => {
    await execute(() => idleCommands.pauseBatchIdle());
  }, [execute]);

  const resume = useCallback(async () => {
    await execute(() => idleCommands.resumeBatchIdle());
  }, [execute]);

  const cancel = useCallback(async () => {
    await execute(() => idleCommands.cancelBatchIdle());
  }, [execute]);

  return {
    loading,
    error,
    startIdle,
    stopIdle,
    startBatch,
    stopAll,
    pause,
    resume,
    cancel,
    clearError,
  };
}
