/**
 * Friends Store — Steam 好友状态管理
 *
 * 管理从 Steam API 同步的好友数据。
 * 每条好友记录包含：steamid、昵称、头像、在线状态等。
 *
 * 缓存策略（优化版）：
 * - 后端 SQLite：完整好友数据持久化（静态信息缓存）
 * - 前端 IndexedDB：轻量缓存（仅保留摘要）
 * - 在线状态：按需增量更新（不缓存）
 * - 首次加载：从后端数据库读取（<100ms）
 */

import { create } from 'zustand';
import type { FriendRecord, FriendCacheRecord, FriendOnlineStatusUpdate } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform } from './persist';
import { isTauri, getTauriInvoke } from '../lib/tauri';

// 缓存有效期（静态信息 7 天）
// const STATIC_CACHE_VALIDITY_SECONDS = 7 * 24 * 3600;

export interface FriendsStoreState {
  /** 好友列表 */
  friends: FriendRecord[];
  /** 是否已从 Dexie 加载 */
  hydrated: boolean;
  /** 最后同步时间 */
  lastSyncTime: number | null;
  /** 后端缓存时间 */
  backendCacheTime: number | null;
  /** 是否正在从后端加载 */
  loadingFromBackend: boolean;

  /** 从 Dexie 加载全部好友 */
  hydrate: () => Promise<void>;
  /** 从后端数据库加载好友缓存 */
  loadFromBackend: (ownerSteamId: string) => Promise<void>;
  /** 同步好友数据到后端数据库 */
  syncToBackend: (ownerSteamId: string) => Promise<void>;
  /** 增量更新好友在线状态 */
  updateOnlineStatus: (updates: FriendOnlineStatusUpdate[]) => Promise<void>;
  /** 全量替换好友数据（同步完成后调用） */
  replaceAll: (friends: FriendRecord[]) => Promise<void>;
  /** 导入好友数据（去重合并，兼容旧接口） */
  importFriends: (friends: FriendRecord[]) => Promise<void>;
  /** 清空好友 */
  clearAll: () => Promise<void>;
  /** 持久化到 Dexie */
  persist: () => Promise<void>;
}

/** 将后端缓存记录转换为前端 FriendRecord */
function cacheRecordToFriendRecord(cache: FriendCacheRecord): FriendRecord {
  return {
    steamid: cache.steam_id,
    name: cache.name,
    avatar: cache.avatar_small || cache.avatar_medium || cache.avatar_full || '',
    avatarSmall: cache.avatar_small,
    avatarMedium: cache.avatar_medium,
    avatarFull: cache.avatar_full,
    profileUrl: cache.profile_url,
    personaState: cache.persona_state,
    lastLogoff: cache.last_logoff,
    timeCreated: cache.time_created,
    countryCode: cache.country,
    level: cache.level,
    updatedAt: cache.last_updated,
    source: 'steam-api',
  };
}

/** 将前端 FriendRecord 转换为后端缓存记录 */
function friendRecordToCacheRecord(friend: FriendRecord, ownerSteamId: string): FriendCacheRecord {
  return {
    id: 0,
    steam_id: friend.steamid,
    owner_steam_id: ownerSteamId,
    name: friend.name,
    avatar_full: friend.avatarFull,
    avatar_medium: friend.avatarMedium,
    avatar_small: friend.avatar,
    level: friend.level,
    level_class: undefined,
    country: friend.countryCode,
    persona_state: friend.personaState || 0,
    last_logoff: friend.lastLogoff,
    profile_url: friend.profileUrl,
    time_created: friend.timeCreated,
    is_online: (friend.personaState || 0) > 0,
    last_updated: friend.updatedAt,
    static_updated: friend.updatedAt,
  };
}

export const useFriendsStore = create<FriendsStoreState>((set, get) => ({
  friends: [],
  hydrated: false,
  lastSyncTime: null,
  backendCacheTime: null,
  loadingFromBackend: false,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const friends = await loadFromDexieByPlatform<FriendRecord>('friends', ctx.platform, ctx.userId);
      set({ friends, hydrated: true });
    } catch (err) {
      console.warn('[FriendsStore] 从 Dexie 加载好友数据失败:', err);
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

      // 检查缓存时间
      const cacheTime = await invoke('db_get_friends_cache_time', { ownerSteamId }) as number | null;
      set({ backendCacheTime: cacheTime });

      if (cacheTime === null) {
        // 无缓存，从 IndexedDB 加载
        await get().hydrate();
        return;
      }

      // 从数据库获取缓存数据
      const cacheRecords = await invoke('db_get_friends', { ownerSteamId }) as FriendCacheRecord[];

      if (!cacheRecords || cacheRecords.length === 0) {
        await get().hydrate();
        return;
      }

      // 转换为前端格式
      const friends = cacheRecords.map(cacheRecordToFriendRecord);
      set({ friends, hydrated: true, lastSyncTime: cacheTime });

      // 同时保存到 IndexedDB 作为备份
      const ctx = requirePlatformContext();
      await clearDexieByPlatform('friends', ctx.platform, ctx.userId);
      if (friends.length > 0) {
        await bulkPutWithPlatform('friends', friends, ctx.platform, ctx.userId);
      }

      console.info(`[FriendsStore] 从后端加载 ${friends.length} 位好友`);
    } catch (err) {
      console.warn('[FriendsStore] 从后端加载好友失败:', err);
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

      const { friends } = get();
      if (friends.length === 0) return;

      const cacheRecords = friends.map(f => friendRecordToCacheRecord(f, ownerSteamId));
      await invoke('db_sync_friends', { ownerSteamId, friends: cacheRecords });

      const now = Date.now();
      set({ backendCacheTime: now / 1000 });

      console.info(`[FriendsStore] 已同步 ${friends.length} 位好友到后端`);
    } catch (err) {
      console.error('[FriendsStore] 同步好友到后端失败:', err);
    }
  },

  updateOnlineStatus: async (updates: FriendOnlineStatusUpdate[]) => {
    if (!isTauri() || updates.length === 0) return;

    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return;

      // 更新后端数据库
      await invoke('db_update_friends_online_status', { updates });

      // 更新前端状态
      const friends = [...get().friends];
      for (const update of updates) {
        const idx = friends.findIndex(f => f.steamid === update.steam_id);
        if (idx >= 0) {
          friends[idx] = {
            ...friends[idx],
            personaState: update.persona_state,
            lastLogoff: update.last_logoff,
            updatedAt: Date.now(),
          };
        }
      }
      set({ friends });

      console.info(`[FriendsStore] 已更新 ${updates.length} 位好友在线状态`);
    } catch (err) {
      console.error('[FriendsStore] 更新好友在线状态失败:', err);
    }
  },

  replaceAll: async (newFriends) => {
    const now = Date.now();
    const records: FriendRecord[] = newFriends.map((f) => ({
      ...f,
      updatedAt: now,
      source: 'steam-api' as const,
    }));

    // 更新内存状态
    set({ friends: records, lastSyncTime: now });

    // 清空旧数据后全量写入新数据
    const ctx = requirePlatformContext();
    await clearDexieByPlatform('friends', ctx.platform, ctx.userId);
    if (records.length > 0) {
      await bulkPutWithPlatform('friends', records, ctx.platform, ctx.userId);
    }
  },

  importFriends: async (newFriends) => {
    const now = Date.now();
    const records: FriendRecord[] = newFriends.map((f) => ({
      ...f,
      updatedAt: now,
      source: 'steam-api' as const,
    }));

    // 合并去重
    const merged = [...get().friends];
    for (const record of records) {
      const idx = merged.findIndex((f) => f.steamid === record.steamid);
      if (idx >= 0) {
        merged[idx] = { ...merged[idx], ...record };
      } else {
        merged.push(record);
      }
    }

    // 更新内存状态
    set({ friends: merged, lastSyncTime: now });

    // 持久化完整的合并数据到 Dexie
    const ctx = requirePlatformContext();
    await clearDexieByPlatform('friends', ctx.platform, ctx.userId);
    if (merged.length > 0) {
      await bulkPutWithPlatform('friends', merged, ctx.platform, ctx.userId);
    }
  },

  clearAll: async () => {
    set({ friends: [], lastSyncTime: null, backendCacheTime: null });
    const ctx = requirePlatformContext();
    await clearDexieByPlatform('friends', ctx.platform, ctx.userId);
  },

  persist: async () => {
    const { friends } = get();
    const ctx = requirePlatformContext();
    await clearDexieByPlatform('friends', ctx.platform, ctx.userId);
    if (friends.length > 0) {
      await bulkPutWithPlatform('friends', friends, ctx.platform, ctx.userId);
    }
  },
}));