import { create } from 'zustand';
import type { UnifiedPlaytime, UnifiedWishlist } from '@steam/data-core';
import type { PlaytimeRecord, WishlistRecord, PriceRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform } from './persist';
import { getSteamClient } from '../services';
import type { CSVPriceRecord } from '../services/csv-price-import';
import { STEAM_REGIONS, DEFAULT_SYNC_REGIONS } from '../lib/regionMapping';
import { fetchAugmentedSteamPrices, fetchMultiRegionPrices as augFetchMultiRegion } from '../services/augmented-steam-price';
import { getExchangeRateService } from '../services';
import { fetchCheapSharkHistoryBatch } from '../services/cheapsharkHistory.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface PriceStoreState {
  playtime: PlaytimeRecord[];
  wishlist: WishlistRecord[];
  prices: PriceRecord[];
  hydrated: boolean;
  isSyncing: boolean;
  lastSyncAt: number | null;
  hydrate: () => Promise<void>;
  importPlaytime: (data: UnifiedPlaytime[], source: PlaytimeRecord['source']) => Promise<void>;
  importWishlist: (data: UnifiedWishlist[], source: WishlistRecord['source']) => Promise<void>;
  syncPricesFromStore: (
    appIds: number[],
    options?: { batchSize?: number; onProgress?: (done: number, total: number) => void; signal?: AbortSignal },
  ) => Promise<void>;
  syncMultiRegionPrices: (
    appIds: number[],
    regions?: string[],
    options?: {
      batchSize?: number;
      delayMs?: number;
      onProgress?: (done: number, total: number) => void;
      signal?: AbortSignal;
    },
  ) => Promise<void>;
  syncPricesFromAugmentedSteam: (
    appIds: number[],
    options?: {
      batchSize?: number;
      delayMs?: number;
      onProgress?: (done: number, total: number) => void;
      signal?: AbortSignal;
    },
  ) => Promise<void>;
  syncMultiRegionFromAugmentedSteam: (
    appIds: number[],
    regions?: string[],
    options?: {
      batchSize?: number;
      delayMs?: number;
      onProgress?: (done: number, total: number) => void;
      signal?: AbortSignal;
    },
  ) => Promise<void>;
  /** 从 CheapShark 同步真实历史最低价（免 Key，替代 ITAD 历史数据） */
  syncHistoricalLowFromCheapShark: (
    appIds: number[],
    options?: {
      batchSize?: number;
      onProgress?: (done: number, total: number) => void;
      signal?: AbortSignal;
    },
  ) => Promise<void>;
  syncWishlistFromStore: (steamId?: string) => Promise<void>;
  upsertPrice: (price: PriceRecord) => Promise<void>;
  importCSVPrices: (records: CSVPriceRecord[]) => Promise<void>;
  getMultiRegionPrices: () => PriceRecord[];
  getPriceByAppId: (appId: number) => PriceRecord | undefined;
  getWishlistByAppId: (appId: number) => WishlistRecord | undefined;
  clearAll: () => Promise<void>;
  persist: () => Promise<void>;
}

export const usePriceStore = create<PriceStoreState>((set, get) => ({
  playtime: [],
  wishlist: [],
  prices: [],
  hydrated: false,
  isSyncing: false,
  lastSyncAt: null,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const [playtime, wishlist, prices] = await Promise.all([
        loadFromDexieByPlatform<PlaytimeRecord>('playtime', ctx.platform, ctx.userId),
        loadFromDexieByPlatform<WishlistRecord>('wishlist', ctx.platform, ctx.userId),
        loadFromDexieByPlatform<PriceRecord>('prices', ctx.platform, ctx.userId),
      ]);
      set({ playtime, wishlist, prices, hydrated: true });
    } catch (err) {
      console.warn('[PriceStore] 从 Dexie 加载数据失败:', err);
      set({ hydrated: true });
    }
  },

  importPlaytime: async (unified, source) => {
    const ctx = requirePlatformContext();
    const now = Date.now();
    const newRecords: PlaytimeRecord[] = unified.map((p) => ({ ...p, appId: p.appId, updatedAt: now, source }));
    const merged = [...get().playtime];
    for (const rec of newRecords) {
      const idx = merged.findIndex((p) => p.appId === rec.appId);
      if (idx >= 0) merged[idx] = rec; else merged.push(rec);
    }
    set({ playtime: merged });
    await bulkPutWithPlatform('playtime', newRecords, ctx.platform, ctx.userId);
  },

  importWishlist: async (unified, source) => {
    const ctx = requirePlatformContext();
    const now = Date.now();
    const newRecords: WishlistRecord[] = unified.map((w) => ({ ...w, appId: w.appId, updatedAt: now, source }));
    const merged = [...get().wishlist];
    for (const rec of newRecords) {
      const idx = merged.findIndex((w) => w.appId === rec.appId);
      if (idx >= 0) merged[idx] = rec; else merged.push(rec);
    }
    set({ wishlist: merged });
    await bulkPutWithPlatform('wishlist', newRecords, ctx.platform, ctx.userId);
  },

  syncPricesFromStore: async (appIds, options) => {
    if (appIds.length === 0) return;
    const ctx = requirePlatformContext();
    set({ isSyncing: true });
    try {
      const client = getSteamClient();
      const batchSize = options?.batchSize || 25;
      const signal = options?.signal;
      const now = Date.now();
      const existingMap = new Map(get().prices.map((p) => [p.appId, p]));
      const failedAppIds: number[] = [];

      /** 将 getAppDetails 返回的详情解析并存入 existingMap */
      const processDetail = (appId: number, details: Record<string, any>) => {
        const detail = details[appId] || details[String(appId)];
        const po = detail?.data?.price_overview;
        const existing = existingMap.get(appId);
        const base: PriceRecord = existing || {
          appId,
          currentPrice: null,
          historicalLow: null,
          historicalLowRegion: 'CN',
          currentDiscount: 0,
          regionPrices: {},
          updatedAt: 0,
          source: 'import',
        };

        if (po) {
          const currentPrice = po.final / 100;
          const currentDiscount = po.discount_percent || 0;
          const historicalLow =
            base.historicalLow === null || (currentPrice > 0 && currentPrice < base.historicalLow)
              ? currentPrice
              : base.historicalLow;

          const historicalLowDate =
            base.historicalLow === null || (currentPrice > 0 && currentPrice < (base.historicalLow ?? Infinity))
              ? new Date().toISOString().split('T')[0]
              : base.historicalLowDate;

          const regionPrices = { ...base.regionPrices };
          regionPrices['CN'] = {
            code: 'CN',
            price_cny: currentPrice,
            original: po.initial_formatted || String(po.initial / 100),
          };
          const record: PriceRecord = {
            appId,
            currentPrice,
            historicalLow,
            historicalLowRegion: base.historicalLowRegion || 'CN',
            historicalLowDate,
            currentDiscount,
            regionPrices,
            updatedAt: now,
            source: 'steam-api',
          };
          existingMap.set(appId, record);
        }
      };

      for (let i = 0; i < appIds.length; i += batchSize) {
        if (signal?.aborted) break;

        const batch = appIds.slice(i, i + batchSize);
        try {
          const details = await client.getAppDetails(batch, 'price_overview', 'cn', 'schinese');
          for (const appId of batch) {
            processDetail(appId, details);
          }
          options?.onProgress?.(Math.min(i + batchSize, appIds.length), appIds.length);
        } catch (err) {
          console.warn(
            `[PriceStore] 批量同步价格失败（appIds=${batch.join(',')}），将稍后重试`,
            err,
          );
          failedAppIds.push(...batch);
        }

        // ★ 每批即时持久化
        const snapshot = Array.from(existingMap.values());
        set({ prices: snapshot, lastSyncAt: now });
        await bulkPutWithPlatform('prices', snapshot, ctx.platform, ctx.userId);
      }

      // 对失败的 appId 逐个重试，每个间隔 3s
      if (failedAppIds.length > 0 && !signal?.aborted) {
        console.info(`[PriceStore] 开始逐个重试 ${failedAppIds.length} 个失败的 appId`);
        for (let idx = 0; idx < failedAppIds.length; idx++) {
          if (signal?.aborted) break;
          const appId = failedAppIds[idx];
          await sleep(3000);
          try {
            const details = await client.getAppDetails([appId], 'price_overview', 'cn', 'schinese');
            processDetail(appId, details);
          } catch (retryErr) {
            console.warn(`[PriceStore] 重试同步价格失败（appId=${appId}），跳过`, retryErr);
          }
          options?.onProgress?.(appIds.length + idx + 1, appIds.length + failedAppIds.length);
        }
        // 重试后再次持久化
        const finalSnapshot = Array.from(existingMap.values());
        set({ prices: finalSnapshot, lastSyncAt: now });
        await bulkPutWithPlatform('prices', finalSnapshot, ctx.platform, ctx.userId);
      }
    } finally {
      set({ isSyncing: false });
    }
  },

  /** 多区域价格同步 — 获取多个区域的价格数据
   *  抓取即缓存策略：每个 batch 完成后立即写入 Dexie，
   *  用户取消时已抓取的数据不会丢失。
   */
  syncMultiRegionPrices: async (
    appIds: number[],
    regions: string[] = DEFAULT_SYNC_REGIONS,
    options?: {
      batchSize?: number;
      delayMs?: number;
      onProgress?: (done: number, total: number) => void;
      /** 传入 AbortSignal 以支持中途取消，已抓取的数据会保留 */
      signal?: AbortSignal;
    },
  ) => {
    const client = getSteamClient();
    if (!client) {
      console.warn('[PriceStore] SteamClient not available for multi-region price sync');
      return;
    }

    const ctx = requirePlatformContext();
    const batchSize = options?.batchSize ?? 5;
    const delayMs = options?.delayMs ?? 3000;
    const signal = options?.signal;
    const { prices } = get();
    const priceMap = new Map(prices.map((p) => [p.appId, p]));
    const now = Date.now();

    let processed = 0;
    const total = appIds.length;

    try {
      for (let i = 0; i < appIds.length; i += batchSize) {
        // 每个批次前检查取消信号
        if (signal?.aborted) break;

        const batch = appIds.slice(i, i + batchSize);

        // 对每个区域串行请求（避免限流），对每个 batch 的游戏并行
        for (const regionCode of regions) {
          // 每个区域前也检查取消信号
          if (signal?.aborted) break;

          const region = STEAM_REGIONS.find((r) => r.code === regionCode);
          if (!region) continue;

          try {
            const details = await client.getAppDetails(batch, 'price_overview', region.cc, 'english');

            for (const appId of batch) {
              const detail = details[appId];
              const overview = detail?.data?.price_overview;
              if (!overview) continue;

              const currentPrice = overview.final / 100;
              const existing = priceMap.get(appId);

              if (existing) {
                const regionPrices = { ...existing.regionPrices };
                regionPrices[regionCode] = {
                  code: regionCode,
                  price_cny: currentPrice,
                  original: `${region.currency} ${overview.final_formatted}`,
                };

                const historicalLow =
                  existing.historicalLow === null || (currentPrice > 0 && currentPrice < existing.historicalLow)
                    ? currentPrice
                    : existing.historicalLow;

                const historicalLowDate =
                  existing.historicalLow === null || (currentPrice > 0 && currentPrice < (existing.historicalLow ?? Infinity))
                    ? new Date().toISOString().split('T')[0]
                    : existing.historicalLowDate;

                existing.regionPrices = regionPrices;
                existing.historicalLow = historicalLow;
                existing.historicalLowDate = historicalLowDate;
                if (regionCode === 'CN') {
                  existing.currentPrice = currentPrice;
                  existing.currentDiscount = overview.discount_percent ?? 0;
                }
                existing.updatedAt = now;
              }
            }
          } catch (err) {
            console.warn(`[PriceStore] Multi-region sync failed for ${regionCode}:`, err);
          }

          // 区域间延迟
          await sleep(1000);
        }

        processed += batch.length;
        options?.onProgress?.(processed, total);

        // ★ 按批次即时缓存到 Dexie，确保取消不丢失
        const snapshot = Array.from(priceMap.values());
        set({ prices: snapshot, hydrated: true });
        await bulkPutWithPlatform('prices', snapshot, ctx.platform, ctx.userId);

        if (i + batchSize < appIds.length && !signal?.aborted) {
          await sleep(delayMs);
        }
      }
    } finally {
      // 无论正常结束还是取消，都持久化最终状态
      const finalPrices = Array.from(priceMap.values());
      set({ prices: finalPrices, hydrated: true });
      await bulkPutWithPlatform('prices', finalPrices, ctx.platform, ctx.userId);
    }
  },

  /**
   * 从 AugmentedSteam API 同步价格 + 史低价（CN 区域）
   *
   * - 调用 AugmentedSteam prices/v2 接口获取 CN 区域价格
   * - 同时获取 `lowest` 字段的历史低价（通过汇率转换为 CNY）
   * - 每批 50 个 appId，批间延迟 1.5s
   * - 支持 AbortSignal 取消，已抓取数据保留
   */
  syncPricesFromAugmentedSteam: async (appIds, options) => {
    if (appIds.length === 0) return;
    const ctx = requirePlatformContext();
    set({ isSyncing: true });

    try {
      const batchSize = options?.batchSize ?? 50;
      const delayMs = options?.delayMs ?? 1500;
      const signal = options?.signal;
      const now = Date.now();
      const { prices } = get();
      const priceMap = new Map(prices.map((p) => [p.appId, p]));
      const exchangeService = getExchangeRateService();

      let processed = 0;

      for (let i = 0; i < appIds.length; i += batchSize) {
        if (signal?.aborted) break;

        const batch = appIds.slice(i, i + batchSize);

        try {
          const augPrices = await fetchAugmentedSteamPrices(batch, 'cn');

          for (const appId of batch) {
            const overview = augPrices[String(appId)];
            if (!overview) continue;

            const existing = priceMap.get(appId);
            const base: PriceRecord = existing ?? {
              appId,
              currentPrice: null,
              historicalLow: null,
              historicalLowRegion: 'CN',
              currentDiscount: 0,
              regionPrices: {},
              updatedAt: 0,
              source: 'import',
            };

            const regionPrices = { ...base.regionPrices };
            let currentPrice = base.currentPrice;
            let currentDiscount = base.currentDiscount;

            // ── 当前价格（CN 区域） ──
            if (overview.current) {
              currentPrice = overview.current.price.amount;
              currentDiscount = overview.current.cut;
              regionPrices['CN'] = {
                code: 'CN',
                price_cny: overview.current.price.amount,
                original: `${overview.current.price.currency} ${overview.current.price.amount.toFixed(2)}`,
              };
            }

            // ── 史低价（从 lowest 字段提取，汇率转换为 CNY） ──
            let historicalLow = base.historicalLow;
            let historicalLowRegion = base.historicalLowRegion || 'CN';
            let historicalLowDate = base.historicalLowDate;

            if (overview.lowest) {
              const lowAmount = overview.lowest.price.amount;
              const lowCurrency = overview.lowest.price.currency;

              try {
                const cnyLow = await exchangeService.convert(lowAmount, lowCurrency, 'CNY');
                const roundedLow = Math.round(cnyLow * 100) / 100;
                const lowDate = overview.lowest.timestamp
                  ? new Date(overview.lowest.timestamp).toISOString().split('T')[0]
                  : new Date().toISOString().split('T')[0];

                if (historicalLow === null || roundedLow < historicalLow) {
                  historicalLow = roundedLow;
                  historicalLowRegion = 'ITAD';
                  historicalLowDate = lowDate;
                }
              } catch (rateErr) {
                console.warn(`[PriceStore] AugSteam 汇率转换失败 (appId=${appId}):`, rateErr);
              }
            }

            priceMap.set(appId, {
              ...base,
              currentPrice,
              currentDiscount,
              historicalLow,
              historicalLowRegion,
              historicalLowDate,
              regionPrices,
              updatedAt: now,
              source: 'augmented-steam',
            });
          }
        } catch (err) {
          console.warn(`[PriceStore] AugSteam CN 同步失败 (batch=${batch.join(',')}):`, err);
        }

        processed += batch.length;
        options?.onProgress?.(processed, appIds.length);

        // ★ 每批即时持久化
        const snapshot = Array.from(priceMap.values());
        set({ prices: snapshot, lastSyncAt: now });
        await bulkPutWithPlatform('prices', snapshot, ctx.platform, ctx.userId);

        if (i + batchSize < appIds.length && !signal?.aborted) {
          await sleep(delayMs);
        }
      }
    } finally {
      set({ isSyncing: false });
    }
  },

  /**
   * 从 AugmentedSteam API 同步多区域价格
   *
   * - 对每个区域调用 AugmentedSteam prices/v2 接口
   * - 更新 regionPrices 中各区域条目，含 `original` 字段（原始货币金额）
   * - 从 `lowest` 字段提取史低价（汇率转换为 CNY）
   * - 每批 50 个 appId，区域间延迟 1s，批间延迟 1.5s
   * - 支持 AbortSignal 取消
   */
  syncMultiRegionFromAugmentedSteam: async (
    appIds: number[],
    regions: string[] = DEFAULT_SYNC_REGIONS,
    options,
  ) => {
    if (appIds.length === 0) return;
    const ctx = requirePlatformContext();
    set({ isSyncing: true });

    try {
      const batchSize = options?.batchSize ?? 50;
      const delayMs = options?.delayMs ?? 1500;
      const signal = options?.signal;
      const now = Date.now();
      const { prices } = get();
      const priceMap = new Map(prices.map((p) => [p.appId, p]));
      const exchangeService = getExchangeRateService();

      let processed = 0;

      for (let i = 0; i < appIds.length; i += batchSize) {
        if (signal?.aborted) break;

        const batch = appIds.slice(i, i + batchSize);

        // 对每个区域串行请求
        for (let ri = 0; ri < regions.length; ri++) {
          if (signal?.aborted) break;

          const regionCode = regions[ri];
          const region = STEAM_REGIONS.find((r) => r.code === regionCode);
          if (!region) continue;

          try {
            const augPrices = await augFetchMultiRegion(batch, [regionCode]);
            const regionData = augPrices[regionCode] ?? {};

            for (const appId of batch) {
              const overview = regionData[String(appId)];
              if (!overview) continue;

              const existing = priceMap.get(appId);
              const base: PriceRecord = existing ?? {
                appId,
                currentPrice: null,
                historicalLow: null,
                historicalLowRegion: 'CN',
                currentDiscount: 0,
                regionPrices: {},
                updatedAt: 0,
                source: 'import',
              };

              const regionPrices = { ...base.regionPrices };

              // ── 当前价格 ──
              if (overview.current) {
                const { amount, currency } = overview.current.price;

                regionPrices[regionCode] = {
                  code: regionCode,
                  price_cny: null, // 将在下面通过汇率设置
                  original: `${currency} ${amount.toFixed(2)}`,
                };

                // 将价格转换为 CNY
                try {
                  const cnyPrice = await exchangeService.convert(amount, currency, 'CNY');
                  regionPrices[regionCode].price_cny = Math.round(cnyPrice * 100) / 100;
                } catch (rateErr) {
                  console.warn(`[PriceStore] AugSteam 多区域汇率转换失败 (appId=${appId}, region=${regionCode}):`, rateErr);
                }

                // CN 区域同时更新 currentPrice
                if (regionCode === 'CN') {
                  base.currentPrice = amount;
                  base.currentDiscount = overview.current.cut;
                }
              }

              // ── 史低价 ──
              if (overview.lowest) {
                const lowAmount = overview.lowest.price.amount;
                const lowCurrency = overview.lowest.price.currency;

                try {
                  const cnyLow = await exchangeService.convert(lowAmount, lowCurrency, 'CNY');
                  const roundedLow = Math.round(cnyLow * 100) / 100;
                  const lowDate = overview.lowest.timestamp
                    ? new Date(overview.lowest.timestamp).toISOString().split('T')[0]
                    : new Date().toISOString().split('T')[0];

                  if (base.historicalLow === null || roundedLow < base.historicalLow) {
                    base.historicalLow = roundedLow;
                    base.historicalLowRegion = 'ITAD';
                    base.historicalLowDate = lowDate;
                  }
                } catch (rateErr) {
                  console.warn(`[PriceStore] AugSteam 史低汇率转换失败 (appId=${appId}):`, rateErr);
                }
              }

              priceMap.set(appId, {
                ...base,
                regionPrices,
                updatedAt: now,
                source: 'augmented-steam',
              });
            }
          } catch (err) {
            console.warn(`[PriceStore] AugSteam 多区域同步失败 (region=${regionCode}):`, err);
          }

          // 区域间延迟
          if (ri < regions.length - 1) {
            await sleep(1000);
          }
        }

        processed += batch.length;
        options?.onProgress?.(processed, appIds.length);

        // ★ 每批即时持久化
        const snapshot = Array.from(priceMap.values());
        set({ prices: snapshot, lastSyncAt: now, hydrated: true });
        await bulkPutWithPlatform('prices', snapshot, ctx.platform, ctx.userId);

        if (i + batchSize < appIds.length && !signal?.aborted) {
          await sleep(delayMs);
        }
      }
    } finally {
      set({ isSyncing: false });
    }
  },

  /**
   * 从 CheapShark 同步真实历史最低价（免 Key，替代 ITAD 历史数据）
   *
   * - 调用 CheapShark API 获取游戏的历史最低价（已转换为 CNY）
   * - 更新 PriceRecord 的 historicalLow 字段
   * - 每批 25 个 appId，支持 AbortSignal 取消
   */
  syncHistoricalLowFromCheapShark: async (appIds, options) => {
    if (appIds.length === 0) return;
    const ctx = requirePlatformContext();
    set({ isSyncing: true });

    try {
      const batchSize = options?.batchSize ?? 25;
      const signal = options?.signal;
      const now = Date.now();
      const { prices } = get();
      const priceMap = new Map(prices.map((p) => [p.appId, p]));

      let processed = 0;

      for (let i = 0; i < appIds.length; i += batchSize) {
        if (signal?.aborted) break;

        const batch = appIds.slice(i, i + batchSize);

        try {
          const historyResults = await fetchCheapSharkHistoryBatch(batch);

          for (const appId of batch) {
            const data = historyResults.get(appId);
            if (!data || !data.lowest) continue;

            // 提取历史最低价（CheapShark 已转换为 CNY）
            const lowPrice = data.lowest.price;
            const lowDate = data.lowest.date;

            const existing = priceMap.get(appId);
            const base: PriceRecord = existing ?? {
              appId,
              currentPrice: null,
              historicalLow: null,
              historicalLowRegion: 'CN',
              currentDiscount: 0,
              regionPrices: {},
              updatedAt: 0,
              source: 'import',
            };

            // CheapShark 价格已转换为 CNY，直接使用
            const roundedLow = Math.round(lowPrice * 100) / 100;
            const dateStr = lowDate
              ? new Date(lowDate).toISOString().split('T')[0]
              : new Date().toISOString().split('T')[0];

            if (base.historicalLow === null || roundedLow < base.historicalLow) {
              base.historicalLow = roundedLow;
              base.historicalLowRegion = 'CheapShark';
              base.historicalLowDate = dateStr;
            }

            base.updatedAt = now;
            priceMap.set(appId, base);
          }
        } catch (err) {
          console.warn(`[PriceStore] CheapShark 历史低价同步失败 (batch=${batch.join(',')}):`, err);
        }

        processed += batch.length;
        options?.onProgress?.(processed, appIds.length);

        // ★ 每批即时持久化
        const snapshot = Array.from(priceMap.values());
        set({ prices: snapshot, lastSyncAt: now });
        await bulkPutWithPlatform('prices', snapshot, ctx.platform, ctx.userId);
      }
    } finally {
      set({ isSyncing: false });
    }
  },

  syncWishlistFromStore: async (steamId) => {
    const ctx = requirePlatformContext();
    set({ isSyncing: true });
    try {
      const client = getSteamClient();
      const now = Date.now();
      const items = await client.getWishlistData(steamId);
      const existingMap = new Map(get().wishlist.map((w) => [w.appId, w]));
      const newRecords: WishlistRecord[] = [];

      for (const item of items) {
        const existing = existingMap.get(item.appid);
        const addedDate = item.added
          ? new Date(item.added * 1000).toISOString()
          : existing?.addedDate;
        const record: WishlistRecord = {
          appId: item.appid,
          name: existing?.name || '',
          priority: item.priority,
          addedDate,
          isInLibrary: existing?.isInLibrary || false,
          updatedAt: now,
          source: 'steam-api',
        };
        newRecords.push(record);
        existingMap.set(item.appid, record);
      }

      const merged = Array.from(existingMap.values());
      set({ wishlist: merged, lastSyncAt: now });
      if (newRecords.length > 0) {
        await bulkPutWithPlatform('wishlist', newRecords, ctx.platform, ctx.userId);
      }
    } catch (err) {
      console.warn('[PriceStore] 同步愿望单失败，降级保留旧数据', err);
      // 静默降级：保留已有数据
    } finally {
      set({ isSyncing: false });
    }
  },

  upsertPrice: async (price) => {
    const ctx = requirePlatformContext();
    const prices = [...get().prices];
    const idx = prices.findIndex((p) => p.appId === price.appId);
    if (idx >= 0) prices[idx] = price; else prices.push(price);
    set({ prices });
    await bulkPutWithPlatform('prices', [price], ctx.platform, ctx.userId);
  },

  /**
   * 导入 CSV 多区域价格数据
   *
   * - 已有记录：合并 regionPrices，更新 historicalLow（如 CSV 更低）
   * - 新记录：创建 PriceRecord
   * - 保留已有数据（合并，非覆盖）
   */
  importCSVPrices: async (records) => {
    const ctx = requirePlatformContext();
    const now = Date.now();
    const existingMap = new Map(get().prices.map((p) => [p.appId, p]));
    let changedRecords: PriceRecord[] = [];
    const CHUNK_SIZE = 500;

    for (let i = 0; i < records.length; i++) {
      const csvRec = records[i];
      const existing = existingMap.get(csvRec.appId);

      // 构建 regionPrices（合并已有 + CSV 新数据）
      const regionPrices: Record<string, { code: string; price_cny: number | null; original: string }> = {
        ...(existing?.regionPrices || {}),
      };

      for (const [code, price] of Object.entries(csvRec.regions)) {
        const prev = regionPrices[code];
        // 如果该区域原来没有数据 或 CSV 有新价格，则更新
        if (!prev || price !== null) {
          regionPrices[code] = {
            code,
            price_cny: price,
            original: price !== null ? `¥${price.toFixed(1)}` : '锁区',
          };
        }
      }

      // 国区当前价格
      const cnPrice = csvRec.regions['CN'] ?? null;

      // 找到所有区域中的最低价
      let csvMinPrice: number | null = null;
      for (const price of Object.values(csvRec.regions)) {
        if (price !== null && (csvMinPrice === null || price < csvMinPrice)) {
          csvMinPrice = price;
        }
      }

      // 找到最低价所在区域
      let csvMinRegion = 'CN';
      if (csvMinPrice !== null) {
        for (const [code, price] of Object.entries(csvRec.regions)) {
          if (price === csvMinPrice) {
            csvMinRegion = code;
            break;
          }
        }
      }

      // 更新历史最低价（取已有 和 CSV 最低 之间的更小值）
      let historicalLow = existing?.historicalLow ?? null;
      let historicalLowRegion = existing?.historicalLowRegion || 'CN';

      if (csvMinPrice !== null) {
        if (historicalLow === null || csvMinPrice < historicalLow) {
          historicalLow = csvMinPrice;
          historicalLowRegion = csvMinRegion;
        }
      }

      // 记录史低日期
      const historicalLowDate =
        (existing?.historicalLow == null || (cnPrice != null && cnPrice < existing.historicalLow))
          ? new Date().toISOString().split('T')[0]
          : existing?.historicalLowDate;

      const record: PriceRecord = {
        appId: csvRec.appId,
        currentPrice: cnPrice,
        historicalLow,
        historicalLowRegion,
        historicalLowDate,
        currentDiscount: csvRec.discount,
        regionPrices,
        updatedAt: now,
        source: existing?.source || 'import',
      };

      existingMap.set(csvRec.appId, record);
      changedRecords.push(record);

      // 分片让出主线程，避免大数据量导入阻塞 UI
      if (i > 0 && i % CHUNK_SIZE === 0) {
        if (changedRecords.length > 0) {
          await bulkPutWithPlatform('prices', changedRecords, ctx.platform, ctx.userId);
          changedRecords = [];
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    const merged = Array.from(existingMap.values());
    set({ prices: merged, lastSyncAt: now });
    if (changedRecords.length > 0) {
      await bulkPutWithPlatform('prices', changedRecords, ctx.platform, ctx.userId);
    }
  },

  /**
   * 获取含有多区域价格数据的记录列表
   * 仅返回 regionPrices 中有 2 个以上区域的记录
   */
  getMultiRegionPrices: () => {
    return get().prices.filter(
      (p) => p.regionPrices && Object.keys(p.regionPrices).length >= 2,
    );
  },

  getPriceByAppId: (appId) => get().prices.find((p) => p.appId === appId),

  getWishlistByAppId: (appId) => get().wishlist.find((w) => w.appId === appId),

  clearAll: async () => {
    const ctx = requirePlatformContext();
    set({ playtime: [], wishlist: [], prices: [], lastSyncAt: null });
    await Promise.all([
      clearDexieByPlatform('playtime', ctx.platform, ctx.userId),
      clearDexieByPlatform('wishlist', ctx.platform, ctx.userId),
      clearDexieByPlatform('prices', ctx.platform, ctx.userId),
    ]);
  },

  persist: async () => {
    const ctx = requirePlatformContext();
    await Promise.all([
      bulkPutWithPlatform('playtime', get().playtime, ctx.platform, ctx.userId),
      bulkPutWithPlatform('wishlist', get().wishlist, ctx.platform, ctx.userId),
      bulkPutWithPlatform('prices', get().prices, ctx.platform, ctx.userId),
    ]);
  },
}));
