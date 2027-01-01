/**
 * 类型模块
 * 导出所有 Steam API 响应类型
 */

export type {
  // 通用
  SteamAPIResponse,

  // ISteamUser
  SteamPlayerSummary,
  SteamFriend,
  SteamFriendsResponse,
  SteamPlayerBan,
  SteamUserGroup,
  SteamUserGroupsResponse,
  SteamVanityURLResponse,

  // IPlayerService
  SteamOwnedGame,
  SteamRecentlyPlayedGame,
  SteamRecentlyPlayedGamesResponse,
  SteamBadge,
  SteamBadgesResponse,
  SteamCommunityBadgeProgress,
  BadgeCardInfo,

  // ISteamUserStats
  SteamAchievement,
  SteamPlayerAchievementsResponse,
  SteamGlobalAchievement,
  SteamGameStat,
  SteamGameAchievement,
  SteamUserStatsResponse,
  SteamGameSchema,

  // ISteamApps
  SteamApp,
  SteamAppListResponse,
  SteamAppBeta,
  SteamAppBetasResponse,
  SteamAppDepotVersion,
  SteamAppDepotVersionsResponse,

  // ISteamNews
  SteamNewsItem,
  SteamNewsResponse,

  // ISteamChartsService
  SteamMostPlayedGame,
  SteamMostPlayedGamesResponse,

  // Steam Store
  SteamPriceOverview,
  SteamAppDetailsData,
  SteamAppDetails,

  // 卡牌挂卡 (Card Farming)
  FarmableGame,
  CardDropProgress,
} from './api.js';

export type {
  // Internal API 通用
  InternalAPIResponseBase,
  InternalAuthProvider,
  InternalEndpointHealth,
  InternalCacheEntry,

  // Internal API Store
  SteamStorePriceOverview,
  SteamStoreScreenshot,
  SteamStoreMovie,
  SteamStoreAppDetailsData,
  SteamStoreAppDetails,
  SteamStoreAppDetailsBatch,
  SteamStoreDLCResponse,

  // Internal API Reviews
  SteamStoreReviewSummary,
  SteamStoreReview,
  SteamStoreReviewsResponse,
  SteamStoreGameReviewData,
  SteamStoreReviewHistogram,

  // Internal API Wishlist
  SteamStoreWishlistItem,
  SteamStoreWishlistDataResponse,

  // Internal API Search / Featured / Genre
  SteamStoreSearchItem,
  SteamStoreSearchResponse,
  SteamStoreAppSearchItem,
  SteamStoreAppSearchResponse,
  SteamStoreFeaturedItem,
  SteamStoreFeaturedResponse,
  SteamStoreFeaturedCategory,
  SteamStoreFeaturedCategoriesResponse,
  SteamStoreGenre,
  SteamStoreGenreListResponse,

  // Local Steam 状态
  SteamLocalStatus,
} from './internal-api.js';

export { REVIEW_SCORE_DESC_CN, REVIEW_SCORE_CN } from './internal-api.js';

