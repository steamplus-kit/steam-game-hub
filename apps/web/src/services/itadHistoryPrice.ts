/**
 * ITAD 历史价格服务
 *
 * 核心逻辑:
 *   1. Steam AppID → ITAD GameID(lookup)
 *   2. 并行获取 game info + price history
 *   3. seen_cuts:对每个折扣百分比只保留首次出现,记录"距发行 N 天"
 *   4. Fallback:AugmentedSteam API
 *
 * 注意:ITAD API key 不在代码硬编码,改为从设置读取
 */

import { loadSetting, useUserSettingsStore } from '../store';
import { fetchCheapSharkHistory } from './cheapsharkHistory.js';

export interface HistoryPriceItem {
  price: number;
  regular: number;
  currency: string;
  cut: number;
  store: string;
  date: string; // ISO
}

export interface DiscountRecord {
  cut: number;
  price: number;
  regular: number;
  currency: string;
  store: string;
  date: string;
  daysFromRelease: number | null;
}

export interface HistoryPriceData {
  history: HistoryPriceItem[];
  discounts: DiscountRecord[];
  lowest: HistoryPriceItem | null;
  releaseDate: string | null;
  gameTitle: string;
  source: 'itad' | 'aug' | 'cheapshark' | 'error';
  error?: string;
}

const ITAD_BASE_URL = 'https://api.isthereanydeal.com';
const ITAD_SHOP_STEAM = 61;

/**
 * 从设置读取 ITAD API key
 *
 * 优先从新 userSettingsStore(明文,内存态)读取,兜底从老 settingsStore 的
 * `app-settings.integration.itadApiKey` 读取(兼容未迁移用户)。
 */
async function getItadApiKey(): Promise<string> {
  // 1. 新 store:明文 itadApiKey(已解密)
  const mem = useUserSettingsStore.getState().current;
  if (mem?.itadApiKey) return mem.itadApiKey;

  // 2. 旧 settings:integration.itadApiKey(明文,IndexedDB)
  try {
    const settings = await loadSetting('app-settings');
    if (!settings || typeof settings !== 'object') return '';
    const s = settings as Record<string, unknown>;
    const integration = s.integration as { itadApiKey?: string } | undefined;
    return integration?.itadApiKey || '';
  } catch {
    return '';
  }
}

/** Steam AppID → ITAD GameID */
export async function lookupItadId(
  appId: number,
  apiKey?: string,
): Promise<string | null> {
  const key = apiKey || await getItadApiKey();
  if (!key) return null;
  const formattedId = `app/${appId}`;
  try {
    const response = await fetch(`${ITAD_BASE_URL}/lookup/id/shop/${ITAD_SHOP_STEAM}/v1?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([formattedId]),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.[formattedId] || null;
  } catch {
    return null;
  }
}

/** 获取游戏基础信息 */
export async function fetchItadGameInfo(
  itadId: string,
  apiKey?: string,
): Promise<{ title?: string; releaseDate?: string } | null> {
  const key = apiKey || await getItadApiKey();
  if (!key) return null;
  try {
    const response = await fetch(
      `${ITAD_BASE_URL}/games/info/v2?key=${key}&id=${itadId}`,
    );
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/** 获取价格历史(原始) */
export async function fetchItadPriceHistory(
  itadId: string,
  country = 'CN',
  apiKey?: string,
): Promise<Array<{ timestamp: string; shop?: { name: string }; deal: { cut: number; price: { amount: number; currency: string }; regular: { amount: number; currency: string } } }>> {
  const key = apiKey || await getItadApiKey();
  if (!key) return [];
  const params = new URLSearchParams({
    key,
    id: itadId,
    country,
    shops: String(ITAD_SHOP_STEAM),
  });
  try {
    let response = await fetch(`${ITAD_BASE_URL}/games/history/v2?${params}`);
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }
    // Fallback:5 年前数据
    const since = new Date(Date.now() - 365 * 5 * 86400000).toISOString().replace(/\.\d+Z$/, '+00:00');
    params.set('since', since);
    response = await fetch(`${ITAD_BASE_URL}/games/history/v2?${params}`);
    if (response.ok) {
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    }
    return [];
  } catch {
    return [];
  }
}

/** 主入口:获取历史价格 + seen_cuts 折扣记录 */
export async function fetchHistoryPrices(
  appId: number,
  country = 'CN',
  apiKey?: string,
): Promise<HistoryPriceData> {
  const key = apiKey || await getItadApiKey();
  if (!key) {
    // 无 ITAD Key：优先尝试 CheapShark（免 Key），失败再走 AugmentedSteam
    const cheapSharkData = await fetchHistoryPricesFromCheapShark(appId);
    if (cheapSharkData) return cheapSharkData;
    return await fetchHistoryPricesFallback(appId, 'ITAD API key 未配置');
  }

  const itadId = await lookupItadId(appId, key);
  if (!itadId) {
    const cheapSharkData = await fetchHistoryPricesFromCheapShark(appId);
    if (cheapSharkData) return cheapSharkData;
    return await fetchHistoryPricesFallback(appId, 'ITAD lookup 失败');
  }

  const [gameInfo, history] = await Promise.all([
    fetchItadGameInfo(itadId, key),
    fetchItadPriceHistory(itadId, country, key),
  ]);

  if (!history.length) {
    const cheapSharkData = await fetchHistoryPricesFromCheapShark(appId, gameInfo?.title);
    if (cheapSharkData) return cheapSharkData;
    return await fetchHistoryPricesFallback(appId, 'ITAD 无价格历史');
  }

  const releaseDate = gameInfo?.releaseDate || null;
  const seenCuts = new Set<number>();
  const discounts: DiscountRecord[] = [];
  const allHistory: HistoryPriceItem[] = [];

  for (const item of history) {
    const deal = item.deal || {};
    const cut = deal.cut || 0;
    const timestamp = item.timestamp || '';
    const dealPrice = deal.price || {};
    const regularPrice = deal.regular || {};
    const shop = item.shop?.name || '';

    const historyItem: HistoryPriceItem = {
      price: dealPrice.amount || 0,
      regular: regularPrice.amount || 0,
      currency: dealPrice.currency || '',
      cut,
      store: shop,
      date: timestamp,
    };
    allHistory.push(historyItem);

    if (cut > 0 && !seenCuts.has(cut)) {
      seenCuts.add(cut);
      let daysFromRelease: number | null = null;
      if (releaseDate && timestamp) {
        try {
          const discountDate = new Date(timestamp).getTime();
          const releaseTs = new Date(releaseDate).getTime();
          daysFromRelease = Math.floor((discountDate - releaseTs) / 86400000);
        } catch {
          /* ignore */
        }
      }
      discounts.push({
        cut,
        price: historyItem.price,
        regular: historyItem.regular,
        currency: historyItem.currency,
        store: shop,
        date: timestamp,
        daysFromRelease,
      });
    }
  }

  // 折扣按降序
  discounts.sort((a, b) => b.cut - a.cut);
  // 价格历史按日期降序
  allHistory.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // 史低(最大折扣)
  const lowest = discounts.length > 0
    ? {
        price: discounts[0].price,
        regular: discounts[0].regular,
        currency: discounts[0].currency,
        cut: discounts[0].cut,
        store: discounts[0].store,
        date: discounts[0].date,
      }
    : null;

  return {
    history: allHistory.slice(0, 20),
    discounts,
    lowest,
    releaseDate,
    gameTitle: gameInfo?.title || '',
    source: 'itad',
  };
}

/**
 * Fallback（优先级 1）：CheapShark API（免 Key，提供真实历史最低价）
 *
 * 将 CheapSharkHistoryData 转换为 HistoryPriceData 格式。
 * CheapShark 不提供完整历史序列，但提供 cheapestPriceEver（真实史低）
 * 和当前各商店折扣。当 ITAD 无 Key 或无数据时，这是最佳替代方案。
 */
export async function fetchHistoryPricesFromCheapShark(
  appId: number,
  title?: string,
): Promise<HistoryPriceData | null> {
  try {
    const csData = await fetchCheapSharkHistory(appId, title);
    if (!csData) return null;

    // 转换为 HistoryPriceData 格式
    const history: HistoryPriceItem[] = csData.history.map((h) => ({
      price: h.price,
      regular: h.regular,
      currency: h.currency,
      cut: h.cut,
      store: h.shop,
      date: h.timestamp,
    }));

    const discounts: DiscountRecord[] = csData.discounts.map((d) => ({
      cut: d.cut,
      price: d.price,
      regular: d.regular,
      currency: 'CNY',
      store: d.shop,
      date: d.timestamp,
      daysFromRelease: null,
    }));

    const lowest: HistoryPriceItem | null = csData.lowest
      ? {
          price: csData.lowest.price,
          regular: csData.lowest.regular,
          currency: csData.lowest.currency,
          cut: csData.lowest.cut,
          store: csData.lowest.store,
          date: csData.lowest.date || '',
        }
      : null;

    return {
      history,
      discounts,
      lowest,
      releaseDate: csData.releaseDate,
      gameTitle: csData.gameTitle,
      source: 'cheapshark',
    };
  } catch (e) {
    console.warn(`[ITAD] CheapShark fallback failed for appId=${appId}:`, e);
    return null;
  }
}

/** Fallback（优先级 2）：AugmentedSteam API */
export async function fetchHistoryPricesFallback(
  appId: number,
  reason: string,
): Promise<HistoryPriceData> {
  try {
    const response = await fetch('https://api.augmentedsteam.com/prices/v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        country: 'US',
        apps: [appId],
        subs: [],
        bundles: [],
        voucher: false,
        shops: [],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const key = `app/${appId}`;
    const aug = data?.prices?.[key];
    if (!aug) {
      return { history: [], discounts: [], lowest: null, releaseDate: null, gameTitle: '', source: 'aug', error: reason };
    }
    const lowest = aug.lowest || (aug.historic?.[0]
      ? {
          price: aug.historic[0].price?.amount ?? aug.historic[0].price,
          regular: aug.historic[0].regular?.amount ?? 0,
          currency: aug.historic[0].currency || '',
          cut: 0,
          store: aug.historic[0].store || '',
          date: aug.historic[0].date || '',
        }
      : null);
    const history: HistoryPriceItem[] = (aug.historic || [])
      .map((h: { price: number; currency: string; store: string; date: string }) => ({
        price: h.price,
        regular: 0,
        currency: h.currency,
        cut: 0,
        store: h.store || '',
        date: h.date || '',
      }))
      .sort((a: HistoryPriceItem, b: HistoryPriceItem) =>
        new Date(b.date).getTime() - new Date(a.date).getTime(),
      )
      .slice(0, 20);

    return {
      history,
      discounts: [],
      lowest,
      releaseDate: null,
      gameTitle: '',
      source: 'aug',
      error: reason,
    };
  } catch (e) {
    return {
      history: [],
      discounts: [],
      lowest: null,
      releaseDate: null,
      gameTitle: '',
      source: 'error',
      error: `${reason} / ${(e as Error).message}`,
    };
  }
}
