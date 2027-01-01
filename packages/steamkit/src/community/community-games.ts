/**
 * Steam Community 游戏列表获取
 *
 * 通过 Steam Community 页面获取用户游戏列表的备用方案。
 * 当 IPlayerService/GetOwnedGames API 不可用时（如私密库或 API 限制），
 * 可通过 XML API 或页面抓取作为降级方案获取数据。
 *
 * 数据流：
 * 1. XML API: /profiles/{steamid}/games/?tab=all&xml=1
 * 2. 页面抓取: /profiles/{steamid}/games/?tab=all → 解析 rgGames 变量
 */

import { fetchWithTimeout } from '../client/retry.js';
import { getAppIconURL, getAppHeaderURL } from '../utils/cdn.js';

/** 从 Steam Community 获取的游戏信息 */
export interface CommunityGameInfo {
  appid: number;
  name: string;
  /** 游戏时长（分钟） */
  playtimeForever: number;
  /** 图标 URL */
  iconUrl: string;
}

/**
 * 构建游戏图标 URL
 * 优先使用 iconHash，无 hash 时使用 header 图
 */
function buildGameIconUrl(appid: number, iconHash: string): string {
  if (iconHash) {
    return getAppIconURL(appid, iconHash);
  }
  return getAppHeaderURL(appid);
}

/**
 * 通过 XML API 获取用户游戏列表
 *
 * 使用 Steam Community 的 XML 接口获取游戏列表。
 * 返回的数据比 Web API 少（无 playtime_2weeks 等），但作为降级方案更可靠。
 *
 * @param communityBaseUrl Steam Community 基础 URL（支持代理，如 '/api/steamcommunity'）
 * @param steamId 目标用户 Steam ID
 * @param timeout 请求超时时间（毫秒）
 * @returns 游戏列表（失败时返回空数组）
 */
export async function fetchGameListViaXML(
  communityBaseUrl: string,
  steamId: string,
  timeout: number = 15000,
): Promise<CommunityGameInfo[]> {
  const url = `${communityBaseUrl}/profiles/${steamId}/games/?tab=all&xml=1`;

  try {
    const resp = await fetchWithTimeout(url, {}, timeout);
    if (!resp.ok) {
      console.warn(`[SteamKit] XML API 返回 ${resp.status}`);
      return [];
    }

    const text = await resp.text();

    // DOMParser 仅在浏览器环境可用
    if (typeof DOMParser === 'undefined') {
      console.warn('[SteamKit] DOMParser 不可用，跳过 XML 解析');
      return [];
    }

    const doc = new DOMParser().parseFromString(text, 'text/xml');
    const gameElements = doc.querySelectorAll('game');
    const games: CommunityGameInfo[] = [];

    gameElements.forEach((el) => {
      const appid = el.querySelector('appID')?.textContent;
      const name = el.querySelector('name')?.textContent;
      const playtime = el.querySelector('playtime_forever')?.textContent;
      if (appid && name) {
        games.push({
          appid: Number(appid),
          name,
          playtimeForever: Number(playtime) || 0,
          iconUrl: buildGameIconUrl(Number(appid), ''),
        });
      }
    });

    return games;
  } catch (err) {
    console.warn('[SteamKit] XML API 请求失败:', err);
    return [];
  }
}

/**
 * 通过页面抓取获取用户游戏列表
 *
 * 从 Steam Community 个人资料页面提取 rgGames JavaScript 变量。
 * 这是最后的降级方案，当 XML API 也失败时使用。
 *
 * @param communityBaseUrl Steam Community 基础 URL（支持代理）
 * @param steamId 目标用户 Steam ID
 * @param timeout 请求超时时间（毫秒）
 * @returns 游戏列表（失败时返回空数组）
 */
export async function fetchGameListViaPage(
  communityBaseUrl: string,
  steamId: string,
  timeout: number = 20000,
): Promise<CommunityGameInfo[]> {
  const url = `${communityBaseUrl}/profiles/${steamId}/games/?tab=all`;

  try {
    const resp = await fetchWithTimeout(url, {}, timeout);
    if (!resp.ok) {
      console.warn(`[SteamKit] 页面抓取返回 ${resp.status}`);
      return [];
    }

    const html = await resp.text();
    const match = html.match(/var\s+rgGames\s*=\s*(\[[\s\S]*?\])\s*;/);
    if (!match) {
      return [];
    }

    const parsed = JSON.parse(match[1]);
    const games: CommunityGameInfo[] = [];

    for (const g of parsed) {
      if (g.appid && g.name) {
        games.push({
          appid: Number(g.appid),
          name: g.name,
          playtimeForever: g.hours_forever ? parseFloat(g.hours_forever) * 60 : 0,
          iconUrl: g.icon || buildGameIconUrl(g.appid, ''),
        });
      }
    }

    return games;
  } catch (err) {
    console.warn('[SteamKit] 页面抓取失败:', err);
    return [];
  }
}

/**
 * 获取用户游戏列表（带降级策略）
 *
 * 依次尝试 XML API 和页面抓取，返回首次成功的结果。
 * 注意：此函数不包括 IPlayerService/GetOwnedGames API 调用，
 * 该 API 应通过 WebAPIClient.getOwnedGames() 调用。
 *
 * @param communityBaseUrl Steam Community 基础 URL（支持代理）
 * @param steamId 目标用户 Steam ID
 * @returns 游戏列表和使用的方法
 */
export async function fetchCommunityGameList(
  communityBaseUrl: string,
  steamId: string,
): Promise<{ games: CommunityGameInfo[]; method: 'xml' | 'page' | 'none' }> {
  // 方法1: XML API
  const xmlGames = await fetchGameListViaXML(communityBaseUrl, steamId);
  if (xmlGames.length > 0) {
    return { games: xmlGames, method: 'xml' };
  }

  // 方法2: 页面抓取
  const pageGames = await fetchGameListViaPage(communityBaseUrl, steamId);
  if (pageGames.length > 0) {
    return { games: pageGames, method: 'page' };
  }

  return { games: [], method: 'none' };
}
