import { create } from 'zustand';
import type { ReviewRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform } from './persist';
import { getSteamClient } from '../services';

export interface ReviewStoreState {
  reviews: ReviewRecord[];
  hydrated: boolean;
  isSyncing: boolean;
  lastSyncAt: number | null;
  hydrate: () => Promise<void>;
  syncReviews: (appIds: number[], onProgress?: (current: number, total: number, appId: number) => void, signal?: AbortSignal) => Promise<void>;
  getReviewByAppId: (appId: number) => ReviewRecord | undefined;
  upsertReview: (review: ReviewRecord) => Promise<void>;
  clearAll: () => Promise<void>;
}

export const useReviewStore = create<ReviewStoreState>((set, get) => ({
  reviews: [],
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
      const reviews = await loadFromDexieByPlatform<ReviewRecord>('reviews', ctx.platform, ctx.userId);
      set({ reviews, hydrated: true });
    } catch (err) {
      console.warn('[ReviewStore] 从 Dexie 加载评测数据失败:', err);
      set({ hydrated: true });
    }
  },

  syncReviews: async (appIds, onProgress, signal) => {
    if (appIds.length === 0) return;
    const ctx = requirePlatformContext();
    set({ isSyncing: true });
    try {
      const client = getSteamClient();
      const now = Date.now();
      const existingMap = new Map(get().reviews.map((r) => [r.appId, r]));
      const CONCURRENCY = 5;

      /** 将单个 appId 转为 ReviewRecord，data 为空则返回 null */
      const fetchRecord = async (appId: number): Promise<ReviewRecord | null> => {
        const data = await client.getAppReviewSummary(appId);
        if (!data) return null;
        return {
          appId: data.appId,
          totalPositive: data.totalPositive,
          totalNegative: data.totalNegative,
          totalReviews: data.totalReviews,
          positiveRate: data.positiveRate,
          reviewScore: data.reviewScore,
          reviewScoreDesc: data.reviewScoreDesc,
          reviewScoreDescCn: data.reviewScoreDescCn,
          updatedAt: now,
          source: 'internal-api',
        };
      };

      /** 对一组 appId 做并发批处理，返回成功记录与失败 id 列表 */
      const processBatch = async (ids: number[], offset: number) => {
        const results: ReviewRecord[] = [];
        const failed: number[] = [];
        const settled = await Promise.allSettled(ids.map((id) => fetchRecord(id)));
        for (let j = 0; j < settled.length; j++) {
          const s = settled[j];
          if (s.status === 'fulfilled' && s.value) {
            results.push(s.value);
            existingMap.set(ids[j], s.value);
          } else {
            failed.push(ids[j]);
          }
          onProgress?.(offset + j + 1, appIds.length, ids[j]);
        }
        return { results, failed };
      };

      // ---- 第一轮：并发分批请求（按批即时缓存） ----
      const failedIds: number[] = [];

      for (let i = 0; i < appIds.length; i += CONCURRENCY) {
        // 每批次前检查取消信号
        if (signal?.aborted) break;

        const batch = appIds.slice(i, i + CONCURRENCY);
        const { failed } = await processBatch(batch, i);
        failedIds.push(...failed);

        // ★ 每批即时持久化到 Dexie，确保取消不丢失
        const snapshot = Array.from(existingMap.values());
        set({ reviews: snapshot, lastSyncAt: now });
        await bulkPutWithPlatform('reviews', snapshot, ctx.platform, ctx.userId);
      }

      // ---- 第二轮：对失败的 appId 重试一次 ----
      if (failedIds.length > 0 && !signal?.aborted) {
        await new Promise((r) => setTimeout(r, 1000));
        for (let i = 0; i < failedIds.length; i += CONCURRENCY) {
          if (signal?.aborted) break;

          const batch = failedIds.slice(i, i + CONCURRENCY);
          const retrySettled = await Promise.allSettled(batch.map((id) => fetchRecord(id)));
          for (let j = 0; j < retrySettled.length; j++) {
            const s = retrySettled[j];
            if (s.status === 'fulfilled' && s.value) {
              existingMap.set(batch[j], s.value);
            } else {
              console.warn(`[ReviewStore] 重试 app ${batch[j]} 评测仍失败，降级保留旧数据`);
            }
          }
        }
        // 重试后持久化
        const finalSnapshot = Array.from(existingMap.values());
        set({ reviews: finalSnapshot, lastSyncAt: now });
        await bulkPutWithPlatform('reviews', finalSnapshot, ctx.platform, ctx.userId);
      }
    } finally {
      set({ isSyncing: false });
    }
  },

  getReviewByAppId: (appId) => {
    return get().reviews.find((r) => r.appId === appId);
  },

  upsertReview: async (review) => {
    const ctx = requirePlatformContext();
    const reviews = [...get().reviews];
    const idx = reviews.findIndex((r) => r.appId === review.appId);
    if (idx >= 0) reviews[idx] = review;
    else reviews.push(review);
    set({ reviews });
    await bulkPutWithPlatform('reviews', [review], ctx.platform, ctx.userId);
  },

  clearAll: async () => {
    const ctx = requirePlatformContext();
    set({ reviews: [], lastSyncAt: null });
    await clearDexieByPlatform('reviews', ctx.platform, ctx.userId);
  },
}));
