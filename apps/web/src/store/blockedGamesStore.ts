/**
 * 锁区游戏状态管理
 */

import { create } from 'zustand';
import type { BlockedGame, BlockedStats, BlockType } from '../services/blocked-games-service';
import {
  syncBlockedGames,
  loadBlockedFromDexie,
  calculateBlockedStats,
  getBlockedSyncMeta,
  isBlockedStale,
  importBlockedJson,
  BLOCK_TYPE_LABELS,
} from '../services/blocked-games-service';
import { useGameStore } from './gameStore';

export interface BlockedFilters {
  search: string;
  blockType: BlockType | 'all';
  sortBy: 'name' | 'ownerPercentage' | 'blockType';
  sortDir: 'asc' | 'desc';
  viewMode: 'grid' | 'list';
}

export interface BlockedStoreState {
  games: BlockedGame[];
  stats: BlockedStats | null;
  hydrated: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  isStale: boolean;
  filters: BlockedFilters;

  hydrate: () => Promise<void>;
  refresh: (force?: boolean) => Promise<void>;
  importJson: (text: string) => Promise<void>;
  setFilters: (filters: Partial<BlockedFilters>) => void;
  clearAll: () => Promise<void>;
}

const DEFAULT_FILTERS: BlockedFilters = {
  search: '',
  blockType: 'all',
  sortBy: 'ownerPercentage',
  sortDir: 'asc',
  viewMode: 'grid',
};

function applyFilters(games: BlockedGame[], filters: BlockedFilters): BlockedGame[] {
  let result = [...games];
  if (filters.blockType !== 'all') result = result.filter((g) => g.blockType === filters.blockType);
  if (filters.search.trim()) {
    const q = filters.search.toLowerCase();
    result = result.filter((g) => g.name.toLowerCase().includes(q) || g.appId.toString().includes(q));
  }
  result.sort((a, b) => {
    let cmp = 0;
    switch (filters.sortBy) {
      case 'name': cmp = a.name.localeCompare(b.name); break;
      case 'ownerPercentage': cmp = a.ownerPercentage - b.ownerPercentage; break;
      case 'blockType': cmp = a.blockType.localeCompare(b.blockType); break;
    }
    return filters.sortDir === 'desc' ? -cmp : cmp;
  });
  return result;
}

export const useBlockedStore = create<BlockedStoreState>((set, get) => ({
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
      const games = await loadBlockedFromDexie();
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = games.map((g) => ({ ...g, isOwned: ownedIds.has(g.appId) }));
      const meta = await getBlockedSyncMeta();
      set({ games: matched, stats: calculateBlockedStats(matched), hydrated: true, loading: false, lastSyncedAt: meta.lastSyncedAt, isStale: isBlockedStale(meta) });
      if (isBlockedStale(meta)) get().refresh();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : '加载失败', hydrated: true, loading: false });
    }
  },

  refresh: async (force = false) => {
    set({ refreshing: true });
    try {
      const games = await syncBlockedGames(force);
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = games.map((g) => ({ ...g, isOwned: ownedIds.has(g.appId) }));
      const meta = await getBlockedSyncMeta();
      set({ games: matched, stats: calculateBlockedStats(matched), refreshing: false, lastSyncedAt: meta.lastSyncedAt, isStale: false });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : '同步失败', refreshing: false });
    }
  },

  importJson: async (text: string) => {
    set({ loading: true });
    try {
      const games = await importBlockedJson(text);
      const ownedIds = new Set(useGameStore.getState().games.map((g) => g.appId));
      const matched = games.map((g) => ({ ...g, isOwned: ownedIds.has(g.appId) }));
      set({ games: matched, stats: calculateBlockedStats(matched), loading: false });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : '导入失败', loading: false });
    }
  },

  setFilters: (filters) => set((s) => ({ filters: { ...s.filters, ...filters } })),
  clearAll: async () => set({ games: [], stats: null, hydrated: false }),
}));

export function useFilteredBlockedGames(): BlockedGame[] {
  const games = useBlockedStore((s) => s.games);
  const filters = useBlockedStore((s) => s.filters);
  return applyFilters(games, filters);
}

export { BLOCK_TYPE_LABELS };
