import { create } from 'zustand';
import type { DLCRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform } from './persist';
import { dlcService, type DLCService } from '../services/dlc-service';
import { getSteamClient } from '../services';

export interface DLCStoreState {
  dlcs: DLCRecord[];
  hydrated: boolean;
  isSyncing: boolean;
  lastSyncAt: number | null;
  syncSource: 'steam' | 'augmented-steam' | null;
  hydrate: () => Promise<void>;
  syncDLCsForGames: (
    baseGameAppIds: number[],
    options?: { onProgress?: (done: number, total: number) => void },
  ) => Promise<void>;
  /**
   * 使用 AugmentedSteam 快速获取 DLC 列表（无价格）
   * 获取完成后可再调用 syncDLCsForGames 补充价格数据
   */
  fetchDLCsFromAugSteam: (
    baseGameAppIds: number[],
    options?: { onProgress?: (done: number, total: number) => void },
  ) => Promise<void>;
  getDLCsByBaseGame: (baseGameAppId: number) => DLCRecord[];
  getDLCStats: (baseGameAppId: number) => {
    total: number;
    owned: number;
    installed: number;
    totalValue: number;
    ownedValue: number;
    completionPercent: number;
    byType: Record<string, number>;
    discountedCount: number;
  };
  toggleFavorite: (appId: number) => Promise<void>;
  toggleOwned: (appId: number) => Promise<void>;
  clearAll: () => Promise<void>;
}

export const useDLCStore = create<DLCStoreState>((set, get) => ({
  dlcs: [],
  hydrated: false,
  isSyncing: false,
  lastSyncAt: null,
  syncSource: null,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const dlcs = await loadFromDexieByPlatform<DLCRecord>('dlcs', ctx.platform, ctx.userId);
      set({ dlcs, hydrated: true });
    } catch (err) {
      console.warn('[DLCStore] 从 Dexie 加载 DLC 数据失败:', err);
      set({ hydrated: true });
    }
  },

  syncDLCsForGames: async (baseGameAppIds, options) => {
    if (baseGameAppIds.length === 0) return;
    const ctx = requirePlatformContext();
    set({ isSyncing: true });
    try {
      const client = getSteamClient();
      const records = await dlcService.syncDLCsForGames(client, baseGameAppIds, options);
      if (records.length === 0) return;

      const merged = [...get().dlcs];
      for (const record of records) {
        const idx = merged.findIndex((d) => d.appId === record.appId);
        if (idx >= 0) {
          // 保留本地拥有/安装/收藏状态，覆盖价格和元数据
          merged[idx] = { ...record, isOwned: merged[idx].isOwned, isInstalled: merged[idx].isInstalled, isFavorite: merged[idx].isFavorite };
        } else {
          merged.push(record);
        }
      }
      set({ dlcs: merged, lastSyncAt: Date.now(), syncSource: 'steam' });
      await bulkPutWithPlatform('dlcs', records, ctx.platform, ctx.userId);
    } catch (err) {
      console.warn('[DLCStore] 同步 DLC 失败，降级保留旧数据', err);
    } finally {
      set({ isSyncing: false });
    }
  },

  fetchDLCsFromAugSteam: async (baseGameAppIds, options) => {
    if (baseGameAppIds.length === 0) return;
    const ctx = requirePlatformContext();
    set({ isSyncing: true });
    try {
      const records = await dlcService.fetchDLCsFromAugSteam(baseGameAppIds, options);
      if (records.length === 0) return;

      const existingMap = new Map(get().dlcs.map((d) => [d.appId, d]));
      const merged = [...get().dlcs];
      for (const record of records) {
        const existing = existingMap.get(record.appId);
        if (existing) {
          // 保留本地状态和已有价格数据
          merged[merged.findIndex((d) => d.appId === record.appId)] = {
            ...record,
            isOwned: existing.isOwned,
            isInstalled: existing.isInstalled,
            isFavorite: existing.isFavorite,
            currentPrice: existing.currentPrice ?? record.currentPrice,
            originalPrice: existing.originalPrice ?? record.originalPrice,
            discountPercent: existing.discountPercent || record.discountPercent,
          };
        } else {
          merged.push(record);
        }
        existingMap.set(record.appId, record);
      }
      set({ dlcs: merged, lastSyncAt: Date.now(), syncSource: 'augmented-steam' });
      await bulkPutWithPlatform('dlcs', records, ctx.platform, ctx.userId);
    } catch (err) {
      console.warn('[DLCStore] AugmentedSteam 获取 DLC 失败，降级保留旧数据', err);
    } finally {
      set({ isSyncing: false });
    }
  },

  getDLCsByBaseGame: (baseGameAppId) => {
    return get().dlcs.filter((d) => d.baseGameAppId === baseGameAppId);
  },

  getDLCStats: (baseGameAppId) => {
    const items = get().dlcs.filter((d) => d.baseGameAppId === baseGameAppId);
    const total = items.length;
    const owned = items.filter((d) => d.isOwned).length;
    const installed = items.filter((d) => d.isInstalled).length;
    const totalValue = items.reduce((sum, d) => sum + (d.currentPrice ?? 0), 0);
    const ownedValue = items.filter((d) => d.isOwned).reduce((sum, d) => sum + (d.currentPrice ?? 0), 0);
    const completionPercent = total > 0 ? Math.round((owned / total) * 10000) / 100 : 0;
    
    // 按类型统计
    const byType: Record<string, number> = {};
    for (const d of items) {
      byType[d.type] = (byType[d.type] || 0) + 1;
    }
    
    const discountedCount = items.filter((d) => d.discountPercent > 0).length;
    
    return { total, owned, installed, totalValue, ownedValue, completionPercent, byType, discountedCount };
  },

  toggleFavorite: async (appId) => {
    const ctx = requirePlatformContext();
    const dlcs = get().dlcs.map((d) =>
      d.appId === appId ? { ...d, isFavorite: !d.isFavorite, updatedAt: Date.now() } : d,
    );
    set({ dlcs });
    const updated = dlcs.find((d) => d.appId === appId);
    if (updated) await bulkPutWithPlatform('dlcs', [updated], ctx.platform, ctx.userId);
  },

  toggleOwned: async (appId) => {
    const ctx = requirePlatformContext();
    const dlcs = get().dlcs.map((d) =>
      d.appId === appId ? { ...d, isOwned: !d.isOwned, updatedAt: Date.now() } : d,
    );
    set({ dlcs });
    const updated = dlcs.find((d) => d.appId === appId);
    if (updated) await bulkPutWithPlatform('dlcs', [updated], ctx.platform, ctx.userId);
  },

  clearAll: async () => {
    const ctx = requirePlatformContext();
    set({ dlcs: [], lastSyncAt: null, syncSource: null });
    await clearDexieByPlatform('dlcs', ctx.platform, ctx.userId);
  },
}));

export type { DLCService };
