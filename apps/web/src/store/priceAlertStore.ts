import { create } from 'zustand';
import type { PriceAlertRecord, PriceRecord } from '../db/types';
import {
  loadFromDexie,
  bulkPutToDexie,
  clearDexieTable,
  deleteFromDexie,
  loadFromDexieByPlatform,
  bulkPutWithPlatform,
} from './persist';

export interface PriceAlertStoreState {
  priceAlerts: PriceAlertRecord[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  addAlert: (alert: Omit<PriceAlertRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  removeAlert: (id: number) => Promise<void>;
  toggleAlert: (id: number) => Promise<void>;
  checkAlerts: (prices: PriceRecord[]) => PriceAlertRecord[];
  markTriggered: (id: number) => Promise<void>;
  clearAll: () => Promise<void>;
  persist: () => Promise<void>;
}

export const usePriceAlertStore = create<PriceAlertStoreState>((set, get) => ({
  priceAlerts: [],
  hydrated: false,

  hydrate: async () => {
    try {
      const alerts = await loadFromDexie<PriceAlertRecord>('price_alerts');
      set({ priceAlerts: alerts, hydrated: true });
    } catch (err) {
      console.warn('[PriceAlertStore] 从 Dexie 加载价格提醒失败:', err);
      set({ hydrated: true });
    }
  },

  addAlert: async (alert) => {
    const now = Date.now();
    const newAlert: PriceAlertRecord = {
      ...alert,
      id: undefined,
      createdAt: now,
      updatedAt: now,
    };
    const updated = [...get().priceAlerts, newAlert];
    set({ priceAlerts: updated });
    await bulkPutToDexie('price_alerts', updated);
  },

  removeAlert: async (id) => {
    const updated = get().priceAlerts.filter((a) => a.id !== id);
    set({ priceAlerts: updated });
    await deleteFromDexie('price_alerts', id);
  },

  toggleAlert: async (id) => {
    const updated = get().priceAlerts.map((a) =>
      a.id === id ? { ...a, enabled: !a.enabled, updatedAt: Date.now() } : a,
    );
    set({ priceAlerts: updated });
    await bulkPutToDexie('price_alerts', updated);
  },

  checkAlerts: (prices) => {
    const { priceAlerts } = get();
    const priceMap = new Map(prices.map((p) => [p.appId, p]));
    const triggered: PriceAlertRecord[] = [];

    for (const alert of priceAlerts) {
      if (!alert.enabled || alert.triggered) continue;
      const price = priceMap.get(alert.appId);
      if (!price) continue;

      let shouldTrigger = false;
      if (alert.alertType === 'below_target') {
        shouldTrigger = price.currentPrice !== null && price.currentPrice <= alert.targetPrice;
      } else if (alert.alertType === 'historical_low') {
        shouldTrigger =
          price.currentPrice !== null &&
          price.historicalLow !== null &&
          price.currentPrice <= price.historicalLow;
      } else if (alert.alertType === 'any_discount') {
        shouldTrigger = price.currentDiscount > 0;
      }

      if (shouldTrigger) {
        triggered.push(alert);
      }
    }

    return triggered;
  },

  markTriggered: async (id) => {
    const updated = get().priceAlerts.map((a) =>
      a.id === id ? { ...a, triggered: true, triggeredAt: Date.now(), updatedAt: Date.now() } : a,
    );
    set({ priceAlerts: updated });
    const alert = updated.find((a) => a.id === id);
    if (alert) {
      await bulkPutToDexie('price_alerts', [alert]);
    }
  },

  clearAll: async () => {
    set({ priceAlerts: [] });
    await clearDexieTable('price_alerts');
  },

  persist: async () => {
    await bulkPutToDexie('price_alerts', get().priceAlerts);
  },
}));

// Re-export platform-aware helpers for consistency with other stores
export { loadFromDexieByPlatform, bulkPutWithPlatform };
