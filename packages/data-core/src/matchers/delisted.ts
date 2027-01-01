/**
 * 绝版游戏匹配与统计工具
 */

import type {
  DelistedGameData,
  DelistedMatchResult,
  UserDelistedCollection,
} from '../types/delisted.js';
import { DELIST_TYPE_SCARCITY } from '../types/delisted.js';

/**
 * 构建绝版游戏索引
 * @param data 绝版游戏列表
 * @returns AppID -> DelistedGameData 的 Map
 */
export function buildDelistedIndex(
  data: DelistedGameData[]
): Map<number, DelistedGameData> {
  const index = new Map<number, DelistedGameData>();
  for (const game of data) {
    if (game.appId != null) {
      index.set(game.appId, game);
    }
  }
  return index;
}

/**
 * 通过 AppID 匹配绝版游戏
 * @param appId Steam App ID
 * @param index 绝版游戏索引
 * @returns 匹配结果
 */
export function matchDelisted(
  appId: number,
  index: Map<number, DelistedGameData>
): DelistedMatchResult {
  const delistedData = index.get(appId);
  if (delistedData) {
    return { isDelisted: true, delistedData };
  }
  return { isDelisted: false };
}

/**
 * 计算用户绝版游戏收藏
 * @param ownedAppIds 用户拥有的 AppID 列表
 * @param index 绝版游戏索引
 * @param topN 最稀缺游戏 Top N，默认 10
 * @param totalLibraryCount 用户游戏库总数，用于计算占比
 * @returns 用户绝版收藏统计
 */
export function calculateUserDelistedCollection(
  ownedAppIds: number[],
  index: Map<number, DelistedGameData>,
  topN: number = 10,
  totalLibraryCount?: number
): UserDelistedCollection {
  const ownedSet = new Set(ownedAppIds);
  const ownedDelistedGames: DelistedGameData[] = [];

  for (const appId of ownedSet) {
    const game = index.get(appId);
    if (game) {
      ownedDelistedGames.push(game);
    }
  }

  // 按稀缺度降序、拥有率升序排序
  const sorted = sortByScarcity(ownedDelistedGames, 'desc');
  const ownedCount = ownedDelistedGames.length;

  const total =
    totalLibraryCount != null && totalLibraryCount > 0
      ? totalLibraryCount
      : ownedAppIds.length;

  const percentageOfLibrary = total > 0 ? (ownedCount / total) * 100 : 0;

  return {
    ownedDelistedGames: sorted,
    ownedCount,
    percentageOfLibrary,
    topScarcest: sorted.slice(0, Math.max(0, topN)),
  };
}

/**
 * 按稀缺度排序绝版游戏
 * @param games 绝版游戏列表
 * @param sortDir 排序方向，默认 'desc'（稀缺度从高到低）
 * @returns 排序后的列表（新数组）
 */
export function sortByScarcity(
  games: DelistedGameData[],
  sortDir: 'asc' | 'desc' = 'desc'
): DelistedGameData[] {
  const result = [...games];
  result.sort((a, b) => {
    const scarcityA = DELIST_TYPE_SCARCITY[a.delistType] ?? 0;
    const scarcityB = DELIST_TYPE_SCARCITY[b.delistType] ?? 0;

    if (scarcityA !== scarcityB) {
      return sortDir === 'desc'
        ? scarcityB - scarcityA
        : scarcityA - scarcityB;
    }

    // 稀缺度相同时，拥有率越低越稀缺
    return sortDir === 'desc'
      ? a.ownerPercentage - b.ownerPercentage
      : b.ownerPercentage - a.ownerPercentage;
  });
  return result;
}
