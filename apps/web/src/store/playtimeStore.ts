/**
 * 游戏时长状态管理
 *
 * 统一管理游戏时长数据：
 * - 后端 SQLite：playtime_summary 表（API历史 + 本地增量）
 * - 前端 IndexedDB：playtime_sessions 表（详细会话记录）
 */

import { create } from 'zustand';
import { getDB } from '../db/database';
import type { PlaytimeSessionRecord } from '../db/types';
import { isTauri, getTauriInvoke } from '../lib/tauri';
import { getActivePlatformContext, requirePlatformContext, clearDexieByPlatform } from './persist';

/** 后端时长汇总记录 */
export interface PlaytimeSummaryRecord {
  id: number;
  app_id: number;
  steam_id: string;
  app_name?: string;
  api_playtime: number;
  local_playtime: number;
  total_playtime: number;
  last_api_sync: number;
  last_local_update: number;
}

/** 总时长统计 */
export interface TotalPlaytimeStats {
  total_api_playtime: number;
  total_local_playtime: number;
  total_playtime: number;
  games_played: number;
}

/** 数据源视图类型 */
export type PlaytimeDataSource = 'local' | 'api' | 'total';

export interface PlaytimeStoreState {
  /** 会话记录列表 */
  sessions: PlaytimeSessionRecord[];
  /** 是否已加载 */
  hydrated: boolean;
  /** 后端时长汇总数据 */
  summaryRecords: PlaytimeSummaryRecord[];
  /** 总时长统计 */
  totalStats: TotalPlaytimeStats | null;
  /** 是否正在从后端加载 */
  loadingFromBackend: boolean;

  /** 从 IndexedDB 加载会话数据 */
  hydrate: () => Promise<void>;
  /** 从后端加载时长汇总数据 */
  loadFromBackend: (steamId: string) => Promise<void>;
  /** 将统一时长回写到 gameStore（确保全局数据一致） */
  syncToGameStore: () => Promise<void>;
  /** 强制重新加载（清缓存 + 从后端重新读取 + 同步） */
  reload: (steamId: string) => Promise<void>;
  /** 获取指定游戏的会话记录 */
  getSessionsByAppId: (appId: number) => Promise<PlaytimeSessionRecord[]>;
  /** 获取指定时间段的会话记录 */
  getSessionsByDateRange: (start: number, end: number) => Promise<PlaytimeSessionRecord[]>;
  /** 获取 Top N 游戏时长分布（优先后端汇总数据） */
  getTopDistribution: (limit?: number, source?: PlaytimeDataSource) => Promise<{ appId: number; appName: string; duration: number; apiPlaytime: number; localPlaytime: number }[]>;
  /** 获取每日时长统计 */
  getDailyStats: (days?: number) => Promise<{ date: string; duration: number }[]>;
  /** 获取总时长统计 */
  getTotalStats: (steamId: string) => Promise<TotalPlaytimeStats>;
  /** 清除所有会话记录 */
  clearAll: () => Promise<void>;
}

export const usePlaytimeStore = create<PlaytimeStoreState>((set, get) => ({
  sessions: [],
  hydrated: false,
  summaryRecords: [],
  totalStats: null,
  loadingFromBackend: false,

  hydrate: async () => {
    try {
      const ctx = getActivePlatformContext();
      if (!ctx) {
        set({ hydrated: true });
        return;
      }
      const db = getDB();
      const sessions = await db.playtime_sessions.where('[platform+userId]').equals([ctx.platform, ctx.userId]).toArray();
      set({ sessions, hydrated: true });
    } catch (err) {
      console.error('Failed to hydrate playtime sessions:', err);
      set({ hydrated: true });
    }
  },

  loadFromBackend: async (steamId: string) => {
    if (!isTauri()) {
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

      // 获取时长汇总数据
      const summaryRecords = await invoke('db_get_playtime_summary', { steamId }) as PlaytimeSummaryRecord[];
      const totalStats = await invoke('db_get_total_playtime_stats', { steamId }) as TotalPlaytimeStats;

      set({ summaryRecords, totalStats });

      // 同时加载会话数据
      await get().hydrate();

      // 将统一时长同步回写 gameStore
      await get().syncToGameStore();

      console.info(`[PlaytimeStore] 从后端加载 ${summaryRecords.length} 个游戏的时长汇总，已同步到 gameStore`);
    } catch (err) {
      console.warn('[PlaytimeStore] 从后端加载时长汇总失败:', err);
      await get().hydrate();
    } finally {
      set({ loadingFromBackend: false });
    }
  },

  syncToGameStore: async () => {
    const { summaryRecords } = get();
    if (summaryRecords.length === 0) return;

    try {
      const { useGameStore } = await import('./gameStore');
      const { games } = useGameStore.getState();
      if (games.length === 0) return;

      // 建立 appId → total_playtime 映射
      const playtimeMap = new Map<number, number>();
      for (const record of summaryRecords) {
        if (record.total_playtime > 0) {
          playtimeMap.set(record.app_id, record.total_playtime);
        }
      }

      // 更新 gameStore 中的 playtime（取统一时长，不回退）
      let updatedCount = 0;
      const updatedGames = games.map((g) => {
        const unifiedPlaytime = playtimeMap.get(g.appId);
        if (unifiedPlaytime !== undefined && unifiedPlaytime > (g.playtime || 0)) {
          updatedCount++;
          return { ...g, playtime: unifiedPlaytime };
        }
        return g;
      });

      if (updatedCount > 0) {
        useGameStore.setState({ games: updatedGames });
        console.info(`[PlaytimeStore] 已将 ${updatedCount} 个游戏的统一时长同步到 gameStore`);
      }
    } catch (err) {
      console.warn('[PlaytimeStore] 同步到 gameStore 失败:', err);
    }
  },

  reload: async (steamId: string) => {
    // 清除缓存状态，强制重新从后端加载
    set({ summaryRecords: [], totalStats: null, hydrated: false, sessions: [] });
    await get().loadFromBackend(steamId);
  },

  getSessionsByAppId: async (appId) => {
    const db = getDB();
    return db.playtime_sessions.where('appId').equals(appId).toArray();
  },

  getSessionsByDateRange: async (start, end) => {
    const db = getDB();
    return db.playtime_sessions
      .where('startTime')
      .between(start, end, true, true)
      .toArray();
  },

  getTopDistribution: async (limit = 10, source: PlaytimeDataSource = 'total') => {
    // 优先使用后端汇总数据（统一时长）
    const { summaryRecords } = get();
    if (summaryRecords.length > 0) {
      const mapped = summaryRecords
        .map(r => {
          let durationMinutes: number;
          switch (source) {
            case 'api': durationMinutes = r.api_playtime; break;
            case 'local': durationMinutes = r.local_playtime; break;
            default: durationMinutes = r.total_playtime; break;
          }
          return {
            appId: r.app_id,
            appName: r.app_name || `Game ${r.app_id}`,
            duration: durationMinutes * 60, // 分钟 → 秒
            apiPlaytime: r.api_playtime,
            localPlaytime: r.local_playtime,
            sourceDuration: durationMinutes,
          };
        })
        .filter(r => r.sourceDuration > 0)
        .sort((a, b) => b.sourceDuration - a.sourceDuration)
        .slice(0, limit);

      return mapped.map(({ sourceDuration: _, ...rest }) => rest);
    }

    // 降级：使用本地会话数据
    const db = getDB();
    const sessions = await db.playtime_sessions.toArray();

    if (sessions.length > 0) {
      const distribution = new Map<number, { appName: string; duration: number }>();

      for (const session of sessions) {
        const existing = distribution.get(session.appId);
        if (existing) {
          existing.duration += session.duration;
        } else {
          distribution.set(session.appId, {
            appName: session.appName,
            duration: session.duration,
          });
        }
      }

      return Array.from(distribution.entries())
        .map(([appId, data]) => ({
          appId,
          appName: data.appName,
          duration: data.duration,
          apiPlaytime: 0,
          localPlaytime: Math.round(data.duration / 60),
        }))
        .sort((a, b) => b.duration - a.duration)
        .slice(0, limit);
    }

    // 最终降级：从 gameStore 读取累计时长
    try {
      const { useGameStore } = await import('./gameStore');
      const games = useGameStore.getState().games;
      return games
        .filter((g) => (g.playtime ?? 0) > 0)
        .map((g) => ({
          appId: g.appId,
          appName: g.name?.cn || g.name?.en || `App ${g.appId}`,
          duration: (g.playtime ?? 0) * 60,
          apiPlaytime: g.playtime ?? 0,
          localPlaytime: 0,
        }))
        .sort((a, b) => b.duration - a.duration)
        .slice(0, limit);
    } catch {
      return [];
    }
  },

  getDailyStats: async (days = 30) => {
    const db = getDB();
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;

    const sessions = await db.playtime_sessions
      .where('startTime')
      .above(cutoff)
      .toArray();

    // 如果有 session 数据，按日统计
    if (sessions.length > 0) {
      const dailyMap = new Map<string, number>();

      for (const session of sessions) {
        const date = new Date(session.startTime).toISOString().split('T')[0];
        dailyMap.set(date, (dailyMap.get(date) ?? 0) + session.duration);
      }

      return Array.from(dailyMap.entries())
        .map(([date, duration]) => ({ date, duration }))
        .sort((a, b) => a.date.localeCompare(b.date));
    }

    // 降级：从 gameStore 读取 lastPlayed 生成每日分布估算
    try {
      const { useGameStore } = await import('./gameStore');
      const games = useGameStore.getState().games;
      const dailyMap = new Map<string, number>();

      for (const game of games) {
        if (!game.playtime || game.playtime <= 0 || !game.lastPlayed) continue;
        const date = game.lastPlayed.split('T')[0];
        const dateMs = new Date(date).getTime();
        if (dateMs < cutoff) continue;
        dailyMap.set(date, (dailyMap.get(date) ?? 0) + game.playtime * 60);
      }

      return Array.from(dailyMap.entries())
        .map(([date, duration]) => ({ date, duration }))
        .sort((a, b) => a.date.localeCompare(b.date));
    } catch {
      return [];
    }
  },

  getTotalStats: async (steamId: string) => {
    // 优先使用已加载的后端数据
    const { totalStats } = get();
    if (totalStats) {
      return totalStats;
    }

    // 从后端获取
    if (isTauri()) {
      try {
        const invoke = await getTauriInvoke();
        if (invoke) {
          const stats = await invoke('db_get_total_playtime_stats', { steamId }) as TotalPlaytimeStats;
          set({ totalStats: stats });
          return stats;
        }
      } catch (err) {
        console.warn('[PlaytimeStore] 获取总时长统计失败:', err);
      }
    }

    // 降级：从本地数据计算
    const { summaryRecords } = get();
    if (summaryRecords.length > 0) {
      const totalApi = summaryRecords.reduce((s, r) => s + r.api_playtime, 0);
      const totalLocal = summaryRecords.reduce((s, r) => s + r.local_playtime, 0);
      const total = summaryRecords.reduce((s, r) => s + r.total_playtime, 0);
      const gamesPlayed = summaryRecords.filter(r => r.total_playtime > 0).length;
      return {
        total_api_playtime: totalApi,
        total_local_playtime: totalLocal,
        total_playtime: total,
        games_played: gamesPlayed,
      };
    }

    // 最终降级：从 gameStore 计算
    try {
      const { useGameStore } = await import('./gameStore');
      const games = useGameStore.getState().games;
      const gamesWithPlaytime = games.filter(g => (g.playtime ?? 0) > 0);
      const totalPlaytime = gamesWithPlaytime.reduce((s, g) => s + (g.playtime ?? 0), 0);
      return {
        total_api_playtime: totalPlaytime,
        total_local_playtime: 0,
        total_playtime: totalPlaytime,
        games_played: gamesWithPlaytime.length,
      };
    } catch {
      return {
        total_api_playtime: 0,
        total_local_playtime: 0,
        total_playtime: 0,
        games_played: 0,
      };
    }
  },

  clearAll: async () => {
    const ctx = requirePlatformContext();
    await clearDexieByPlatform('playtime_sessions', ctx.platform, ctx.userId);
    set({ sessions: [], summaryRecords: [], totalStats: null });
  },
}));