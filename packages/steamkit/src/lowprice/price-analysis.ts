/**
 * 低价分析引擎
 * 
 * 提供：
 * - 代购可行性分析 (calculateProxyAnalysis)
 * - 性价比评分 (calculateValueScore)
 * - 多区域价格获取与分析 (fetchAndAnalyzePrices)
 * - 批量价格分析 (batchAnalyzePrices)
 * 
 * @module lowprice/price-analysis
 */

import type { RegionPrice, ProxyAnalysis, AugPriceOverview } from './types.js';
import { fetchPrices, getBestCurrentPrice, getHistoricalLow } from './augmented-steam-client.js';
import { convertToCNY, ensureRatesAvailable } from './exchange-rate.js';
import { STEAM_REGIONS } from './region-mapping.js';

// ── 常量 ──

/** 代购成本系数 (15% 手续费+运费) */
export const PROXY_COST_FACTOR = 1.15;

/** 代购价差阈值 (10% 以上才推荐代购) */
export const PROXY_THRESHOLD_PERCENT = 10;

/** 默认低价优先区域 */
export const CHEAP_REGIONS = ['AR', 'TR', 'RU', 'UA', 'KZ', 'IN'];

// ── 核心分析函数 ──

/**
 * 计算代购可行性分析
 * @param prices 多区域价格列表
 * @param chinaPriceCNY 国区价格 (CNY)
 * @returns 代购分析结果
 */
export function calculateProxyAnalysis(prices: RegionPrice[], chinaPriceCNY: number): ProxyAnalysis {
  if (prices.length === 0 || chinaPriceCNY <= 0) {
    return {
      isProxyable: false,
      cheapestRegion: 'CN',
      cheapestCurrency: 'CNY',
      cheapestPriceCNY: chinaPriceCNY,
      chinaPriceCNY,
      savingsAmount: 0,
      savingsPercent: 0,
      proxyCost: 0,
      allRegions: prices,
    };
  }

  // 按 CNY 价格排序，找最低价区域
  const validPrices = prices.filter(p => p.currentPriceCNY !== null && p.currentPriceCNY > 0);
  if (validPrices.length === 0) {
    return {
      isProxyable: false,
      cheapestRegion: 'CN',
      cheapestCurrency: 'CNY',
      cheapestPriceCNY: chinaPriceCNY,
      chinaPriceCNY,
      savingsAmount: 0,
      savingsPercent: 0,
      proxyCost: 0,
      allRegions: prices,
    };
  }

  const cheapest = validPrices.reduce((min, p) =>
    (p.currentPriceCNY ?? Infinity) < (min.currentPriceCNY ?? Infinity) ? p : min
  );

  const cheapestPrice = cheapest.currentPriceCNY!;
  const proxyCost = cheapestPrice * PROXY_COST_FACTOR;
  const savingsAmount = chinaPriceCNY - proxyCost;
  const savingsPercent = chinaPriceCNY > 0 ? (savingsAmount / chinaPriceCNY) * 100 : 0;

  return {
    isProxyable: savingsPercent > PROXY_THRESHOLD_PERCENT,
    cheapestRegion: cheapest.region,
    cheapestCurrency: cheapest.currency,
    cheapestPriceCNY: cheapestPrice,
    chinaPriceCNY,
    savingsAmount,
    savingsPercent,
    proxyCost,
    allRegions: prices,
  };
}

/**
 * 计算性价比评分
 * 评分公式: (rating * 0.4 + discount * 0.3 + min(playtime / 100, 1) * 30) / log(price + 1)
 */
export function calculateValueScore(params: {
  rating?: number;      // 0-100
  discount?: number;    // 0-100
  playtime?: number;    // 分钟
  price: number | null; // CNY
}): number {
  const { rating = 0, discount = 0, playtime = 0, price } = params;
  if (!price || price <= 0) return 0;
  const normalizedRating = rating / 20; // 0-5
  const normalizedDiscount = discount / 100; // 0-1
  const playtimeFactor = Math.min(playtime / 100, 1) * 30;
  return (normalizedRating * 0.4 + normalizedDiscount * 0.3 + playtimeFactor) / Math.log(price + 1);
}

/**
 * 从 AugPriceOverview 提取区域价格数据
 * @param overview AugmentedSteam 价格概览
 * @param regionCode 区域代码
 * @param regionCurrency 区域货币代码
 * @returns 区域价格数据
 */
export function extractRegionPrice(
  overview: AugPriceOverview,
  regionCode: string,
  regionCurrency: string,
): RegionPrice | null {
  const best = getBestCurrentPrice(overview);
  if (!best) return null;

  const currentPrice = best.price.amount;
  const originalPrice = best.regular.amount;
  const discount = best.cut;

  const currentPriceCNY = convertToCNY(currentPrice, regionCurrency);
  const originalPriceCNY = convertToCNY(originalPrice, regionCurrency);

  return {
    region: regionCode,
    currency: regionCurrency,
    currentPrice,
    currentPriceCNY,
    originalPrice,
    originalPriceCNY,
    discount,
  };
}

/**
 * 从 AugPriceOverview 提取历史最低价 (CNY)
 */
export function extractHistoricalLowCNY(
  overview: AugPriceOverview,
): { priceCNY: number; region: string; date: string } | null {
  const low = getHistoricalLow(overview);
  if (!low) return null;

  const price = low.price.amount;
  const currency = low.shop?.name ? guessCurrencyFromShopName(low.shop.name) : 'USD';
  const priceCNY = convertToCNY(price, currency) ?? price;

  return {
    priceCNY,
    region: 'ITAD',
    date: low.timestamp ?? '',
  };
}

// ── 批量分析 ──

/**
 * 获取并分析单个游戏的多区域价格
 * @param appId Steam 应用 ID
 * @param regionCodes 要查询的区域代码列表，默认 CHEAP_REGIONS + CN
 * @returns 区域价格列表 + 代购分析
 */
export async function fetchAndAnalyzePrices(
  appId: number,
  regionCodes?: string[],
): Promise<{ regions: RegionPrice[]; proxyAnalysis: ProxyAnalysis | null }> {
  await ensureRatesAvailable();

  const regions = regionCodes ?? [...CHEAP_REGIONS, 'CN'];
  const regionsWithCurrency = regions
    .map(code => {
      const region = STEAM_REGIONS.find(r => r.code === code);
      return region ? { code: region.cc, currency: region.currency, regionCode: region.code } : null;
    })
    .filter(Boolean) as Array<{ code: string; currency: string; regionCode: string }>;

  const regionPrices: RegionPrice[] = [];

  for (const { code, currency, regionCode } of regionsWithCurrency) {
    try {
      const prices = await fetchPrices([appId], code);
      const overview = prices.get(appId);
      if (overview) {
        const rp = extractRegionPrice(overview, regionCode, currency);
        if (rp) regionPrices.push(rp);
      }
    } catch { continue; }
  }

  const chinaPrice = regionPrices.find(p => p.region === 'CN');
  const proxyAnalysis = chinaPrice?.currentPriceCNY
    ? calculateProxyAnalysis(regionPrices, chinaPrice.currentPriceCNY)
    : null;

  return { regions: regionPrices, proxyAnalysis };
}

/**
 * 批量分析多个游戏的多区域价格
 * @param appIds Steam 应用 ID 列表
 * @param regionCodes 要查询的区域代码列表
 * @param options 可选配置
 * @returns appId -> 分析结果映射
 */
export async function batchAnalyzePrices(
  appIds: number[],
  regionCodes?: string[],
  options?: { onProgress?: (current: number, total: number) => void },
): Promise<Map<number, { regions: RegionPrice[]; proxyAnalysis: ProxyAnalysis | null }>> {
  const result = new Map();
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    const analysis = await fetchAndAnalyzePrices(appIds[i], regionCodes);
    result.set(appIds[i], analysis);
    options?.onProgress?.(i + 1, total);
  }

  return result;
}

// ── 辅助函数 ──

/** 从商店名称猜测货币代码 (简单启发式) */
function guessCurrencyFromShopName(shopName: string): string {
  const lower = shopName.toLowerCase();
  if (lower.includes('russia') || lower.includes('russian')) return 'RUB';
  if (lower.includes('turkey') || lower.includes('turkish')) return 'TRY';
  if (lower.includes('argentina') || lower.includes('argentinian')) return 'ARS';
  if (lower.includes('brazil') || lower.includes('brasil')) return 'BRL';
  if (lower.includes('china') || lower.includes('chinese')) return 'CNY';
  if (lower.includes('india')) return 'INR';
  return 'USD';
}
