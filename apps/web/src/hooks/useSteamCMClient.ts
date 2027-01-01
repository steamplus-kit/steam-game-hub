/**
 * Steam CM Protocol 客户端 Hook
 *
 * 封装 @steam/steam-client 的前端调用能力，提供：
 * - 登录/登出
 * - 游戏模拟运行状态
 * - 挂卡农场控制
 * - 状态轮询
 *
 * 该 Hook 仅在 Tauri 桌面应用中实际工作，浏览器环境中会返回不可用状态。
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { isTauri } from '../lib/tauri';
import type {
  SteamConnectionStatus,
  CardFarmConfig,
  CardFarmState,
  FarmableGame,
} from '@steam/steam-client/types';
import {
  steamCMLogin,
  steamCMLogout,
  steamCMSimulateGames,
  steamCMStopGames,
  steamCMStartFarming,
  steamCMStopFarming,
  steamCMPauseFarming,
  steamCMResumeFarming,
  steamCMGetStatus,
  steamCMGetProductInfo,
  type SteamCMClientConfig,
  type SteamCMStatus,
} from '../services/steam-cm-client';

export interface UseSteamCMClientOptions {
  /** 状态轮询间隔（毫秒，默认 5000） */
  pollInterval?: number;
  /** 是否在登录后自动开始轮询 */
  autoPoll?: boolean;
}

export interface UseSteamCMClientReturn {
  /** 是否可用（Tauri 环境） */
  isAvailable: boolean;
  /** 当前状态 */
  status: SteamConnectionStatus;
  /** Steam ID */
  steamId: string | null;
  /** 账号名 */
  accountName: string | null;
  /** 当前模拟运行的 AppID */
  activeAppIds: number[];
  /** 挂卡农场状态 */
  farmState: CardFarmState | null;
  /** 错误信息 */
  error: string | null;
  /** 是否正在登录 */
  isLoggingIn: boolean;
  /** 是否已登录 */
  isLoggedOn: boolean;

  /** 登录 */
  login: (config: SteamCMClientConfig) => Promise<boolean>;
  /** 登出 */
  logout: () => Promise<void>;
  /** 模拟运行游戏 */
  simulateGames: (appids: number[]) => Promise<void>;
  /** 停止游戏模拟 */
  stopGames: (appids?: number[]) => Promise<void>;
  /** 开始挂卡 */
  startFarming: (queue: FarmableGame[], config?: CardFarmConfig) => Promise<void>;
  /** 停止挂卡 */
  stopFarming: () => Promise<void>;
  /** 暂停挂卡 */
  pauseFarming: () => Promise<void>;
  /** 恢复挂卡 */
  resumeFarming: () => Promise<void>;
  /** 手动刷新状态 */
  refreshStatus: () => Promise<void>;
  /** 查询 PICS/Depot 信息 */
  getProductInfo: (appids: number[]) => Promise<Record<number, Record<string, unknown>>>;
}

export function useSteamCMClient(
  options: UseSteamCMClientOptions = {}
): UseSteamCMClientReturn {
  const { pollInterval = 5000, autoPoll = true } = options;
  const [state, setState] = useState<SteamCMStatus>({
    status: 'disconnected',
    steamId: null,
    accountName: null,
    activeAppIds: [],
    farmState: null,
    error: null,
  });
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isAvailable = isTauri();
  const isLoggedOn = state.status === 'loggedOn';

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!isAvailable) return;
    try {
      const status = await steamCMGetStatus();
      setState(status);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setState((prev) => ({ ...prev, status: 'error', error: message }));
    }
  }, [isAvailable]);

  const startPolling = useCallback(() => {
    stopPolling();
    if (!isAvailable || !autoPoll) return;
    pollTimerRef.current = setInterval(() => {
      void refreshStatus();
    }, pollInterval);
  }, [isAvailable, autoPoll, pollInterval, refreshStatus, stopPolling]);

  useEffect(() => {
    if (isLoggedOn && autoPoll) {
      startPolling();
    } else {
      stopPolling();
    }
    return () => stopPolling();
  }, [isLoggedOn, autoPoll, startPolling, stopPolling]);

  const login = useCallback(async (config: SteamCMClientConfig): Promise<boolean> => {
    if (!isAvailable) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: 'Steam CM Protocol 功能仅在 Tauri 桌面应用中可用',
      }));
      return false;
    }

    setIsLoggingIn(true);
    try {
      const result = await steamCMLogin(config);
      if (result.success) {
        await refreshStatus();
        return true;
      }
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: result.error || '登录失败',
      }));
      return false;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setState((prev) => ({ ...prev, status: 'error', error: message }));
      return false;
    } finally {
      setIsLoggingIn(false);
    }
  }, [isAvailable, refreshStatus]);

  const logout = useCallback(async () => {
    if (!isAvailable) return;
    await steamCMLogout();
    stopPolling();
    setState({
      status: 'disconnected',
      steamId: null,
      accountName: null,
      activeAppIds: [],
      farmState: null,
      error: null,
    });
  }, [isAvailable, stopPolling]);

  const simulateGames = useCallback(async (appids: number[]) => {
    if (!isAvailable || !isLoggedOn) return;
    await steamCMSimulateGames(appids);
    await refreshStatus();
  }, [isAvailable, isLoggedOn, refreshStatus]);

  const stopGames = useCallback(async (appids?: number[]) => {
    if (!isAvailable) return;
    await steamCMStopGames(appids);
    await refreshStatus();
  }, [isAvailable, refreshStatus]);

  const startFarming = useCallback(async (queue: FarmableGame[], config?: CardFarmConfig) => {
    if (!isAvailable || !isLoggedOn) return;
    await steamCMStartFarming(queue, config);
    await refreshStatus();
  }, [isAvailable, isLoggedOn, refreshStatus]);

  const stopFarming = useCallback(async () => {
    if (!isAvailable) return;
    await steamCMStopFarming();
    await refreshStatus();
  }, [isAvailable, refreshStatus]);

  const pauseFarming = useCallback(async () => {
    if (!isAvailable) return;
    await steamCMPauseFarming();
    await refreshStatus();
  }, [isAvailable, refreshStatus]);

  const resumeFarming = useCallback(async () => {
    if (!isAvailable) return;
    await steamCMResumeFarming();
    await refreshStatus();
  }, [isAvailable, refreshStatus]);

  const getProductInfo = useCallback(async (appids: number[]) => {
    if (!isAvailable || !isLoggedOn) return {};
    try {
      return await steamCMGetProductInfo(appids);
    } catch (err) {
      setState((prev) => ({
        ...prev,
        error: `获取产品信息失败: ${err instanceof Error ? err.message : String(err)}`,
      }));
      return {};
    }
  }, [isAvailable, isLoggedOn]);

  return {
    isAvailable,
    status: state.status,
    steamId: state.steamId,
    accountName: state.accountName,
    activeAppIds: state.activeAppIds,
    farmState: state.farmState,
    error: state.error,
    isLoggingIn,
    isLoggedOn,
    login,
    logout,
    simulateGames,
    stopGames,
    startFarming,
    stopFarming,
    pauseFarming,
    resumeFarming,
    refreshStatus,
    getProductInfo,
  };
}
