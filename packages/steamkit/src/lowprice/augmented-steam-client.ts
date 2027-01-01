/**
 * AugmentedSteam API 客户端
 *
 * 封装对 api.augmentedsteam.com 的调用，提供：
 * - 多区域价格查询 (POST /prices/v2)
 * - 汇率查询 (GET /rates/v1)
 * - 批量查询与限流
 *
 * @module lowprice/augmented-steam-client
 */

import type { AugPricesResponse, AugPriceOverview, AugRatesResponse } from './types.js';

// ── 常量 ──

const AUG_API_BASE = 'https://api.augmentedsteam.com';
const PRICES_ENDPOINT = `${AUG_API_BASE}/prices/v2`;
const RATES_ENDPOINT = `${AUG_API_BASE}/rates/v1`;

const DEFAULT_REQUEST_DELAY_MS = 1200;
const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_TIMEOUT_MS = 15000;

/** 导出给其他模块使用的 API 基地址 */
export const AUGMENTED_STEAM_BASE = AUG_API_BASE;
/** 导出给其他模块使用的默认请求间隔 */
export const REQUEST_DELAY_MS = DEFAULT_REQUEST_DELAY_MS;

// ── 类型 ──

export interface AugClientOptions {
  /** 请求间延迟 (ms)，默认 1200 */
  requestDelayMs?: number;
  /** 每批 appId 数量，默认 50 */
  batchSize?: number;
  /** 请求超时 (ms)，默认 15000 */
  timeoutMs?: number;
}

// ── 辅助函数 ──

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ── 核心 API ──

/**
 * 获取单个区域的价格数据
 * @param appIds Steam 应用 ID 列表
 * @param countryCode ISO 国家代码 (小写)，如 'cn', 'ru', 'tr'
 * @param options 可选配置
 * @returns appId -> AugPriceOverview 映射
 */
export async function fetchPrices(
  appIds: number[],
  countryCode: string,
  options?: AugClientOptions,
): Promise<Map<number, AugPriceOverview>> {
  const result = new Map<number, AugPriceOverview>();
  if (appIds.length === 0) return result;

  const batchSize = options?.batchSize ?? DEFAULT_BATCH_SIZE;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  // 分批请求
  for (let i = 0; i < appIds.length; i += batchSize) {
    const batch = appIds.slice(i, i + batchSize);
    try {
      const resp = await fetchWithTimeout(PRICES_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          country: countryCode.toLowerCase(),
          apps: batch,
          subs: [],
          bundles: [],
          voucher: true,
          shops: [],
        }),
      }, timeoutMs);

      if (!resp.ok) continue;

      const data: AugPricesResponse = await resp.json();
      if (data?.prices) {
        for (const [key, overview] of Object.entries(data.prices)) {
          const appId = Number(key);
          if (!isNaN(appId) && overview) {
            result.set(appId, overview);
          }
        }
      }
    } catch {
      // 静默失败，继续下一批
    }

    // 批间延迟
    if (i + batchSize < appIds.length) {
      await sleep(options?.requestDelayMs ?? DEFAULT_REQUEST_DELAY_MS);
    }
  }

  return result;
}

/**
 * 获取多区域价格数据
 * @param appIds Steam 应用 ID 列表
 * @param regionCodes 区域代码列表 (大写)，如 ['CN', 'RU', 'TR']
 * @param options 可选配置
 * @returns regionCode -> (appId -> AugPriceOverview) 映射
 */
export async function fetchMultiRegionPrices(
  appIds: number[],
  regionCodes: string[],
  options?: AugClientOptions,
): Promise<Map<string, Map<number, AugPriceOverview>>> {
  const result = new Map<string, Map<number, AugPriceOverview>>();
  if (appIds.length === 0 || regionCodes.length === 0) return result;

  const delay = options?.requestDelayMs ?? DEFAULT_REQUEST_DELAY_MS;

  for (let i = 0; i < regionCodes.length; i++) {
    const regionCode = regionCodes[i];
    const prices = await fetchPrices(appIds, regionCode, options);
    if (prices.size > 0) {
      result.set(regionCode, prices);
    }
    // 区域间延迟
    if (i < regionCodes.length - 1) {
      await sleep(delay);
    }
  }

  return result;
}

/**
 * 获取汇率数据
 * @param targetCurrencies 目标货币代码列表，如 ['CNY', 'USD', 'EUR']
 * @returns 源货币 -> (目标货币 -> 汇率) 映射
 */
export async function fetchRates(
  targetCurrencies: string[],
): Promise<AugRatesResponse> {
  if (targetCurrencies.length === 0) return {};

  try {
    const toParam = targetCurrencies.join(',');
    const resp = await fetchWithTimeout(
      `${RATES_ENDPOINT}?to=${toParam}`,
      { method: 'GET' },
      DEFAULT_TIMEOUT_MS,
    );

    if (!resp.ok) return {};
    return await resp.json();
  } catch {
    return {};
  }
}

/**
 * 从 AugPriceOverview 中提取最佳当前价格 (价格最低的商店)
 */
export function getBestCurrentPrice(overview: AugPriceOverview): NonNullable<AugPriceOverview['current']>[number] | null {
  if (!overview.current || overview.current.length === 0) return null;
  return overview.current.reduce((best, shop) =>
    shop.price.amount < best.price.amount ? shop : best
  );
}

/**
 * 从 AugPriceOverview 中提取历史最低价信息
 */
export function getHistoricalLow(overview: AugPriceOverview): AugPriceOverview['lowest'] {
  return overview.lowest ?? null;
}

/**
 * 从汇率响应中提取指定货币到 CNY 的汇率
 * @param rates AugRatesResponse
 * @param fromCurrency 源货币代码
 * @returns 汇率 (1 单位 fromCurrency = X CNY)，未找到返回 null
 */
export function extractRateToCNY(rates: AugRatesResponse, fromCurrency: string): number | null {
  if (fromCurrency === 'CNY') return 1;
  // rates 的结构是 { fromCurrency: { CNY: rate } }
  const fromRates = rates[fromCurrency];
  if (fromRates && typeof fromRates['CNY'] === 'number') {
    return fromRates['CNY'];
  }
  return null;
}
