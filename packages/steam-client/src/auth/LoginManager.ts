/**
 * Steam 登录管理器
 *
 * 封装 node-steam-user 的登录流程，支持：
 * - 账号密码登录
 * - Refresh Token 登录（推荐）
 * - Steam Guard / 2FA 验证码处理
 * - 自动重连配置
 */

import SteamUser from 'steam-user';
import type {
  SteamCredentials,
  LoginResult,
  SteamClientOptions,
} from '../types/index.js';

export interface LoginManagerConfig {
  credentials: SteamCredentials;
  options?: SteamClientOptions;
  /**
   * Steam Guard 验证码回调
   * 当需要邮箱验证码或 2FA 验证码时调用
   */
  onSteamGuard?: (
    domain: string | null,
    lastCodeWrong: boolean
  ) => Promise<string>;
}

/**
 * 登录管理器
 *
 * 负责处理 Steam CM Protocol 的登录生命周期。
 */
export class LoginManager {
  private user: SteamUser;
  private config: LoginManagerConfig;

  constructor(config: LoginManagerConfig) {
    this.config = config;
    this.user = new SteamUser(this.buildUserOptions(config.options));
    this.attachEventHandlers();
  }

  /**
   * 获取底层 SteamUser 实例
   */
  getUser(): SteamUser {
    return this.user;
  }

  /**
   * 执行登录
   *
   * @returns Promise<LoginResult> 登录结果
   */
  async login(): Promise<LoginResult> {
    const { accountName, password, refreshToken } = this.config.credentials;

    if (!refreshToken && (!accountName || !password)) {
      return {
        success: false,
        error: '必须提供 refreshToken 或 accountName + password',
      };
    }

    return new Promise<LoginResult>((resolve) => {
      const cleanup = () => {
        this.user.off('loggedOn', onLoggedOn);
        this.user.off('error', onError);
        this.user.off('disconnected', onDisconnected);
      };

      const onLoggedOn = () => {
        cleanup();
        const steamId = this.user.steamID?.getSteamID64();
        resolve({
          success: true,
          steamId,
          accountName: this.user.accountInfo?.name || accountName,
        });
      };

      const onError = (err: Error) => {
        cleanup();
        resolve({
          success: false,
          error: err.message,
        });
      };

      const onDisconnected = (_eresult: number, msg?: string) => {
        cleanup();
        resolve({
          success: false,
          error: msg || '连接已断开',
        });
      };

      this.user.once('loggedOn', onLoggedOn);
      this.user.once('error', onError);
      this.user.once('disconnected', onDisconnected);

      // 设置登录超时
      setTimeout(() => {
        cleanup();
        // 超时后主动断开连接，防止后台继续尝试
        try { this.user.logOff(); } catch {}
        resolve({
          success: false,
          error: '登录超时（60秒）',
        });
      }, 60_000);

      this.user.logOn({
        accountName,
        password,
        refreshToken,
      });
    });
  }

  /**
   * 登出
   */
  logout(): void {
    this.user.logOff();
  }

  /**
   * 构建 SteamUser 选项
   */
  private buildUserOptions(options?: SteamClientOptions): Record<string, unknown> {
    const opts: Record<string, unknown> = {
      autoRelogin: options?.autoRelogin ?? true,
      enablePicsCache: false,
      changelistUpdateInterval: 0,
    };

    if (options?.dataDirectory !== undefined) {
      opts.dataDirectory = options.dataDirectory;
    }
    if (options?.protocol) {
      opts.protocol = options.protocol;
    }
    if (options?.localAddress !== undefined) {
      opts.localAddress = options.localAddress;
    }
    if (options?.localPort !== undefined) {
      opts.localPort = options.localPort;
    }
    if (options?.httpProxy) {
      opts.httpProxy = options.httpProxy;
    }
    if (options?.socksProxy) {
      opts.socksProxy = options.socksProxy;
    }
    if (options?.webCompatibilityMode) {
      opts.webCompatibilityMode = true;
    }
    if (options?.language) {
      opts.language = options.language;
    }

    return opts;
  }

  /**
   * 附加事件处理器
   */
  private attachEventHandlers(): void {
    // Steam Guard 验证码处理
    this.user.on('steamGuard', async (domain, callback, lastCodeWrong) => {
      if (!this.config.onSteamGuard) {
        callback('');
        return;
      }

      try {
        const code = await this.config.onSteamGuard(domain, lastCodeWrong);
        callback(code);
      } catch {
        callback('');
      }
    });
  }
}
