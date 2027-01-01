/**
 * AugmentedSteam 相似游戏推荐模块
 *
 * 调用 `GET similar/{appid}/v2` 获取来自 SteamPeek 的相似游戏推荐。
 *
 * @module lowprice/similar-games
 */

import { AUGMENTED_STEAM_BASE, REQUEST_DELAY_MS } from './augmented-steam-client.js';

// ── 类型定义 ──

/** 单个相似游戏推荐 */
export interface SimilarGame {
  title: string;       // 游戏名称
  appId: number;       // Steam App ID
  spRating: number;    // SteamPeek 相似度评分 (0-100)
  score: number;       // 综合评分
}

// ── 缓存 ──

const similarCache = new Map<number, { data: SimilarGame[]; timestamp: number }>();
const SIMILAR_TTL = 24 * 3600_000; // 24 小时（相似游戏列表变化较慢）

// ── 核心函数 ──

/**
 * 获取相似游戏推荐
 *
 * @param appId Steam 应用 ID
 * @param count 推荐数量，默认 15
 * @param options 可选配置
 * @returns 相似游戏列表，失败返回空数组
 */
export async function fetchSimilarGames(
  appId: number,
  count: number = 15,
  options?: {
    forceRefresh?: boolean;
    timeoutMs?: number;
  },
): Promise<SimilarGame[]> {
  const { forceRefresh = false, timeoutMs = 10_000 } = options ?? {};

  // 检查缓存
  if (!forceRefresh) {
    const cached = similarCache.get(appId);
    if (cached && Date.now() - cached.timestamp < SIMILAR_TTL) {
      return cached.data;
    }
  }

  const url = `${AUGMENTED_STEAM_BASE}/similar/${appId}/v2?count=${count}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      console.warn(`[AugSteam] similar-games HTTP ${response.status} for app ${appId}`);
      return [];
    }

    const raw = await response.json() as Array<{
      title?: string;
      appid?: number;
      sprating?: number;
      score?: number;
    }>;

    const games: SimilarGame[] = (raw ?? []).map((item) => ({
      title: item.title ?? 'Unknown',
      appId: item.appid ?? 0,
      spRating: item.sprating ?? 0,
      score: item.score ?? 0,
    }));

    // 写入缓存
    similarCache.set(appId, { data: games, timestamp: Date.now() });

    return games;
  } catch (err) {
    console.warn(`[AugSteam] similar-games 请求失败 (app=${appId}):`, err);
    return [];
  }
}

/**
 * 批量获取多个游戏的相似推荐
 *
 * @param appIds Steam 应用 ID 列表
 * @param count 每个游戏的推荐数量
 * @param options 可选配置
 * @returns appId → SimilarGame[] 映射
 */
export async function fetchBatchSimilarGames(
  appIds: number[],
  count: number = 15,
  options?: {
    forceRefresh?: boolean;
    timeoutMs?: number;
    delayMs?: number;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<Map<number, SimilarGame[]>> {
  const result = new Map<number, SimilarGame[]>();
  const delay = options?.delayMs ?? REQUEST_DELAY_MS;
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    const games = await fetchSimilarGames(appIds[i], count, options);
    if (games.length > 0) {
      result.set(appIds[i], games);
    }

    options?.onProgress?.(i + 1, total);

    if (i < appIds.length - 1 && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return result;
}

/**
 * 清除缓存
 */
export function clearSimilarGamesCache(): void {
  similarCache.clear();
}
