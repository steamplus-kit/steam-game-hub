/**
 * 游戏时长追踪 Hook
 *
 * 定期检测 Steam 状态，记录游戏启停事件
 * 同时将本地时长累加到后端数据库
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getDB } from '../db/database';
import type { SteamStatus } from '../types/steam';
import { isTauri } from '../lib/tauri';

interface TrackerState {
  currentAppId: number | null;
  startTime: number | null;
  steamId: string | null;
}

interface UsePlaytimeTrackerResult {
  /** 是否正在追踪游戏 */
  isTracking: boolean;
  /** 当前追踪的游戏 AppID */
  currentAppId: number | null;
  /** 当前会话已过去的时间（秒） */
  elapsed: number;
  /** Steam 运行状态 */
  steamStatus: SteamStatus | null;
  /** 手动刷新状态 */
  refresh: () => Promise<void>;
}

const DEFAULT_CHECK_INTERVAL = 10000; // 10 秒

const EMPTY_STATE: TrackerState = {
  currentAppId: null,
  startTime: null,
  steamId: null,
};

/**
 * 结算一个已结束的会话：写入本地会话表并累加到后端。
 */
async function settleSession(session: TrackerState, endTime: number): Promise<void> {
  if (!session.currentAppId || !session.startTime) return;

  const duration = Math.round((endTime - session.startTime) / 1000);
  if (duration <= 0) return;

  const db = getDB();
  const localGame = await db.local_games.get(session.currentAppId);
  const appName = localGame?.name ?? `Game ${session.currentAppId}`;

  await db.playtime_sessions.add({
    appId: session.currentAppId,
    appName,
    steamId: session.steamId ?? '',
    startTime: session.startTime,
    endTime,
    duration,
    source: 'local-monitor',
    updatedAt: Date.now(),
  });

  // 累加本地时长到后端数据库（分钟）
  if (isTauri()) {
    try {
      const steamId = session.steamId || localStorage.getItem('steam_id') || '';
      if (steamId) {
        const durationMinutes = Math.round(duration / 60);
        await invoke('db_add_local_playtime', {
          steamId,
          appId: session.currentAppId,
          appName,
          durationMinutes,
        });
        console.info(
          `[PlaytimeTracker] 已累加 ${durationMinutes} 分钟到游戏 ${session.currentAppId}`,
        );
      }
    } catch (err) {
      console.warn('[PlaytimeTracker] 累加本地时长到后端失败:', err);
    }
  }
}

/**
 * 游戏时长追踪 Hook
 */
export function usePlaytimeTracker(): UsePlaytimeTrackerResult {
  const [state, setState] = useState<TrackerState>(EMPTY_STATE);
  const [steamStatus, setSteamStatus] = useState<SteamStatus | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const mountedRef = useRef(true);
  /** 用 ref 保存权威会话状态，避免 setInterval 闭包读到旧值 */
  const stateRef = useRef<TrackerState>(EMPTY_STATE);
  /** 串行化检测，防止上一次异步结算未完成时并发开新会话 */
  const busyRef = useRef(false);

  // 刷新 Steam 状态
  const refresh = useCallback(async () => {
    try {
      const status = await invoke<SteamStatus>('getSteamStatus');
      if (mountedRef.current) {
        setSteamStatus(status);
      }
    } catch (err) {
      console.error('Failed to get Steam status:', err);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 主检测循环
  useEffect(() => {
    const tick = async () => {
      if (!mountedRef.current || busyRef.current) return;
      busyRef.current = true;

      try {
        const status = await invoke<SteamStatus>('getSteamStatus');
        if (!mountedRef.current) return;
        setSteamStatus(status);

        const runningAppId = status.runningAppId ?? null;
        const prev = stateRef.current;

        if (runningAppId && runningAppId !== prev.currentAppId) {
          // 游戏切换或首次启动：先结算旧会话，再开启新会话
          if (prev.currentAppId && prev.startTime) {
            await settleSession(prev, Date.now());
          }
          const next: TrackerState = {
            currentAppId: runningAppId,
            startTime: Date.now(),
            steamId: status.activeUser ?? prev.steamId ?? null,
          };
          stateRef.current = next;
          setState(next);
          setElapsed(0);
        } else if (!runningAppId && prev.currentAppId && prev.startTime) {
          // 游戏停止 - 保存会话记录
          await settleSession(prev, Date.now());
          stateRef.current = EMPTY_STATE;
          setState(EMPTY_STATE);
          setElapsed(0);
        } else if (prev.startTime) {
          setElapsed(Math.round((Date.now() - prev.startTime) / 1000));
        }
      } catch (err) {
        console.error('PlaytimeTracker error:', err);
      } finally {
        busyRef.current = false;
      }
    };

    void tick();
    const checkInterval = setInterval(tick, DEFAULT_CHECK_INTERVAL);

    return () => {
      clearInterval(checkInterval);
    };
  }, []);

  return {
    isTracking: state.currentAppId !== null,
    currentAppId: state.currentAppId,
    elapsed,
    steamStatus,
    refresh,
  };
}
