import { useState, useEffect } from 'react';

import { isTauri } from '../lib/tauri.js';
import { onIdleProgress, onIdleCompleted, onIdleError } from '../lib/idle-events.js';
import type {
  IdleProgressPayload,
  IdleCompletedPayload,
  IdleErrorPayload,
} from '../types/idle.js';

export interface UseIdleProgressResult {
  /** 最新进度 payload */
  progress: IdleProgressPayload | null;
  /** 最新完成 payload */
  completed: IdleCompletedPayload | null;
  /** 最新错误 payload */
  error: IdleErrorPayload | null;
  /** 是否已成功注册监听器 */
  isListening: boolean;
}

/**
 * 挂卡进度监听 Hook
 *
 * 组件挂载时自动注册 `idle:progress`、`idle:completed`、`idle:error` 事件，
 * 卸载时自动解注册。非 Tauri 环境下静默降级。
 */
export function useIdleProgress(): UseIdleProgressResult {
  const [progress, setProgress] = useState<IdleProgressPayload | null>(null);
  const [completed, setCompleted] = useState<IdleCompletedPayload | null>(null);
  const [error, setError] = useState<IdleErrorPayload | null>(null);
  const [isListening, setIsListening] = useState(false);

  useEffect(() => {
    if (!isTauri()) {
      return;
    }

    let cancelled = false;
    let unlisteners: Array<() => void> = [];

    (async () => {
      try {
        const [un1, un2, un3] = await Promise.all([
          onIdleProgress((p) => {
            if (!cancelled) setProgress(p);
          }),
          onIdleCompleted((c) => {
            if (!cancelled) setCompleted(c);
          }),
          onIdleError((e) => {
            if (!cancelled) setError(e);
          }),
        ]);

        if (cancelled) {
          un1();
          un2();
          un3();
          return;
        }

        unlisteners = [un1, un2, un3];
        setIsListening(true);
      } catch (err) {
        if (!cancelled) {
          setError({
            message: err instanceof Error ? err.message : String(err),
            recoverable: true,
            timestamp: Date.now(),
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  return { progress, completed, error, isListening };
}
