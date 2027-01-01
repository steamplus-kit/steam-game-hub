/**
 * @steam/steamkit
 * 
 * Steam Web API 客户端工具包
 * 提供 SteamID/GameID 标识符处理、统一的 Web API 客户端、
 * 完整的类型定义、CDN URL 工具、格式化函数、AI 分析等核心能力
 * 
 * 供 steam-analytics 和 steam-game-library 等项目共同使用
 */

// 标识符
export {
  SteamID,
  EUniverse,
  EAccountType,
  INSTANCE_ALL,
  INSTANCE_DESKTOP,
  INSTANCE_CONSOLE,
  INSTANCE_WEB,
  GameID,
  EGameIDType,
} from './identifiers/index.js';

// 客户端
export {
  WebAPIClient,
  createWebAPIClient,
  DEFAULT_WEB_API_BASE,
  InternalWebAPIClient,
  createInternalWebAPIClient,
  DEFAULT_INTERNAL_STORE_BASE,
  SteamWebAPIError,
  isRetryableNetworkError,
  fetchWithRetry,
  fetchWithTimeout,
  sleep,
  calculateRetryDelay,
  isRetryableStatus,
  DEFAULT_TIMEOUT,
  DEFAULT_MAX_RETRIES,
} from './client/index.js';
export type {
  WebAPIClientConfig,
  WebAPIResponse,
  InterfaceInfo,
  MethodInfo,
  ParameterInfo,
  InternalWebAPIClientConfig,
  InternalFallbackFactory,
} from './client/index.js';


// 类型（仅导出最常用的，完整列表从 @steam/steamkit/types 导入）
export type {
  SteamPlayerSummary,
  SteamOwnedGame,
  SteamFriend,
  SteamBadgesResponse,
  SteamRecentlyPlayedGamesResponse,
  SteamPlayerBan,
  SteamPlayerAchievementsResponse,
  SteamGlobalAchievement,
  SteamGameSchema,
  SteamUserStatsResponse,
  SteamAppDetails,
  SteamAppDetailsData,
  SteamStoreAppDetailsData,
  SteamNewsResponse,
  SteamMostPlayedGamesResponse,
  FarmableGame,
  CardDropProgress,
  BadgeCardInfo,
  SteamLocalStatus,
} from './types/index.js';

// 工具类型（徽章解析）
export type {
  SteamBadgeType,
  SteamActivityBadgeDef,
  ActivityBadgeType,
} from './utils/index.js';
export {
  // CDN URL
  getAvatarURL,
  getDefaultAvatarURL,
  getAppIconURL,
  getAppHeaderURL,
  getLegacyHeaderURL,
  getCapsuleURL,
  getScreenshotURL,
  getMovieURL,
  getGameIconURL,
  getStoreURL,
  getCommunityURL,
  getAppCommunityURL,
  // 格式化
  formatPlaytime,
  steamTimeToDate,
  dateToSteamTime,
  formatSteamTime,
  formatTimestamp,
  formatFileSize,
  getPersonaStateText,
  // 验证
  isValidApiKey,
  isValidSteamId64,
  isValidAppId,
  extractSteamIdFromURL,
  extractCustomUrlFromURL,
  extractAppIdFromStoreURL,
  // 通用
  decodeHexString,
  encodeHexString,
  bytesToBase64,
  base64ToBytes,
  generateRandomBytes,
  crc32,
  adler32,
  debounce,
  throttle,
  deepClone,
  safeJSONParse,
  getSteamPath,
  // 卡牌挂卡推断
  CARD_DROP_INTERVAL_MINUTES,
  FAST_DROP_PLAYTIME_THRESHOLD,
  MAX_BADGE_LEVEL,
  DEFAULT_TOTAL_CARDS,
  CARDS_PER_BADGE_LEVEL,
  STALL_DETECTION_POLLS,
  isGameBadge,
  isBadgeFarmable,
  estimateTotalCards,
  estimateCardsDropped,
  calculateEstimatedTime,
  inferCardDropProgress,
  detectStall,
  buildFarmableGame,
  buildBadgeMap,
  // 徽章解析与分类
  STEAM_COMMUNITY_BADGE_NAMES,
  STEAM_EVENT_APPID_MAP,
  STEAM_ACTIVITY_BADGES,
  ACTIVITY_TYPE_LABELS,
  isSteamGameBadge,
  findSteamActivityBadge,
  isSteamCommunityBadge,
  getSteamCommunityBadgeName,
  classifySteamBadge,
  resolveSteamBadgeName,
  getSteamBadgeIconUrl,
  getSteamActivityIconUrl,
  getSteamBadgeMaxLevel,
  isSteamBadgeCompleted,
} from './utils/index.js';

// 常量
export {
  STEAM_WEB_API_BASE,
  STEAM_STORE_API_BASE,
  STEAM_COMMUNITY_BASE,
  STEAM_CDN_BASE,
  STEAM_INTERFACES,
  STEAM_METHODS,
  EPersonaState,
  PERSONA_STATE_NAMES,
  EFriendRelationship,
  FRIEND_RELATIONSHIP_NAMES,
  GAME_LANGUAGES,
  getLanguageName,
  // Steam 商店应用分类
  APP_CATEGORY_SINGLEPLAYER,
  APP_CATEGORY_MULTIPLAYER,
  APP_CATEGORY_COOP,
  APP_CATEGORY_ACHIEVEMENTS,
  APP_CATEGORY_CLOUD,
  APP_CATEGORY_CONTROLLER,
  APP_CATEGORY_CARDS,
  APP_CATEGORY_WORKSHOP,
  APP_CATEGORY_IN_APP_PURCHASE,
  APP_CATEGORY_REMOTE_PLAY_PHONE,
  APP_CATEGORY_REMOTE_PLAY_TABLET,
  APP_CATEGORY_REMOTE_PLAY_TV,
  APP_CATEGORY_REMOTE_PLAY_TOGETHER,
  APP_CATEGORY_LAN,
  APP_CATEGORY_PVP,
  APP_CATEGORY_LEADERBOARDS,
  STEAM_STORE_CATEGORIES,
  getStoreCategoryName,
  // 创意工坊 URL 工具
  STEAM_WORKSHOP_BROWSE_BASE,
  getWorkshopBrowseURL,
} from './constants/index.js';

// 低价分析模块
// 通过 @steam/steamkit/lowprice 单独导入可获得完整能力，此处仅重新导出核心 API
export {
  // 区域映射
  STEAM_REGIONS,
  REGION_CODE_NAME,
  REGION_FLAGS,
  REGION_CURRENCY_MAP,
  DEFAULT_SYNC_REGIONS,
  SYMBOL_TO_CODE,
  CURRENCY_CONFIGS,
  CURRENCY_CONFIG_MAP,
  // AugmentedSteam 客户端
  fetchPrices,
  fetchMultiRegionPrices,
  fetchRates,
  getBestCurrentPrice,
  getHistoricalLow,
  extractRateToCNY,
  // 汇率服务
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
  // 价格分析引擎
  PROXY_COST_FACTOR,
  PROXY_THRESHOLD_PERCENT,
  CHEAP_REGIONS,
  calculateProxyAnalysis,
  calculateValueScore,
  extractRegionPrice,
  extractHistoricalLowCNY,
  fetchAndAnalyzePrices,
  batchAnalyzePrices,
  // 商店页面聚合数据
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
  // 相似游戏推荐
  fetchSimilarGames,
  fetchBatchSimilarGames,
  clearSimilarGamesCache,
  // DLC 信息
  fetchDlcInfo,
  fetchBatchDlcInfo,
  clearDlcInfoCache,
  // 卡牌市场价格
  fetchCardPrices,
  calculateCardProfit,
  fetchBatchCardPrices,
  clearCardPriceCache,
  // 绝版游戏数据
  fetchDelistedGames,
  parseDelistedHTML,
  buildDelistedIndex,
  calculateDelistedStats,
  loadCachedDelistedData,
  saveCachedDelistedData,
  getCacheMeta,
  clearDelistedCache,
  isCacheStale,
  loadDefaultDelistedData,
  transformRawToDelistedGameData,
  // 商店应用详情元数据 (appdetails: 工坊检测 / 截图 / 分类 / 平台 / 包)
  detectWorkshopSupport,
  hasCategory,
  detectDLCType,
  isDLC,
  extractAppMetadata,
  getWorkshopUrl,
  fetchAppMetadata,
  fetchBatchAppMetadata,
  fetchAppCategories,
  fetchBatchWorkshopSupport,
  hasWorkshopSupport,
  clearAppMetadataCache,
  clearAppCategoryCache,
  clearAppDetailsCache,
} from './lowprice/index.js';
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
  CurrencyConfig,
  AugClientOptions,
  StorageAdapter,
  StorePageData,
  HLTBData,
  ReviewsData,
  ReviewScore,
  WSGFData,
  PlayersData,
  SimilarGame,
  DlcInfo,
  DlcItem,
  CardPrice,
  CardPriceData,
  FetchDelistedOptions,
  DefaultDelistedDataBundle,
  // 商店应用详情元数据类型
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
} from './lowprice/index.js';

/**
 * Steam Community 游戏列表获取模块
 */
export * from './community/index.js';

// AI 分析模块
export * from './ai/index.js';

// Policy 引擎（plugin 权限评估）
export * from './policy/index.js';

/** 包版本号 */
export const STEAMKIT_VERSION = '1.1.0';
