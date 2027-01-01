/**
 * Steam 验证工具函数
 * 
 * 提供 API Key、SteamID、AppID 等的格式验证
 */

/**
 * 验证 Steam API Key 格式（32位十六进制）
 */
export function isValidApiKey(apiKey: string): boolean {
  return /^[A-Fa-f0-9]{32}$/.test(apiKey);
}

/**
 * 验证 Steam ID 格式（64位，以 7656119 开头）
 */
export function isValidSteamId64(steamId: string): boolean {
  return /^7656119[0-9]{10}$/.test(steamId);
}

/**
 * 检查是否为有效的 App ID
 */
export function isValidAppId(appId: number): boolean {
  return appId > 0 && appId <= 0xFFFFFF;
}

/**
 * 从 Steam 社区 URL 提取 Steam ID
 * 支持格式：https://steamcommunity.com/profiles/76561198000000000
 */
export function extractSteamIdFromURL(url: string): string | null {
  const match = url.match(/\/profiles\/(7656119[0-9]{10})/);
  return match ? match[1] : null;
}

/**
 * 从 Steam 社区 URL 提取自定义 URL 名称
 * 支持格式：https://steamcommunity.com/id/customname
 */
export function extractCustomUrlFromURL(url: string): string | null {
  const match = url.match(/\/id\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

/**
 * 从 Steam 商店 URL 提取 App ID
 * 支持格式：https://store.steampowered.com/app/730/
 */
export function extractAppIdFromStoreURL(url: string): number | null {
  const match = url.match(/\/app\/(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}
