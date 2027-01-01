/**
 * 绝版游戏状态管理
 *
 * 架构优化（v2）：
 * 1. 数据持久化从 localStorage 迁移到 Dexie (IndexedDB)，解决 ~10K 条记录的 localStorage 配额问题
 * 2. hydrate 时仅从 Dexie 读取（毫秒级，无网络请求），页面加载不卡顿
 * 3. 后台异步同步：数据过期时在后台静默拉取最新数据，不阻塞 UI
 * 4. 首次使用加载 bundled default 数据作为兜底
 * 5. 筛选/排序在内存中完成（数据已从 Dexie 加载到 Store），UI 使用虚拟列表渲染
 */

import { create } from 'zustand';
import type {
  DelistedGameData,
  DelistType,
  UserDelistedCollection,
} from '@steam/data-core';
import {
  buildDelistedIndex,
  calculateUserDelistedCollection,
  sortByScarcity,
} from '@steam/data-core';
import { useGameStore } from './gameStore';
import {
  loadDelistedFromDexie,
  loadDelistedByAppIds,
  getDelistedMeta,
  isDelistedStale,
  clearDelistedDexie,
  syncDelistedFromNetwork,
  loadDefaultToDexie,
  calculateDelistedStatsFromDexie,
  type DelistedStats,
} from '../services/delisted-service';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** 筛选条件 */
export interface DelistedFilters {
  /** 搜索关键词 */
  search: string;
  /** 下架类型筛选 */
  delistType: DelistType | 'all';
  /** 是否只显示已拥有 */
  ownedOnly: boolean;
  /** 排序字段 */
  sortBy: 'scarcity' | 'ownerPercentage' | 'delistedAt' | 'name';
  /** 排序方向 */
  sortDir: 'asc' | 'desc';
}

/** Store 状态 */
export interface DelistedStoreState {
  // ── 数据 ──
  /** 绝版游戏列表（从 Dexie 加载到内存，供筛选/排序使用） */
  delistedGames: DelistedGameData[];
  /** AppID → DelistedGameData 索引 */
  delistedIndex: Map<number, DelistedGameData>;
  /** 用户拥有的绝版游戏集合 */
  userCollection: UserDelistedCollection | null;
  /** 统计数据（从 Dexie 直接计算） */
  stats: DelistedStats | null;

  // ── 状态 ──
  /** 是否已加载 */
  hydrated: boolean;
  /** 是否正在从 Dexie 加载 */
  loading: boolean;
  /** 是否正在后台同步（网络） */
  refreshing: boolean;
  /** 是否正在后台同步（不阻塞 UI 的静默刷新） */
  backgroundSyncing: boolean;
  /** 错误信息 */
  error: string | null;
  /** 上次同步时间戳（ms） */
  lastSyncedAt: number | null;
  /** 数据是否过期 */
  isStale: boolean;
  /** 筛选条件 */
  filters: DelistedFilters;

  // ── 操作 ──
  /** 初始化：从 Dexie 加载数据（无网络请求），并在后台异步检查是否需要同步 */
  hydrate: () => Promise<void>;
  /** 手动刷新：从网络同步最新数据到 Dexie */
  refresh: (force?: boolean) => Promise<void>;
  /** 后台静默同步（不阻塞 UI，不显示 loading） */
  backgroundSync: () => Promise<void>;
  /** 匹配用户游戏库 */
  matchUserGames: () => Promise<void>;
  /** 更新游戏记录的绝版字段 */
  updateGameRecords: () => Promise<void>;
  /** 设置筛选条件 */
  setFilters: (filters: Partial<DelistedFilters>) => void;
  /** 清除数据（Dexie + 内存） */
  clearCache: () => Promise<void>;
  /** 重新计算统计数据（从 Dexie） */
  refreshStats: () => Promise<void>;

  // ── 计算属性 ──
  /** 获取筛选后的绝版游戏列表 */
  getFilteredGames: () => DelistedGameData[];
}

// ═══════════════════════════════════════════════════════
// 默认筛选条件
// ═══════════════════════════════════════════════════════

const defaultFilters: DelistedFilters = {
  search: '',
  delistType: 'all',
  ownedOnly: false,
  sortBy: 'scarcity',
  sortDir: 'desc',
};

// ═══════════════════════════════════════════════════════
// Store 实现
// ═══════════════════════════════════════════════════════

export const useDelistedStore = create<DelistedStoreState>((set, get) => ({
  // ── 初始状态 ──
  delistedGames: [],
  delistedIndex: new Map(),
  userCollection: null,
  stats: null,
  hydrated: false,
  loading: false,
  refreshing: false,
  backgroundSyncing: false,
  error: null,
  lastSyncedAt: null,
  isStale: true,
  filters: { ...defaultFilters },

  // ── 初始化：从 Dexie 加载 ──
  hydrate: async () => {
    if (get().hydrated) return;

    set({ loading: true, error: null });

    try {
      // 1. 从 Dexie 加载数据（毫秒级，无网络请求）
      let data = await loadDelistedFromDexie();
      const meta = await getDelistedMeta();
      const stale = await isDelistedStale();

      // 2. Dexie 为空时，加载 bundled default 数据
      if (data.length === 0) {
        const defaultResult = await loadDefaultToDexie();
        if (defaultResult.success && defaultResult.count > 0) {
          data = await loadDelistedFromDexie();
        }
      }

      const index = buildDelistedIndex(data);

      set({
        delistedGames: data,
        delistedIndex: index,
        hydrated: true,
        loading: false,
        lastSyncedAt: meta?.lastSyncedAt ?? null,
        isStale: stale || data.length === 0,
      });

      // 3. 异步计算统计 + 匹配用户游戏（不阻塞 hydrate）
      get().refreshStats();
      await get().matchUserGames();

      // 4. 后台静默同步（数据过期时）
      if (stale || data.length === 0) {
        get().backgroundSync().catch((err) => {
          console.warn('[DelistedStore] Background sync failed:', err);
        });
      }
    } catch (error) {
      set({
        loading: false,
        hydrated: true,
        error: error instanceof Error ? error.message : '加载失败',
      });
    }
  },

  // ── 手动刷新（显示 loading） ──
  refresh: async (_force = false) => {
    set({ refreshing: true, error: null });

    try {
      const result = await syncDelistedFromNetwork();

      if (!result.success) {
        set({
          refreshing: false,
          error: result.error || '刷新失败',
        });
        return;
      }

      // 从 Dexie 重新加载
      const data = await loadDelistedFromDexie();
      const index = buildDelistedIndex(data);

      set({
        delistedGames: data,
        delistedIndex: index,
        hydrated: true,
        refreshing: false,
        lastSyncedAt: Date.now(),
        isStale: false,
      });

      // 重新匹配 + 统计
      await get().matchUserGames();
      await get().refreshStats();
      await get().updateGameRecords();
    } catch (error) {
      set({
        refreshing: false,
        error: error instanceof Error ? error.message : '刷新失败',
      });
    }
  },

  // ── 后台静默同步 ──
  backgroundSync: async () => {
    if (get().backgroundSyncing) return;

    set({ backgroundSyncing: true });

    try {
      const result = await syncDelistedFromNetwork();

      if (result.success) {
        // 从 Dexie 重新加载
        const data = await loadDelistedFromDexie();
        const index = buildDelistedIndex(data);

        set({
          delistedGames: data,
          delistedIndex: index,
          lastSyncedAt: Date.now(),
          isStale: false,
        });

        await get().matchUserGames();
        await get().refreshStats();
        await get().updateGameRecords();
      }
    } catch (error) {
      console.warn('[DelistedStore] Background sync error:', error);
    } finally {
      set({ backgroundSyncing: false });
    }
  },

  // ── 匹配用户游戏库 ──
  matchUserGames: async () => {
    const { delistedIndex } = get();
    if (delistedIndex.size === 0) return;

    try {
      const gameStore = useGameStore.getState();
      const userGames = gameStore.games;
      const ownedAppIds = userGames.map((g) => g.appId);

      const collection = calculateUserDelistedCollection(
        ownedAppIds,
        delistedIndex,
        10, // TOP 10 最稀缺
      );

      set({ userCollection: collection });
    } catch (error) {
      console.error('[DelistedStore] Match user games failed:', error);
    }
  },

  // ── 更新游戏记录的绝版字段 ──
  updateGameRecords: async () => {
    const { delistedIndex } = get();
    if (delistedIndex.size === 0) return;

    try {
      const gameStore = useGameStore.getState();
      const games = gameStore.games;

      // 批量查询：只查询用户库中的游戏是否在绝版列表中
      const ownedAppIds = games.map((g) => g.appId);
      const delistedOwnedMap = await loadDelistedByAppIds(ownedAppIds);

      const updates: Promise<void>[] = [];

      for (const game of games) {
        const delistedData = delistedOwnedMap.get(game.appId);

        if (delistedData) {
          // 需要更新的游戏
          const updatedGame = {
            ...game,
            isDelisted: true,
            delistType: delistedData.delistType,
            delistedAt: delistedData.delistedAt,
            delistedOwnerPercentage: delistedData.ownerPercentage,
            delistedData,
            updatedAt: Date.now(),
          };

          updates.push(gameStore.upsertGame(updatedGame));
        } else if (game.isDelisted) {
          // 之前标记为绝版但现在不是了，需要清除
          const updatedGame = {
            ...game,
            isDelisted: false,
            delistType: undefined,
            delistedAt: undefined,
            delistedOwnerPercentage: undefined,
            delistedData: undefined,
            updatedAt: Date.now(),
          };

          updates.push(gameStore.upsertGame(updatedGame));
        }
      }

      await Promise.all(updates);
    } catch (error) {
      console.error('[DelistedStore] Update game records failed:', error);
    }
  },

  // ── 设置筛选条件 ──
  setFilters: (filters) => {
    set((state) => ({
      filters: { ...state.filters, ...filters },
    }));
  },

  // ── 清除数据 ──
  clearCache: async () => {
    await clearDelistedDexie();
    set({
      delistedGames: [],
      delistedIndex: new Map(),
      userCollection: null,
      stats: null,
      hydrated: false,
      lastSyncedAt: null,
      isStale: true,
    });
  },

  // ── 刷新统计（从 Dexie 直接计算） ──
  refreshStats: async () => {
    try {
      const stats = await calculateDelistedStatsFromDexie();
      set({ stats });
    } catch (error) {
      console.error('[DelistedStore] Refresh stats failed:', error);
    }
  },

  // ── 获取筛选后的列表 ──
  getFilteredGames: () => {
    const { delistedGames, filters, userCollection } = get();
    let result = [...delistedGames];

    // 搜索筛选
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      result = result.filter(
        (g) =>
          g.name.toLowerCase().includes(searchLower) ||
          g.appId.toString().includes(searchLower),
      );
    }

    // 下架类型筛选
    if (filters.delistType !== 'all') {
      result = result.filter((g) => g.delistType === filters.delistType);
    }

    // 只显示已拥有
    if (filters.ownedOnly && userCollection) {
      const ownedAppIds = new Set(
        userCollection.ownedDelistedGames.map((g) => g.appId),
      );
      result = result.filter((g) => ownedAppIds.has(g.appId));
    }

    // 排序
    switch (filters.sortBy) {
      case 'scarcity':
        result = sortByScarcity(result, filters.sortDir);
        break;
      case 'ownerPercentage':
        result.sort((a, b) =>
          filters.sortDir === 'desc'
            ? b.ownerPercentage - a.ownerPercentage
            : a.ownerPercentage - b.ownerPercentage,
        );
        break;
      case 'delistedAt':
        result.sort((a, b) =>
          filters.sortDir === 'desc'
            ? b.delistedAt.localeCompare(a.delistedAt)
            : a.delistedAt.localeCompare(b.delistedAt),
        );
        break;
      case 'name':
        result.sort((a, b) =>
          filters.sortDir === 'desc'
            ? b.name.localeCompare(a.name)
            : a.name.localeCompare(b.name),
        );
        break;
    }

    return result;
  },
}));
