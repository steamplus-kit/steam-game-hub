/**
 * @steam/data-core
 * Steam 数据抽取解析核心服务
 *
 * 提供统一的数据解析、类型定义、匹配引擎、货币服务
 * 供 steam-analytics 和 steam-game-library 两个项目共同使用
 */

// 类型系统
export * from './types/index.js';

// 解析器
export * from './parsers/index.js';

// 导入器
export * from './importers/index.js';

// 匹配引擎
export * from './matchers/index.js';

// 货币服务
export * from './currency/index.js';

// 旧版数据迁移
export * from './migration/index.js';

// 价格分析
export * from './analysis/index.js';

// 便捷入口
export { parseGameData } from './importers/game.js';
export { parseTransactionData, parseLicenseData, parseSteamReport } from './importers/transaction.js';
export { parsePlaytimeData } from './importers/playtime.js';
export { parseWishlistData, parseWishlistJSON, extractWishlistMeta, analyzeWishlist, isWishlistV21 } from './importers/wishlist.js';
export { parseBadgeData, parseBadgeJSON, parseBadgeCSV } from './importers/badge.js';
export { parseCloudStorageCollections, isCloudStorageCollectionData, serializeCollectionsToCloudStorage } from './importers/collection.js';
export { compareCollections, performIncrementalUpdate } from './analysis/collection-diff.js';
export { detectDataFormatAndType } from './parsers/detector.js';
export { matchGames, buildGameIndex, mergeGameRecords } from './matchers/engine.js';
export type { MatchAlgorithm } from './matchers/engine.js';
export { normalizeName, calculateSimilarity, normalizeNameFused, calculateSimilarityFused } from './matchers/normalizer.js';
export { buildDelistedIndex, matchDelisted, calculateUserDelistedCollection, sortByScarcity } from './matchers/delisted.js';
export { DELIST_TYPE_LABELS, DELIST_TYPE_SCARCITY } from './types/delisted.js';
export { detectCurrencyFromText, parsePriceWithCurrency, detectPrimaryCurrency } from './currency/detect.js';
export { getCurrencyInfo, getCurrencySymbol, getCurrencyNameCn, formatAmount } from './currency/config.js';

// 商店元数据
export * from './store-metadata';
