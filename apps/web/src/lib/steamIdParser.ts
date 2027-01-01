/**
 * Steam ID 多格式解析工具
 *
 * 借鉴 astrbot_plugin_steam_status_monitor 的多格式 ID 输入支持，
 * 支持以下 6 种格式解析为 SteamID64：
 *
 * 1. SteamID64（17位数字，以 7656119 开头）
 * 2. 个人资料链接（steamcommunity.com/profiles/7656119...）
 * 3. 自定义 URL 链接（steamcommunity.com/id/vanityname）
 * 4. s.team 短链（s.team/p/xxx 或 s.team/xxx）
 * 5. 8位好友码（如 12345678，通过 SteamID64 与常量异或转换）
 * 6. 自定义 vanity URL（纯字符串，需调用 API 解析）
 *
 * 注意：vanity URL 和 s.team 短链需要调用 Steam API 才能解析为 SteamID64，
 * 本工具仅做格式识别和预处理，异步解析需调用 resolveSteamIdInput。
 */

// ═══ 常量 ═══

/** SteamID64 转好友码的异或常量 */
const STEAM_ID64_OFFSET = 76561197960265728n;

/** SteamID64 前缀 */
const STEAM_ID64_PREFIX = '7656119';

/** SteamID64 长度 */
const STEAM_ID64_LENGTH = 17;

/** 好友码长度 */
const FRIEND_CODE_LENGTH = 8;

// ═══ 类型定义 ═══

/** 解析结果类型 */
export type SteamIdInputType =
  | 'steamid64'      // SteamID64（纯数字）
  | 'profile_url'    // profiles/ 链接
  | 'vanity_url'     // id/ 链接或纯 vanity 字符串
  | 'steam_short'    // s.team 短链
  | 'friend_code'    // 8 位好友码
  | 'unknown';

/** 解析结果 */
export interface ParsedSteamId {
  /** 识别出的输入类型 */
  type: SteamIdInputType;
  /** 原始输入 */
  raw: string;
  /** SteamID64（若可直接转换） */
  steamId64?: string;
  /** vanity URL 名称（需异步解析的类型） */
  vanityName?: string;
  /** 是否可直接得到 SteamID64 */
  resolved: boolean;
}

/** 异步解析选项 */
export interface ResolveSteamIdOptions {
  /** Vanity URL 解析函数（默认使用 SteamClient.resolveVanityURL） */
  resolveVanity?: (vanity: string) => Promise<string | null>;
}

// ═══ 同步解析（格式识别 + 直接转换） ═══

/**
 * 解析 Steam ID 输入（同步部分）
 *
 * 识别输入格式并尽可能直接转换为 SteamID64。
 * vanity URL 需要异步解析，调用 resolveSteamIdInput。
 *
 * @param input 用户输入
 * @returns 解析结果
 */
export function parseSteamIdInput(input: string): ParsedSteamId {
  const raw = input.trim();
  if (!raw) {
    return { type: 'unknown', raw, resolved: false };
  }

  // 1. 纯 SteamID64（17位数字，7656119 开头）
  if (/^\d{17}$/.test(raw) && raw.startsWith(STEAM_ID64_PREFIX)) {
    return { type: 'steamid64', raw, steamId64: raw, resolved: true };
  }

  // 2. 个人资料链接 steamcommunity.com/profiles/7656119...
  const profileMatch = raw.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
  if (profileMatch) {
    return { type: 'profile_url', raw, steamId64: profileMatch[1], resolved: true };
  }

  // 3. s.team 短链 s.team/p/7656119... 或 s.team/7656119...
  const shortMatch = raw.match(/s\.team\/(?:p\/)?(\d{17})/i);
  if (shortMatch) {
    return { type: 'steam_short', raw, steamId64: shortMatch[1], resolved: true };
  }

  // 4. 自定义 URL 链接 steamcommunity.com/id/vanityname
  const vanityUrlMatch = raw.match(/steamcommunity\.com\/id\/([^/?#\s]+)/i);
  if (vanityUrlMatch) {
    return {
      type: 'vanity_url',
      raw,
      vanityName: decodeURIComponent(vanityUrlMatch[1]),
      resolved: false,
    };
  }

  // 5. s.team vanity 短链 s.team/p/vanityname（非纯数字）
  const shortVanityMatch = raw.match(/s\.team\/(?:p\/)?([a-zA-Z0-9_-]{2,32})/i);
  if (shortVanityMatch && !/^\d+$/.test(shortVanityMatch[1])) {
    return {
      type: 'steam_short',
      raw,
      vanityName: shortVanityMatch[1],
      resolved: false,
    };
  }

  // 6. 8 位好友码（纯数字）
  if (/^\d{8}$/.test(raw)) {
    const steamId64 = friendCodeToSteamId64(raw);
    if (steamId64) {
      return { type: 'friend_code', raw, steamId64, resolved: true };
    }
  }

  // 7. 纯 vanity URL 字符串（非数字、非链接、长度合理）
  if (/^[a-zA-Z0-9_-]{2,32}$/.test(raw) && !/^\d+$/.test(raw)) {
    return {
      type: 'vanity_url',
      raw,
      vanityName: raw,
      resolved: false,
    };
  }

  return { type: 'unknown', raw, resolved: false };
}

// ═══ 异步解析（处理 vanity URL） ═══

/**
 * 解析 Steam ID 输入为 SteamID64（异步）
 *
 * 对需要 API 调用的类型（vanity_url, steam_short with vanity）进行异步解析。
 * 已直接解析的类型（steamid64, profile_url, friend_code）直接返回。
 *
 * @param input 用户输入
 * @param options 解析选项（含 vanity 解析函数）
 * @returns SteamID64 或 null
 */
export async function resolveSteamIdInput(
  input: string,
  options?: ResolveSteamIdOptions,
): Promise<string | null> {
  const parsed = parseSteamIdInput(input);

  // 已直接解析
  if (parsed.resolved && parsed.steamId64) {
    return parsed.steamId64;
  }

  // 需要 API 解析的 vanity URL
  if (parsed.vanityName && options?.resolveVanity) {
    try {
      return await options.resolveVanity(parsed.vanityName);
    } catch (err) {
      console.warn(`[SteamIdParser] 解析 vanity URL "${parsed.vanityName}" 失败:`, err);
      return null;
    }
  }

  return null;
}

// ═══ 好友码转换 ═══

/**
 * SteamID64 转 8 位好友码
 *
 * 好友码 = (SteamID64 - 76561197960265728) 的十进制
 * 例如：76561197960287930 → 12345678 → "12345678"（不足 8 位补 0）
 */
export function steamId64ToFriendCode(steamId64: string): string | null {
  if (!/^\d{17}$/.test(steamId64)) return null;
  try {
    const id = BigInt(steamId64);
    const friendCode = id - STEAM_ID64_OFFSET;
    if (friendCode < 0n) return null;
    return friendCode.toString().padStart(FRIEND_CODE_LENGTH, '0');
  } catch {
    return null;
  }
}

/**
 * 8 位好友码转 SteamID64
 *
 * SteamID64 = 好友码 + 76561197960265728
 */
export function friendCodeToSteamId64(friendCode: string): string | null {
  const cleaned = friendCode.replace(/\D/g, '');
  if (!cleaned) return null;
  try {
    const code = BigInt(cleaned);
    const steamId64 = code + STEAM_ID64_OFFSET;
    const result = steamId64.toString();
    // 验证结果是否为合法 SteamID64
    if (result.length === STEAM_ID64_LENGTH && result.startsWith(STEAM_ID64_PREFIX)) {
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

// ═══ SteamID 格式互转（Steam2 / Steam3） ═══

/**
 * SteamID64 转 Steam3 格式（U:1:xxx）
 *
 * 例如：76561197960287930 → [U:1:22202]
 */
export function steamId64ToSteam3(steamId64: string): string | null {
  if (!/^\d{17}$/.test(steamId64)) return null;
  try {
    const id = BigInt(steamId64);
    const accountId = id - STEAM_ID64_OFFSET;
    return `[U:1:${accountId}]`;
  } catch {
    return null;
  }
}

/**
 * Steam3 格式转 SteamID64
 *
 * 例如：[U:1:22202] → 76561197960287930
 */
export function steam3ToSteamId64(steam3: string): string | null {
  const match = steam3.match(/\[U:1:(\d+)\]/i);
  if (!match) return null;
  try {
    const accountId = BigInt(match[1]);
    const steamId64 = accountId + STEAM_ID64_OFFSET;
    return steamId64.toString();
  } catch {
    return null;
  }
}

// ═══ 验证工具 ═══

/** 验证是否为合法 SteamID64 */
export function isValidSteamId64(id: string): boolean {
  return /^\d{17}$/.test(id) && id.startsWith(STEAM_ID64_PREFIX);
}

/** 验证是否为合法好友码 */
export function isValidFriendCode(code: string): boolean {
  return /^\d{1,10}$/.test(code);
}

/** 验证是否为合法 vanity URL（仅格式校验，不验证是否存在） */
export function isValidVanityUrl(vanity: string): boolean {
  return /^[a-zA-Z0-9_-]{2,32}$/.test(vanity);
}
