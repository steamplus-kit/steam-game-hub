/**
 * 匹配引擎
 * 统一两个项目中的数据匹配逻辑
 */

import type { UnifiedGame } from '../types/game.js';
import {
  normalizeName, calculateSimilarity,
  normalizeNameFused, calculateSimilarityFused,
} from './normalizer.js';

/** 匹配算法类型 */
export type MatchAlgorithm = 'levenshtein' | 'fused';

/** 匹配结果 */
export interface MatchResult<T> {
  matched: T[];
  unmatched: T[];
  conflicts: Array<{
    item: T;
    candidates: Array<{ appId: number; name: string; score: number }>;
  }>;
  stats: {
    total: number;
    matched: number;
    unmatched: number;
    fuzzy: number;
    exact: number;
  };
}

/** 匹配选项 */
export interface MatchOptions {
  /** 模糊匹配阈值 (0-1)，默认 0.6 */
  fuzzyThreshold?: number;
  /** 是否使用 AppID 精确匹配，默认 true */
  useAppIdMatch?: boolean;
  /** 是否使用名称匹配，默认 true */
  useNameMatch?: boolean;
  /** 是否使用反向索引，默认 true */
  useReverseIndex?: boolean;
  /** 匹配算法：'levenshtein'(原版,analytics默认) | 'fused'(融合版,library默认)，默认 'levenshtein' */
  algorithm?: MatchAlgorithm;
}

/** 游戏索引 */
export interface GameIndex {
  /** AppID -> 游戏映射 */
  byAppId: Map<number, UnifiedGame>;
  /** 标准化名称 -> AppID[] 映射 */
  byNormalizedName: Map<string, number[]>;
}

/**
 * 构建游戏索引
 * @param algorithm 匹配算法，默认 'levenshtein'
 */
export function buildGameIndex(games: UnifiedGame[], algorithm: MatchAlgorithm = 'levenshtein'): GameIndex {
  const normalize = algorithm === 'fused' ? normalizeNameFused : normalizeName;
  const byAppId = new Map<number, UnifiedGame>();
  const byNormalizedName = new Map<string, number[]>();

  for (const game of games) {
    // AppID 索引
    byAppId.set(game.appId, game);

    // 名称索引（中英文都索引）
    const names = [game.name.cn, game.name.en].filter(Boolean);
    for (const name of names) {
      const normalized = normalize(name!);
      if (normalized) {
        const existing = byNormalizedName.get(normalized) || [];
        if (!existing.includes(game.appId)) {
          existing.push(game.appId);
          byNormalizedName.set(normalized, existing);
        }
      }
    }
  }

  return { byAppId, byNormalizedName };
}

/**
 * 通过 AppID 匹配
 */
export function matchByAppId(
  appId: number,
  index: GameIndex
): UnifiedGame | null {
  return index.byAppId.get(appId) || null;
}

/**
 * 通过名称匹配
 * @param algorithm 匹配算法，默认 'levenshtein'
 */
export function matchByName(
  name: string,
  index: GameIndex,
  threshold: number = 0.6,
  algorithm: MatchAlgorithm = 'levenshtein'
): { game: UnifiedGame; score: number } | null {
  if (!name) return null;

  const normalize = algorithm === 'fused' ? normalizeNameFused : normalizeName;
  const similarity = algorithm === 'fused' ? calculateSimilarityFused : calculateSimilarity;

  const normalized = normalize(name);

  // 先尝试精确匹配
  const exactMatches = index.byNormalizedName.get(normalized);
  if (exactMatches && exactMatches.length > 0) {
    const game = index.byAppId.get(exactMatches[0]);
    if (game) {
      return { game, score: 1 };
    }
  }

  // 模糊匹配
  let bestMatch: { game: UnifiedGame; score: number } | null = null;

  for (const [indexedName, appIds] of index.byNormalizedName) {
    const sim = similarity(normalized, indexedName);

    if (sim >= threshold) {
      if (!bestMatch || sim > bestMatch.score) {
        const game = index.byAppId.get(appIds[0]);
        if (game) {
          bestMatch = { game, score: sim };
        }
      }
    }
  }

  return bestMatch;
}

/**
 * 匹配游戏记录到游戏库
 * 支持 AppID 精确匹配和名称模糊匹配
 */
export function matchGames<T extends { appId?: number; name?: string }>(
  items: T[],
  games: UnifiedGame[],
  options: MatchOptions = {}
): MatchResult<T & { matchedGame?: UnifiedGame; matchType?: 'exact' | 'fuzzy' | 'none' }> {
  const {
    fuzzyThreshold = 0.6,
    useAppIdMatch = true,
    useNameMatch = true,
    algorithm = 'levenshtein',
  } = options;

  const index = buildGameIndex(games, algorithm);
  const result: MatchResult<T & { matchedGame?: UnifiedGame; matchType?: 'exact' | 'fuzzy' | 'none' }> = {
    matched: [],
    unmatched: [],
    conflicts: [],
    stats: {
      total: items.length,
      matched: 0,
      unmatched: 0,
      fuzzy: 0,
      exact: 0,
    },
  };

  for (const item of items) {
    let matchedGame: UnifiedGame | null = null;
    let matchType: 'exact' | 'fuzzy' | 'none' = 'none';

    // 1. 尝试 AppID 精确匹配
    if (useAppIdMatch && item.appId) {
      matchedGame = matchByAppId(item.appId, index);
      if (matchedGame) {
        matchType = 'exact';
      }
    }

    // 2. 尝试名称匹配
    if (!matchedGame && useNameMatch && item.name) {
      const nameMatch = matchByName(item.name, index, fuzzyThreshold, algorithm);
      if (nameMatch) {
        matchedGame = nameMatch.game;
        matchType = nameMatch.score >= 0.95 ? 'exact' : 'fuzzy';
      }
    }

    // 构建结果
    const enrichedItem = {
      ...item,
      matchedGame: matchedGame || undefined,
      matchType,
    };

    if (matchedGame) {
      result.matched.push(enrichedItem);
      result.stats.matched++;
      if (matchType === 'exact') {
        result.stats.exact++;
      } else {
        result.stats.fuzzy++;
      }
    } else {
      result.unmatched.push(enrichedItem);
      result.stats.unmatched++;
    }
  }

  return result;
}

/**
 * 合并游戏记录
 * 将多个来源的数据合并到一个游戏记录中
 */
export function mergeGameRecords(
  existing: UnifiedGame,
  incoming: UnifiedGame,
  strategy: 'max' | 'sum' | 'replace' | 'keep_existing' = 'max'
): UnifiedGame {
  const merged: UnifiedGame = { ...existing };

  // 合并名称（保留两者）
  if (incoming.name.cn && !merged.name.cn) merged.name.cn = incoming.name.cn;
  if (incoming.name.en && !merged.name.en) merged.name.en = incoming.name.en;

  // 合并价格信息
  if (incoming.pricing) {
    switch (strategy) {
      case 'max':
        merged.pricing = {
          cnPrice: Math.max(merged.pricing.cnPrice ?? 0, incoming.pricing.cnPrice ?? 0) || merged.pricing.cnPrice,
          lowestPrice: Math.min(merged.pricing.lowestPrice ?? Infinity, incoming.pricing.lowestPrice ?? Infinity) || merged.pricing.lowestPrice,
          lowestRegion: incoming.pricing.lowestRegion || merged.pricing.lowestRegion,
          priceDiff: incoming.pricing.priceDiff || merged.pricing.priceDiff,
          discount: incoming.pricing.discount || merged.pricing.discount,
          regionPrices: { ...merged.pricing.regionPrices, ...incoming.pricing.regionPrices },
        };
        break;
      case 'replace':
        merged.pricing = incoming.pricing;
        break;
      case 'sum':
        // 累加型策略：金额相加，最低价取更小值，区域价格合并
        merged.pricing = {
          ...incoming.pricing,
          cnPrice: (merged.pricing.cnPrice ?? 0) + (incoming.pricing.cnPrice ?? 0),
          lowestPrice:
            Math.min(
              merged.pricing.lowestPrice ?? Infinity,
              incoming.pricing.lowestPrice ?? Infinity,
            ) || merged.pricing.lowestPrice,
          lowestRegion: incoming.pricing.lowestRegion || merged.pricing.lowestRegion,
          priceDiff: (merged.pricing.priceDiff ?? 0) + (incoming.pricing.priceDiff ?? 0),
          discount: incoming.pricing.discount || merged.pricing.discount,
          regionPrices: { ...merged.pricing.regionPrices, ...incoming.pricing.regionPrices },
        };
        break;
      case 'keep_existing':
        // 不改变价格
        break;
    }
  }

  // 合并元数据
  if (incoming.metadata) {
    merged.metadata = {
      rating: incoming.metadata.rating || merged.metadata.rating,
      reviewCount: incoming.metadata.reviewCount || merged.metadata.reviewCount,
      coverUrl: incoming.metadata.coverUrl || merged.metadata.coverUrl,
      storeUrl: incoming.metadata.storeUrl || merged.metadata.storeUrl,
      releaseDate: incoming.metadata.releaseDate || merged.metadata.releaseDate,
      type: incoming.metadata.type || merged.metadata.type,
      genres: [...new Set([...(merged.metadata.genres || []), ...(incoming.metadata.genres || [])])],
      categories: [...new Set([...(merged.metadata.categories || []), ...(incoming.metadata.categories || [])])],
      developers: [...new Set([...(merged.metadata.developers || []), ...(incoming.metadata.developers || [])])],
      publishers: [...new Set([...(merged.metadata.publishers || []), ...(incoming.metadata.publishers || [])])],
    };
  }

  // 合并扩展数据
  if (incoming.extensions) {
    merged.extensions = {
      ...merged.extensions,
      ...incoming.extensions,
    };
  }

  return merged;
}
