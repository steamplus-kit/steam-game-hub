/**
 * Steam 认证 React Hook
 *
 * 提供与本地 Steam 认证服务的连接和状态管理
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { SteamAuthenticatedClient } from '../services/steam-authenticated-client.js';

/** 认证状态 */
export interface AuthStatus {
  isLoggedIn: boolean;
  steamId?: string;
  accountName?: string;
  isAccessTokenValid: boolean;
  accessTokenRemaining?: number;
  refreshTokenRemaining?: number;
  lastUpdated?: number;
  guardCode?: string;
  guardCodeRemaining?: number;
}

/** Web Cookie */
export interface WebCookies {
  steamLoginSecure: string;
  sessionid: string;
}

/** WebSocket 消息 */
export interface WsMessage {
  type: string;
  data?: unknown;
  timestamp: number;
}

/** Hook 配置 */
export interface UseSteamAuthConfig {
  /** HTTP API 地址 */
  apiBaseUrl?: string;
  /** WebSocket 地址 */
  wsUrl?: string;
  /** 是否自动连接 */
  autoConnect?: boolean;
  /** 重连间隔（毫秒） */
  reconnectInterval?: number;
}

/** Hook 返回值 */
export interface UseSteamAuthReturn {
  /** 认证状态 */
  authStatus: AuthStatus | null;
  /** 是否已连接到认证服务 */
  isConnected: boolean;
  /** 是否正在加载 */
  isLoading: boolean;
  /** 错误信息 */
  error: string | null;
  /** 登录 */
  login: (username: string, password: string, sharedSecret?: string) => Promise<boolean>;
  /** 登出 */
  logout: () => Promise<void>;
  /** 获取 Web Cookie */
  getWebCookies: () => Promise<WebCookies | null>;
  /** 刷新 Token */
  refreshToken: () => Promise<boolean>;
  /** 连接到认证服务 */
  connect: () => void;
  /** 断开连接 */
  disconnect: () => void;
  /** 认证增强客户端（登录后可用） */
  authenticatedClient: SteamAuthenticatedClient | null;
}

/** 默认配置 */
const DEFAULT_CONFIG: Required<UseSteamAuthConfig> = {
  apiBaseUrl: 'http://127.0.0.1:9876',
  wsUrl: 'ws://127.0.0.1:9877',
  autoConnect: true,
  reconnectInterval: 5000,
};

/**
 * Steam 认证 Hook
 */
export function useSteamAuth(config?: UseSteamAuthConfig): UseSteamAuthReturn {
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const authClientRef = useRef<SteamAuthenticatedClient | null>(null);
  /** 保存最新消息处理器，避免 WebSocket 回调捕获陈旧闭包 */
  const handleWsMessageRef = useRef<(message: WsMessage) => void>(() => {});

  // ==================== 认证增强客户端 ====================

  /** 创建或获取认证增强客户端（登录后可用） */
  const authenticatedClient = useMemo(() => {
    if (authStatus?.isLoggedIn) {
      if (!authClientRef.current) {
        authClientRef.current = new SteamAuthenticatedClient(mergedConfig.apiBaseUrl);
      }
      return authClientRef.current;
    }
    authClientRef.current = null;
    return null;
  }, [authStatus?.isLoggedIn, mergedConfig.apiBaseUrl]);

  // ==================== API 调用 ====================

  /**
   * 获取认证状态
   */
  const fetchAuthStatus = useCallback(async (): Promise<AuthStatus | null> => {
    try {
      const response = await fetch(`${mergedConfig.apiBaseUrl}/api/auth/status`);
      const data = await response.json();

      if (data.success) {
        return data.data as AuthStatus;
      }
      return null;
    } catch {
      return null;
    }
  }, [mergedConfig.apiBaseUrl]);

  /**
   * 登录
   */
  const login = useCallback(
    async (username: string, password: string, sharedSecret?: string): Promise<boolean> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch(`${mergedConfig.apiBaseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, sharedSecret }),
        });

        const data = await response.json();

        if (data.success) {
          setAuthStatus(data.authStatus ?? null);
          return true;
        }

        setError(data.error ?? '登录失败');
        return false;
      } catch (err) {
        const message = err instanceof Error ? err.message : '网络错误';
        setError(message);
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [mergedConfig.apiBaseUrl]
  );

  /**
   * 登出
   */
  const logout = useCallback(async (): Promise<void> => {
    setIsLoading(true);

    try {
      await fetch(`${mergedConfig.apiBaseUrl}/api/auth/logout`, {
        method: 'POST',
      });

      setAuthStatus(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : '登出失败';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [mergedConfig.apiBaseUrl]);

  /**
   * 获取 Web Cookie
   */
  const getWebCookies = useCallback(async (): Promise<WebCookies | null> => {
    try {
      const response = await fetch(`${mergedConfig.apiBaseUrl}/api/auth/cookies`);
      const data = await response.json();

      if (data.success) {
        return data.data as WebCookies;
      }

      setError(data.error ?? '获取 Cookie 失败');
      return null;
    } catch (err) {
      const message = err instanceof Error ? err.message : '网络错误';
      setError(message);
      return null;
    }
  }, [mergedConfig.apiBaseUrl]);

  /**
   * 刷新 Token
   */
  const refreshToken = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch(`${mergedConfig.apiBaseUrl}/api/auth/refresh`, {
        method: 'POST',
      });

      const data = await response.json();

      if (data.success) {
        // 刷新状态
        const status = await fetchAuthStatus();
        if (status) {
          setAuthStatus(status);
        }
        return true;
      }

      setError(data.error ?? '刷新失败');
      return false;
    } catch (err) {
      const message = err instanceof Error ? err.message : '网络错误';
      setError(message);
      return false;
    }
  }, [mergedConfig.apiBaseUrl, fetchAuthStatus]);

  // ==================== WebSocket 连接 ====================

  /**
   * 连接 WebSocket
   */
  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    try {
      const ws = new WebSocket(mergedConfig.wsUrl);

      ws.onopen = () => {
        setIsConnected(true);
        setError(null);
        reconnectAttemptRef.current = 0;
        console.log('[SteamAuth] WebSocket 已连接');

        // 清除重连定时器
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data) as WsMessage;
          handleWsMessageRef.current(message);
        } catch {
          // 忽略无效消息
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        wsRef.current = null;
        console.log('[SteamAuth] WebSocket 已断开');

        // 自动重连：指数退避，上限 60 秒，避免服务未启动时的重连风暴
        if (mergedConfig.reconnectInterval > 0) {
          const attempt = reconnectAttemptRef.current++;
          const delay = Math.min(
            mergedConfig.reconnectInterval * 2 ** attempt,
            60_000,
          );
          reconnectTimerRef.current = setTimeout(() => {
            connect();
          }, delay);
        }
      };

      ws.onerror = (error) => {
        console.error('[SteamAuth] WebSocket 错误:', error);
        setError('WebSocket 连接错误');
      };

      wsRef.current = ws;
    } catch (err) {
      const message = err instanceof Error ? err.message : '连接失败';
      setError(message);
    }
  }, [mergedConfig.wsUrl, mergedConfig.reconnectInterval]);

  /**
   * 断开 WebSocket
   */
  const disconnect = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    setIsConnected(false);
  }, []);

  /**
   * 处理 WebSocket 消息
   */
  const handleWsMessage = useCallback((message: WsMessage) => {
    switch (message.type) {
      case 'auth_state_changed':
        setAuthStatus(message.data as AuthStatus);
        break;

      case 'token_refreshed':
        // Token 刷新后重新获取状态
        fetchAuthStatus().then((status) => {
          if (status) {
            setAuthStatus(status);
          }
        });
        break;

      case 'guard_code_updated':
        // 服务端广播只下发剩余时间（脱敏），验证码本体通过受保护接口获取
        setAuthStatus((prev) => {
          if (!prev) return prev;
          const data = message.data as { code?: string | null; remaining: number };
          if (data.code) {
            return {
              ...prev,
              guardCode: data.code,
              guardCodeRemaining: data.remaining,
            };
          }
          return { ...prev, guardCodeRemaining: data.remaining };
        });
        {
          const data = message.data as { code?: string | null; remaining: number };
          if (!data.code) {
            fetch(`${mergedConfig.apiBaseUrl}/api/auth/guard-code`)
              .then((res) => res.json())
              .then((payload: { success?: boolean; data?: { code: string; remaining: number } }) => {
                if (payload.success && payload.data) {
                  setAuthStatus((prev) =>
                    prev
                      ? {
                          ...prev,
                          guardCode: payload.data!.code,
                          guardCodeRemaining: payload.data!.remaining,
                        }
                      : prev,
                  );
                }
              })
              .catch(() => {
                // 静默失败：验证码接口不可用时保持旧值
              });
          }
        }
        break;

      case 'error':
        setError((message.data as { message?: string })?.message ?? '未知错误');
        break;

      case 'connected':
        console.log('[SteamAuth] 已连接到认证服务');
        break;

      case 'pong':
        // 心跳响应
        break;
    }
  }, [fetchAuthStatus, mergedConfig.apiBaseUrl]);

  useEffect(() => {
    handleWsMessageRef.current = handleWsMessage;
  }, [handleWsMessage]);

  // ==================== 生命周期 ====================

  /**
   * 初始化
   */
  useEffect(() => {
    // 获取初始状态
    fetchAuthStatus().then((status) => {
      if (status) {
        setAuthStatus(status);
      }
    });

    // 自动连接
    if (mergedConfig.autoConnect) {
      connect();
    }

    return () => {
      disconnect();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * 心跳定时器
   */
  useEffect(() => {
    if (!isConnected) return;

    const heartbeatInterval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30000);

    return () => {
      clearInterval(heartbeatInterval);
    };
  }, [isConnected]);

  return {
    authStatus,
    isConnected,
    isLoading,
    error,
    login,
    logout,
    getWebCookies,
    refreshToken,
    connect,
    disconnect,
    authenticatedClient,
  };
}

/**
 * 注入 Steam Cookie 到浏览器
 */
export function injectSteamCookies(cookies: WebCookies): void {
  const { steamLoginSecure, sessionid } = cookies;

  // 设置 Cookie（注意：实际使用时需要考虑 SameSite 和 Secure 属性）
  document.cookie = `steamLoginSecure=${steamLoginSecure}; path=/; domain=.steampowered.com; SameSite=None; Secure`;
  document.cookie = `sessionid=${sessionid}; path=/; domain=.steampowered.com; SameSite=None; Secure`;
  document.cookie = `steamLoginSecure=${steamLoginSecure}; path=/; domain=.steamcommunity.com; SameSite=None; Secure`;
  document.cookie = `sessionid=${sessionid}; path=/; domain=.steamcommunity.com; SameSite=None; Secure`;

  console.log('[SteamAuth] Cookie 已注入');
}

export default useSteamAuth;
