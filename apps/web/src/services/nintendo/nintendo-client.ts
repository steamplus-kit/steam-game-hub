/**
 * nintendo-kit sidecar HTTP 客户端
 *
 * 职责：把 sidecar 的两个只读 JSON 接口（/health、/presence）包装成
 * 带超时保护的强类型调用，并把所有失败原因翻译成可读的中文错误消息。
 *
 * 关键约束：
 * - 本文件**只做 HTTP 消费**，不构造任何任天堂鉴权请求，也不持有凭据。
 * - sidecar 是本机服务，失败多半是「没启动」；因此超时只给 3 秒，
 *   并把原始的 `TypeError: Failed to fetch` 之类的噪音统一替换成中文提示。
 * - 响应体按 unknown 接收并做字段收窄，避免把脏数据直接塞进 store。
 */

import {
  resolveNintendoKitBaseUrl,
  type NintendoKitHealth,
  type NintendoPlatform,
  type NintendoPresence,
  type NintendoPresenceState,
} from './types';

/** 单次请求超时（毫秒）——sidecar 在本机，超过 3 秒基本可判定为异常 */
const REQUEST_TIMEOUT_MS = 3000;

/** presence 的合法状态集合 */
const PRESENCE_STATES: readonly NintendoPresenceState[] = [
  'OFFLINE',
  'INACTIVE',
  'ONLINE',
  'PLAYING',
];

/** 合法主机型号 */
const PLATFORMS: readonly NintendoPlatform[] = ['switch', 'switch2'];

/** sidecar 调用失败时抛出的错误，message 已经是可直接展示的中文文案 */
export class NintendoKitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NintendoKitError';
  }
}

/** 是否是普通对象（用于收窄 unknown） */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 是否是主动中断（AbortController.abort）引起的错误
 *
 * 各运行时的表现不完全一致：浏览器抛 DOMException('AbortError')，
 * 部分 Node 版本抛带同名 name 的 Error，因此这里按 name 判定。
 */
function isAbortError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

/** 取字符串，缺失或类型不符时回落到空串 */
function readString(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  return typeof value === 'string' ? value : '';
}

/** 取数字，缺失/类型不符/非有限值时回落到 0 */
function readNumber(source: Record<string, unknown>, key: string): number {
  const value = source[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** 取布尔值，缺失或类型不符时回落到 false */
function readBoolean(source: Record<string, unknown>, key: string): boolean {
  const value = source[key];
  return typeof value === 'boolean' ? value : false;
}

/** 把 sidecar 返回的 presence 归一化为契约类型 */
function toPresence(raw: unknown): NintendoPresence | null {
  // sidecar 用 null 表示「当前没有可上报的 presence」
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) {
    throw new NintendoKitError('nintendo-kit 返回的 presence 数据格式无法识别');
  }

  const online = readBoolean(raw, 'online');
  const playing = readBoolean(raw, 'playing');

  // state 缺失或非法时，按 online/playing 推导一个合理的值
  const rawState = raw.state;
  const state: NintendoPresenceState =
    typeof rawState === 'string' && PRESENCE_STATES.includes(rawState as NintendoPresenceState)
      ? (rawState as NintendoPresenceState)
      : playing
        ? 'PLAYING'
        : online
          ? 'ONLINE'
          : 'OFFLINE';

  const rawPlatform = raw.platform;
  const platform: NintendoPlatform =
    typeof rawPlatform === 'string' && PLATFORMS.includes(rawPlatform as NintendoPlatform)
      ? (rawPlatform as NintendoPlatform)
      : 'switch';

  const title = readString(raw, 'title');
  const displayTitle = readString(raw, 'displayTitle') || title;

  return {
    online,
    playing,
    state,
    title,
    displayTitle,
    titleId: readString(raw, 'titleId'),
    platform,
    totalPlayMinutes: readNumber(raw, 'totalPlayMinutes'),
    firstPlayedAt: readNumber(raw, 'firstPlayedAt'),
    friendName: readString(raw, 'friendName'),
    lastSeenAt: readNumber(raw, 'lastSeenAt'),
  };
}

/** 把 sidecar 返回的健康信息归一化为契约类型 */
function toHealth(raw: unknown): NintendoKitHealth {
  if (!isRecord(raw)) {
    throw new NintendoKitError('nintendo-kit 返回的健康数据格式无法识别');
  }

  const rawLastError = raw.lastError;
  const zncaVersion = readString(raw, 'zncaVersion');

  return {
    ok: readBoolean(raw, 'ok'),
    loggedIn: readBoolean(raw, 'loggedIn'),
    lastPollAt: readNumber(raw, 'lastPollAt'),
    lastError: typeof rawLastError === 'string' && rawLastError.length > 0 ? rawLastError : null,
    pollIntervalSeconds: readNumber(raw, 'pollIntervalSeconds'),
    version: readString(raw, 'version'),
    keyBroker: readString(raw, 'keyBroker'),
    ...(zncaVersion ? { zncaVersion } : {}),
  };
}

/**
 * 执行一次 sidecar JSON 请求
 *
 * @param path 接口路径，如 '/presence'
 * @returns 解析后的 JSON（unknown）
 * @throws NintendoKitError 所有失败都被转换成中文消息
 */
async function requestJson(path: string): Promise<unknown> {
  const url = `${resolveNintendoKitBaseUrl()}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new NintendoKitError(`nintendo-kit 返回异常状态：HTTP ${response.status}`);
    }

    // 读取 body 也纳入超时保护：连接建立后 sidecar 挂死同样要能被中断
    let text: string;
    try {
      text = await response.text();
    } catch (err) {
      if (isAbortError(err)) {
        throw new NintendoKitError('连接 nintendo-kit 超时（超过 3 秒），请检查 sidecar 状态');
      }
      throw new NintendoKitError('读取 nintendo-kit 响应失败，连接可能已中断');
    }

    if (!text.trim()) {
      throw new NintendoKitError('nintendo-kit 返回了空响应');
    }

    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new NintendoKitError('nintendo-kit 返回的数据不是合法 JSON');
    }
  } catch (err) {
    // 已经是可读的中文错误，直接上抛
    if (err instanceof NintendoKitError) {
      throw err;
    }
    // 主动 abort（超时）
    if (isAbortError(err)) {
      throw new NintendoKitError('连接 nintendo-kit 超时（超过 3 秒），请检查 sidecar 状态');
    }
    // 连接被拒绝 / DNS 失败 / CORS 被拦，统一归类为「sidecar 不可用」
    throw new NintendoKitError(
      `无法连接 nintendo-kit（${resolveNintendoKitBaseUrl()}），请确认 sidecar 已启动`,
    );
  } finally {
    clearTimeout(timer);
  }
}

/** 获取当前 presence；sidecar 未运行时抛出 NintendoKitError */
export async function getPresence(): Promise<NintendoPresence | null> {
  const raw = await requestJson('/presence');
  return toPresence(raw);
}

/** 获取 sidecar 健康状态；sidecar 未运行时抛出 NintendoKitError */
export async function getHealth(): Promise<NintendoKitHealth> {
  const raw = await requestJson('/health');
  return toHealth(raw);
}

/**
 * 探测 sidecar 是否可用
 *
 * 刻意吞掉异常：探测的语义就是「能连通就是 true」，具体原因由调用方另行获取。
 */
export async function isSidecarAvailable(): Promise<boolean> {
  try {
    await getHealth();
    return true;
  } catch {
    return false;
  }
}
