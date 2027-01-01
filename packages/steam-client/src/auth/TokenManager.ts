/**
 * Steam Token 管理器
 *
 * 负责 AccessToken / RefreshToken 的生命周期管理
 * - Token 存储与加载
 * - 过期检测与自动刷新
 * - Web Cookie 生成
 */

import { SteamOAuthClient } from './SteamOAuthClient.js';

/** 认证状态 */
export interface AuthState {
  /** Steam64 ID */
  steamId: string;
  /** Access Token */
  accessToken: string;
  /** Refresh Token */
  refreshToken: string;
  /** Access Token 过期时间 (Unix 时间戳) */
  accessTokenExpiresAt: number;
  /** Refresh Token 过期时间 (Unix 时间戳) */
  refreshTokenExpiresAt: number;
  /** 最后更新时间 */
  lastUpdated: number;
  /** 账户名 */
  accountName?: string;
}

/** Token 存储接口 */
export interface TokenStorage {
  /** 保存认证状态 */
  save(state: AuthState): Promise<void>;
  /** 加载认证状态 */
  load(): Promise<AuthState | null>;
  /** 清除认证状态 */
  clear(): Promise<void>;
}

/** 认证状态变更事件 */
export type AuthStateChangeEvent =
  | { type: 'login'; state: AuthState }
  | { type: 'logout' }
  | { type: 'token_refreshed'; state: AuthState }
  | { type: 'error'; error: string };

/** 事件监听器 */
export type AuthStateChangeListener = (event: AuthStateChangeEvent) => void;

/**
 * 内存存储实现
 */
export class MemoryTokenStorage implements TokenStorage {
  private state: AuthState | null = null;

  async save(state: AuthState): Promise<void> {
    this.state = { ...state };
  }

  async load(): Promise<AuthState | null> {
    return this.state ? { ...this.state } : null;
  }

  async clear(): Promise<void> {
    this.state = null;
  }
}

/**
 * Token 管理器配置
 */
export interface TokenManagerConfig {
  /** Token 存储实现 */
  storage?: TokenStorage;
  /** Token 刷新提前量（秒），默认 300 (5分钟) */
  refreshAheadSeconds?: number;
  /** 自动刷新间隔（毫秒），默认 60000 (1分钟) */
  autoRefreshIntervalMs?: number;
  /** 是否启用自动刷新 */
  enableAutoRefresh?: boolean;
}

/**
 * Token 管理器类
 */
export class TokenManager {
  private storage: TokenStorage;
  private oauthClient: SteamOAuthClient;
  private listeners: Set<AuthStateChangeListener> = new Set();
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private config: Required<TokenManagerConfig>;

  constructor(oauthClient: SteamOAuthClient, config?: TokenManagerConfig) {
    this.oauthClient = oauthClient;
    this.storage = config?.storage ?? new MemoryTokenStorage();
    this.config = {
      storage: this.storage,
      refreshAheadSeconds: config?.refreshAheadSeconds ?? 300,
      autoRefreshIntervalMs: config?.autoRefreshIntervalMs ?? 60_000,
      enableAutoRefresh: config?.enableAutoRefresh ?? true,
    };
  }

  /**
   * 初始化 - 从存储加载认证状态
   */
  async initialize(): Promise<boolean> {
    const state = await this.storage.load();
    if (!state) {
      return false;
    }

    // 检查 Refresh Token 是否过期
    if (this.isRefreshTokenExpired(state)) {
      await this.storage.clear();
      this.emitEvent({ type: 'logout' });
      return false;
    }

    // 启动自动刷新
    if (this.config.enableAutoRefresh) {
      this.startAutoRefresh();
    }

    return true;
  }

  /**
   * 使用 OAuth 登录结果设置认证状态
   */
  async setAuth(steamId: string, accessToken: string, refreshToken: string, accountName?: string): Promise<AuthState> {
    const state: AuthState = {
      steamId,
      accessToken,
      refreshToken,
      accessTokenExpiresAt: this.parseTokenExp(accessToken),
      refreshTokenExpiresAt: this.parseTokenExp(refreshToken),
      lastUpdated: Date.now(),
      accountName,
    };

    await this.storage.save(state);

    // 启动自动刷新
    if (this.config.enableAutoRefresh) {
      this.startAutoRefresh();
    }

    this.emitEvent({ type: 'login', state });
    return state;
  }

  /**
   * 登出
   */
  async logout(): Promise<void> {
    this.stopAutoRefresh();
    await this.storage.clear();
    this.emitEvent({ type: 'logout' });
  }

  /**
   * 获取当前有效的 AccessToken
   *
   * 如果即将过期，会自动刷新
   */
  async getAccessToken(): Promise<string | null> {
    const state = await this.storage.load();
    if (!state) {
      return null;
    }

    // 检查是否需要刷新
    if (this.shouldRefreshToken(state)) {
      const refreshed = await this.refreshTokens();
      if (refreshed) {
        return refreshed.accessToken;
      }
    }

    return state.accessToken;
  }

  /**
   * 获取当前认证状态
   */
  async getAuthState(): Promise<AuthState | null> {
    return this.storage.load();
  }

  /**
   * 获取 Web 登录所需的 Cookie
   */
  async getWebCookies(): Promise<{
    steamLoginSecure: string;
    sessionid: string;
  } | null> {
    const accessToken = await this.getAccessToken();
    const state = await this.storage.load();

    if (!accessToken || !state) {
      return null;
    }

    return SteamOAuthClient.generateWebCookies(state.steamId, accessToken);
  }

  /**
   * 检查是否已登录
   */
  async isLoggedIn(): Promise<boolean> {
    const state = await this.storage.load();
    return state !== null && !this.isRefreshTokenExpired(state);
  }

  /**
   * 手动刷新 Token
   */
  async refreshTokens(): Promise<AuthState | null> {
    const state = await this.storage.load();
    if (!state) {
      return null;
    }

    try {
      const newAccessToken = await this.oauthClient.refreshAccessToken(
        state.refreshToken,
        state.steamId
      );

      if (!newAccessToken) {
        // 刷新失败，可能 RefreshToken 也过期了
        await this.logout();
        this.emitEvent({ type: 'error', error: 'Token 刷新失败，请重新登录' });
        return null;
      }

      const newState: AuthState = {
        ...state,
        accessToken: newAccessToken,
        accessTokenExpiresAt: this.parseTokenExp(newAccessToken),
        lastUpdated: Date.now(),
      };

      await this.storage.save(newState);
      this.emitEvent({ type: 'token_refreshed', state: newState });

      return newState;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : '未知错误';
      this.emitEvent({ type: 'error', error: `Token 刷新异常: ${errorMsg}` });
      return null;
    }
  }

  /**
   * 添加认证状态变更监听器
   */
  addListener(listener: AuthStateChangeListener): void {
    this.listeners.add(listener);
  }

  /**
   * 移除认证状态变更监听器
   */
  removeListener(listener: AuthStateChangeListener): void {
    this.listeners.delete(listener);
  }

  /**
   * 获取剩余有效期信息
   */
  async getTokenExpiry(): Promise<{
    accessTokenRemaining: number;
    refreshTokenRemaining: number;
  } | null> {
    const state = await this.storage.load();
    if (!state) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    return {
      accessTokenRemaining: Math.max(0, state.accessTokenExpiresAt - now),
      refreshTokenRemaining: Math.max(0, state.refreshTokenExpiresAt - now),
    };
  }

  /**
   * 销毁 - 清理资源
   */
  destroy(): void {
    this.stopAutoRefresh();
    this.listeners.clear();
  }

  // ==================== 私有方法 ====================

  /**
   * 判断是否需要刷新 Token
   */
  private shouldRefreshToken(state: AuthState): boolean {
    const now = Math.floor(Date.now() / 1000);
    return state.accessTokenExpiresAt - now < this.config.refreshAheadSeconds;
  }

  /**
   * 判断 RefreshToken 是否过期
   */
  private isRefreshTokenExpired(state: AuthState): boolean {
    return SteamOAuthClient.isTokenExpired(state.refreshToken);
  }

  /**
   * 从 JWT Token 解析过期时间
   */
  private parseTokenExp(token: string): number {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return 0;

      let payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padding = 4 - (payload.length % 4);
      if (padding !== 4) {
        payload += '='.repeat(padding);
      }

      const payloadBytes = Buffer.from(payload, 'base64');
      const payloadData = JSON.parse(payloadBytes.toString('utf-8'));

      return payloadData.exp ?? 0;
    } catch {
      return 0;
    }
  }

  /**
   * 启动自动刷新定时器
   */
  private startAutoRefresh(): void {
    this.stopAutoRefresh();

    this.refreshTimer = setInterval(async () => {
      const state = await this.storage.load();
      if (state && this.shouldRefreshToken(state)) {
        await this.refreshTokens();
      }
    }, this.config.autoRefreshIntervalMs);
  }

  /**
   * 停止自动刷新定时器
   */
  private stopAutoRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  /**
   * 发送事件
   */
  private emitEvent(event: AuthStateChangeEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // 忽略监听器错误
      }
    }
  }
}

/**
 * 创建 Token 管理器实例
 */
export function createTokenManager(
  oauthClient: SteamOAuthClient,
  config?: TokenManagerConfig
): TokenManager {
  return new TokenManager(oauthClient, config);
}
