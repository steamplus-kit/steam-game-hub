/**
 * Steam 认证器 - TOTP 验证码生成
 *
 * 实现 Steam Guard 的基于时间的一次性密码（TOTP）算法
 * 参考: SteamAuth / SteamDesktopAuthenticator
 */

import * as crypto from 'crypto';

/** Steam Guard 验证码字符表 */
const STEAM_GUARD_CHARS = '23456789BCDFGHJKMNPQRTVWXY';

/** 时间同步缓存 */
let _steamTimeOffset: number | null = null;
let _lastTimeSync: number = 0;

/** Steam 认证器配置 */
export interface SteamAuthenticatorConfig {
  /** 共享密钥 (Base64 编码) */
  sharedSecret: string;
  /** 身份密钥 (Base64 编码, 用于交易确认) */
  identitySecret?: string;
  /** 设备 ID */
  deviceId?: string;
  /** Steam64 ID */
  steamId?: string;
}

/**
 * Steam 认证器类
 *
 * 负责生成 Steam Guard 验证码和处理交易确认签名
 */
export class SteamAuthenticator {
  private config: SteamAuthenticatorConfig;

  constructor(config: SteamAuthenticatorConfig) {
    this.config = config;
  }

  /**
   * 生成 Steam Guard 验证码
   *
   * @param timeOffset 时间偏移量（可选，用于手动调整）
   * @returns 5位 Steam Guard 验证码
   */
  async generateSteamGuardCode(timeOffset?: number): Promise<string> {
    const offset = timeOffset ?? (await this.getSteamTimeOffset());
    const timestamp = Math.floor(Date.now() / 1000) + offset;
    const timeStep = Math.floor(timestamp / 30);

    // 使用 HMAC-SHA1 生成哈希
    const secretBuffer = Buffer.from(this.config.sharedSecret, 'base64');
    const timeBuffer = Buffer.alloc(8);
    timeBuffer.writeBigInt64BE(BigInt(timeStep));

    const hmac = crypto.createHmac('sha1', secretBuffer);
    hmac.update(timeBuffer);
    const hash = hmac.digest();

    // 动态截断
    const offsetByte = hash[19] & 0x0f;
    const truncatedHash = hash.readUInt32BE(offsetByte) & 0x7fffffff;

    // 生成 5 位验证码
    let code = '';
    let value = truncatedHash;
    for (let i = 0; i < 5; i++) {
      code += STEAM_GUARD_CHARS[value % STEAM_GUARD_CHARS.length];
      value = Math.floor(value / STEAM_GUARD_CHARS.length);
    }

    return code;
  }

  /**
   * 获取当前验证码剩余有效秒数
   */
  async getCodeTimeRemaining(): Promise<number> {
    const offset = await this.getSteamTimeOffset();
    const timestamp = Math.floor(Date.now() / 1000) + offset;
    return 30 - (timestamp % 30);
  }

  /**
   * 生成交易确认签名
   *
   * @param tag 操作标签 (conf, allow, cancel)
   * @param timestamp 时间戳
   * @returns Base64 编码的签名
   */
  async generateConfirmationKey(tag: string, timestamp?: number): Promise<string> {
    if (!this.config.identitySecret) {
      throw new Error('identitySecret 未配置，无法生成确认签名');
    }

    const ts = timestamp ?? Math.floor(Date.now() / 1000);
    const secretBuffer = Buffer.from(this.config.identitySecret, 'base64');

    // 构建签名数据: timestamp(8字节大端) + tag
    const timeBuffer = Buffer.alloc(8);
    timeBuffer.writeBigInt64BE(BigInt(ts));
    const tagBuffer = Buffer.from(tag, 'ascii');
    const dataBuffer = Buffer.concat([timeBuffer, tagBuffer]);

    const hmac = crypto.createHmac('sha1', secretBuffer);
    hmac.update(dataBuffer);
    const signature = hmac.digest();

    return signature.toString('base64');
  }

  /**
   * 生成设备 ID
   *
   * @param steamId Steam64 ID
   * @returns android 格式的设备 ID
   */
  static generateDeviceId(steamId: string): string {
    const hash = crypto.createHash('sha1').update(steamId).digest('hex');
    return `android:${hash.substring(0, 8)}-${hash.substring(8, 12)}-${hash.substring(12, 16)}-${hash.substring(16, 20)}-${hash.substring(20, 32)}`;
  }

  /**
   * 同步 Steam 服务器时间并获取偏移量
   */
  private async getSteamTimeOffset(): Promise<number> {
    const now = Date.now() / 1000;

    // 缓存 5 分钟
    if (_steamTimeOffset !== null && (now - _lastTimeSync) < 300) {
      return _steamTimeOffset;
    }

    try {
      const response = await fetch('https://api.steampowered.com/ITwoFactorService/QueryTime/v0001', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json() as { response?: { server_time?: string } };
      const serverTime = parseInt(data.response?.server_time ?? '0', 10);

      if (serverTime > 0) {
        _steamTimeOffset = serverTime - now;
        _lastTimeSync = now;
      } else {
        _steamTimeOffset = 0;
      }
    } catch {
      // 如果同步失败，使用缓存值或 0
      if (_steamTimeOffset === null) {
        _steamTimeOffset = 0;
      }
    }

    return _steamTimeOffset;
  }

  /**
   * 获取配置
   */
  getConfig(): SteamAuthenticatorConfig {
    return { ...this.config };
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<SteamAuthenticatorConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

/**
 * 创建 Steam 认证器实例
 */
export function createSteamAuthenticator(config: SteamAuthenticatorConfig): SteamAuthenticator {
  return new SteamAuthenticator(config);
}
