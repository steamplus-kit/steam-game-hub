/**
 * Epic 免费赠送游戏状态管理
 *
 * 永久缓存 + 增量合并 + 后台同步，与 delistedStore 模式一致。
 */

import { create } from 'zustand';
import type { EpicFreeGame, EpicFreeStats } from '../services/epic-free-service';
import {
  syncEpicFreeGames,
  loadEpicFromDexie,
  matchSteamOwnership,
  calculateEpicStats,
  importEpicJson,
  getEpicSyncMeta,
  isEpicStale,
} from '../services/epic-free-service';
import { useGameStore } from './gameStore';

// ═══ 类型 ═══

export interface EpicFreeFilters {
  search: string;
  status: 'all' | 'active' | 'upcoming' | 'ended';
  sortBy: 'title' | 'freeStartDate' | 'status';
  sortDir: 'asc' | 'desc';
  viewMode: 'grid' | 'list';
}

export interface EpicFreeStoreState {
  // ── 数据 ──
  games: EpicFreeGame[];
  stats: EpicFreeStats | null;

  // ── 状态 ──
  hydrated: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  isStale: boolean;
  filters: EpicFreeFilters;

  // ── 操作 ──
  hydrate: () => Promise<void>;
  refresh: (force?: boolean) => Promise<void>;
  importJson: (text: string) => Promise<void>;
  setFilters: (filters: Partial<EpicFreeFilters>) => void;
  toggleClaimed: (offerId: number) => Promise<void>;
  clearAll: () => Promise<void>;
}

// ═══ 默认筛选 ═══

const DEFAULT_FILTERS: EpicFreeFilters = {
  search: '',
  status: 'all',
  sortBy: 'freeStartDate',
  sortDir: 'desc',
  viewMode: 'grid',
};

// ═══ 筛选 + 排序 ═══

function applyFilters(games: EpicFreeGame[], filters: EpicFreeFilters): EpicFreeGame[] {
  let result = [...games];

  // 状态筛选
  if (filters.status !== 'all') {
    result = result.filter((g) => g.status === filters.status);
  }

  // 搜索
  if (filters.search.trim()) {
    const q = filters.search.toLowerCase();
    result = result.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.seller.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q),
    );
  }

  // 排序
  result.sort((a, b) => {
    let cmp = 0;
    switch (filters.sortBy) {
      case 'title':
        cmp = a.title.localeCompare(b.title);
        break;
      case 'freeStartDate':
        cmp = (a.freeStartDate ?? '').localeCompare(b.freeStartDate ?? '');
        break;
      case 'status': {
        const order = { active: 0, upcoming: 1, ended: 2 };
        cmp = order[a.status] - order[b.status];
        break;
      }
    }
    return filters.sortDir === 'desc' ? -cmp : cmp;
  });

  return result;
}

// ═══ Store ═══

export const useEpicFreeStore = create<EpicFreeStoreState>((set, get) => ({
  games: [],
  stats: null,
  hydrated: false,
  loading: false,
  refreshing: false,
  error: null,
  lastSyncedAt: null,
  isStale: true,
  filters: DEFAULT_FILTERS,

  hydrate: async () => {
    if (get().hydrated) return;
    set({ loading: true, error: null });
    try {
      const games = await loadEpicFromDexie();
      const meta = await getEpicSyncMeta();
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = matchSteamOwnership(games, ownedIds);
      set({
        games: matched,
        stats: calculateEpicStats(matched),
        hydrated: true,
        loading: false,
        lastSyncedAt: meta.lastSyncedAt,
        isStale: isEpicStale(meta),
      });

      // 后台静默同步
      if (isEpicStale(meta)) {
        get().refresh();
      }
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : '加载失败',
        hydrated: true,
        loading: false,
      });
    }
  },

  refresh: async (force = false) => {
    set({ refreshing: true });
    try {
      const games = await syncEpicFreeGames(force);
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = matchSteamOwnership(games, ownedIds);
      const meta = await getEpicSyncMeta();
      set({
        games: matched,
        stats: calculateEpicStats(matched),
        refreshing: false,
        lastSyncedAt: meta.lastSyncedAt,
        isStale: false,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : '同步失败',
        refreshing: false,
      });
    }
  },

  importJson: async (text: string) => {
    set({ loading: true });
    try {
      const games = await importEpicJson(text);
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = matchSteamOwnership(games, ownedIds);
      set({
        games: matched,
        stats: calculateEpicStats(matched),
        loading: false,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : '导入失败',
        loading: false,
      });
    }
  },

  setFilters: (filters) => {
    set((state) => ({ filters: { ...state.filters, ...filters } }));
  },

  toggleClaimed: async (offerId: number) => {
    set((state) => {
      const games = state.games.map((g) =>
        g.offerId === offerId ? { ...g, isClaimed: !g.isClaimed } : g,
      );
      return { games, stats: calculateEpicStats(games) };
    });
  },

  clearAll: async () => {
    set({ games: [], stats: null, hydrated: false, lastSyncedAt: null, isStale: true });
  },
}));

/** 获取筛选后的游戏列表 */
export function useFilteredEpicGames(): EpicFreeGame[] {
  const games = useEpicFreeStore((s) => s.games);
  const filters = useEpicFreeStore((s) => s.filters);
  return applyFilters(games, filters);
}
