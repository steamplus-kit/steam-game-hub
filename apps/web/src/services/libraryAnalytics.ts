/**
 * 游戏批量低价分析服务
 *
 * 游戏库批量低价分析，适配本项目的数据结构。
 *
 * 核心功能：
 * - 批量分析游戏价格（多区域比价 + 史低检测 + 代购分析 + 性价比评分）
 * - 使用 data-core 的 analyzePriceStability 做量化分析
 * - 生成 KPI 汇总、市场状态分布、热力图数据
 *
 * 数据源：AugmentedSteam prices/v2 API（多区域价格 + 历史低价）
 */

import {
  analyzePriceStability,
  classifyDealStatus,
  calculateValueScore,
  type StabilityAnalysis,
  type DealStatus,
  type MarketStatus,
  type StabilityPriceEntry,
} from '@steam/data-core';
import { fetchAugmentedSteamPrices } from './augmented-steam-price';
import { getRateToCNY } from './exchange-rate-service';

// ── 常量 ──

/** 代购加价系数 */
const PROXY_MARKUP = 1.15;
/** 新史低判定窗口（天） */
const NEW_LOW_WINDOW_DAYS = 7;
/** 并发分析游戏数 */
const CONCURRENT_GAMES = 3;
/** 默认分析上限 */
const DEFAULT_LIMIT = 30;
/** 优先地区列表（用于热力图） */
const PRIORITY_REGIONS = ['CN', 'US', 'TR', 'AR', 'RU', 'IN', 'BR', 'UA', 'KZ'] as const;

// ── 类型 ──

/** 单游戏分析输入 */
export interface AnalyticsGameInput {
  appId: number;
  name: string;
  rating?: number;
  reviewCount?: number;
  playtime?: number;
  priority?: number;
  owned?: boolean;
  publisher?: string;
}

/** 单游戏分析结果 */
export interface GameAnalytics {
  appId: number;
  name: string;
  /** 国区当前价（CNY） */
  cnPrice: number | null;
  /** 当前折扣 */
  discount: number;
  /** 历史最低价（CNY） */
  historicalLow: number | null;
  /** 历史最低区域 */
  historicalLowRegion: string;
  /** 历史最低日期 */
  historicalLowDate: string | null;
  /** 是否处于史低 */
  isAtHistoricalLow: boolean;
  /** 是否新史低（7 天内） */
  isNewLow: boolean;
  /** 最低区域代码 */
  cheapestRegion: string;
  /** 最低区域价格（CNY） */
  cheapestPrice: number | null;
  /** 是否可代购 */
  isProxyPurchasable: boolean;
  /** 代购到手价（CNY） */
  proxyPrice: number | null;
  /** 代购节省金额（相对国区） */
  proxySavings: number | null;
  /** 代购节省百分比 */
  proxySavingsPercent: number | null;
  /** 量化分析结果 */
  stability: StabilityAnalysis;
  /** 交易状态 */
  dealStatus: DealStatus;
  /** 市场状态 */
  marketStatus: MarketStatus;
  /** 性价比评分 (0-100) */
  valueScore: number;
  /** 性价比等级 */
  valueGrade: 'S' | 'A' | 'B' | 'C' | 'D';
  /** 多区域价格矩阵（用于热力图） */
  regionPriceMatrix: Record<string, number | null>;
  /** 游戏评分 */
  rating: number;
}

/** 批量分析 KPI 汇总 */
export interface AnalyticsSummary {
  totalGames: number;
  pricedGames: number;
  historicalLowCount: number;
  newLowCount: number;
  avgDiscount: number;
  maxDiscount: number;
  proxyPurchasableCount: number;
  totalPotentialSavings: number;
  avgValueScore: number;
}

/** 量化分析汇总 */
export interface QuantitativeSummary {
  validAnalyses: number;
  stableCount: number;
  risingCount: number;
  fallingCount: number;
  chaosCount: number;
  unknownCount: number;
  newLowDeals: number;
  matchLowDeals: number;
  regularDeals: number;
  avgCV: number;
  avgPercentile: number;
}

/** 代购分析汇总 */
export interface ProxySummary {
  recommendedGames: Array<{
    appId: number;
    name: string;
    cnPrice: number;
    proxyPrice: number;
    savings: number;
    savingsPercent: number;
    region: string;
  }>;
  avgSavings: number;
  savingsDistribution: Record<string, number>;
  regionFrequency: Record<string, number>;
}

/** 热力图数据 */
export interface HeatmapData {
  games: Array<{ appId: number; name: string }>;
  regions: string[];
  matrix: (number | null)[][];
}

/** 完整分析结果 */
export interface LibraryAnalyticsResult {
  games: GameAnalytics[];
  summary: AnalyticsSummary;
  quantitative: QuantitativeSummary;
  proxy: ProxySummary;
  heatmap: HeatmapData;
}

// ── 工具函数 ──

/** 简单并发限流 */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const result = new Array<R>(items.length);
  let index = 0;
  async function worker(): Promise<void> {
    while (index < items.length) {
      const current = index++;
      result[current] = await mapper(items[current], current);
    }
  }
  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workerCount }, worker));
  return result;
}

/** 性价比评分 → 等级 */
function gradeFromScore(score: number): 'S' | 'A' | 'B' | 'C' | 'D' {
  if (score >= 85) return 'S';
  if (score >= 70) return 'A';
  if (score >= 55) return 'B';
  if (score >= 40) return 'C';
  return 'D';
}

/** 判断日期是否在最近 N 天内 */
function isWithinDays(dateStr: string | null, days: number): boolean {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  return diffMs <= days * 24 * 60 * 60 * 1000;
}

// ── 核心分析 ──

/** 分析单游戏 */
async function analyzeOneGame(
  game: AnalyticsGameInput,
  rates: Record<string, number>,
): Promise<GameAnalytics | null> {
  try {
    // 并发拉取多区域价格
    const allPrices = await fetchAugmentedSteamPrices([game.appId], 'cn');
    const cnOverview = allPrices[String(game.appId)];
    if (!cnOverview) return null;

    // 国区价格
    const cnPrice = cnOverview.current?.price.amount ?? null;
    const discount = cnOverview.current?.cut ?? 0;

    // 历史低价（从 AugmentedSteam 获取的 lowest 字段）
    const lowestAmount = cnOverview.lowest?.price.amount ?? null;
    const lowestCurrency = cnOverview.lowest?.price.currency ?? 'CNY';
    let historicalLow: number | null = null;
    if (lowestAmount !== null) {
      const rate = rates[lowestCurrency] ?? 1;
      historicalLow = Math.round(lowestAmount * rate * 100) / 100;
    }

    const historicalLowDate = cnOverview.lowest?.timestamp
      ? new Date(cnOverview.lowest.timestamp).toISOString().split('T')[0]
      : null;

    // 多区域价格（通过 CN 区数据推断，或从缓存）
    const regionPriceMatrix: Record<string, number | null> = {};
    let cheapestRegion = 'CN';
    let cheapestPrice = cnPrice;

    // 尝试获取多区域价格
    try {
      for (const region of PRIORITY_REGIONS) {
        if (region === 'CN') {
          regionPriceMatrix[region] = cnPrice;
          continue;
        }
        // 对每个区域发起请求（仅对前 5 个优先区域）
        if (PRIORITY_REGIONS.indexOf(region) < 5) {
          const regionPrices = await fetchAugmentedSteamPrices([game.appId], region.toLowerCase());
          const overview = regionPrices[String(game.appId)];
          if (overview?.current) {
            const localRate = rates[overview.current.price.currency] ?? 1;
            regionPriceMatrix[region] = Math.round(overview.current.price.amount * localRate * 100) / 100;
          } else {
            regionPriceMatrix[region] = null;
          }
        }
      }
    } catch {
      // 多区域价格获取失败，仅使用国区数据
    }

    // 找到最低区域
    for (const [code, price] of Object.entries(regionPriceMatrix)) {
      if (price !== null && (cheapestPrice === null || price < cheapestPrice)) {
        cheapestPrice = price;
        cheapestRegion = code;
      }
    }

    // 史低检测
    const dealStatus = classifyDealStatus(cnPrice ?? 0, historicalLow);
    const isAtHistoricalLow = dealStatus !== 'REGULAR';
    const isNewLow = isAtHistoricalLow && isWithinDays(historicalLowDate, NEW_LOW_WINDOW_DAYS);

    // 代购分析
    const isProxyPurchasable = cheapestRegion !== 'CN' && cheapestPrice !== null;
    let proxyPrice: number | null = null;
    let proxySavings: number | null = null;
    let proxySavingsPercent: number | null = null;

    if (isProxyPurchasable && cheapestPrice !== null && cnPrice !== null) {
      proxyPrice = Math.round(cheapestPrice * PROXY_MARKUP * 100) / 100;
      proxySavings = Math.round((cnPrice - proxyPrice) * 100) / 100;
      proxySavingsPercent = cnPrice > 0 ? Math.round((proxySavings / cnPrice) * 100) : 0;
      // 推荐条件：节省 > 5 元 且 折扣 > 30%
      if (proxySavings <= 5 || (discount < 30 && proxySavingsPercent < 30)) {
        proxyPrice = null;
        proxySavings = null;
        proxySavingsPercent = null;
      }
    }

    // 量化分析（使用 data-core 的 analyzePriceStability）
    // 构造简化历史序列（当前价 + 史低价）
    const history: StabilityPriceEntry[] = [];
    if (historicalLow !== null) {
      history.push({ price: historicalLow, date: historicalLowDate ?? undefined });
    }
    if (cnPrice !== null) {
      history.push({ price: cnPrice, date: new Date().toISOString().split('T')[0] });
    }

    const stability = analyzePriceStability(history, cnPrice ?? undefined, historicalLow ?? undefined, {
      days: 90,
      useVwap: false,
    });

    // 性价比评分
    const valueScore = calculateValueScore(
      stability,
      discount,
      cnPrice ?? 0,
      game.rating ?? 0,
    );

    return {
      appId: game.appId,
      name: game.name,
      cnPrice,
      discount,
      historicalLow,
      historicalLowRegion: historicalLow !== null ? 'ITAD' : '',
      historicalLowDate,
      isAtHistoricalLow,
      isNewLow,
      cheapestRegion,
      cheapestPrice,
      isProxyPurchasable: proxyPrice !== null,
      proxyPrice,
      proxySavings,
      proxySavingsPercent,
      stability,
      dealStatus,
      marketStatus: stability.status,
      valueScore,
      valueGrade: gradeFromScore(valueScore),
      regionPriceMatrix,
      rating: game.rating ?? 0,
    };
  } catch (err) {
    console.warn(`[LibraryAnalytics] 分析游戏 ${game.appId} 失败:`, err);
    return null;
  }
}

// ── 公开 API ──

/**
 * 批量分析游戏价格
 *
 * @param games  - 游戏列表（AnalyticsGameInput）
 * @param limit  - 分析数量上限
 * @returns 完整分析结果
 */
export async function fetchGamesPriceAnalytics(
  games: AnalyticsGameInput[],
  limit: number = DEFAULT_LIMIT,
): Promise<LibraryAnalyticsResult> {
  // 预取汇率
  const rates: Record<string, number> = {};
  try {
    const cnyRate = await getRateToCNY('CNY');
    rates['CNY'] = cnyRate ?? 1;
    const usdRate = await getRateToCNY('USD');
    rates['USD'] = usdRate ?? 1;
    // 预取更多货币
    for (const currency of ['TRY', 'ARS', 'RUB', 'INR', 'BRL', 'UAH', 'KZT', 'EUR', 'GBP', 'JPY', 'HKD']) {
      try {
        rates[currency] = (await getRateToCNY(currency)) ?? 1;
      } catch {
        rates[currency] = 1;
      }
    }
  } catch {
    rates['CNY'] = 1;
    rates['USD'] = 7.2;
  }

  // 截取前 N 个游戏
  const targetGames = games.slice(0, limit);

  // 并发分析
  const results = await mapLimit(targetGames, CONCURRENT_GAMES, (game) =>
    analyzeOneGame(game, rates),
  );

  // 过滤 null
  const analyzedGames = results.filter((g): g is GameAnalytics => g !== null);

  // 按性价比降序
  analyzedGames.sort((a, b) => b.valueScore - a.valueScore);

  // ── KPI 汇总 ──
  const pricedGames = analyzedGames.filter((g) => g.cnPrice !== null);
  const discountedGames = analyzedGames.filter((g) => g.discount > 0);
  const summary: AnalyticsSummary = {
    totalGames: analyzedGames.length,
    pricedGames: pricedGames.length,
    historicalLowCount: analyzedGames.filter((g) => g.isAtHistoricalLow).length,
    newLowCount: analyzedGames.filter((g) => g.isNewLow).length,
    avgDiscount:
      discountedGames.length > 0
        ? Math.round(discountedGames.reduce((s, g) => s + g.discount, 0) / discountedGames.length)
        : 0,
    maxDiscount: discountedGames.length > 0 ? Math.max(...discountedGames.map((g) => g.discount)) : 0,
    proxyPurchasableCount: analyzedGames.filter((g) => g.isProxyPurchasable).length,
    totalPotentialSavings: Math.round(
      analyzedGames.reduce((s, g) => {
        if (g.cnPrice !== null && g.historicalLow !== null && g.cnPrice > g.historicalLow) {
          return s + (g.cnPrice - g.historicalLow);
        }
        return s;
      }, 0),
    ),
    avgValueScore:
      analyzedGames.length > 0
        ? Math.round(analyzedGames.reduce((s, g) => s + g.valueScore, 0) / analyzedGames.length)
        : 0,
  };

  // ── 量化汇总 ──
  const validAnalyses = analyzedGames.filter((g) => g.stability.valid);
  const quantitative: QuantitativeSummary = {
    validAnalyses: validAnalyses.length,
    stableCount: validAnalyses.filter((g) => g.marketStatus === 'STABLE').length,
    risingCount: validAnalyses.filter((g) => g.marketStatus === 'RISING').length,
    fallingCount: validAnalyses.filter((g) => g.marketStatus === 'FALLING').length,
    chaosCount: validAnalyses.filter((g) => g.marketStatus === 'CHAOS').length,
    unknownCount: analyzedGames.length - validAnalyses.length,
    newLowDeals: analyzedGames.filter((g) => g.dealStatus === 'NEW_LOW').length,
    matchLowDeals: analyzedGames.filter((g) => g.dealStatus === 'MATCH_LOW').length,
    regularDeals: analyzedGames.filter((g) => g.dealStatus === 'REGULAR').length,
    avgCV:
      validAnalyses.length > 0
        ? Math.round(validAnalyses.reduce((s, g) => s + g.stability.cv, 0) / validAnalyses.length * 1000) / 1000
        : 0,
    avgPercentile:
      validAnalyses.length > 0
        ? Math.round(
            validAnalyses.reduce((s, g) => s + (g.stability.pricePercentile ?? 0), 0) /
              validAnalyses.length *
              100,
          ) / 100
        : 0,
  };

  // ── 代购汇总 ──
  const proxyGames = analyzedGames.filter((g) => g.isProxyPurchasable && g.proxySavings !== null);
  const savingsDistribution: Record<string, number> = {
    '0-10%': 0,
    '10-30%': 0,
    '30-50%': 0,
    '50-70%': 0,
    '70%+': 0,
  };
  const regionFrequency: Record<string, number> = {};

  for (const g of proxyGames) {
    const pct = g.proxySavingsPercent ?? 0;
    if (pct < 10) savingsDistribution['0-10%']++;
    else if (pct < 30) savingsDistribution['10-30%']++;
    else if (pct < 50) savingsDistribution['30-50%']++;
    else if (pct < 70) savingsDistribution['50-70%']++;
    else savingsDistribution['70%+']++;

    regionFrequency[g.cheapestRegion] = (regionFrequency[g.cheapestRegion] ?? 0) + 1;
  }

  const proxy: ProxySummary = {
    recommendedGames: proxyGames.map((g) => ({
      appId: g.appId,
      name: g.name,
      cnPrice: g.cnPrice ?? 0,
      proxyPrice: g.proxyPrice ?? 0,
      savings: g.proxySavings ?? 0,
      savingsPercent: g.proxySavingsPercent ?? 0,
      region: g.cheapestRegion,
    })),
    avgSavings:
      proxyGames.length > 0
        ? Math.round(proxyGames.reduce((s, g) => s + (g.proxySavings ?? 0), 0) / proxyGames.length * 100) / 100
        : 0,
    savingsDistribution,
    regionFrequency,
  };

  // ── 热力图数据 ──
  const topGames = analyzedGames.slice(0, 15);
  const heatmap: HeatmapData = {
    games: topGames.map((g) => ({ appId: g.appId, name: g.name })),
    regions: [...PRIORITY_REGIONS],
    matrix: topGames.map((g) =>
      PRIORITY_REGIONS.map((region) => g.regionPriceMatrix[region] ?? null),
    ),
  };

  return { games: analyzedGames, summary, quantitative, proxy, heatmap };
}

/**
 * 从 GameRecord 列表构建分析输入
 */
export function buildAnalyticsInput(games: Array<{
  appId: number;
  name?: { cn?: string; en?: string };
  rating?: number;
  metadata?: { rating?: number; reviewCount?: number; publishers?: string[] };
  playtime?: number;
  publisher?: string;
  isWishlist?: boolean;
  wishlistPriority?: number;
}>): AnalyticsGameInput[] {
  return games.map((g) => ({
    appId: g.appId,
    name: g.name?.cn || g.name?.en || `App ${g.appId}`,
    rating: g.rating ?? g.metadata?.rating ?? 0,
    reviewCount: g.metadata?.reviewCount ?? 0,
    playtime: g.playtime ?? 0,
    priority: g.wishlistPriority ?? 0,
    owned: true,
    publisher: g.publisher ?? g.metadata?.publishers?.[0] ?? '',
  }));
}

/** 默认分析上限 */
export const LIBRARY_ANALYTICS_DEFAULT_LIMIT = DEFAULT_LIMIT;
