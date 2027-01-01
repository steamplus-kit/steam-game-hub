/**
 * Steam 认证数据存储
 *
 * 负责将认证数据安全存储到本地文件系统
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { StoredAuthData } from '../types.js';

/** 存储配置 */
export interface FileStorageConfig {
  /** 存储目录 */
  storageDir: string;
  /** 加密密钥 (可选) */
  encryptionKey?: string;
  /**
   * 是否允许明文落盘（默认 false）。
   * 未提供 encryptionKey 时会自动生成本机密钥文件（0600）用于加密，
   * 只有显式设置 allowPlaintext=true 才允许明文存储。
   */
  allowPlaintext?: boolean;
}

/** 本机密钥文件名（与 auth.json 同目录，权限 0600） */
const LOCAL_KEY_FILE = 'auth.key';

/**
 * 文件存储实现
 */
export class FileStorage {
  private config: FileStorageConfig;
  private authFilePath: string;
  private keyFilePath: string;
  private initialized: boolean = false;
  /** 实际用于加密的密钥（显式配置或本机密钥文件） */
  private resolvedKey: string | null = null;

  constructor(config: FileStorageConfig) {
    this.config = config;
    this.authFilePath = path.join(config.storageDir, 'auth.json');
    this.keyFilePath = path.join(config.storageDir, LOCAL_KEY_FILE);
  }

  /**
   * 初始化存储目录
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await fs.mkdir(this.config.storageDir, { recursive: true });
      // 预先解析密钥，确保写入前就知道使用哪种模式
      this.resolvedKey = await this.resolveKey();
      this.initialized = true;
    } catch (error) {
      throw new Error(`创建存储目录失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }
  }

  /**
   * 解析加密密钥：
   * 1. 显式配置的 encryptionKey
   * 2. 本机密钥文件（不存在则生成随机 32 字节，权限 0600）
   * 3. allowPlaintext=true 时返回 null（明文模式）
   */
  private async resolveKey(): Promise<string | null> {
    if (this.config.encryptionKey) return this.config.encryptionKey;
    if (this.config.allowPlaintext) return null;

    try {
      const existing = await fs.readFile(this.keyFilePath, 'utf-8');
      if (existing.trim()) return existing.trim();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    const generated = crypto.randomBytes(32).toString('hex');
    await fs.writeFile(this.keyFilePath, generated, { encoding: 'utf-8', mode: 0o600 });
    await this.restrictPermissions(this.keyFilePath);
    return generated;
  }

  /** 尽力收紧文件权限（Windows 上 chmod 语义有限，失败不阻断） */
  private async restrictPermissions(filePath: string): Promise<void> {
    try {
      await fs.chmod(filePath, 0o600);
    } catch {
      // 平台不支持时忽略
    }
  }

  /**
   * 保存认证数据
   */
  async save(data: StoredAuthData): Promise<void> {
    await this.initialize();

    const dataToSave: StoredAuthData = {
      ...data,
      updatedAt: Date.now(),
    };

    let content: string;

    if (this.resolvedKey) {
      content = await this.encrypt(JSON.stringify(dataToSave), this.resolvedKey);
    } else {
      content = JSON.stringify(dataToSave, null, 2);
    }

    await fs.writeFile(this.authFilePath, content, { encoding: 'utf-8', mode: 0o600 });
    await this.restrictPermissions(this.authFilePath);
  }

  /**
   * 加载认证数据
   */
  async load(): Promise<StoredAuthData | null> {
    await this.initialize();

    try {
      const content = await fs.readFile(this.authFilePath, 'utf-8');

      let jsonContent: string;

      if (this.resolvedKey) {
        jsonContent = await this.decrypt(content, this.resolvedKey);
      } else {
        jsonContent = content;
      }

      return JSON.parse(jsonContent) as StoredAuthData;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * 清除认证数据
   */
  async clear(): Promise<void> {
    await this.initialize();

    try {
      await fs.unlink(this.authFilePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /**
   * 检查是否存在认证数据
   */
  async exists(): Promise<boolean> {
    try {
      await fs.access(this.authFilePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 加密数据
   *
   * 采用 AES-256-GCM（带认证标签），随机盐 + 随机 IV 随密文一起存储；
   * scrypt 使用异步接口，避免阻塞事件循环。
   */
  private async encrypt(data: string, key: string): Promise<string> {
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const keyBuffer = await this.deriveKey(key, salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', keyBuffer, iv);
    const encrypted = Buffer.concat([
      cipher.update(data, 'utf-8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();

    return JSON.stringify({
      v: 2,
      alg: 'aes-256-gcm',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      data: encrypted.toString('base64'),
    });
  }

  /**
   * 解密数据（兼容 v2 GCM 与旧版 CBC 格式）
   */
  private async decrypt(encryptedData: string, key: string): Promise<string> {
    const parsed = JSON.parse(encryptedData) as {
      v?: number;
      salt?: string;
      iv: string;
      tag?: string;
      data: string;
    };

    if (parsed.v === 2 && parsed.salt && parsed.tag) {
      const keyBuffer = await this.deriveKey(key, Buffer.from(parsed.salt, 'base64'));
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        keyBuffer,
        Buffer.from(parsed.iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(parsed.data, 'base64')),
        decipher.final(),
      ]).toString('utf-8');
    }

    // 旧版格式：静态盐 + AES-256-CBC（仅用于读取历史数据）
    const keyBuffer = crypto.scryptSync(key, 'steam-auth-salt', 32);
    const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuffer, Buffer.from(parsed.iv, 'hex'));
    let decrypted = decipher.update(parsed.data, 'hex', 'utf-8');
    decrypted += decipher.final('utf-8');
    return decrypted;
  }

  /** 异步派生 32 字节密钥 */
  private deriveKey(key: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      crypto.scrypt(key, salt, 32, (err, derived) => {
        if (err) reject(err);
        else resolve(derived);
      });
    });
  }
}

/**
 * 创建文件存储实例
 */
export function createFileStorage(config: FileStorageConfig): FileStorage {
  return new FileStorage(config);
}
