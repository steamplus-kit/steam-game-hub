/**
 * CheapShark 历史最低价服务
 *
 * 替代 ITAD（需 API Key）获取真实历史最低价，完全免费、无需 Key。
 * 借鉴自 AetherSwap 项目 (gitee: vexed-wilson/AetherSwap) 的 steam_deals.py。
 *
 * 数据流：
 *   1. steamAppID → CheapShark gameID  (/api/1.0/games?steamAppID=)
 *   2. gameID → cheapestPriceEver + deals  (/api/1.0/games?id=)
 *   3. USD → CNY 换算（通过 ExchangeRateService）
 *
 * 速率限制：CheapShark ~30 req/s，本服务用 pLimit 5 控制并发。
 */

import { getExchangeRateService } from './index.js';

// ---------------------------------------------------------------------------
// 类型定义
// ---------------------------------------------------------------------------

/** CheapShark 第一步返回：steamAppID → gameID */
interface CheapSharkGameLookup {
  gameID: string;
  steamAppID: string;
  cheapest: number;
  cheapestDealID: string;
  external: string;
  thumb: string;
}

/** CheapShark 第二步返回：gameID → cheapestPriceEver + deals */
interface CheapSharkGameDetail {
  info: {
    title: string;
    steamAppID: string;
  };
  cheapestPriceEver: {
    price: number; // USD
    date: number;  // Unix 秒
  };
  deals: Array<{
    storeID: string;
    dealID: string;
    price: number;     // USD
    retailPrice: number; // USD
    savings: number;     // 百分比 0-100
    lastChecked: number; // Unix 秒
  }>;
}

/**
 * 与 itadHistoryPrice.ts 的 HistoryPriceData 兼容的返回结构。
 * 当 ITAD 无 Key 或 AugmentedSteam 无数据时，用此作为 fallback。
 */
export interface CheapSharkHistoryData {
  /** 真实历史最低价（CNY） */
  lowest: {
    price: number;
    regular: number;
    currency: string;
    cut: number;
    store: string;
    date: string | null;
  };
  /** CheapShark 不提供完整历史序列，用 cheapestPriceEver 作为唯一点 */
  history: Array<{
    price: number;
    currency: string;
    cut: number;
    shop: string;
    timestamp: string;
    regular: number;
  }>;
  /** 当前各商店折扣（来自 deals 数组，转 CNY） */
  discounts: Array<{
    cut: number;
    price: number;
    regular: number;
    shop: string;
    timestamp: string;
  }>;
  releaseDate: string | null;
  gameTitle: string;
  /** 数据来源标记 */
  source: 'cheapshark';
}

// ---------------------------------------------------------------------------
// 常量与缓存
// ---------------------------------------------------------------------------

const CHEAPSHARK_BASE = 'https://www.cheapshark.com/api/1.0';
const CACHE_PREFIX = 'cheapshark-hist-v1-';
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 小时

/** 内存缓存（当前 session 内复用） */
const memCache = new Map<number, { data: CheapSharkHistoryData | null; ts: number }>();

/** 简易并发限制器 */
const MAX_CONCURRENT = 5;
let activeCount = 0;
const waitQueue: Array<() => void> = [];

async function acquireSlot(): Promise<void> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount++;
    return;
  }
  await new Promise<void>((resolve) => waitQueue.push(resolve));
  activeCount++;
}

function releaseSlot(): void {
  activeCount--;
  const next = waitQueue.shift();
  if (next) next();
}

/** 请求重试包装（429 退避） */
async function fetchWithRetry(url: string, maxRetries = 3): Promise<Response> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (resp.status === 429) {
        // 限流：指数退避
        const delay = 500 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      return resp;
    } catch (err) {
      if (attempt === maxRetries - 1) throw err;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  throw new Error(`CheapShark request failed after ${maxRetries} retries: ${url}`);
}

// ---------------------------------------------------------------------------
// 核心实现
// ---------------------------------------------------------------------------

/**
 * 获取单个游戏的 CheapShark 历史最低价。
 *
 * @param appId Steam App ID
 * @param title 游戏标题（可选，用于 gameTitle 字段）
 * @returns CheapSharkHistoryData 或 null（游戏不在 CheapShark 库中）
 */
export async function fetchCheapSharkHistory(
  appId: number,
  title?: string,
): Promise<CheapSharkHistoryData | null> {
  // 1. 检查内存缓存
  const memHit = memCache.get(appId);
  if (memHit && Date.now() - memHit.ts < CACHE_TTL) {
    return memHit.data;
  }

  // 2. 检查 localStorage 缓存
  const cacheKey = `${CACHE_PREFIX}${appId}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const { data, ts } = JSON.parse(cached) as { data: CheapSharkHistoryData | null; ts: number };
      if (Date.now() - ts < CACHE_TTL) {
        memCache.set(appId, { data, ts });
        return data;
      }
    }
  } catch {
    // localStorage 异常，忽略
  }

  // 3. 请求 CheapShark API
  await acquireSlot();
  try {
    // 第一步：steamAppID → gameID
    const lookupResp = await fetchWithRetry(
      `${CHEAPSHARK_BASE}/games?steamAppID=${appId}`,
    );
    if (!lookupResp.ok) return null;
    const lookupData: CheapSharkGameLookup[] = await lookupResp.json();
    if (!Array.isArray(lookupData) || lookupData.length === 0) {
      // 游戏不在 CheapShark 库中
      cacheResult(appId, null);
      return null;
    }
    const gameId = lookupData[0].gameID;

    // 第二步：gameID → cheapestPriceEver + deals
    const detailResp = await fetchWithRetry(
      `${CHEAPSHARK_BASE}/games?id=${gameId}`,
    );
    if (!detailResp.ok) return null;
    const detail: CheapSharkGameDetail = await detailResp.json();
    if (!detail.cheapestPriceEver) {
      cacheResult(appId, null);
      return null;
    }

    // 4. USD → CNY 换算（CheapShark 价格均为 USD）
    const exchangeService = getExchangeRateService();
    const usdToCny = await exchangeService.convert(1, 'USD', 'CNY');

    const cheapestEverCNY = detail.cheapestPriceEver.price * usdToCny;
    const cheapestDate = detail.cheapestPriceEver.date > 0
      ? new Date(detail.cheapestPriceEver.date * 1000).toISOString()
      : null;

    // 5. 构建 discounts（当前各商店折扣）
    const discounts: CheapSharkHistoryData['discounts'] = (detail.deals || [])
      .filter((d) => d.savings > 0)
      .slice(0, 10) // 最多取 10 条
      .map((d) => ({
        cut: Math.round(d.savings),
        price: +(d.price * usdToCny).toFixed(2),
        regular: +(d.retailPrice * usdToCny).toFixed(2),
        shop: cheapSharkStoreName(d.storeID),
        timestamp: d.lastChecked > 0
          ? new Date(d.lastChecked * 1000).toISOString()
          : new Date().toISOString(),
      }));

    // 6. 构建 history（用 cheapestPriceEver 作为唯一点 + 当前 Steam 商店价）
    const history: CheapSharkHistoryData['history'] = [];
    if (cheapestDate) {
      history.push({
        price: +cheapestEverCNY.toFixed(2),
        currency: 'CNY',
        cut: 0,
        shop: 'CheapShark',
        timestamp: cheapestDate,
        regular: 0,
      });
    }
    // 把当前 deals 中 Steam 商店（storeID=1）的价格也作为历史点
    const steamDeal = (detail.deals || []).find((d) => d.storeID === '1');
    if (steamDeal) {
      history.push({
        price: +(steamDeal.price * usdToCny).toFixed(2),
        currency: 'CNY',
        cut: Math.round(steamDeal.savings),
        shop: 'Steam',
        timestamp: steamDeal.lastChecked > 0
          ? new Date(steamDeal.lastChecked * 1000).toISOString()
          : new Date().toISOString(),
        regular: +(steamDeal.retailPrice * usdToCny).toFixed(2),
      });
    }

    // 7. 计算最低价记录的 cut（如果 regular 有值）
    const lowestRegular = steamDeal ? steamDeal.retailPrice * usdToCny : 0;
    const lowestCut = lowestRegular > 0
      ? Math.round((1 - cheapestEverCNY / lowestRegular) * 100)
      : 0;

    const result: CheapSharkHistoryData = {
      lowest: {
        price: +cheapestEverCNY.toFixed(2),
        regular: +lowestRegular.toFixed(2),
        currency: 'CNY',
        cut: lowestCut,
        store: 'CheapShark',
        date: cheapestDate,
      },
      history,
      discounts,
      releaseDate: null,
      gameTitle: detail.info?.title || title || `App ${appId}`,
      source: 'cheapshark',
    };

    cacheResult(appId, result);
    return result;
  } catch (err) {
    console.warn(`[CheapShark] fetch history failed for appId=${appId}:`, err);
    return null;
  } finally {
    releaseSlot();
  }
}

/**
 * 批量获取多个游戏的 CheapShark 历史最低价。
 * 使用 pLimit 5 并发控制。
 */
export async function fetchCheapSharkHistoryBatch(
  appIds: number[],
  titles?: Map<number, string>,
): Promise<Map<number, CheapSharkHistoryData | null>> {
  const results = new Map<number, CheapSharkHistoryData | null>();
  const tasks = appIds.map(async (appId) => {
    const title = titles?.get(appId);
    const data = await fetchCheapSharkHistory(appId, title);
    results.set(appId, data);
  });
  await Promise.all(tasks);
  return results;
}

// ---------------------------------------------------------------------------
// 辅助函数
// ---------------------------------------------------------------------------

/** CheapShark storeID → 可读名称（常见商店） */
function cheapSharkStoreName(storeId: string): string {
  const map: Record<string, string> = {
    '1': 'Steam',
    '2': 'GamersGate',
    '3': 'GreenManGaming',
    '6': 'GOG',
    '7': 'Origin',
    '8': 'IndieGala',
    '11': 'Humble',
    '13': 'Fanatical',
    '15': 'Gamesplanet',
    '21': 'WinGameStore',
    '23': 'GameBillet',
    '24': 'Blizzard',
    '25': 'Nuuvem',
    '27': 'Newegg',
    '29': 'DLGamer',
    '30': 'SilaGames',
    '31': 'PlayJolt',
    '32': 'GameSuft',
    '33': 'ShinyLoot',
    '34': 'Noctre',
    '35': 'DreamGame',
  };
  return map[storeId] || `Store#${storeId}`;
}

/** 缓存结果到内存和 localStorage */
function cacheResult(appId: number, data: CheapSharkHistoryData | null): void {
  const ts = Date.now();
  memCache.set(appId, { data, ts });
  try {
    localStorage.setItem(
      `${CACHE_PREFIX}${appId}`,
      JSON.stringify({ data, ts }),
    );
  } catch {
    // localStorage 满了或不可用，忽略
  }
}

/** 清除指定 appId 的缓存 */
export function clearCheapSharkCache(appId?: number): void {
  if (appId !== undefined) {
    memCache.delete(appId);
    try {
      localStorage.removeItem(`${CACHE_PREFIX}${appId}`);
    } catch {}
  } else {
    memCache.clear();
    try {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith(CACHE_PREFIX));
      keys.forEach((k) => localStorage.removeItem(k));
    } catch {}
  }
}
