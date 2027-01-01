/**
 * Badge Store — Steam 徽章状态管理
 *
 * 管理从 steam-badges-data 导入的 Steam 徽章数据。
 * 每条徽章记录包含：游戏名、徽章名、等级、XP、卡牌收集进度等。
 *
 * 缓存策略（优化版）：
 * - 后端 SQLite：完整徽章数据持久化
 * - 进度数据：按需增量更新（挂卡完成后更新）
 * - 首次加载：从后端数据库读取（<100ms）
 */

import { create } from 'zustand';
import type { UnifiedBadge } from '@steam/data-core';
import type { BadgeRecord, BadgeCacheRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform } from './persist';
import { isTauri, getTauriInvoke } from '../lib/tauri';

export interface BadgeStoreState {
  /** 徽章列表 */
  badges: BadgeRecord[];
  /** 是否已从 Dexie 加载 */
  hydrated: boolean;
  /** 后端缓存时间 */
  backendCacheTime: number | null;
  /** 是否正在从后端加载 */
  loadingFromBackend: boolean;

  /** 从 Dexie 加载全部徽章 */
  hydrate: () => Promise<void>;
  /** 从后端数据库加载徽章缓存 */
  loadFromBackend: (ownerSteamId: string) => Promise<void>;
  /** 同步徽章数据到后端数据库 */
  syncToBackend: (ownerSteamId: string) => Promise<void>;
  /** 更新单个徽章进度 */
  updateBadgeProgress: (ownerSteamId: string, appId: number, badgeId: number, progress: number) => Promise<void>;
  /** 导入徽章数据（去重合并） */
  importBadges: (unifiedBadges: UnifiedBadge[], source: BadgeRecord['source']) => Promise<void>;
  /** 清空徽章 */
  clearAll: () => Promise<void>;
  /** 持久化到 Dexie */
  persist: () => Promise<void>;
}

/** 生成唯一标识（gameName + badgeName + level） */
function makeUid(b: { gameName: string; badgeName: string; level: number }): string {
  return `${b.gameName}|${b.badgeName}|${b.level}`;
}

/** 将后端缓存记录转换为前端 BadgeRecord */
function cacheRecordToBadgeRecord(cache: BadgeCacheRecord): BadgeRecord {
  return {
    id: cache.id,
    uid: `${cache.app_id}|${cache.badge_id}|${cache.level}`,
    gameName: '', // 后端缓存可能缺少游戏名
    badgeName: '', // 后端缓存可能缺少徽章名
    level: cache.level,
    xp: 0, // 后端缓存可能缺少 XP
    progress: cache.progress * 100, // 后端是 0-1，前端是 0-100
    collected: 0,
    total: 0,
    drops: 0,
    playtime: '',
    unlockTime: '',
    url: '',
    isCompleted: cache.is_completed,
    appId: cache.app_id,
    updatedAt: cache.last_updated,
    source: 'import',
  };
}

/** 将前端 BadgeRecord 转换为后端缓存记录 */
function badgeRecordToCacheRecord(badge: BadgeRecord, ownerSteamId: string): BadgeCacheRecord {
  return {
    id: badge.id || 0,
    app_id: badge.appId || 0,
    badge_id: 0, // 需要从 uid 或其他来源解析
    owner_steam_id: ownerSteamId,
    level: badge.level,
    progress: badge.progress / 100, // 前端是 0-100，后端是 0-1
    completion_time: undefined,
    badge_type: undefined,
    is_completed: badge.isCompleted,
    last_updated: badge.updatedAt,
  };
}

export const useBadgeStore = create<BadgeStoreState>((set, get) => ({
  badges: [],
  hydrated: false,
  backendCacheTime: null,
  loadingFromBackend: false,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const badges = await loadFromDexieByPlatform<BadgeRecord>('badges', ctx.platform, ctx.userId);
      set({ badges, hydrated: true });
    } catch (err) {
      console.warn('[BadgeStore] 从 Dexie 加载徽章数据失败:', err);
      set({ hydrated: true });
    }
  },

  loadFromBackend: async (ownerSteamId: string) => {
    if (!isTauri()) {
      // 非 Tauri 环境，从 IndexedDB 加载
      await get().hydrate();
      return;
    }

    set({ loadingFromBackend: true });

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) {
        await get().hydrate();
        return;
      }

      // 从数据库获取缓存数据
      const cacheRecords = await invoke('db_get_badges', { ownerSteamId }) as BadgeCacheRecord[];

      if (!cacheRecords || cacheRecords.length === 0) {
        // 无缓存，从 IndexedDB 加载
        await get().hydrate();
        return;
      }

      // 转换为前端格式
      const badges = cacheRecords.map(cacheRecordToBadgeRecord);
      set({ badges, hydrated: true });

      // 同时保存到 IndexedDB 作为备份
      const ctx = requirePlatformContext();
      await clearDexieByPlatform('badges', ctx.platform, ctx.userId);
      if (badges.length > 0) {
        await bulkPutWithPlatform('badges', badges, ctx.platform, ctx.userId);
      }

      console.info(`[BadgeStore] 从后端加载 ${badges.length} 个徽章`);
    } catch (err) {
      console.warn('[BadgeStore] 从后端加载徽章失败:', err);
      // 降级到 IndexedDB
      await get().hydrate();
    } finally {
      set({ loadingFromBackend: false });
    }
  },

  syncToBackend: async (ownerSteamId: string) => {
    if (!isTauri()) return;

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return;

      const { badges } = get();
      if (badges.length === 0) return;

      const cacheRecords = badges.map(b => badgeRecordToCacheRecord(b, ownerSteamId));
      await invoke('db_sync_badges', { ownerSteamId, badges: cacheRecords });

      const now = Date.now();
      set({ backendCacheTime: now / 1000 });

      console.info(`[BadgeStore] 已同步 ${badges.length} 个徽章到后端`);
    } catch (err) {
      console.error('[BadgeStore] 同步徽章到后端失败:', err);
    }
  },

  updateBadgeProgress: async (ownerSteamId: string, appId: number, badgeId: number, progress: number) => {
    if (!isTauri()) return;

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return;

      // 更新后端数据库
      await invoke('db_update_badge_progress', { ownerSteamId, appId, badgeId, progress });

      // 更新前端状态
      const badges = [...get().badges];
      const idx = badges.findIndex(b => b.appId === appId);
      if (idx >= 0) {
        badges[idx] = {
          ...badges[idx],
          progress: progress * 100, // 后端是 0-1，前端是 0-100
          isCompleted: progress >= 1.0,
          updatedAt: Date.now(),
        };
      }
      set({ badges });

      console.info(`[BadgeStore] 已更新徽章进度 appId=${appId} progress=${progress}`);
    } catch (err) {
      console.error('[BadgeStore] 更新徽章进度失败:', err);
    }
  },

  importBadges: async (unifiedBadges, source) => {
    const ctx = requirePlatformContext();
    const now = Date.now();
    const existingUids = new Set(get().badges.map((b) => b.uid));
    const newRecords: BadgeRecord[] = [];

    for (const ub of unifiedBadges) {
      const uid = makeUid(ub);
      if (!existingUids.has(uid)) {
        newRecords.push({
          ...ub,
          uid,
          updatedAt: now,
          source,
        });
      }
    }

    const merged = [...get().badges, ...newRecords];
    set({ badges: merged });
    if (newRecords.length > 0) {
      await bulkPutWithPlatform('badges', newRecords, ctx.platform, ctx.userId);
    }
  },

  clearAll: async () => {
    const ctx = requirePlatformContext();
    set({ badges: [], backendCacheTime: null });
    await clearDexieByPlatform('badges', ctx.platform, ctx.userId);
  },

  persist: async () => {
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('badges', get().badges, ctx.platform, ctx.userId);
  },
}));