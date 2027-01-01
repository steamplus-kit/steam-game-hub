/**
 * 成就数据 Zustand Store
 *
 * 管理游戏成就的内存状态和持久化。
 * 数据来源：
 * - Steam API 同步（GetSchemaForGame + GetPlayerAchievements 合并）
 * - 后端 SQLite 缓存（静态 Schema 永久缓存，解锁状态按需更新）
 *
 * 缓存策略（优化版）：
 * - Schema 数据（定义）：永久缓存
 * - 玩家状态（解锁）：按需增量更新
 * - 成就页面打开时：仅更新当前游戏的解锁状态
 */

import { create } from 'zustand';
import type { AchievementRecord, AchievementEntry, AchievementCacheRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform, deleteFromDexieByPlatform } from './persist';
import { isTauri, getTauriInvoke } from '../lib/tauri';

// ═══ 类型定义 ═══

/** 成就同步进度回调 */
export interface AchievementSyncProgress {
  appId: number;
  gameName: string;
  current: number;
  total: number;
  stage: 'schema' | 'achievements' | 'merge' | 'done' | 'error';
  error?: string;
}

/** 成就统计摘要 */
export interface AchievementSummary {
  /** 有成就的游戏数 */
  gamesWithAchievements: number;
  /** 总成就数 */
  totalAchievements: number;
  /** 已解锁总数 */
  totalUnlocked: number;
  /** 全局完成率 */
  overallPercentage: number;
  /** 已全成就的游戏数 */
  fullyCompletedGames: number;
  /** 进行中的游戏数（部分解锁） */
  inProgressGames: number;
  /** 最近解锁的成就 */
  recentUnlocks: AchievementEntry[];
  /** 完成率最高的游戏 Top N */
  topGames: { appId: number; gameName: string; percentage: number; unlocked: number; total: number }[];
}

// ═══ Store 状态 ═══

export interface AchievementStoreState {
  /** 游戏成就记录列表 */
  records: AchievementRecord[];
  /** 是否已从 Dexie 水合 */
  hydrated: boolean;
  /** 同步进行中 */
  syncing: boolean;
  /** 同步进度 */
  syncProgress: AchievementSyncProgress | null;
  /** 同步错误 */
  syncError: string | null;
  /** 当前查看的游戏 AppId */
  currentViewingAppId: number | null;
  /** 后端缓存时间 Map */
  backendCacheTimes: Map<number, number>;

  // ═══ 数据操作 ═══
  /** 从 Dexie 水合 */
  hydrate: () => Promise<void>;
  /** 从后端数据库加载成就缓存 */
  loadFromBackend: (ownerSteamId: string, appId: number) => Promise<void>;
  /** 同步成就数据到后端数据库 */
  syncToBackend: (ownerSteamId: string, appId: number) => Promise<void>;
  /** 导入/更新单个游戏的成就记录 */
  upsertRecord: (record: AchievementRecord) => Promise<void>;
  /** 批量导入成就记录 */
  bulkImport: (records: AchievementRecord[]) => Promise<void>;
  /** 删除单个游戏的成就记录 */
  removeRecord: (appId: number) => Promise<void>;
  /** 清除所有成就数据 */
  clearAll: () => Promise<void>;
  /** 持久化到 Dexie */
  persist: () => Promise<void>;

  // ═══ 查询 ═══
  /** 根据 appId 获取成就记录 */
  getRecord: (appId: number) => AchievementRecord | undefined;
  /** 获取成就统计摘要 */
  getSummary: () => AchievementSummary;
  /** 获取已同步的游戏 appId 列表 */
  getSyncedAppIds: () => Set<number>;

  // ═══ 同步状态 ═══
  /** 设置同步状态 */
  setSyncing: (syncing: boolean) => void;
  /** 设置同步进度 */
  setSyncProgress: (progress: AchievementSyncProgress | null) => void;
  /** 设置同步错误 */
  setSyncError: (error: string | null) => void;
  /** 设置当前查看的游戏 */
  setCurrentViewingAppId: (appId: number | null) => void;
}

/** 将后端缓存记录转换为前端 AchievementRecord */
function cacheRecordsToAchievementRecord(
  appId: number,
  cacheRecords: AchievementCacheRecord[],
): AchievementRecord {
  const achievements: AchievementEntry[] = cacheRecords.map(cache => ({
    apiname: cache.name,
    displayName: cache.name, // 后端缓存可能缺少 displayName，用 name 替代
    description: cache.description || '',
    hidden: cache.hidden,
    icon: cache.icon || '',
    icongray: cache.icon_gray || '',
    achieved: cache.achieved,
    unlocktime: cache.unlock_time || 0,
  }));

  const total = achievements.length;
  const unlocked = achievements.filter(a => a.achieved).length;
  const percentage = total > 0 ? (unlocked / total) * 100 : 0;

  return {
    appId,
    gameName: '', // 后端缓存可能缺少游戏名，需要从其他来源获取
    achievements,
    total,
    unlocked,
    percentage,
    updatedAt: Date.now(),
    source: 'steam-api',
    language: 'schinese',
  };
}

/** 将前端 AchievementRecord 转换为后端缓存记录 */
function achievementRecordToCacheRecords(
  record: AchievementRecord,
  ownerSteamId: string,
): AchievementCacheRecord[] {
  return record.achievements.map(ach => ({
    id: 0,
    app_id: record.appId,
    owner_steam_id: ownerSteamId,
    name: ach.apiname,
    description: ach.description,
    icon: ach.icon,
    icon_gray: ach.icongray,
    hidden: ach.hidden,
    achieved: ach.achieved,
    unlock_time: ach.unlocktime,
    progress: 0,
    progress_name: undefined,
    is_schema_cached: true,
    last_updated: record.updatedAt,
  }));
}

export const useAchievementStore = create<AchievementStoreState>((set, get) => ({
  records: [],
  hydrated: false,
  syncing: false,
  syncProgress: null,
  syncError: null,
  currentViewingAppId: null,
  backendCacheTimes: new Map(),

  // ═══ 数据操作 ═══

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const records = await loadFromDexieByPlatform<AchievementRecord>('achievements', ctx.platform, ctx.userId);
      set({ records, hydrated: true });
    } catch (err) {
      console.warn('[AchievementStore] 从 Dexie 加载成就数据失败:', err);
      set({ hydrated: true });
    }
  },

  loadFromBackend: async (ownerSteamId: string, appId: number) => {
    if (!isTauri()) {
      // 非 Tauri 环境，从 IndexedDB 加载
      await get().hydrate();
      return;
    }

    set({ currentViewingAppId: appId });

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) {
        await get().hydrate();
        return;
      }

      // 从数据库获取缓存数据
      const cacheRecords = await invoke('db_get_achievements', {
        ownerSteamId,
        appId,
      }) as AchievementCacheRecord[];

      if (!cacheRecords || cacheRecords.length === 0) {
        // 无缓存，检查 IndexedDB
        const existing = get().getRecord(appId);
        if (!existing) {
          console.info(`[AchievementStore] 游戏 ${appId} 无缓存数据`);
        }
        return;
      }

      // 转换为前端格式
      const record = cacheRecordsToAchievementRecord(appId, cacheRecords);

      // 更新缓存时间
      const backendCacheTimes = new Map(get().backendCacheTimes);
      backendCacheTimes.set(appId, record.updatedAt);

      // 更新 records
      const records = [...get().records];
      const idx = records.findIndex(r => r.appId === appId);
      if (idx >= 0) {
        records[idx] = record;
      } else {
        records.push(record);
      }
      set({ records, backendCacheTimes });

      // 同时保存到 IndexedDB
      const ctx = requirePlatformContext();
      await bulkPutWithPlatform('achievements', [record], ctx.platform, ctx.userId);

      console.info(`[AchievementStore] 从后端加载游戏 ${appId} 的 ${cacheRecords.length} 个成就`);
    } catch (err) {
      console.warn('[AchievementStore] 从后端加载成就失败:', err);
      // 降级到 IndexedDB
      await get().hydrate();
    }
  },

  syncToBackend: async (ownerSteamId: string, appId: number) => {
    if (!isTauri()) return;

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return;

      const record = get().getRecord(appId);
      if (!record) return;

      const achievements = record.achievements ?? [];
      const cacheRecords = achievementRecordToCacheRecords({ ...record, achievements }, ownerSteamId);
      await invoke('db_sync_achievements', { ownerSteamId, appId, achievements: cacheRecords });

      // 更新缓存时间
      const backendCacheTimes = new Map(get().backendCacheTimes);
      backendCacheTimes.set(appId, Date.now());
      set({ backendCacheTimes });

      console.info(`[AchievementStore] 已同步游戏 ${appId} 的 ${achievements.length} 个成就到后端`);
    } catch (err) {
      console.error('[AchievementStore] 同步成就到后端失败:', err);
    }
  },

  upsertRecord: async (record) => {
    const records = [...get().records];
    const idx = records.findIndex((r) => r.appId === record.appId);
    if (idx >= 0) {
      records[idx] = record;
    } else {
      records.push(record);
    }
    set({ records });
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('achievements', [record], ctx.platform, ctx.userId);
  },

  bulkImport: async (newRecords) => {
    const records = [...get().records];
    const now = Date.now();
    for (const record of newRecords) {
      const updated = { ...record, updatedAt: now };
      const idx = records.findIndex((r) => r.appId === updated.appId);
      if (idx >= 0) {
        records[idx] = updated;
      } else {
        records.push(updated);
      }
    }
    set({ records });
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('achievements', newRecords.map((r) => ({ ...r, updatedAt: now })), ctx.platform, ctx.userId);
  },

  removeRecord: async (appId) => {
    const records = get().records.filter((r) => r.appId !== appId);
    set({ records });
    const ctx = requirePlatformContext();
    await deleteFromDexieByPlatform('achievements', appId, ctx.platform, ctx.userId);
  },

  clearAll: async () => {
    set({ records: [], backendCacheTimes: new Map() });
    const ctx = requirePlatformContext();
    await clearDexieByPlatform('achievements', ctx.platform, ctx.userId);
  },

  persist: async () => {
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('achievements', get().records, ctx.platform, ctx.userId);
  },

  // ═══ 查询 ═══

  getRecord: (appId) => {
    return get().records.find((r) => r.appId === appId);
  },

  getSummary: (): AchievementSummary => {
    const { records } = get();
    const withAchievements = records.filter((r) => r.total > 0);
    const totalAchievements = withAchievements.reduce((s, r) => s + r.total, 0);
    const totalUnlocked = withAchievements.reduce((s, r) => s + r.unlocked, 0);
    const overallPercentage = totalAchievements > 0 ? (totalUnlocked / totalAchievements) * 100 : 0;
    const fullyCompletedGames = withAchievements.filter((r) => r.percentage >= 100).length;
    const inProgressGames = withAchievements.filter((r) => r.unlocked > 0 && r.percentage < 100).length;

    // 最近解锁的成就（跨所有游戏，按 unlocktime 降序）
    // guard: achievements 可能为 undefined（旧数据或部分同步失败）
    const allAchieved: AchievementEntry[] = [];
    for (const record of records) {
      const achs = record.achievements ?? [];
      for (const ach of achs) {
        if (ach.achieved && ach.unlocktime > 0) {
          allAchieved.push(ach);
        }
      }
    }
    allAchieved.sort((a, b) => b.unlocktime - a.unlocktime);
    const recentUnlocks = allAchieved.slice(0, 10);

    // 完成率最高的游戏 Top 10
    const topGames = [...withAchievements]
      .sort((a, b) => b.percentage - a.percentage || b.unlocked - a.unlocked)
      .slice(0, 10)
      .map((r) => ({
        appId: r.appId,
        gameName: r.gameName,
        percentage: r.percentage,
        unlocked: r.unlocked,
        total: r.total,
      }));

    return {
      gamesWithAchievements: withAchievements.length,
      totalAchievements,
      totalUnlocked,
      overallPercentage,
      fullyCompletedGames,
      inProgressGames,
      recentUnlocks,
      topGames,
    };
  },

  getSyncedAppIds: () => {
    return new Set(get().records.map((r) => r.appId));
  },

  // ═══ 同步状态 ═══

  setSyncing: (syncing) => set({ syncing }),
  setSyncProgress: (progress) => set({ syncProgress: progress }),
  setSyncError: (error) => set({ syncError: error }),
  setCurrentViewingAppId: (appId) => set({ currentViewingAppId: appId }),
}));