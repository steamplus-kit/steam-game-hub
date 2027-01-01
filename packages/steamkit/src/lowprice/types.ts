/**
 * 低价分析模块 — 类型定义
 *
 * @module lowprice/types
 */

// ── AugmentedSteam API 响应类型 ──

/** 单商店价格信息 */
export interface AugShopPrice {
  /** 商店 ID */
  shopId: number;
  /** 当前价格 */
  price: {
    amount: number;
    currency: string;
  };
  /** 原价 */
  regular: {
    amount: number;
    currency: string;
  };
  /** 折扣百分比 (0-100) */
  cut: number;
}

/** AugPricesResponse 中单个 appId 的价格概览 */
export interface AugPriceOverview {
  /** 当前各商店价格列表 */
  current?: AugShopPrice[];
  /** 历史最低价 */
  lowest?: {
    price: {
      amount: number;
      currency: string;
    };
    shop?: {
      id: number;
      name: string;
    };
    /** 时间戳 (ISO string 或 unix 时间) */
    timestamp?: string;
  } | null;
}

/** AugmentedSteam POST /prices/v2 响应结构 */
export interface AugPricesResponse {
  prices: Record<string, AugPriceOverview | null>;
}

/**
 * AugmentedSteam GET /rates/v1 响应结构
 *
 * 结构: { [源货币]: { [目标货币]: 汇率 } }
 * 例: { "USD": { "CNY": 7.25, "EUR": 0.92 } }
 */
export type AugRatesResponse = Record<string, Record<string, number>>;

// ── 区域价格类型 ──

/** Steam 区域信息 */
export interface RegionInfo {
  /** 区域代码 (大写)，如 CN、RU、TR */
  code: string;
  /** 中文名称 */
  name: string;
  /** 国旗 Emoji */
  flag: string;
  /** 区域货币代码 */
  currency: string;
  /** Steam Store API 的 cc 参数 (小写) */
  cc: string;
}

/** 单区域价格数据 */
export interface RegionPrice {
  /** 区域代码 */
  region: string;
  /** 货币代码 */
  currency: string;
  /** 当前价格 (当地货币) */
  currentPrice: number;
  /** 当前价格 (CNY) */
  currentPriceCNY: number | null;
  /** 原价 (当地货币) */
  originalPrice: number;
  /** 原价 (CNY) */
  originalPriceCNY: number | null;
  /** 折扣百分比 (0-100) */
  discount: number;
}

// ── 分析结果类型 ──

/** 代购可行性分析 */
export interface ProxyAnalysis {
  /** 是否推荐代购 */
  isProxyable: boolean;
  /** 最低价区域代码 */
  cheapestRegion: string;
  /** 最低价区域货币 */
  cheapestCurrency: string;
  /** 最低价 (CNY) */
  cheapestPriceCNY: number;
  /** 国区价格 (CNY) */
  chinaPriceCNY: number;
  /** 节省金额 (CNY) */
  savingsAmount: number;
  /** 节省百分比 */
  savingsPercent: number;
  /** 代购成本 (含手续费, CNY) */
  proxyCost: number;
  /** 各区域价格列表 */
  allRegions: RegionPrice[];
}

/** 价格分析结果 (用于汇总展示) */
export interface PriceAnalysis {
  /** Steam 应用 ID */
  appId: number;
  /** 游戏名称 */
  name?: string;
  /** 当前最低价 (CNY) */
  currentPriceCNY: number | null;
  /** 历史最低价 (CNY) */
  historicalLowCNY: number | null;
  /** 折扣百分比 */
  discount: number;
  /** 性价比评分 */
  valueScore: number;
  /** 代购分析 */
  proxyAnalysis: ProxyAnalysis | null;
  /** 各区域价格 */
  regionPrices: RegionPrice[];
}

/** 价格趋势 (可用于后续扩展) */
export interface PriceTrend {
  appId: number;
  /** 历史价格数据点 */
  dataPoints: Array<{
    date: string;
    price: number;
    shop?: string;
  }>;
  /** 价格走势方向 */
  direction: 'up' | 'down' | 'stable';
  /** 30天最低价 */
  low30d?: number;
  /** 90天最低价 */
  low90d?: number;
}

// ── 汇率相关类型 ──

/** 汇率数据来源 */
export type ExchangeRateSource =
  | 'augmented-steam'
  | 'er-api'
  | 'csv-imported'
  | 'none';
