/**
 * AugmentedSteam 卡牌市场价格模块
 *
 * 调用 `GET market/cards/average-prices/v2` 获取 Steam 市场卡牌的平均价格。
 * 结合 steam-kit 的 card-drop 推断功能，可计算挂卡收益。
 *
 * @module lowprice/card-prices
 */

import { AUGMENTED_STEAM_BASE } from './augmented-steam-client.js';

// ── 类型定义 ──

/** 单张卡牌的平均价格 */
export interface CardPrice {
  appId: number;         // 游戏 App ID
  cardName: string;      // 卡牌名称
  averagePrice: number;  // 平均价格（原始货币）
  currency: string;      // 货币代码
}

/** 卡牌价格聚合 */
export interface CardPriceData {
  appId: number;
  cards: CardPrice[];
  totalAverageValue: number;  // 所有卡牌平均总价
  currency: string;
  fetchedAt: number;
}

// ── 缓存 ──

const cardPriceCache = new Map<number, { data: CardPriceData; timestamp: number }>();
const CARD_PRICE_TTL = 6 * 3600_000; // 6 小时

// ── 核心函数 ──

/**
 * 获取指定游戏的卡牌平均价格
 *
 * @param appId Steam 应用 ID
 * @param currency 目标货币代码（如 "CNY"）
 * @param options 可选配置
 * @returns 卡牌价格数据，失败返回 null
 */
export async function fetchCardPrices(
  appId: number,
  currency: string = 'CNY',
  options?: {
    forceRefresh?: boolean;
    timeoutMs?: number;
  },
): Promise<CardPriceData | null> {
  const { forceRefresh = false, timeoutMs = 10_000 } = options ?? {};

  // 检查缓存
  if (!forceRefresh) {
    const cached = cardPriceCache.get(appId);
    if (cached && Date.now() - cached.timestamp < CARD_PRICE_TTL) {
      return cached.data;
    }
  }

  const url = `${AUGMENTED_STEAM_BASE}/market/cards/average-prices/v2?currency=${currency}&appids=${appId}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      if (response.status !== 404) {
        console.warn(`[AugSteam] card-prices HTTP ${response.status} for app ${appId}`);
      }
      return null;
    }

    const raw = await response.json() as Record<string, Array<{
      name?: string;
      average_price?: number;
    }>>;

    const cards: CardPrice[] = [];
    const appKey = String(appId);
    const rawCards = raw[appKey] ?? [];

    for (const item of rawCards) {
      cards.push({
        appId,
        cardName: item.name ?? 'Unknown Card',
        averagePrice: item.average_price ?? 0,
        currency,
      });
    }

    const totalAverageValue = cards.reduce((sum, c) => sum + c.averagePrice, 0);

    const data: CardPriceData = {
      appId,
      cards,
      totalAverageValue,
      currency,
      fetchedAt: Date.now(),
    };

    // 写入缓存
    cardPriceCache.set(appId, { data, timestamp: Date.now() });

    return data;
  } catch (err) {
    console.warn(`[AugSteam] card-prices 请求失败 (app=${appId}):`, err);
    return null;
  }
}

/**
 * 计算挂卡收益（需要配合 card-drop 数据）
 *
 * @param cardPrices 卡牌价格数据
 * @param totalDrops 总掉落数量
 * @param gamePrice 游戏购买价格（CNY）
 * @returns 收益分析
 */
export function calculateCardProfit(
  cardPrices: CardPriceData,
  totalDrops: number,
  gamePrice: number,
): {
  totalCardValue: number;       // 卡牌总价值
  netProfit: number;            // 净收益（卡牌价值 - 游戏价格）
  profitRate: number;           // 收益率 (%)
  isProfitable: boolean;        // 是否盈利
} {
  // 假设每张卡牌的平均价格 * 掉落次数
  const avgCardPrice = cardPrices.cards.length > 0
    ? cardPrices.totalAverageValue / cardPrices.cards.length
    : 0;
  const totalCardValue = avgCardPrice * totalDrops;
  const netProfit = totalCardValue - gamePrice;
  const profitRate = gamePrice > 0 ? (netProfit / gamePrice) * 100 : 0;

  return {
    totalCardValue: Math.round(totalCardValue * 100) / 100,
    netProfit: Math.round(netProfit * 100) / 100,
    profitRate: Math.round(profitRate * 100) / 100,
    isProfitable: netProfit > 0,
  };
}

/**
 * 批量获取多个游戏的卡牌价格
 *
 * @param appIds Steam 应用 ID 列表
 * @param currency 目标货币代码
 * @param options 可选配置
 * @returns appId → CardPriceData 映射
 */
export async function fetchBatchCardPrices(
  appIds: number[],
  currency: string = 'CNY',
  options?: {
    forceRefresh?: boolean;
    timeoutMs?: number;
    delayMs?: number;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<Map<number, CardPriceData>> {
  const result = new Map<number, CardPriceData>();
  const delay = options?.delayMs ?? 1200;
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    const data = await fetchCardPrices(appIds[i], currency, options);
    if (data) {
      result.set(appIds[i], data);
    }

    options?.onProgress?.(i + 1, total);

    if (i < appIds.length - 1 && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return result;
}

/**
 * 清除缓存
 */
export function clearCardPriceCache(): void {
  cardPriceCache.clear();
}
