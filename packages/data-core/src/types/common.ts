/**
 * 通用类型定义
 * 两个项目共享的基础类型
 */

/** 支付方式 */
export interface Payment {
  method: string;
  amount: string;
}

/** 分割支付信息 */
export interface SplitInfo {
  original_total?: string;
  split_count?: number;
  payments?: Payment[];
}

/** 区域价格 */
export interface RegionPrice {
  code: string;
  price_cny: number | null;
  original: string;
}

/** 价格历史记录 */
export interface PriceHistoryEntry {
  date: string;
  timestamp: number;
  cn_price: number | null;
  lowest_price: number | null;
  lowest_region: string;
  discount: string;
  region_prices: Record<string, RegionPrice>;
}

/** 史低信息 */
export interface HistoricalLow {
  price: number;
  region: string;
  date: string;
  discount: string;
  source: string;
}

/** 解析选项 */
export interface ParseOptions {
  /** 格式：auto 会自动检测 */
  format?: 'auto' | 'csv' | 'json' | 'html';
  /** 数据类型：auto 会自动检测 */
  type?: 'auto' | 'game' | 'history' | 'license' | 'playtime' | 'wishlist' | 'collection' | 'steam-report';
  /** 合并策略 */
  mergeStrategy?: 'merge' | 'replace';
  /** 进度回调 */
  onProgress?: (current: number, total: number, message: string) => void;
}

/** 解析结果 */
export interface ParseResult<T> {
  success: boolean;
  data: T[];
  format: string;
  type: string;
  errors: string[];
  warnings: string[];
  stats: {
    total: number;
    parsed: number;
    skipped: number;
  };
}

/** 数据源标记 */
export type DataSource = 'history' | 'license' | 'game' | 'playtime' | 'wishlist' | 'collection' | 'api' | 'csv-import';

/** 格式类型 */
export type DataFormat = 'csv' | 'json' | 'html' | 'unknown';

/** 数据类型 */
export type DataType = 'game' | 'history' | 'license' | 'playtime' | 'wishlist' | 'badge' | 'collection' | 'steam-report' | 'unknown';
