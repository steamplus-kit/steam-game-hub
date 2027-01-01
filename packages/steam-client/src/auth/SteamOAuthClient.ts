/**
 * Steam OAuth 客户端
 *
 * 实现基于新版 OAuth API 的 Steam 登录流程
 * 参考: SteamGuard.py 的 steam_login_with_tokens()
 */

import { createPublicKey, publicEncrypt, constants as cryptoConstants } from 'node:crypto';
import { SteamAuthenticator } from './SteamAuthenticator.js';

/** Steam API 基础 URL */
const STEAM_API_BASE = 'https://api.steampowered.com';

/** RSA 公钥响应 */
interface RSAPublicKeyResponse {
  response: {
    publickey_mod: string;
    publickey_exp: string;
    timestamp: string;
  };
}

/** 认证会话响应 */
interface AuthSessionResponse {
  response: {
    client_id: string;
    request_id: string;
    steamid: string;
    allowed_confirmations: Array<{
      confirmation_type: number;
    }>;
  };
}

/** 认证状态轮询响应 */
interface PollAuthResponse {
  response: {
    access_token?: string;
    refresh_token?: string;
  };
}

/** 登录结果 */
export interface OAuthLoginResult {
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  steamId?: string;
  error?: string;
  needTwoFactor?: boolean;
  needEmailCode?: boolean;
}

/** OAuth 登录配置 */
export interface SteamOAuthClientConfig {
  /** 用户名 */
  username: string;
  /** 密码 */
  password: string;
  /** Steam Guard 共享密钥 (用于 2FA) */
  sharedSecret?: string;
  /** 是否记住登录 */
  rememberLogin?: boolean;
  /** 平台类型 (默认 2 = Mobile) */
  platformType?: number;
}

/**
 * Steam OAuth 客户端类
 */
export class SteamOAuthClient {
  private authenticator?: SteamAuthenticator;
  private session: typeof fetch;

  constructor(authenticator?: SteamAuthenticator) {
    this.authenticator = authenticator;
    this.session = fetch;
  }

  /**
   * 执行完整的 OAuth 登录流程
   */
  async login(config: SteamOAuthClientConfig): Promise<OAuthLoginResult> {
    try {
      // Step 1: 获取 RSA 公钥
      const rsaResult = await this.getRSAPublicKey(config.username);
      if (!rsaResult.success) {
        return { success: false, error: rsaResult.error };
      }

      // Step 2: RSA 加密密码
      const encryptedPassword = await this.encryptPassword(
        config.password,
        rsaResult.publicKeyMod!,
        rsaResult.publicKeyExp!
      );

      // Step 3: 发起认证会话
      const sessionResult = await this.beginAuthSession({
        accountName: config.username,
        encryptedPassword,
        encryptionTimestamp: rsaResult.timestamp!,
        rememberLogin: config.rememberLogin ?? false,
        platformType: config.platformType ?? 2,
      });

      if (!sessionResult.success) {
        return { success: false, error: sessionResult.error };
      }

      // Step 4: 处理 2FA
      if (sessionResult.needTwoFactor) {
        if (!this.authenticator) {
          return {
            success: false,
            needTwoFactor: true,
            error: '需要 Steam Guard 验证码，但未配置认证器',
          };
        }

        const guardCode = await this.authenticator.generateSteamGuardCode();
        const updateResult = await this.updateAuthSessionWithGuardCode(
          sessionResult.clientId!,
          sessionResult.steamId!,
          guardCode
        );

        if (!updateResult.success) {
          return { success: false, error: updateResult.error };
        }
      }

      // Step 5: 轮询认证结果
      const pollResult = await this.pollAuthSessionStatus(
        sessionResult.clientId!,
        sessionResult.requestId!
      );

      if (!pollResult.success) {
        return { success: false, error: pollResult.error };
      }

      return {
        success: true,
        accessToken: pollResult.accessToken,
        refreshToken: pollResult.refreshToken,
        steamId: sessionResult.steamId,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误',
      };
    }
  }

  /**
   * 刷新 AccessToken
   */
  async refreshAccessToken(refreshToken: string, steamId: string): Promise<string | null> {
    try {
      const response = await this.session(
        `${STEAM_API_BASE}/IAuthenticationService/GenerateAccessTokenForApp/v1/`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            refresh_token: refreshToken,
            steamid: steamId,
          }).toString(),
          signal: AbortSignal.timeout(30000),
        }
      );

      if (!response.ok) {
        return null;
      }

      const data = await response.json() as { response?: { access_token?: string } };
      return data.response?.access_token ?? null;
    } catch {
      return null;
    }
  }

  /**
   * 生成 Web 登录 Cookie
   */
  static generateWebCookies(steamId: string, accessToken: string): {
    steamLoginSecure: string;
    sessionid: string;
  } {
    const sessionId = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    return {
      steamLoginSecure: `${steamId}%7C%7C${accessToken}`,
      sessionid: sessionId,
    };
  }

  /**
   * 检查 JWT Token 是否过期
   */
  static isTokenExpired(token: string): boolean {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return true;

      // Base64 URL 解码
      let payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padding = 4 - (payload.length % 4);
      if (padding !== 4) {
        payload += '='.repeat(padding);
      }

      const payloadBytes = Buffer.from(payload, 'base64');
      const payloadData = JSON.parse(payloadBytes.toString('utf-8'));

      const expTime = payloadData.exp ?? 0;
      const currentTime = Math.floor(Date.now() / 1000);

      return currentTime > expTime;
    } catch {
      return true;
    }
  }

  /**
   * 从 JWT Token 解析 Steam ID
   */
  static parseSteamIdFromToken(token: string): string | null {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;

      let payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padding = 4 - (payload.length % 4);
      if (padding !== 4) {
        payload += '='.repeat(padding);
      }

      const payloadBytes = Buffer.from(payload, 'base64');
      const payloadData = JSON.parse(payloadBytes.toString('utf-8'));

      return payloadData.sub ?? null;
    } catch {
      return null;
    }
  }

  // ==================== 私有方法 ====================

  /**
   * 获取 RSA 公钥
   */
  private async getRSAPublicKey(accountName: string): Promise<{
    success: boolean;
    publicKeyMod?: string;
    publicKeyExp?: string;
    timestamp?: string;
    error?: string;
  }> {
    try {
      const response = await this.session(
        `${STEAM_API_BASE}/IAuthenticationService/GetPasswordRSAPublicKey/v1/?account_name=${encodeURIComponent(accountName)}`,
        { signal: AbortSignal.timeout(15000) }
      );

      if (!response.ok) {
        return { success: false, error: `获取 RSA 公钥失败: HTTP ${response.status}` };
      }

      const data = await response.json() as RSAPublicKeyResponse;
      const { publickey_mod, publickey_exp, timestamp } = data.response;

      if (!publickey_mod || !publickey_exp) {
        return { success: false, error: 'RSA 公钥响应格式错误' };
      }

      return {
        success: true,
        publicKeyMod: publickey_mod,
        publicKeyExp: publickey_exp,
        timestamp,
      };
    } catch (error) {
      return {
        success: false,
        error: `获取 RSA 公钥异常: ${error instanceof Error ? error.message : '未知错误'}`,
      };
    }
  }

  /**
   * RSA 加密密码
   *
   * 注意: 浏览器环境需要使用 Web Crypto API 或第三方库
   * 这里使用 Node.js 的 crypto 模块
   */
  private async encryptPassword(password: string, modHex: string, expHex: string): Promise<string> {
    const mod = BigInt(`0x${modHex}`);
    const exp = BigInt(`0x${expHex}`);

    // 构建 RSA 公钥 (PKCS#1 DER 格式)
    const modBuffer = this.bigIntToBuffer(mod);
    const expBuffer = this.bigIntToBuffer(exp);

    // 手动构建 DER 编码的公钥
    const publicKeyDer = this.buildRSAPublicKeyDER(modBuffer, expBuffer);

    const publicKey = createPublicKey({
      key: publicKeyDer,
      format: 'der',
      type: 'spki',
    });

    const encrypted = publicEncrypt(
      {
        key: publicKey,
        padding: cryptoConstants.RSA_PKCS1_PADDING,
      },
      Buffer.from(password, 'utf-8')
    );

    return encrypted.toString('base64');
  }

  /**
   * 发起认证会话
   */
  private async beginAuthSession(params: {
    accountName: string;
    encryptedPassword: string;
    encryptionTimestamp: string;
    rememberLogin: boolean;
    platformType: number;
  }): Promise<{
    success: boolean;
    clientId?: string;
    requestId?: string;
    steamId?: string;
    needTwoFactor?: boolean;
    needEmailCode?: boolean;
    error?: string;
  }> {
    try {
      const body = new URLSearchParams({
        account_name: params.accountName,
        encrypted_password: params.encryptedPassword,
        encryption_timestamp: params.encryptionTimestamp,
        remember_login: params.rememberLogin ? 'true' : 'false',
        platform_type: params.platformType.toString(),
        persistence: '1',
        website_id: 'Mobile',
      });

      const response = await this.session(
        `${STEAM_API_BASE}/IAuthenticationService/BeginAuthSessionViaCredentials/v1/`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
          signal: AbortSignal.timeout(30000),
        }
      );

      if (!response.ok) {
        return { success: false, error: `发起认证会话失败: HTTP ${response.status}` };
      }

      const data = await response.json() as AuthSessionResponse;
      const { client_id, request_id, steamid, allowed_confirmations } = data.response;

      if (!client_id || !request_id) {
        return { success: false, error: '认证会话响应格式错误' };
      }

      // 检查是否需要 2FA
      const needTwoFactor = allowed_confirmations?.some(c => c.confirmation_type === 3) ?? false;
      const needEmailCode = allowed_confirmations?.some(c => c.confirmation_type === 2) ?? false;

      return {
        success: true,
        clientId: client_id,
        requestId: request_id,
        steamId: steamid,
        needTwoFactor,
        needEmailCode,
      };
    } catch (error) {
      return {
        success: false,
        error: `发起认证会话异常: ${error instanceof Error ? error.message : '未知错误'}`,
      };
    }
  }

  /**
   * 提交 Steam Guard 验证码
   */
  private async updateAuthSessionWithGuardCode(
    clientId: string,
    steamId: string,
    code: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const body = new URLSearchParams({
        client_id: clientId,
        steamid: steamId,
        code,
        code_type: '3', // 3 = Device (2FA)
      });

      const response = await this.session(
        `${STEAM_API_BASE}/IAuthenticationService/UpdateAuthSessionWithSteamGuardCode/v1/`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
          signal: AbortSignal.timeout(30000),
        }
      );

      if (!response.ok) {
        return { success: false, error: `提交验证码失败: HTTP ${response.status}` };
      }

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: `提交验证码异常: ${error instanceof Error ? error.message : '未知错误'}`,
      };
    }
  }

  /**
   * 轮询认证状态
   */
  private async pollAuthSessionStatus(
    clientId: string,
    requestId: string,
    maxAttempts: number = 30
  ): Promise<{
    success: boolean;
    accessToken?: string;
    refreshToken?: string;
    error?: string;
  }> {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        await new Promise(resolve => setTimeout(resolve, 1000));

        const body = new URLSearchParams({
          client_id: clientId,
          request_id: requestId,
        });

        const response = await this.session(
          `${STEAM_API_BASE}/IAuthenticationService/PollAuthSessionStatus/v1/`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
            signal: AbortSignal.timeout(15000),
          }
        );

        if (!response.ok) continue;

        const data = await response.json() as PollAuthResponse;
        const { access_token, refresh_token } = data.response ?? {};

        if (access_token && refresh_token) {
          return {
            success: true,
            accessToken: access_token,
            refreshToken: refresh_token,
          };
        }
      } catch {
        // 继续轮询
      }
    }

    return { success: false, error: '认证轮询超时' };
  }

  /**
   * BigInt 转 Buffer
   */
  private bigIntToBuffer(value: bigint): Buffer {
    const hex = value.toString(16);
    const paddedHex = hex.length % 2 ? '0' + hex : hex;
    return Buffer.from(paddedHex, 'hex');
  }

  /**
   * 构建 RSA 公钥 DER 编码 (PKCS#1 -> SPKI)
   */
  private buildRSAPublicKeyDER(modBuffer: Buffer, expBuffer: Buffer): Buffer {
    // PKCS#1 RSAPublicKey 格式
    const rsaPublicKey = this.encodeSequence([
      this.encodeInteger(modBuffer),
      this.encodeInteger(expBuffer),
    ]);

    // SPKI SubjectPublicKeyInfo 格式
    const algorithm = this.encodeSequence([
      Buffer.from('06092a864886f70d0101010500', 'hex'), // rsaEncryption OID + NULL
    ]);

    const spki = this.encodeSequence([
      algorithm,
      this.encodeBitString(rsaPublicKey),
    ]);

    return spki;
  }

  /**
   * DER 编码: SEQUENCE
   */
  private encodeSequence(contents: Buffer[]): Buffer {
    const data = Buffer.concat(contents);
    return this.encodeTL(0x30, data);
  }

  /**
   * DER 编码: INTEGER
   */
  private encodeInteger(value: Buffer): Buffer {
    // 确保正整数的最高位为 0
    const needsPadding = value[0] & 0x80;
    const padded = needsPadding
      ? Buffer.concat([Buffer.from([0x00]), value])
      : value;
    return this.encodeTL(0x02, padded);
  }

  /**
   * DER 编码: BIT STRING
   */
  private encodeBitString(value: Buffer): Buffer {
    const data = Buffer.concat([Buffer.from([0x00]), value]); // 0 unused bits
    return this.encodeTL(0x03, data);
  }

  /**
   * DER 编码: Tag-Length
   */
  private encodeTL(tag: number, data: Buffer): Buffer {
    const length = data.length;
    let lengthBytes: Buffer;

    if (length < 0x80) {
      lengthBytes = Buffer.from([length]);
    } else if (length < 0x100) {
      lengthBytes = Buffer.from([0x81, length]);
    } else {
      lengthBytes = Buffer.from([0x82, (length >> 8) & 0xff, length & 0xff]);
    }

    return Buffer.concat([Buffer.from([tag]), lengthBytes, data]);
  }
}

/**
 * 创建 Steam OAuth 客户端实例
 */
export function createSteamOAuthClient(authenticator?: SteamAuthenticator): SteamOAuthClient {
  return new SteamOAuthClient(authenticator);
}
