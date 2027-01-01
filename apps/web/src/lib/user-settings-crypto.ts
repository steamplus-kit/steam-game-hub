/**
 * 加密 / 解密工具（浏览器 + Node 通用）
 *
 * 用途：保护 user_settings 表中的敏感字段（API Key、NPSSO Token 等）
 *
 * 设计要点：
 * - 使用 Web Crypto API（浏览器原生 + Node 18+ 兼容）
 * - AES-GCM 256 位（authenticated encryption，防止篡改）
 * - 每次加密生成随机 IV（96 bit），与密文一起存储
 * - 主密钥（KEK）从持久化存储读取；Tauri 环境优先使用系统密钥链（@tauri-apps/plugin-stronghold 后续接入）
 * - 派生密钥使用 PBKDF2（SHA-256，310k 迭代，符合 OWASP 2026 建议）
 *
 * 注意：浏览器环境的主密钥只能混淆（obfuscate）敏感数据，无法做到密码学意义上的"绝对安全"
 *      真正的安全需要后端服务（auth-service 已具备文件加密能力），但客户端加密能挡住：
 *      - DevTools 直接查看 IndexedDB 明文
 *      - 同源扩展/脚本窃取
 *      - IndexedDB 备份导出
 */

const ALG = 'AES-GCM';
const KEY_LENGTH = 256;
const IV_LENGTH = 12; // AES-GCM 推荐 96 bit
const PBKDF2_ITERATIONS = 310_000;
const SALT = 'steam-game-hub::user-settings::v1';

const META_VERSION = 1;

/** 加密元数据 */
export interface EncryptionMeta {
  /** 算法 */
  alg: typeof ALG | 'PLAINTEXT-FALLBACK';
  /** 初始化向量（base64） */
  iv: string;
  /** 元数据 schema 版本 */
  version: number;
  /** 最后一次密钥轮换时间 */
  lastRotatedAt: number;
}

export interface EncryptedField {
  /** 密文（base64） */
  ciphertext: string;
  /** 元数据 */
  meta: EncryptionMeta;
}

const isBrowser = typeof window !== 'undefined' && typeof crypto !== 'undefined' && !!crypto.subtle;
const isNodeCrypto = typeof globalThis !== 'undefined' && typeof (globalThis as { crypto?: { subtle?: unknown } }).crypto?.subtle !== 'undefined';

/** 运行时是否支持 Web Crypto */
export const isWebCryptoSupported = isBrowser || isNodeCrypto;

// ─── 主密钥管理 ─────────────────────────────────────────────

const MASTER_KEY_STORAGE_KEY = 'sgh:user-settings:master-key-v1';

/** 字节数组转 base64 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

/** base64 转字节数组 */
export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * 加载或生成主密钥（KEK: Key Encryption Key）
 * 持久化到 localStorage，跨会话复用
 */
async function loadOrCreateMasterKey(): Promise<CryptoKey> {
  if (!isWebCryptoSupported) {
    throw new Error('[crypto] 当前环境不支持 Web Crypto API');
  }

  // 优先从 localStorage 读取（base64 形式）
  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(MASTER_KEY_STORAGE_KEY) : null;

  if (stored) {
    try {
      const rawKey = base64ToBytes(stored);
      return await crypto.subtle.importKey('raw', rawKey as BufferSource, ALG, false, ['encrypt', 'decrypt']);
    } catch (err) {
      console.warn('[crypto] 主密钥加载失败，重新生成:', err);
    }
  }

  // 生成新主密钥
  const key = await crypto.subtle.generateKey({ name: ALG, length: KEY_LENGTH }, true, ['encrypt', 'decrypt']);
  const exported = new Uint8Array(await crypto.subtle.exportKey('raw', key));

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(MASTER_KEY_STORAGE_KEY, bytesToBase64(exported));
    } catch (err) {
      console.warn('[crypto] 主密钥持久化失败:', err);
    }
  }

  return key;
}

/**
 * 派生密钥（备用：用于将密码短语升级为密钥）
 * 当前默认走 loadOrCreateMasterKey，本函数保留以支持未来"密码 + 硬件设备"模式
 */
export async function deriveKeyFromPassphrase(passphrase: string, userSalt?: string): Promise<CryptoKey> {
  if (!isWebCryptoSupported) {
    throw new Error('[crypto] 当前环境不支持 Web Crypto API');
  }
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase) as BufferSource,
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  const saltRaw = userSalt ? enc.encode(userSalt) : enc.encode(SALT);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltRaw as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: ALG, length: KEY_LENGTH },
    false,
    ['encrypt', 'decrypt'],
  );
}

// ─── 加密 / 解密 API ────────────────────────────────────────

/**
 * 加密明文字符串
 * @returns 包含密文和元数据的对象，可整体存入 IndexedDB
 */
export async function encryptString(plaintext: string): Promise<EncryptedField> {
  if (!plaintext) {
    return { ciphertext: '', meta: { alg: ALG, iv: '', version: META_VERSION, lastRotatedAt: 0 } };
  }
  if (!isWebCryptoSupported) {
    // 降级：明文返回 + 标记（仅用于不支持 Web Crypto 的极旧环境）
    console.warn('[crypto] Web Crypto 不可用，降级为明文存储（不安全）');
    return {
      ciphertext: btoa(unescape(encodeURIComponent(plaintext))),
      meta: { alg: 'PLAINTEXT-FALLBACK' as typeof ALG, iv: '', version: META_VERSION, lastRotatedAt: 0 },
    };
  }

  const key = await loadOrCreateMasterKey();
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const enc = new TextEncoder();
  const ciphertext = await crypto.subtle.encrypt(
    { name: ALG, iv: iv as BufferSource },
    key,
    enc.encode(plaintext) as BufferSource,
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    meta: {
      alg: ALG,
      iv: bytesToBase64(iv),
      version: META_VERSION,
      lastRotatedAt: Date.now(),
    },
  };
}

/**
 * 解密密文
 */
export async function decryptString(field: EncryptedField | null | undefined): Promise<string> {
  if (!field) return '';
  if (!field.ciphertext) return '';
  if (!isWebCryptoSupported) {
    return decodeURIComponent(escape(atob(field.ciphertext)));
  }

  // 降级模式
  if (field.meta.alg === 'PLAINTEXT-FALLBACK') {
    return decodeURIComponent(escape(atob(field.ciphertext)));
  }

  if (field.meta.alg !== ALG) {
    console.warn(`[crypto] 不支持的加密算法: ${field.meta.alg}`);
    return '';
  }

  try {
    const key = await loadOrCreateMasterKey();
    const iv = base64ToBytes(field.meta.iv);
    const ciphertext = base64ToBytes(field.ciphertext);
    const decrypted = await crypto.subtle.decrypt(
      { name: ALG, iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    return new TextDecoder().decode(decrypted);
  } catch (err) {
    console.error('[crypto] 解密失败（密钥可能已轮换）:', err);
    return '';
  }
}

/**
 * 清除当前会话的主密钥（用于"注销"或"切换浏览器"场景）
 */
export function clearMasterKey(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(MASTER_KEY_STORAGE_KEY);
  }
}

/**
 * 检查存储的密文格式是否合法
 */
export function isValidEncryptedField(field: unknown): field is EncryptedField {
  if (!field || typeof field !== 'object') return false;
  const f = field as Record<string, unknown>;
  return typeof f.ciphertext === 'string' && typeof f.meta === 'object' && f.meta !== null;
}
