/**
 * Steam Internal Web API 类型定义
 *
 * 覆盖 store.steampowered.com / steamcommunity.com 非官方公开端点的响应类型。
 * 这些端点来自 Revadike/InternalSteamWebAPI Wiki，可能随时变更，仅供只读场景使用。
 */

// ============================================================
// 通用结构
// ============================================================

/** Internal API 端点响应基类（ success 字段常见为 1 / 0 或 true / false ） */
export interface InternalAPIResponseBase {
  success?: number | boolean;
}

/** 评分描述中文映射（review_score_desc -> 中文） */
export const REVIEW_SCORE_DESC_CN: Record<string, string> = {
  'Overwhelmingly Positive': '好评如潮',
  'Very Positive': '特别好评',
  'Mostly Positive': '多半好评',
  'Positive': '好评',
  'Mixed': '褒贬不一',
  'Mostly Negative': '多半差评',
  'Negative': '差评',
  'Very Negative': '差评如潮',
  'Overwhelmingly Negative': '差评如潮',
  'No user reviews': '暂无评测',
};

/** review_score (0-9) -> 中文描述 */
export const REVIEW_SCORE_CN: Record<number, string> = {
  0: '暂无评测',
  1: '差评如潮',
  2: '多半差评',
  3: '褒贬不一',
  4: '褒贬不一',
  5: '多半好评',
  6: '好评如潮',
  7: '特别好评',
  8: '特别好评',
  9: '好评如潮',
};

// ============================================================
// /api/appdetails - 商店应用详情
// ============================================================

/** 应用详情价格信息 */
export interface SteamStorePriceOverview {
  currency: string;
  initial: number;
  final: number;
  discount_percent: number;
  initial_formatted?: string;
  final_formatted?: string;
}

/** 应用详情截图 */
export interface SteamStoreScreenshot {
  id: number;
  path_thumbnail: string;
  path_full: string;
}

/** 应用详情视频 */
export interface SteamStoreMovie {
  id: number;
  name: string;
  thumbnail: string;
  webm: { '480': string; max: string };
  mp4: { '480': string; max: string };
  highlight?: boolean;
  /** 较新的流式格式（dash_av1 / dash_h264 / hls_h264），索引签名以兼容 */
  [key: string]: unknown;
}

/** 系统配置要求（可能为空数组 `[]` 表示无要求） */
export type SteamStoreRequirement = { minimum?: string; recommended?: string } | [];

/** 购买选项子项 */
export interface SteamStorePackageSub {
  packageid?: number;
  percent_savings_text?: string;
  percent_savings?: number;
  option_text?: string;
  option_description?: string;
  can_get_free_license?: string | number | boolean;
  is_free_license?: boolean;
  price_in_cents_with_discount?: number;
}

/** 购买选项分组 */
export interface SteamStorePackageGroup {
  name?: string;
  title?: string;
  description?: string;
  selection_text?: string;
  display_type?: number;
  is_recurring_subscription?: string | boolean;
  subs?: SteamStorePackageSub[];
}

/** 客服联系信息 */
export interface SteamStoreSupportInfo {
  url?: string;
  email?: string;
}

/** 内容描述符（暴力、血腥等警示） */
export interface SteamStoreContentDescriptors {
  ids: number[];
  notes?: string | null;
}

/** 各地区年龄评级（键为机构代码） */
export type SteamStoreRatings = Record<string, { rating?: string; descriptors?: string; use_age_gate?: boolean }> | null;

/** DLC / 资料片的父游戏信息 */
export interface SteamStoreFullgame {
  appid: string | number;
  name: string;
}

/** 试玩版信息 */
export interface SteamStoreDemo {
  appid: number;
  description?: string;
}

/** 应用详情数据体 */
export interface SteamStoreAppDetailsData {
  type: string;
  name: string;
  steam_appid: number;
  /** 年龄限制：0=无限制，18=成人 */
  required_age?: number | string;
  is_free?: boolean;
  /** 控制器支持："full" | "partial" */
  controller_support?: string;
  /** DLC App ID 列表 */
  dlc?: number[];
  /** DLC / 资料片的父游戏信息（仅 type=dlc/music 时存在） */
  fullgame?: SteamStoreFullgame;
  /** 试玩版列表 */
  demos?: SteamStoreDemo[];
  detailed_description?: string;
  about_the_game?: string;
  short_description?: string;
  supported_languages?: string;
  header_image?: string;
  capsule_image?: string;
  capsule_imagev5?: string;
  background?: string;
  background_raw?: string;
  website?: string | null;
  legal_notice?: string;
  pc_requirements?: SteamStoreRequirement;
  mac_requirements?: SteamStoreRequirement;
  linux_requirements?: SteamStoreRequirement;
  developers?: string[];
  publishers?: string[];
  price_overview?: SteamStorePriceOverview;
  packages?: number[];
  package_groups?: SteamStorePackageGroup[];
  platforms?: { windows: boolean; mac: boolean; linux: boolean };
  categories?: { id: number; description: string }[];
  genres?: { id: string; description: string }[];
  release_date?: { coming_soon: boolean; date: string };
  screenshots?: SteamStoreScreenshot[];
  movies?: SteamStoreMovie[];
  metacritic?: { score: number; url: string };
  achievements?: { total?: number; highlighted?: { name: string; path: string }[] };
  recommendations?: { total: number };
  support_info?: SteamStoreSupportInfo;
  content_descriptors?: SteamStoreContentDescriptors;
  /** 各地区年龄评级（ESRB / PEGI / USK / ...），无评级时为 null */
  ratings?: SteamStoreRatings;
}

/** /api/appdetails 单个应用响应 */
export interface SteamStoreAppDetails {
  success: boolean;
  data?: SteamStoreAppDetailsData;
}

/** /api/appdetails 批量响应：Record<appid, SteamStoreAppDetails> */
export type SteamStoreAppDetailsBatch = Record<string, SteamStoreAppDetails>;

// ============================================================
// /api/dlcforapp - DLC 列表
// ============================================================

/** /api/dlcforapp 响应 */
export interface SteamStoreDLCResponse {
  status: number;
  dlcids?: number[];
}

// ============================================================
// /appreviews/:appid - 评测
// ============================================================

/** Steam Reviews API query_summary */
export interface SteamStoreReviewSummary {
  num_reviews: number;
  review_score: number;
  review_score_desc: string;
  total_positive: number;
  total_negative: number;
  total_reviews: number;
  total_commendations?: number;
}

/** Steam Reviews API 单条评测（仅列出 query_summary 常用字段） */
export interface SteamStoreReview {
  recommendationid: string;
  author: {
    steamid: string;
    num_games_owned: number;
    num_reviews: number;
    playtime_forever: number;
    playtime_last_two_weeks: number;
    playtime_at_review: number;
    last_played: number;
  };
  language: string;
  review: string;
  timestamp_created: number;
  timestamp_updated: number;
  voted_up: boolean;
  votes_up: number;
  votes_funny: number;
  weighted_vote_score: number;
  comment_count: number;
  steam_purchase: boolean;
  received_for_free: boolean;
  written_during_early_access: boolean;
  hidden_in_steam_china: boolean;
  purchase_type: number;
}

/** /appreviews/:appid 响应 */
export interface SteamStoreReviewsResponse {
  success: number;
  query_summary: SteamStoreReviewSummary;
  reviews?: SteamStoreReview[];
  cursor?: string;
}

/** 处理后的游戏评价数据（用于 UI 展示） */
export interface SteamStoreGameReviewData {
  appId: number;
  totalPositive: number;
  totalNegative: number;
  totalReviews: number;
  /** 好评率百分比 (0~100) */
  positiveRate: number;
  /** Steam 评分等级 (0~9) */
  reviewScore: number;
  /** Steam 评分描述（英文） */
  reviewScoreDesc: string;
  /** 中文评分描述 */
  reviewScoreDescCn: string;
  /** 数据获取时间（Unix 毫秒） */
  fetchedAt: number;
}

// ============================================================
// /appreviewhistogram/:appid - 评测直方图
// ============================================================

/** /appreviewhistogram 响应 */
export interface SteamStoreReviewHistogram {
  success: boolean;
  results?: {
    /** 直方图数据，按天/月聚合，键为时间戳，值为计数 */
    histogram?: Record<string, number>;
    /** 最近好评数 */
    recent?: number[];
    /** 整体好评数 */
    all?: number[];
    [key: string]: unknown;
  };
}

// ============================================================
// /wishlist/profiles/:steamid/wishlistdata - 公开愿望单
// ============================================================

/** 愿望单条目 */
export interface SteamStoreWishlistItem {
  appid: number;
  priority: number;
  added: number;
  /** 免费游戏可能为 0 */
  subs?: { packageid: number; bundleid?: number; [key: string]: unknown }[];
}

/** /wishlist/profiles/:steamid/wishlistdata 响应 */
export interface SteamStoreWishlistDataResponse {
  response?: {
    items?: SteamStoreWishlistItem[];
  };
}

// ============================================================
// /api/storesearch - 商店搜索
// ============================================================

/** 商店搜索条目 */
export interface SteamStoreSearchItem {
  id: number;
  name: string;
  price?: SteamStorePriceOverview;
  tiny_image?: string;
  metascore?: string;
  tags?: string[];
  type?: string;
}

/** /api/storesearch 响应 */
export interface SteamStoreSearchResponse {
  items?: SteamStoreSearchItem[];
  total?: number;
  pages?: number;
}

// ============================================================
// /actions/SearchApps/:query - 应用搜索（客户端同款）
// ============================================================

/** 应用搜索条目 */
export interface SteamStoreAppSearchItem {
  appid: number;
  name: string;
  icon?: string;
  logo?: string;
  friend_recommended?: boolean;
  in_library?: boolean;
  already_know?: boolean;
}

/** /actions/SearchApps/:query 响应 */
export interface SteamStoreAppSearchResponse {
  success?: boolean;
  results?: SteamStoreAppSearchItem[];
}

// ============================================================
// /api/featured / /api/featuredcategories - 主页推荐
// ============================================================

/** 推荐项 */
export interface SteamStoreFeaturedItem {
  id: number;
  name: string;
  discounted: boolean;
  discount_percent: number;
  original_price?: number | null;
  final_price: number;
  currency?: string;
  large_capsule_image?: string;
  small_capsule_image?: string;
  windows_available: boolean;
  mac_available: boolean;
  linux_available: boolean;
  streamingvideo_available: boolean;
  header_image?: string;
  controller_support?: string;
  head_tags?: string[];
}

/** /api/featured 响应 */
export interface SteamStoreFeaturedResponse {
  large_capsules?: SteamStoreFeaturedItem[];
  featured_win?: SteamStoreFeaturedItem[];
  featured_mac?: SteamStoreFeaturedItem[];
  featured_linux?: SteamStoreFeaturedItem[];
  layout?: string;
  status?: number;
}

/** /api/featuredcategories 分类项 */
export interface SteamStoreFeaturedCategory {
  id: string;
  name: string;
  items?: SteamStoreFeaturedItem[];
}

/** /api/featuredcategories 响应 */
export type SteamStoreFeaturedCategoriesResponse = Record<string, SteamStoreFeaturedCategory>;

// ============================================================
// /api/getgenrelist - 类型字典
// ============================================================

/** 类型字典条目 */
export interface SteamStoreGenre {
  id: string;
  name: string;
}

/** /api/getgenrelist 响应 */
export interface SteamStoreGenreListResponse {
  status?: number;
  genres?: SteamStoreGenre[];
}

// ============================================================
// 运行中游戏 / 本地 Steam 状态（扩展点）
// ============================================================

/** 本地 Steam 客户端运行状态（由 Rust 端 / steam_process 推断） */
export interface SteamLocalStatus {
  isRunning: boolean;
  pid?: number;
  steamPath?: string;
  steamExePath?: string;
  activeUser?: string;
  runningAppId?: number;
  libraryFolders: string[];
  lastChecked: number;
}

// ============================================================
// Internal 客户端配置与降级数据
// ============================================================

/** Internal 客户端鉴权提供者（P1 预留） */
export interface InternalAuthProvider {
  /** 返回 steamLoginSecure Cookie 等鉴权信息 */
  getAuthHeaders(): Promise<Record<string, string>>;
}

/** 端点级失败统计（用于熔断） */
export interface InternalEndpointHealth {
  consecutiveFailures: number;
  lastFailureAt: number;
  isOpen: boolean;
}

/** 缓存条目 */
export interface InternalCacheEntry<T> {
  data: T;
  cachedAt: number;
  ttlMs: number;
}
