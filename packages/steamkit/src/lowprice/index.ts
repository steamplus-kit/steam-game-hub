/**
 * @steam/steamkit/lowprice
 * 
 * Steam 低价分析模块 — 统一的价格获取、汇率转换、代购分析能力
 * 
 * 核心能力：
 * - AugmentedSteam API 客户端 (多区域价格 + 汇率)
 * - 统一汇率服务 (多数据源容错 + 缓存)
 * - 低价分析引擎 (代购分析 + 性价比评分)
 * - Steam 区域/货币映射
 * 
 * @example
 * ```ts
 * import { fetchAndAnalyzePrices, getRateToCNY, STEAM_REGIONS } from '@steam/steamkit/lowprice';
 * 
 * // 查询单游戏多区域价格
 * const result = await fetchAndAnalyzePrices(123456);
 * console.log(result.proxyAnalysis?.cheapestRegion);
 * 
 * // 获取汇率
 * await ensureRatesAvailable();
 * const cny = convertToCNY(9.99, 'USD');
 * ```
 */

// ── 类型 ──
export type {
  RegionInfo,
  RegionPrice,
  AugShopPrice,
  AugPriceOverview,
  AugPricesResponse,
  AugRatesResponse,
  ProxyAnalysis,
  PriceAnalysis,
  PriceTrend,
  ExchangeRateSource,
} from './types.js';

// ── 区域映射 ──
export {
  STEAM_REGIONS,
  REGION_CODE_NAME,
  REGION_FLAGS,
  REGION_CURRENCY_MAP,
  DEFAULT_SYNC_REGIONS,
  SYMBOL_TO_CODE,
  CURRENCY_CONFIGS,
  CURRENCY_CONFIG_MAP,
} from './region-mapping.js';
export type { CurrencyConfig } from './region-mapping.js';

// ── AugmentedSteam 客户端 ──
export {
  fetchPrices,
  fetchMultiRegionPrices,
  fetchRates,
  getBestCurrentPrice,
  getHistoricalLow,
  extractRateToCNY,
} from './augmented-steam-client.js';
export type { AugClientOptions } from './augmented-steam-client.js';

// ── 汇率服务 ──
export {
  configureStorage,
  loadCachedRates,
  fetchExchangeRates,
  ensureRatesAvailable,
  getRateToCNY,
  convertToCNY,
  formatCNY,
  getRateSourceInfo,
  importRatesFromCSV,
  startAutoSync,
  stopAutoSync,
} from './exchange-rate.js';
export type { StorageAdapter } from './exchange-rate.js';

// ── 价格分析引擎 ──
export {
  PROXY_COST_FACTOR,
  PROXY_THRESHOLD_PERCENT,
  CHEAP_REGIONS,
  calculateProxyAnalysis,
  calculateValueScore,
  extractRegionPrice,
  extractHistoricalLowCNY,
  fetchAndAnalyzePrices,
  batchAnalyzePrices,
} from './price-analysis.js';

// ── 商店页面聚合数据 (HLTB / Metacritic / 在线玩家 / 家庭共享) ──
export {
  fetchStorePageData,
  fetchBatchStorePageData,
  supportsFamilySharing,
  getMainStoryHours,
  getCompletionistHours,
  getMetacriticScore,
  getOpenCriticScore,
  getBestReviewScore,
  getCurrentPlayers,
  clearStorePageCache,
} from './store-page-data.js';
export type {
  StorePageData,
  HLTBData,
  ReviewsData,
  ReviewScore,
  WSGFData,
  PlayersData,
} from './store-page-data.js';

// ── 相似游戏推荐 (SteamPeek) ──
export {
  fetchSimilarGames,
  fetchBatchSimilarGames,
  clearSimilarGamesCache,
} from './similar-games.js';
export type { SimilarGame } from './similar-games.js';

// ── DLC 信息 ──
export {
  fetchDlcInfo,
  fetchBatchDlcInfo,
  clearDlcInfoCache,
} from './dlc-info.js';
export type { DlcInfo, DlcItem } from './dlc-info.js';

// ── 卡牌市场价格 ──
export {
  fetchCardPrices,
  calculateCardProfit,
  fetchBatchCardPrices,
  clearCardPriceCache,
} from './card-prices.js';
export type { CardPrice, CardPriceData } from './card-prices.js';

// ── 绝版游戏数据抓取 (steam-tracker.com) ──
export {
  parseDelistedHTML,
  fetchDelistedGames,
  buildDelistedIndex,
  calculateDelistedStats,
  loadCachedDelistedData,
  saveCachedDelistedData,
  getCacheMeta,
  clearDelistedCache,
  isCacheStale,
  loadDefaultDelistedData,
  transformRawToDelistedGameData,
} from './delisted-tracker.js';
export type { FetchDelistedOptions, DefaultDelistedDataBundle } from './delisted-tracker.js';
export type { DelistType, DelistedGameData } from './delisted-types.js';

// ── 商店应用详情元数据 (appdetails: 工坊检测 / 截图 / 分类 / 平台 / 包) ──
export {
  // 纯函数
  detectWorkshopSupport,
  hasCategory,
  detectDLCType,
  isDLC,
  extractAppMetadata,
  getWorkshopUrl,
  // 网络请求
  fetchAppMetadata,
  fetchBatchAppMetadata,
  fetchAppCategories,
  fetchBatchWorkshopSupport,
  hasWorkshopSupport,
  // 缓存管理
  clearAppMetadataCache,
  clearAppCategoryCache,
  clearAppDetailsCache,
} from './app-details.js';
export type {
  AppMetadata,
  AppCategory,
  AppScreenshot,
  AppMovie,
  AppPlatforms,
  AppPriceOverview,
  AppReleaseDate,
  AppMetacritic,
  AppSystemRequirement,
  AppSystemRequirements,
  AppPackageSub,
  AppPackageGroup,
  AppSupportInfo,
  AppContentDescriptors,
  AppAgeRating,
  AppFullgameInfo,
  AppDemoInfo,
  DLCType,
  AppCategoryInfo,
} from './app-details.js';
