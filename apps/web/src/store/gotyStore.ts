/**
 * 年度大作状态管理
 */

import { create } from 'zustand';
import type { GotyGame, GotyStats } from '../services/goty-service';
import {
  syncGotyGames,
  loadGotyFromDexie,
  calculateGotyStats,
  getGotySyncMeta,
  isGotyStale,
} from '../services/goty-service';
import { useGameStore } from './gameStore';

export interface GotyFilters {
  search: string;
  year: number | 'all';
  sortBy: 'name' | 'year' | 'releaseDate';
  sortDir: 'asc' | 'desc';
  viewMode: 'grid' | 'list';
}

export interface GotyStoreState {
  games: GotyGame[];
  stats: GotyStats | null;
  availableYears: number[];
  hydrated: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  isStale: boolean;
  filters: GotyFilters;

  hydrate: () => Promise<void>;
  refresh: (force?: boolean) => Promise<void>;
  setFilters: (filters: Partial<GotyFilters>) => void;
  clearAll: () => Promise<void>;
}

const DEFAULT_FILTERS: GotyFilters = {
  search: '',
  year: 'all',
  sortBy: 'year',
  sortDir: 'desc',
  viewMode: 'grid',
};

function applyFilters(games: GotyGame[], filters: GotyFilters): GotyGame[] {
  let result = [...games];

  if (filters.year !== 'all') {
    result = result.filter((g) => g.year === filters.year);
  }

  if (filters.search.trim()) {
    const q = filters.search.toLowerCase();
    result = result.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.publisher.toLowerCase().includes(q),
    );
  }

  result.sort((a, b) => {
    let cmp = 0;
    switch (filters.sortBy) {
      case 'name': cmp = a.name.localeCompare(b.name); break;
      case 'year': cmp = a.year - b.year; break;
      case 'releaseDate': cmp = (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''); break;
    }
    return filters.sortDir === 'desc' ? -cmp : cmp;
  });

  return result;
}

export const useGotyStore = create<GotyStoreState>((set, get) => ({
  games: [],
  stats: null,
  availableYears: [],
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
      const games = await loadGotyFromDexie();
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = games.map((g) => ({ ...g, isOwned: ownedIds.has(g.appId) }));
      const meta = await getGotySyncMeta();
      const years = [...new Set(matched.map((g) => g.year))].sort((a, b) => b - a);
      set({
        games: matched,
        stats: calculateGotyStats(matched),
        availableYears: years,
        hydrated: true,
        loading: false,
        lastSyncedAt: meta.lastSyncedAt,
        isStale: isGotyStale(meta),
      });
      if (isGotyStale(meta)) get().refresh();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : '加载失败', hydrated: true, loading: false });
    }
  },

  refresh: async (force = false) => {
    set({ refreshing: true });
    try {
      const games = await syncGotyGames(force);
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = games.map((g) => ({ ...g, isOwned: ownedIds.has(g.appId) }));
      const meta = await getGotySyncMeta();
      const years = [...new Set(matched.map((g) => g.year))].sort((a, b) => b - a);
      set({
        games: matched,
        stats: calculateGotyStats(matched),
        availableYears: years,
        refreshing: false,
        lastSyncedAt: meta.lastSyncedAt,
        isStale: false,
      });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : '同步失败', refreshing: false });
    }
  },

  setFilters: (filters) => set((s) => ({ filters: { ...s.filters, ...filters } })),
  clearAll: async () => set({ games: [], stats: null, hydrated: false }),
}));

export function useFilteredGotyGames(): GotyGame[] {
  const games = useGotyStore((s) => s.games);
  const filters = useGotyStore((s) => s.filters);
  return applyFilters(games, filters);
}
