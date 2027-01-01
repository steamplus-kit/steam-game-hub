/**
 * 游戏合并与数据转换逻辑
 *
 * 从 SyncEngine.ts 提取的纯函数，不引入 store/db/shared 依赖。
 */

import type { UnifiedGame } from '@steam/data-core';
import type { MergeStrategy, SteamApiGame } from './types.js';

// ═══ 数据转换 ═══

/**
 * 将 Steam API 返回的游戏数据转换为统一的 UnifiedGame 格式
 */
export function steamGameToUnified(game: SteamApiGame): UnifiedGame {
  return {
    appId: game.appid,
    name: { en: game.name },
    pricing: {
      cnPrice: null,
      lowestPrice: null,
      lowestRegion: '',
      priceDiff: 0,
      discount: '0%',
      regionPrices: {},
    },
    metadata: {
      rating: 0,
      reviewCount: 0,
      coverUrl: game.img_icon_url
        ? `https://media.steampowered.com/steamcommunity/public/images/apps/${game.appid}/${game.img_icon_url}.jpg`
        : '',
      storeUrl: `https://store.steampowered.com/app/${game.appid}`,
      type: 'game',
    },
    extensions: {
      playtime: {
        foreverMinutes: game.playtime_forever,
        twoWeeksMinutes: game.playtime_2weeks ?? 0,
        lastPlayedTimestamp: game.rtime_last_played ?? null,
      },
    },
  };
}

// ═══ 合并策略 ═══

/**
 * 按字段类型选择合并策略
 * - playtime_forever / rtime_last_played：取最大值（累计时长只增不减）
 * - playtime_2weeks：替换（滑动窗口，Steam 归零后必须同步归零）
 * - pricing（价格）字段：保留旧值（API 返回的价格数据不含价格，避免覆盖已有价格）
 * - 其他字段（name、cover 等）：替换为新值
 */
export function mergeFieldStrategy(fieldName: string): 'max' | 'keep-old' | 'replace' {
  if (fieldName === 'playtime_forever' || fieldName === 'rtime_last_played') {
    return 'max';
  }
  if (fieldName === 'pricing') {
    return 'keep-old';
  }
  return 'replace';
}

// ═══ 合并结果类型 ═══

/** mergeGames 的返回结果 */
export interface MergeResult {
  merged: UnifiedGame[];
  newGames: UnifiedGame[];
  newCount: number;
  updatedCount: number;
  unchangedCount: number;
}

// ═══ 游戏合并 ═══

/**
 * 合并已有游戏列表与新增游戏列表
 *
 * - 全新游戏直接添加
 * - 已有游戏按字段级策略合并（playtime 取 max，pricing 保留旧值，其余替换）
 * - _strategy 参数保留用于未来扩展，当前未使用
 */
export function mergeGames(
  existing: UnifiedGame[],
  incoming: UnifiedGame[],
  _strategy?: MergeStrategy,
): MergeResult {
  const map = new Map<number, UnifiedGame>(existing.map((g) => [g.appId, g]));
  const newGames: UnifiedGame[] = [];
  let newCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const game of incoming) {
    const prev = map.get(game.appId);
    if (!prev) {
      // 全新游戏 — 直接添加
      map.set(game.appId, game);
      newGames.push(game);
      newCount++;
      continue;
    }

    // 已有游戏 — 按字段级策略合并
    const oldPlaytime = prev.extensions?.playtime?.foreverMinutes ?? 0;
    const newPlaytime = game.extensions?.playtime?.foreverMinutes ?? 0;
    const oldTwoWeeks = prev.extensions?.playtime?.twoWeeksMinutes ?? 0;
    const newTwoWeeks = game.extensions?.playtime?.twoWeeksMinutes ?? 0;
    const oldLastPlayed = prev.extensions?.playtime?.lastPlayedTimestamp ?? 0;
    const newLastPlayed = game.extensions?.playtime?.lastPlayedTimestamp ?? 0;

    // 时长字段用 max
    const mergedForever = mergeFieldStrategy('playtime_forever') === 'max'
      ? Math.max(oldPlaytime, newPlaytime) : newPlaytime;
    const mergedTwoWeeks = mergeFieldStrategy('playtime_2weeks') === 'max'
      ? Math.max(oldTwoWeeks, newTwoWeeks) : newTwoWeeks;
    const mergedLastPlayed = mergeFieldStrategy('rtime_last_played') === 'max'
      ? Math.max(oldLastPlayed, newLastPlayed) : newLastPlayed;

    // 价格字段用 keep-old（保留已有价格数据）
    const mergedPricing = prev.pricing;

    // 判断是否有实质性变化
    const playtimeChanged = mergedForever !== oldPlaytime || mergedTwoWeeks !== oldTwoWeeks || mergedLastPlayed !== oldLastPlayed;
    const nameChanged = (game.name?.en || '') !== (prev.name?.en || '');

    if (!playtimeChanged && !nameChanged) {
      unchangedCount++;
      continue;
    }

    // 合并：incoming 的元数据 + 旧的价格数据 + 合并后的时长
    const merged: UnifiedGame = {
      ...game,
      pricing: mergedPricing ?? game.pricing,
      extensions: {
        ...game.extensions,
        playtime: {
          foreverMinutes: mergedForever,
          twoWeeksMinutes: mergedTwoWeeks,
          lastPlayedTimestamp: mergedLastPlayed > 0 ? mergedLastPlayed : null,
          ...(game.extensions?.playtime?.platforms
            ? { platforms: game.extensions.playtime.platforms }
            : {}),
        },
      },
    };
    map.set(game.appId, merged);
    updatedCount++;
  }

  return {
    merged: Array.from(map.values()),
    newGames,
    newCount,
    updatedCount,
    unchangedCount,
  };
}
