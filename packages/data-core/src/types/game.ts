/**
 * 统一游戏类型定义
 * 中立命名，双方通过适配器转换
 */

import type { RegionPrice, PriceHistoryEntry, HistoricalLow } from './common.js';

// re-export：供 coreAdapter 直接从 '@steam/data-core' 导入这些类型；
// 后续新版 data-core 将内置此 re-export。
export type { RegionPrice, PriceHistoryEntry, HistoricalLow };

/** 游戏类型 */
export type GameType = 'game' | 'dlc' | 'software' | 'video' | 'hardware' | 'bundle' | 'demo' | 'mod';

/** 统一游戏基础类型 */
export interface UnifiedGame {
  /** Steam App ID */
  appId: number;
  /** 游戏名称 */
  name: {
    cn?: string;
    en?: string;
  };
  /** 价格信息 */
  pricing: {
    cnPrice: number | null;
    lowestPrice: number | null;
    lowestRegion: string;
    priceDiff: number;
    discount: string;
    regionPrices: Record<string, RegionPrice>;
  };
  /** 元数据 */
  metadata: {
    rating: number;
    reviewCount: number;
    coverUrl: string;
    storeUrl: string;
    releaseDate?: string;
    type?: GameType;
    genres?: string[];
    categories?: string[];
    developers?: string[];
    publishers?: string[];
  };
  /** 扩展数据 — 各项目按需使用 */
  extensions?: {
    playtime?: PlaytimeData;
    achievements?: AchievementData;
    dlc?: DLCData;
    priceHistory?: PriceHistoryEntry[];
    historicalLow?: HistoricalLow;
    ownership?: OwnershipData;
  };
}

/** 游玩时长数据 */
export interface PlaytimeData {
  foreverMinutes: number;
  twoWeeksMinutes: number;
  lastPlayedTimestamp: number | null;
  /** 平台细分 */
  platforms?: {
    windows?: number;
    mac?: number;
    linux?: number;
    deck?: number;
  };
}

/** 成就数据 */
export interface AchievementData {
  total: number;
  unlocked: number;
  percentage: number;
}

/** DLC 数据 */
export interface DLCData {
  hasDLC: boolean;
  hasWorkshop: boolean;
  hasMarket: boolean;
  hasLeaderboards: boolean;
  dlcCount?: number;
}

/** Steam 28列 CSV 格式的游戏数据（原始格式） */
export interface SteamGameCSVRow {
  appid: string;
  名称: string;
  好评率: string;
  评论数: string;
  折扣: string;
  国区价格: string;
  史低价: string;
  最低区域: string;
  价差: string;
  封面图: string;
  steam_url: string;
  /** 动态区域价格列 */
  [key: string]: string;
}

/** Steam JSON 格式的游戏数据（原始格式） */
export interface SteamGameJSONItem {
  appid: number;
  name_cn?: string;
  name_en?: string;
  rating?: number;
  review_count?: number;
  discount?: string;
  cn_price?: number;
  lowest_price?: number;
  lowest_region?: string;
  price_diff?: number;
  cover_image?: string;
  steam_url?: string;
  region_prices?: Record<string, { code: string; price_cny: number | null; original: string }>;
}

/** extracted_games.json 精简格式 */
export interface ExtractedGameItem {
  id: number;
  n?: string;
  ne?: string;
  r?: number;
  rc?: number;
  d?: string;
  cp?: number;
  lp?: number;
  li?: number;
  df?: number;
  c?: string;
  ap?: Array<{ code: string; price_cny: number | null; original: string }>;
}

/** 新游戏库数据库 JSON 格式（game-library-data） */
export interface GameLibraryItem {
  appid: number;
  name: string;
  playtime_hours: number;
  is_owned: boolean;
  owners: string[];
  owner_names: string;
  owner_count: number;
  acquired_time: string;
  publisher: string | null;
  series: string | null;
}

/** 拥有权数据 */
export interface OwnershipData {
  isOwned: boolean;
  owners: string[];
  ownerNames: string;
  ownerCount: number;
  acquiredTime?: string;
  publisher?: string;
  series?: string;
}
