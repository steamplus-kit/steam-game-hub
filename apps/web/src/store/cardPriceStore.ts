/**
 * Card Price Store — Steam 社区市场卡牌价格状态管理
 *
 * 管理从 Steam 社区市场获取的卡牌价格数据。
 * 参考 steam-store-card-prices.user.js 的价格抓取方案。
 *
 * 数据结构：
 * - 每个游戏一条 CardPriceRecord，包含普通卡和闪卡两组
 * - 每张卡牌含出售价、到手价（扣费后）、求购价
 *
 * 缓存策略：
 * - Dexie（IndexedDB）：完整数据持久化，按平台+用户隔离
 * - 内存缓存 TTL：30 分钟（避免频繁请求 Steam 市场导致限流）
 * - 支持批量同步、中途取消（已获取数据保留）
 */

import { create } from 'zustand';
import type { CardPriceRecord, CardPriceGroup } from '../db/types';
import {
  getActivePlatformContext,
  requirePlatformContext,
  loadFromDexieByPlatform,
  bulkPutWithPlatform,
  clearDexieByPlatform,
} from './persist';
import {
  fetchGameCardMarketData,
  fetchBatchCardMarketData,
  summarizeGroupSellPrice,
  summarizeGroupNetPrice,
  summarizeGroupBuyPrice,
  formatPrice,
  type GameCardMarketData,
  type FetchCardMarketOptions,
} from '../services/card-market-service';

/** 卡牌价格缓存 TTL（30 分钟） */
const CARD_PRICE_CACHE_TTL_MS = 30 * 60 * 1000;

/** 同步进度信息 */
export interface CardPriceSyncProgress {
  /** 已完成数 */
  done: number;
  /** 总数 */
  total: number;
  /** 当前状态描述 */
  message: string;
}

export interface CardPriceStoreState {
  /** 卡牌价格列表（按 appId 索引） */
  cardPrices: CardPriceRecord[];
  /** 是否已从 Dexie 加载 */
  hydrated: boolean;
  /** 是否正在同步 */
  isSyncing: boolean;
  /** 最后同步时间 */
  lastSyncAt: number | null;
  /** 同步进度 */
  syncProgress: CardPriceSyncProgress | null;

  /** 从 Dexie 加载全部卡牌价格 */
  hydrate: () => Promise<void>;
  /** 同步单个游戏的卡牌市场价格 */
  syncSingleGame: (
    appId: number,
    options?: FetchCardMarketOptions & { force?: boolean },
  ) => Promise<void>;
  /** 批量同步多个游戏的卡牌市场价格 */
  syncBatchGames: (
    appIds: number[],
    options?: FetchCardMarketOptions & { delayMs?: number; force?: boolean },
  ) => Promise<void>;
  /** 获取指定游戏的卡牌价格 */
  getCardPriceByAppId: (appId: number) => CardPriceRecord | undefined;
  /** 获取指定游戏的卡牌价值汇总（预估收益） */
  getCardValueSummary: (appId: number) => CardValueSummary | null;
  /** 删除单个游戏的卡牌价格数据 */
  removeCardPrice: (appId: number) => Promise<void>;
  /** 清空全部卡牌价格 */
  clearAll: () => Promise<void>;
  /** 持久化到 Dexie */
  persist: () => Promise<void>;
}

/** 卡牌价值汇总（用于 UI 展示预估收益） */
export interface CardValueSummary {
  /** 普通卡出售价合计（分） */
  regularSellTotal: number | null;
  /** 普通卡到手价合计（分） */
  regularNetTotal: number | null;
  /** 普通卡求购价合计（分） */
  regularBuyTotal: number | null;
  /** 闪卡出售价合计（分） */
  foilSellTotal: number | null;
  /** 闪卡到手价合计（分） */
  foilNetTotal: number | null;
  /** 闪卡求购价合计（分） */
  foilBuyTotal: number | null;
  /** 普通卡数量 */
  regularCardCount: number;
  /** 闪卡数量 */
  foilCardCount: number;
  /** 是否已查询普通卡 */
  regularQueried: boolean;
  /** 是否已查询闪卡 */
  foilQueried: boolean;
}

/** 将 API 返回的 GameCardMarketData 转换为持久化 CardPriceRecord */
function gameDataToRecord(data: GameCardMarketData): CardPriceRecord {
  return {
    appId: data.appId,
    regular: {
      queried: data.regular.queried,
      buyQueried: data.regular.buyQueried,
      cards: data.regular.cards.map((c) => ({
        foil: c.foil,
        name: c.name,
        hashName: c.hashName,
        listings: c.listings,
        sellPrice: c.sellPrice,
        sellPriceText: c.sellPriceText,
        netPrice: c.netPrice,
        buyPrice: c.buyPrice,
        buyOrderCount: c.buyOrderCount,
        buyPriceError: c.buyPriceError,
        marketUrl: c.marketUrl,
      })),
    },
    foil: {
      queried: data.foil.queried,
      buyQueried: data.foil.buyQueried,
      cards: data.foil.cards.map((c) => ({
        foil: c.foil,
        name: c.name,
        hashName: c.hashName,
        listings: c.listings,
        sellPrice: c.sellPrice,
        sellPriceText: c.sellPriceText,
        netPrice: c.netPrice,
        buyPrice: c.buyPrice,
        buyOrderCount: c.buyOrderCount,
        buyPriceError: c.buyPriceError,
        marketUrl: c.marketUrl,
      })),
    },
    updatedAt: data.updatedAt,
    source: 'steam-market',
  };
}

/** 计算卡牌价值汇总 */
function computeValueSummary(record: CardPriceRecord): CardValueSummary {
  const regularSell = summarizeGroupSellPrice(record.regular);
  const regularNet = summarizeGroupNetPrice(record.regular);
  const regularBuy = summarizeGroupBuyPrice(record.regular);
  const foilSell = summarizeGroupSellPrice(record.foil);
  const foilNet = summarizeGroupNetPrice(record.foil);
  const foilBuy = summarizeGroupBuyPrice(record.foil);

  return {
    regularSellTotal: regularSell.total,
    regularNetTotal: regularNet.total,
    regularBuyTotal: regularBuy.total,
    foilSellTotal: foilSell.total,
    foilNetTotal: foilNet.total,
    foilBuyTotal: foilBuy.total,
    regularCardCount: record.regular.cards.length,
    foilCardCount: record.foil.cards.length,
    regularQueried: record.regular.queried,
    foilQueried: record.foil.queried,
  };
}

export const useCardPriceStore = create<CardPriceStoreState>((set, get) => ({
  cardPrices: [],
  hydrated: false,
  isSyncing: false,
  lastSyncAt: null,
  syncProgress: null,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const cardPrices = await loadFromDexieByPlatform<CardPriceRecord>('card_prices', ctx.platform, ctx.userId);
      set({ cardPrices, hydrated: true });
    } catch (err) {
      console.warn('[CardPriceStore] 从 Dexie 加载卡牌价格失败:', err);
      set({ hydrated: true });
    }
  },

  syncSingleGame: async (appId, options) => {
    const ctx = requirePlatformContext();
    const force = options?.force ?? false;

    // 检查缓存（非强制刷新时）
    if (!force) {
      const existing = get().cardPrices.find((p) => p.appId === appId);
      if (existing && Date.now() - existing.updatedAt < CARD_PRICE_CACHE_TTL_MS) {
        console.info(`[CardPriceStore] 使用缓存数据 appId=${appId}（${Math.round((Date.now() - existing.updatedAt) / 1000)}s 前）`);
        return;
      }
    }

    set({ isSyncing: true, syncProgress: { done: 0, total: 1, message: `正在获取 App ${appId} 卡牌价格...` } });

    try {
      const gameData = await fetchGameCardMarketData(appId, options);
      const record = gameDataToRecord(gameData);

      // 合并到现有列表
      const existing = [...get().cardPrices];
      const idx = existing.findIndex((p) => p.appId === appId);
      if (idx >= 0) {
        existing[idx] = record;
      } else {
        existing.push(record);
      }

      set({ cardPrices: existing, lastSyncAt: Date.now(), syncProgress: { done: 1, total: 1, message: '完成' } });
      await bulkPutWithPlatform('card_prices', [record], ctx.platform, ctx.userId);
    } catch (err) {
      console.error(`[CardPriceStore] 同步游戏 ${appId} 卡牌价格失败:`, err);
      throw err;
    } finally {
      set({ isSyncing: false, syncProgress: null });
    }
  },

  syncBatchGames: async (appIds, options) => {
    if (appIds.length === 0) return;
    const ctx = requirePlatformContext();
    const force = options?.force ?? false;

    // 过滤掉缓存未过期的（非强制刷新时）
    let toSync = appIds;
    if (!force) {
      const now = Date.now();
      const cachedAppIds = new Set(
        get().cardPrices
          .filter((p) => now - p.updatedAt < CARD_PRICE_CACHE_TTL_MS)
          .map((p) => p.appId),
      );
      toSync = appIds.filter((id) => !cachedAppIds.has(id));
    }

    if (toSync.length === 0) {
      console.info('[CardPriceStore] 所有游戏卡牌价格缓存均有效，跳过同步');
      return;
    }

    set({
      isSyncing: true,
      syncProgress: { done: 0, total: toSync.length, message: `开始同步 ${toSync.length} 个游戏...` },
    });

    try {
      const result = await fetchBatchCardMarketData(toSync, {
        ...options,
        onProgress: (done, total, message) => {
          set({ syncProgress: { done, total, message } });

          // 每完成一个游戏就即时持久化（避免取消丢失数据）
          if (done > 0) {
            const latestRecord = result.get(toSync[done - 1]);
            if (latestRecord) {
              const record = gameDataToRecord(latestRecord);
              void bulkPutWithPlatform('card_prices', [record], ctx.platform, ctx.userId);
            }
          }
        },
      });

      // 合并结果到现有列表
      const existing = [...get().cardPrices];
      for (const [appId, gameData] of result) {
        const record = gameDataToRecord(gameData);
        const idx = existing.findIndex((p) => p.appId === appId);
        if (idx >= 0) {
          existing[idx] = record;
        } else {
          existing.push(record);
        }
      }

      set({ cardPrices: existing, lastSyncAt: Date.now(), syncProgress: null });

      // 最终持久化
      const newRecords = Array.from(result.values()).map(gameDataToRecord);
      if (newRecords.length > 0) {
        await bulkPutWithPlatform('card_prices', newRecords, ctx.platform, ctx.userId);
      }

      console.info(`[CardPriceStore] 批量同步完成：${result.size}/${toSync.length} 个游戏成功`);
    } catch (err) {
      console.error('[CardPriceStore] 批量同步卡牌价格失败:', err);
      throw err;
    } finally {
      set({ isSyncing: false, syncProgress: null });
    }
  },

  getCardPriceByAppId: (appId) => {
    return get().cardPrices.find((p) => p.appId === appId);
  },

  getCardValueSummary: (appId) => {
    const record = get().cardPrices.find((p) => p.appId === appId);
    if (!record) return null;
    return computeValueSummary(record);
  },

  removeCardPrice: async (appId) => {
    const ctx = requirePlatformContext();
    const cardPrices = get().cardPrices.filter((p) => p.appId !== appId);
    set({ cardPrices });

    // 从 Dexie 删除
    const db = (await import('../db/database')).getDB();
    await db.table('card_prices').where('[platform+userId]').equals([ctx.platform, ctx.userId]).and((record: unknown) => {
      return (record as CardPriceRecord).appId === appId;
    }).delete();
  },

  clearAll: async () => {
    const ctx = requirePlatformContext();
    set({ cardPrices: [], lastSyncAt: null });
    await clearDexieByPlatform('card_prices', ctx.platform, ctx.userId);
  },

  persist: async () => {
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('card_prices', get().cardPrices, ctx.platform, ctx.userId);
  },
}));

// ── 导出工具函数供 UI 使用 ──

export { formatPrice, summarizeGroupSellPrice, summarizeGroupNetPrice, summarizeGroupBuyPrice };
export type { CardPriceGroup, FetchCardMarketOptions };
