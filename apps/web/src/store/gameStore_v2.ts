/**
 * 游戏库状态管理 (V2 - 使用 Tauri Commands)
 * 替代原有的 Dexie + Zustand 架构,统一使用后端 SQLite 数据源
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { UnifiedGame } from '@steam/data-core';
import { getGames, importGames, updateGame, toggleFavorite, deleteGame, getGameStats, getCurrentTenant, type Game, type ImportResult, type GameStats } from '../lib/tauri-commands';

/** 游戏库视图模式 */
export type LibraryViewMode = 'grid' | 'list' | 'compact' | 'group';

/** 排序字段 */
export type SortField = 'appId' | 'name' | 'playtime' | 'rating' | 'price' | 'reviews' | 'lastPlayed';

/** 价格筛选 */
export type PriceFilter = 'all' | 'free' | 'discounted' | 'under50' | 'under100';

/** 分组来源类型 */
export type CollectionSource = 'tag' | 'manual' | 'favorite' | 'hidden' | 'custom';

/** 收藏分组 */
export interface CollectionGroup {
  id: string;
  name: string;
  appIds: number[];
  count: number;
  totalValue: number;
  avgRating: number;
  games: Game[];
  source: CollectionSource;
  color?: string;
  icon?: string;
}

/** 游戏筛选条件 */
export interface GameFilters {
  search: string;
  type: string | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  isFavorite: boolean | null;
  sortBy: SortField;
  sortDir: 'asc' | 'desc';
  priceFilter: PriceFilter;
  minRating: number | null;
  selectedGroupId: string | null;
}

/** Store 状态 */
export interface GameStoreState {
  games: Game[];
  viewMode: LibraryViewMode;
  filters: GameFilters;
  hydrated: boolean;
  loading: boolean;
  error: string | null;

  /** 统计数据 */
  stats: GameStats | null;

  /** 分组数据 */
  collectionGroups: CollectionGroup[];

  // ─── 数据加载 ───

  /** 从后端加载数据 */
  hydrate: () => Promise<void>;

  /** 刷新数据 */
  refresh: () => Promise<void>;

  // ─── 数据导入 ───

  /** 导入游戏 */
  importGames: (games: UnifiedGame[], source: string) => Promise<ImportResult>;

  /** 更新游戏 */
  updateGame: (appId: number, updates: Record<string, unknown>) => Promise<void>;

  /** 删除游戏 */
  removeGame: (appId: number) => Promise<void>;

  /** 清空所有 */
  clearAll: () => Promise<void>;

  // ─── 收藏操作 ───

  /** 切换收藏状态 */
  toggleFavorite: (appId: number) => Promise<void>;

  // ─── 视图控制 ───

  /** 设置视图模式 */
  setViewMode: (mode: LibraryViewMode) => void;

  /** 设置筛选条件 */
  setFilters: (filters: Partial<GameFilters>) => void;

  // ─── 分组操作 ───

  /** 设置选中分组 */
  setSelectedGroup: (groupId: string | null) => void;

  /** 清空分组 */
  clearCollections: () => void;
}

/** 默认筛选条件 */
const defaultFilters: GameFilters = {
  search: '',
  type: null,
  minPlaytime: null,
  maxPlaytime: null,
  isFavorite: null,
  sortBy: 'appId',
  sortDir: 'asc',
  priceFilter: 'all',
  minRating: null,
  selectedGroupId: null,
};

/** 创建 Game Store */
export const useGameStore = create<GameStoreState>()(
  subscribeWithSelector((set, get) => ({
    games: [],
    viewMode: 'grid',
    filters: defaultFilters,
    hydrated: false,
    loading: false,
    error: null,
    stats: null,
    collectionGroups: [],

    // ─── 数据加载 ───

    hydrate: async () => {
      set({ loading: true, error: null });

      try {
        const tenant = getCurrentTenant();

        // 并行加载游戏和统计数据
        const [games, stats] = await Promise.all([
          getGames(tenant),
          getGameStats(tenant),
        ]);

        set({
          games,
          stats,
          hydrated: true,
          loading: false,
        });
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : '加载失败',
          loading: false,
        });
      }
    },

    refresh: async () => {
      await get().hydrate();
    },

    // ─── 数据导入 ───

    importGames: async (unifiedGames, source) => {
      set({ loading: true, error: null });

      try {
        const tenant = getCurrentTenant();

        // 转换 UnifiedGame 为后端格式
        const games = unifiedGames.map((game) => ({
          appId: game.appId,
          name: {
            cn: game.name?.cn,
            en: game.name?.en,
          },
          playtime: game.extensions?.playtime?.foreverMinutes || 0,
          playtimeTwoWeeks: game.extensions?.playtime?.twoWeeksMinutes || 0,
          type: game.metadata?.type,
          genres: game.metadata?.genres?.join(','),
          publisher: game.metadata?.publishers?.join(', '),
          developer: game.metadata?.developers?.join(', '),
          releaseDate: game.metadata?.releaseDate,
          rating: game.metadata?.rating,
        }));

        const result = await importGames(tenant, games, source);

        // 刷新数据
        await get().refresh();

        return result;
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : '导入失败',
          loading: false,
        });
        throw error;
      }
    },

    updateGame: async (appId, updates) => {
      try {
        const tenant = getCurrentTenant();
        await updateGame(tenant, appId, updates);

        // 更新本地状态
        set((state) => ({
          games: state.games.map((game) =>
            game.app_id === appId ? { ...game, ...updates } : game
          ),
        }));
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : '更新失败',
        });
        throw error;
      }
    },

    removeGame: async (appId) => {
      try {
        const tenant = getCurrentTenant();
        await deleteGame(tenant, appId);

        // 更新本地状态
        set((state) => ({
          games: state.games.filter((game) => game.app_id !== appId),
        }));
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : '删除失败',
        });
        throw error;
      }
    },

    clearAll: async () => {
      set({ loading: true, error: null });

      try {
        const tenant = getCurrentTenant();

        // 批量删除所有游戏
        const games = get().games;
        for (const game of games) {
          await deleteGame(tenant, game.app_id);
        }

        set({
          games: [],
          stats: null,
          hydrated: false,
          loading: false,
        });
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : '清空失败',
          loading: false,
        });
        throw error;
      }
    },

    // ─── 收藏操作 ───

    toggleFavorite: async (appId) => {
      try {
        const tenant = getCurrentTenant();
        const newStatus = await toggleFavorite(tenant, appId);

        // 更新本地状态
        set((state) => ({
          games: state.games.map((game) =>
            game.app_id === appId
              ? { ...game, is_favorite: newStatus }
              : game
          ),
        }));
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : '操作失败',
        });
        throw error;
      }
    },

    // ─── 视图控制 ───

    setViewMode: (mode) => {
      set({ viewMode: mode });
    },

    setFilters: (newFilters) => {
      set((state) => ({
        filters: { ...state.filters, ...newFilters },
      }));
    },

    // ─── 分组操作 ───

    setSelectedGroup: (groupId) => {
      set((state) => ({
        filters: { ...state.filters, selectedGroupId: groupId },
      }));
    },

    clearCollections: () => {
      set({ collectionGroups: [] });
    },
  }))
);

// ─────────────────────────────────────────────────────────────────────────────
// 辅助函数
// ─────────────────────────────────────────────────────────────────────────────

/** 筛选游戏 */
export function filterGames(
  games: Game[],
  filters: GameFilters
): Game[] {
  let filtered = [...games];

  // 搜索筛选
  if (filters.search) {
    const search = filters.search.toLowerCase();
    filtered = filtered.filter(
      (game) =>
        game.name_cn?.toLowerCase().includes(search) ||
        game.name_en?.toLowerCase().includes(search) ||
        game.app_id.toString().includes(search)
    );
  }

  // 类型筛选
  if (filters.type) {
    filtered = filtered.filter((game) => game.app_type === filters.type);
  }

  // 时长筛选
  if (filters.minPlaytime !== null) {
    filtered = filtered.filter(
      (game) => game.playtime_forever >= filters.minPlaytime!
    );
  }
  if (filters.maxPlaytime !== null) {
    filtered = filtered.filter(
      (game) => game.playtime_forever <= filters.maxPlaytime!
    );
  }

  // 收藏筛选
  if (filters.isFavorite !== null) {
    filtered = filtered.filter((game) => game.is_favorite === filters.isFavorite);
  }

  // 评分筛选
  if (filters.minRating !== null) {
    filtered = filtered.filter(
      (game) => game.rating != null && game.rating >= filters.minRating!
    );
  }

  // 排序
  filtered.sort((a, b) => {
    let aVal: number | string = 0;
    let bVal: number | string = 0;

    switch (filters.sortBy) {
      case 'appId':
        aVal = a.app_id;
        bVal = b.app_id;
        break;
      case 'name':
        aVal = a.name_cn || a.name_en || '';
        bVal = b.name_cn || b.name_en || '';
        break;
      case 'playtime':
        aVal = a.playtime_forever;
        bVal = b.playtime_forever;
        break;
      case 'rating':
        aVal = a.rating || 0;
        bVal = b.rating || 0;
        break;
      default:
        aVal = a.app_id;
        bVal = b.app_id;
    }

    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return filters.sortDir === 'asc'
        ? aVal.localeCompare(bVal)
        : bVal.localeCompare(aVal);
    }

    return filters.sortDir === 'asc'
      ? (aVal as number) - (bVal as number)
      : (bVal as number) - (aVal as number);
  });

  return filtered;
}

/** 获取游戏显示名称 */
export function getGameDisplayName(game: Game, lang: 'zh' | 'en' = 'zh'): string {
  if (lang === 'zh' && game.name_cn) {
    return game.name_cn;
  }
  return game.name_en || game.name_cn || `游戏 ${game.app_id}`;
}