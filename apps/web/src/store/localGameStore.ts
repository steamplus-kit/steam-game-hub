/**
 * 本地游戏状态管理
 */

import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { getDB } from '../db/database';
import type { LocalGame } from '../types/steam';
import type { LocalGameRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, clearDexieByPlatform } from './persist';

export interface LocalGameFilters {
  search: string;
  libraryPath: string | null;
  isInstalled: boolean | null;
  sortBy: 'name' | 'sizeOnDisk' | 'lastUpdated';
  sortDir: 'asc' | 'desc';
}

export interface LocalGameStoreState {
  /** 本地游戏列表 */
  games: LocalGameRecord[];
  /** 筛选条件 */
  filters: LocalGameFilters;
  /** 是否已加载 */
  hydrated: boolean;
  /** 是否正在扫描 */
  scanning: boolean;
  /** 最后扫描时间 */
  lastScanTime: number | null;

  /** 从 IndexedDB 加载数据 */
  hydrate: () => Promise<void>;
  /** 扫描本地游戏 */
  scanGames: () => Promise<void>;
  /** 设置筛选条件 */
  setFilters: (filters: Partial<LocalGameFilters>) => void;
  /** 获取筛选后的游戏列表 */
  getFilteredGames: () => LocalGameRecord[];
}

const defaultFilters: LocalGameFilters = {
  search: '',
  libraryPath: null,
  isInstalled: null,
  sortBy: 'name',
  sortDir: 'asc',
};

export const useLocalGameStore = create<LocalGameStoreState>((set, get) => ({
  games: [],
  filters: defaultFilters,
  hydrated: false,
  scanning: false,
  lastScanTime: null,

  hydrate: async () => {
    try {
      const ctx = getActivePlatformContext();
      if (!ctx) {
        set({ hydrated: true });
        return;
      }
      const db = getDB();
      const games = await db.local_games.where('[platform+userId]').equals([ctx.platform, ctx.userId]).toArray();
      set({ games, hydrated: true });
    } catch (err) {
      console.error('Failed to hydrate local games:', err);
      set({ hydrated: true });
    }
  },

  scanGames: async () => {
    set({ scanning: true });
    try {
      const ctx = requirePlatformContext();
      const localGames = await invoke<LocalGame[]>('scanLocalGames');
      const now = Date.now();

      const records: LocalGameRecord[] = localGames.map((game) => ({
        ...game,
        updatedAt: now,
        source: 'local-scan' as const,
        platform: ctx.platform,
        userId: ctx.userId,
      }));

      const db = getDB();
      await clearDexieByPlatform('local_games', ctx.platform, ctx.userId);
      await db.local_games.bulkAdd(records);

      set({
        games: records,
        scanning: false,
        lastScanTime: now,
      });
    } catch (err) {
      console.error('Failed to scan local games:', err);
      set({ scanning: false });
    }
  },

  setFilters: (partial) => {
    set({ filters: { ...get().filters, ...partial } });
  },

  getFilteredGames: () => {
    const { games, filters } = get();
    let filtered = [...games];

    // 搜索筛选
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      filtered = filtered.filter(
        (g) =>
          g.name.toLowerCase().includes(searchLower) ||
          g.installDir.toLowerCase().includes(searchLower)
      );
    }

    // 库文件夹筛选
    if (filters.libraryPath) {
      filtered = filtered.filter((g) => g.libraryPath === filters.libraryPath);
    }

    // 安装状态筛选
    if (filters.isInstalled !== null) {
      filtered = filtered.filter((g) => g.isInstalled === filters.isInstalled);
    }

    // 排序
    filtered.sort((a, b) => {
      let cmp = 0;
      switch (filters.sortBy) {
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'sizeOnDisk':
          cmp = a.sizeOnDisk - b.sizeOnDisk;
          break;
        case 'lastUpdated':
          cmp = a.lastUpdated - b.lastUpdated;
          break;
      }
      return filters.sortDir === 'asc' ? cmp : -cmp;
    });

    return filtered;
  },
}));
