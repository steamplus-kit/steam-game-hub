/**
 * 旧版数据迁移类型定义
 *
 * 描述 steam-analytics 和 steam-game-library 两个旧版项目的
 * 导出数据结构，以及迁移过程中的中间类型。
 */

// ============================================================
// 旧版 steam-analytics 导出格式
// ============================================================

/** analytics 导出的消费记录（旧版格式） */
export interface LegacyAnalyticsTransaction {
  id?: string;
  transactionId?: string;
  date: string;
  itemName?: string;
  action?: string;
  category?: string;
  totalAmount?: number;
  total?: string;
  walletChange?: number;
  wallet_change?: string;
  paymentMethod?: string;
  payments?: Array<{ method: string; amount: string }>;
  relatedAppId?: number;
  isBundle?: boolean;
  bundleItemsCount?: number;
}

/** analytics 导出的游戏记录（旧版格式） */
export interface LegacyAnalyticsGame {
  appId: number;
  name?: string;
  nameCn?: string;
  nameEn?: string;
  storeUrl?: string;
  headerImageUrl?: string;
  releaseDate?: string;
  type?: string;
  createdAt?: string;
  updatedAt?: string;
  rating?: number;
  reviewCount?: number;
  cnPrice?: number;
  lowestPrice?: number;
  lowestRegion?: string;
  priceDiff?: number;
  regionPrices?: Record<string, { code?: string; price_cny?: number | null; original?: string }>;
  coverUrl?: string;
}

/** analytics 导出的游玩时长记录（旧版格式） */
export interface LegacyAnalyticsPlaytime {
  id?: string;
  appId: number;
  name?: string;
  playtimeForeverMinutes?: number;
  playtimeForeverHours?: number;
  playtime2WeeksMinutes?: number;
  playtime2WeeksHours?: number;
  lastPlayedTimestamp?: number;
  lastPlayedDate?: string;
  recordDate?: string;
}

/** analytics 导出的愿望单记录（旧版格式） */
export interface LegacyAnalyticsWishlist {
  id?: string;
  appId: number;
  name?: string;
  addedDate?: string;
  releaseDate?: string;
  currentPrice?: number;
  currentDiscount?: number;
  originalPrice?: number;
  reviewsCount?: number;
  reviewsPositivePercent?: number;
  isInLibrary?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** analytics 导出的许可证记录（旧版格式） */
export interface LegacyAnalyticsLicense {
  id?: string;
  licenseId?: string;
  date: string;
  itemName?: string;
  category?: string;
  details?: string;
  relatedAppId?: number;
  acquisitionType?: string;
}

/** analytics 导出的收藏分组（旧版格式） */
export interface LegacyAnalyticsCollection {
  id?: string;
  collectionId?: string;
  name: string;
  gameCount?: number;
  sortOrder?: number;
  source?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** analytics 导出的游戏-收藏关联（旧版格式） */
export interface LegacyAnalyticsGameCollection {
  id?: string;
  appId?: number;
  collectionId?: string;
  addedAt?: string;
}

/** analytics 导出的游戏状态（旧版格式） */
export interface LegacyAnalyticsGameStatus {
  appId: number;
  isFavorite?: boolean;
  isHidden?: boolean;
  isInstalled?: boolean;
  collectionIds?: string[];
  updatedAt?: string;
}

/** steam-analytics 完整导出载荷 */
export interface LegacyAnalyticsPayload {
  schemaVersion?: number;
  exportedAt?: string;
  source: 'steam-analytics';
  games?: LegacyAnalyticsGame[];
  transactions?: LegacyAnalyticsTransaction[];
  playtime?: LegacyAnalyticsPlaytime[];
  wishlist?: LegacyAnalyticsWishlist[];
  licenses?: LegacyAnalyticsLicense[];
  collections?: LegacyAnalyticsCollection[];
  gameCollections?: LegacyAnalyticsGameCollection[];
  gameStatus?: LegacyAnalyticsGameStatus[];
  settings?: Record<string, unknown>;
}

// ============================================================
// 旧版 steam-game-library 导出格式
// ============================================================

/** library 导出的游戏记录（旧版格式） */
export interface LegacyLibraryGame {
  appid?: number;
  appId?: number;
  name_cn?: string;
  name_en?: string;
  name?: string;
  rating?: number;
  review_count?: number;
  discount?: string;
  cn_price?: number | null;
  lowest_price?: number | null;
  lowest_region?: string;
  price_diff?: number;
  cover_image?: string;
  steam_url?: string;
  region_prices?: Record<string, { code?: string; price_cny?: number | null; original?: string }>;
  release_date?: string;
  type?: string;
  header_image_url?: string;
  playtime_forever_minutes?: number;
  playtime_2weeks_minutes?: number;
  last_played_timestamp?: number;
  achievements_total?: number;
  achievements_unlocked?: number;
  achievements_percentage?: number;
  has_dlc?: boolean;
  has_workshop?: boolean;
  has_market?: boolean;
  has_leaderboards?: boolean;
  dlc_count?: number;
  price_history?: unknown[];
  historical_low?: unknown;
}

/** library 导出的消费记录（旧版格式） */
export interface LegacyLibraryTransaction {
  date?: string;
  item?: string;
  action?: string;
  category?: string;
  total?: string;
  wallet_change?: string;
  payments?: Array<{ method?: string; amount?: string }>;
  related_appid?: number;
  match_type?: string;
  match_confidence?: number;
  payment_method?: string;
  payment_amount?: number;
  total_amount?: number;
  wallet_change_amount?: number;
  is_bundle?: boolean;
  bundle_items_count?: number;
  // 也可能是 steam-analytics 格式
  itemName?: string;
  totalAmount?: number;
  walletChange?: number;
  paymentMethod?: string;
}

/** library 导出的愿望单（旧版格式） */
export interface LegacyLibraryWishlist {
  appid?: number;
  appId?: number;
  name?: string;
  addedDate?: string;
  releaseDate?: string;
  currentPrice?: number;
  currentDiscount?: number;
  originalPrice?: number;
  reviewsCount?: number;
  reviewsPositivePercent?: number;
  isInLibrary?: boolean;
}

/** library 导出的许可证（旧版格式） */
export interface LegacyLibraryLicense {
  date?: string;
  itemName?: string;
  item?: string;
  category?: string;
  details?: string;
  related_appid?: number;
  relatedAppId?: number;
  licenseId?: string;
  acquisitionType?: string;
}

/** steam-game-library 完整导出载荷 */
export interface LegacyLibraryPayload {
  schemaVersion?: number;
  exportedAt?: string;
  source: 'steam-game-library';
  games?: LegacyLibraryGame[];
  transactions?: LegacyLibraryTransaction[];
  wishlist?: LegacyLibraryWishlist[];
  licenses?: LegacyLibraryLicense[];
  collections?: unknown[];
  playerData?: unknown;
  syncStatus?: unknown;
  familyGroup?: unknown;
  settings?: unknown;
}

// ============================================================
// 迁移结果
// ============================================================

/** 单个数据类型的迁移统计 */
export interface MigrationTableStats {
  /** 读取的原始记录数 */
  raw: number;
  /** 成功转换的记录数 */
  converted: number;
  /** 跳过的记录数（重复/无效） */
  skipped: number;
  /** 转换失败的记录数 */
  failed: number;
}

/** 完整迁移结果 */
export interface MigrationResult {
  /** 迁移来源 */
  source: 'steam-analytics' | 'steam-game-library';
  /** 迁移耗时 ms */
  durationMs: number;
  /** 各表迁移统计 */
  tables: {
    games: MigrationTableStats;
    transactions: MigrationTableStats;
    playtime: MigrationTableStats;
    wishlist: MigrationTableStats;
    licenses: MigrationTableStats;
    collections: MigrationTableStats;
  };
  /** 迁移过程中的错误信息 */
  errors: string[];
}

// ============================================================
// 导出文件格式检测
// ============================================================

/** 通过 JSON 结构自动检测导出来源 */
export type DetectedSource = 'steam-analytics' | 'steam-game-library' | 'unknown';
