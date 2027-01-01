/**
 * Family Store — Steam 家庭组数据管理
 *
 * 管理从 Steam API 同步的家庭组数据，包括：
 * - 家庭组信息（名称、成员列表）
 * - 共享游戏列表
 * - 成员资料（头像、昵称）
 *
 * 缓存策略：
 * - 全量存储：每次同步替换所有家庭组数据
 * - 持久化：数据同时保存在内存（Zustand）和 IndexedDB（Dexie）
 * - 启动加载：hydrateAllStores 时从 Dexie 加载到内存
 */

import { create } from 'zustand';
import type { FamilyRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, clearDexieByPlatform, bulkPutWithPlatform } from './persist';
import type {
  FamilyInfo,
  FamilyGameList,
} from '../services/family-service';

export interface FamilyStoreState {
  /** 家庭组信息 */
  familyInfo: FamilyInfo | null;
  /** 共享游戏列表 */
  gameList: FamilyGameList | null;
  /** 成员资料 */
  memberProfiles: Map<string, { name: string; avatar: string }>;
  /** 是否已从 Dexie 加载 */
  hydrated: boolean;
  /** 最后同步时间 */
  lastSyncTime: number | null;

  /** 从 Dexie 加载家庭组数据 */
  hydrate: () => Promise<void>;
  /** 保存家庭组数据（同步完成后调用） */
  saveFamilyData: (
    familyInfo: FamilyInfo,
    gameList: FamilyGameList,
    memberProfiles: Map<string, { name: string; avatar: string }>,
  ) => Promise<void>;
  /** 清空家庭组数据 */
  clearAll: () => Promise<void>;
  /** 持久化到 Dexie */
  persist: () => Promise<void>;
}

export const useFamilyStore = create<FamilyStoreState>((set, get) => ({
  familyInfo: null,
  gameList: null,
  memberProfiles: new Map(),
  hydrated: false,
  lastSyncTime: null,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const records = await loadFromDexieByPlatform<FamilyRecord>('family', ctx.platform, ctx.userId);
      if (records.length > 0) {
        const record = records[0]; // 只加载第一条记录
        const memberProfiles = new Map(Object.entries(record.memberProfiles));
        set({
          familyInfo: {
            familyGroupId: record.familyGroupId,
            familyName: record.familyName,
            members: record.members,
          },
          gameList: {
            games: record.games,
            totalGames: record.games.length,
          },
          memberProfiles,
          lastSyncTime: record.updatedAt,
          hydrated: true,
        });
      } else {
        set({ hydrated: true });
      }
    } catch (err) {
      console.warn('[FamilyStore] 从 Dexie 加载家庭组数据失败:', err);
      set({ hydrated: true });
    }
  },

  saveFamilyData: async (familyInfo, gameList, memberProfiles) => {
    const ctx = requirePlatformContext();
    const now = Date.now();

    // 更新内存状态
    set({
      familyInfo,
      gameList,
      memberProfiles,
      lastSyncTime: now,
    });

    // 转换为持久化格式
    const memberProfilesObj: Record<string, { name: string; avatar: string }> = {};
    memberProfiles.forEach((value, key) => {
      memberProfilesObj[key] = value;
    });

    const record: FamilyRecord = {
      familyGroupId: familyInfo.familyGroupId,
      familyName: familyInfo.familyName,
      members: familyInfo.members,
      games: gameList.games,
      memberProfiles: memberProfilesObj,
      updatedAt: now,
      source: 'steam-api',
    };

    // 清空旧数据后写入新数据
    await clearDexieByPlatform('family', ctx.platform, ctx.userId);
    await bulkPutWithPlatform('family', [record], ctx.platform, ctx.userId);
  },

  clearAll: async () => {
    const ctx = requirePlatformContext();
    set({
      familyInfo: null,
      gameList: null,
      memberProfiles: new Map(),
      lastSyncTime: null,
    });
    await clearDexieByPlatform('family', ctx.platform, ctx.userId);
  },

  persist: async () => {
    const { familyInfo, gameList, memberProfiles } = get();
    if (!familyInfo || !gameList) return;

    const ctx = requirePlatformContext();
    const now = Date.now();

    // 转换为持久化格式
    const memberProfilesObj: Record<string, { name: string; avatar: string }> = {};
    memberProfiles.forEach((value, key) => {
      memberProfilesObj[key] = value;
    });

    const record: FamilyRecord = {
      familyGroupId: familyInfo.familyGroupId,
      familyName: familyInfo.familyName,
      members: familyInfo.members,
      games: gameList.games,
      memberProfiles: memberProfilesObj,
      updatedAt: now,
      source: 'steam-api',
    };

    // 清空旧数据后写入新数据
    await clearDexieByPlatform('family', ctx.platform, ctx.userId);
    await bulkPutWithPlatform('family', [record], ctx.platform, ctx.userId);
  },
}));
