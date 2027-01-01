/**
 * AugmentedSteam 多区域价格服务
 *
 * 调用 AugmentedSteam API 获取多区域价格数据及历史低价。
 * API: POST https://api.augmentedsteam.com/prices/v2
 *
 * 特点：
 * - 支持批量查询（按 appId 数组）
 * - 返回当前价格、折扣、历史低价等结构化数据
 * - 支持多区域并发查询（带延迟避免限流）
 * - 错误静默降级，返回 null / 空对象
 */

import type { PriceRecord } from '../db/types';

// ── 类型定义 ──

/** AugmentedSteam 价格 API 响应结构 */
export interface AugPriceResponse {
  prices: Record<string, AugPriceOverview>;
  bundles: unknown[];
}

/** 单个 App 的价格总览 */
export interface AugPriceOverview {
  current: AugPriceEntry | null;
  lowest: AugPriceEntry | null;
  urls: {
    info: string;
    history: string;
  };
}

/** 价格条目（当前价 / 史低价共用） */
export interface AugPriceEntry {
  shop: { id: number; name: string };
  price: { amount: number; amountInt: number; currency: string };
  regular: { amount: number; amountInt: number; currency: string };
  /** 折扣百分比（0-100） */
  cut: number;
  /** 购买链接（仅 current 有） */
  url?: string;
  /** 标记: "H"=历史低价, "N"=新史低, "S"=促销中 */
  flag?: string | null;
  timestamp: string;
}

// ── 常量 ──

const AUG_API_URL = 'https://api.augmentedsteam.com/prices/v2';
const REQUEST_DELAY_MS = 1200; // 区域间请求延迟（避免限流）

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ── 核心 API 调用 ──

/**
 * 调用 AugmentedSteam API 获取指定区域的价格数据
 *
 * @param appIds     - Steam App ID 数组
 * @param countryCode - ISO 国家代码（小写，如 "cn", "us", "tr"）
 * @returns 价格数据映射（key 为 appId 字符串），失败返回空对象
 */
export async function fetchAugmentedSteamPrices(
  appIds: number[],
  countryCode: string,
): Promise<Record<string, AugPriceOverview>> {
  if (appIds.length === 0) return {};

  try {
    const response = await fetch(AUG_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        country: countryCode.toLowerCase(),
        apps: appIds,
        subs: [],
        bundles: [],
        voucher: true,
        shops: [],
      }),
    });

    if (!response.ok) {
      console.warn(`[AugSteam] HTTP ${response.status} for country=${countryCode}`);
      return {};
    }

    const data: AugPriceResponse = await response.json();
    return data.prices ?? {};
  } catch (err) {
    console.warn(`[AugSteam] 请求失败 (country=${countryCode}):`, err);
    return {};
  }
}

/**
 * 批量获取多区域价格数据
 *
 * 对每个区域串行请求，区域间带延迟以避免限流。
 * 单个区域失败不影响其他区域的获取。
 *
 * @param appIds      - Steam App ID 数组
 * @param regionCodes - ISO 区域代码数组（大写，如 ["CN", "TR", "AR"]）
 * @returns 区域代码 → 价格数据映射
 */
export async function fetchMultiRegionPrices(
  appIds: number[],
  regionCodes: string[],
): Promise<Record<string, Record<string, AugPriceOverview>>> {
  const results: Record<string, Record<string, AugPriceOverview>> = {};

  for (let i = 0; i < regionCodes.length; i++) {
    const code = regionCodes[i];
    const prices = await fetchAugmentedSteamPrices(appIds, code);
    results[code] = prices;

    // 区域间延迟（最后一个不需要）
    if (i < regionCodes.length - 1) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  return results;
}

/**
 * 获取价格及历史低价数据（默认 CN 区域）
 *
 * 返回的 map 中每个 appId 对应一个简化结构，包含：
 * - currentPrice / currentDiscount（国区当前价）
 * - lowestPrice / lowestCurrency（历史低价原始货币金额）
 * - overview（原始 AugPriceOverview，供调用方进一步处理）
 *
 * @param appIds      - Steam App ID 数组
 * @param countryCode - 区域代码，默认 "CN"
 */
export async function fetchPricesWithHistoryLow(
  appIds: number[],
  countryCode: string = 'cn',
): Promise<Map<number, AugPriceWithLow>> {
  const result = new Map<number, AugPriceWithLow>();
  const prices = await fetchAugmentedSteamPrices(appIds, countryCode);

  for (const appId of appIds) {
    const overview = prices[String(appId)];
    if (!overview) continue;

    const currentPrice = overview.current?.price.amount ?? null;
    const currentDiscount = overview.current?.cut ?? 0;
    const currentCurrency = overview.current?.price.currency ?? 'CNY';

    const lowestPrice = overview.lowest?.price.amount ?? null;
    const lowestCurrency = overview.lowest?.price.currency ?? null;
    const lowestCut = overview.lowest?.cut ?? 0;
    const lowestShop = overview.lowest?.shop.name ?? null;

    result.set(appId, {
      currentPrice,
      currentDiscount,
      currentCurrency,
      lowestPrice,
      lowestCurrency,
      lowestCut,
      lowestShop,
      overview,
    });
  }

  return result;
}

/** fetchPricesWithHistoryLow 的返回项 */
export interface AugPriceWithLow {
  currentPrice: number | null;
  currentDiscount: number;
  currentCurrency: string;
  lowestPrice: number | null;
  lowestCurrency: string | null;
  lowestCut: number;
  lowestShop: string | null;
  overview: AugPriceOverview;
}

// ── 转换工具 ──

/**
 * 将 AugPriceOverview 转换为 PriceRecord 格式
 *
 * 注意：此函数仅设置当前区域的 regionPrices 条目和 currentPrice / currentDiscount。
 * historicalLow 和 historicalLowRegion 需要在调用方根据汇率转换后设置。
 *
 * @param appId     - Steam App ID
 * @param overview  - AugPriceOverview 数据
 * @param regionCode - 区域代码（如 "CN", "TR"）
 * @param existing  - 已有的 PriceRecord（用于合并），可选
 * @returns 部分更新的 PriceRecord 字段
 */
export function convertAugOverviewToPriceFields(
  appId: number,
  overview: AugPriceOverview,
  regionCode: string,
  existing?: PriceRecord,
): Partial<PriceRecord> & { appId: number } {
  const now = Date.now();
  const regionPrices: Record<string, { code: string; price_cny: number | null; original: string }> = {
    ...(existing?.regionPrices ?? {}),
  };

  // 当前价格
  if (overview.current) {
    const { amount, currency } = overview.current.price;
    const { amount: regularAmount } = overview.current.regular;

    regionPrices[regionCode] = {
      code: regionCode,
      price_cny: null, // 需在调用方根据汇率设置
      original: `${currency} ${amount.toFixed(2)}`,
    };

    // 如果是 CN 区域，直接设置 currentPrice
    if (regionCode === 'CN' || regionCode === 'cn') {
      return {
        appId,
        currentPrice: amount,
        currentDiscount: overview.current.cut,
        regionPrices,
        updatedAt: now,
        source: existing?.source ?? 'import',
      };
    }

    return {
      appId,
      currentDiscount: overview.current.cut,
      regionPrices,
      updatedAt: now,
      source: existing?.source ?? 'import',
    };
  }

  return {
    appId,
    regionPrices,
    updatedAt: now,
    source: existing?.source ?? 'import',
  };
}

/**
 * 从 AugPriceOverview 提取历史低价信息
 *
 * @param overview    - AugPriceOverview
 * @param exchangeRateFn - 汇率转换函数 (amount, fromCurrency, toCurrency) => Promise<number>
 * @returns 史低价（CNY）和来源区域，无数据返回 null
 */
export async function extractHistoricalLow(
  overview: AugPriceOverview,
  exchangeRateFn: (amount: number, from: string, to: string) => Promise<number>,
): Promise<{ price: number; region: string; date: string } | null> {
  if (!overview.lowest) return null;

  try {
    const { amount, currency } = overview.lowest.price;
    const cnyPrice = await exchangeRateFn(amount, currency, 'CNY');
    const date = overview.lowest.timestamp
      ? new Date(overview.lowest.timestamp).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0];

    return {
      price: Math.round(cnyPrice * 100) / 100,
      region: 'ITAD', // 聚合数据来源
      date,
    };
  } catch (err) {
    console.warn('[AugSteam] 汇率转换失败:', err);
    return null;
  }
}
