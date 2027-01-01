import { create } from 'zustand';
import type { UnifiedTransaction, UnifiedLicense } from '@steam/data-core';
import type { TransactionRecord, LicenseRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform } from './persist';
import {
  makeTransactionUid,
  makeLicenseUid,
  dedupeTransactions,
  dedupeLicenses,
} from '../services/report-dedupe';

export interface TransactionStoreState {
  transactions: TransactionRecord[];
  licenses: LicenseRecord[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  importTransactions: (txs: UnifiedTransaction[], source: TransactionRecord['source']) => Promise<{
    added: number;
    skipped: number;
  }>;
  importLicenses: (licenses: UnifiedLicense[], source: LicenseRecord['source']) => Promise<{
    added: number;
    skipped: number;
  }>;
  /** 清理存量数据中的重复记录（不删除原始数据） */
  dedupeAll: () => Promise<{ transactions: number; licenses: number }>;
  clearAll: () => Promise<void>;
  persist: () => Promise<void>;
}

export const useTransactionStore = create<TransactionStoreState>((set, get) => ({
  transactions: [],
  licenses: [],
  hydrated: false,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const [transactions, licenses] = await Promise.all([
        loadFromDexieByPlatform<TransactionRecord>('transactions', ctx.platform, ctx.userId),
        loadFromDexieByPlatform<LicenseRecord>('licenses', ctx.platform, ctx.userId),
      ]);
      set({ transactions, licenses, hydrated: true });
    } catch (err) {
      console.warn('[TransactionStore] 从 Dexie 加载数据失败:', err);
      set({ hydrated: true });
    }
  },

  importTransactions: async (unifiedTxs, source) => {
    const now = Date.now();
    // 用归一化 uid 去重（跨模板/跨来源）
    const existingUids = new Set(get().transactions.map((t) => t.uid));
    const newRecords: TransactionRecord[] = [];
    let skipped = 0;

    for (const tx of unifiedTxs) {
      const uid = makeTransactionUid(tx);
      if (existingUids.has(uid)) {
        skipped++;
        continue;
      }
      newRecords.push({ ...tx, uid, updatedAt: now, source });
      existingUids.add(uid);
    }

    if (newRecords.length === 0) {
      return { added: 0, skipped };
    }

    const merged = [...get().transactions, ...newRecords];
    set({ transactions: merged });
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('transactions', newRecords, ctx.platform, ctx.userId);
    return { added: newRecords.length, skipped };
  },

  importLicenses: async (unifiedLicenses, source) => {
    const now = Date.now();
    // 用归一化 uid 去重（同一游戏同一天同分类只入一次）
    const existingUids = new Set(get().licenses.map((l) => l.uid));
    const newRecords: LicenseRecord[] = [];
    let skipped = 0;

    for (const lic of unifiedLicenses) {
      const uid = makeLicenseUid(lic);
      if (existingUids.has(uid)) {
        skipped++;
        continue;
      }
      newRecords.push({ ...lic, uid, updatedAt: now, source });
      existingUids.add(uid);
    }

    if (newRecords.length === 0) {
      return { added: 0, skipped };
    }

    const merged = [...get().licenses, ...newRecords];
    set({ licenses: merged });
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('licenses', newRecords, ctx.platform, ctx.userId);
    return { added: newRecords.length, skipped };
  },

  /**
   * 清理存量数据库中的历史重复记录
   * 用于首次部署修复 + 定期清理
   */
  dedupeAll: async () => {
    const { transactions, licenses } = get();
    const ctx = requirePlatformContext();

    const txResult = dedupeTransactions(transactions);
    const licResult = dedupeLicenses(licenses);

    if (txResult.removed > 0) {
      await clearDexieByPlatform('transactions', ctx.platform, ctx.userId);
      await bulkPutWithPlatform('transactions', txResult.unique, ctx.platform, ctx.userId);
    }
    if (licResult.removed > 0) {
      await clearDexieByPlatform('licenses', ctx.platform, ctx.userId);
      await bulkPutWithPlatform('licenses', licResult.unique, ctx.platform, ctx.userId);
    }

    set({ transactions: txResult.unique as TransactionRecord[], licenses: licResult.unique as LicenseRecord[] });

    return {
      transactions: txResult.removed,
      licenses: licResult.removed,
    };
  },

  clearAll: async () => {
    set({ transactions: [], licenses: [] });
    const ctx = requirePlatformContext();
    await Promise.all([
      clearDexieByPlatform('transactions', ctx.platform, ctx.userId),
      clearDexieByPlatform('licenses', ctx.platform, ctx.userId),
    ]);
  },

  persist: async () => {
    const ctx = requirePlatformContext();
    await Promise.all([
      bulkPutWithPlatform('transactions', get().transactions, ctx.platform, ctx.userId),
      bulkPutWithPlatform('licenses', get().licenses, ctx.platform, ctx.userId),
    ]);
  },
}));
