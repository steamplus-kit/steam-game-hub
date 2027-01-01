/**
 * Platform Store — 多平台多用户状态管理
 *
 * 管理当前活跃的平台和用户上下文，支持 Steam 和 PlayStation 平台切换。
 *
 * 优化点（v2）：
 * - switchUser 内置"切换 → 重新水合 → 状态广播"完整流程（之前分散在 UserPanel 中）
 * - 切换后自动调用 userSettingsStore.loadForUser + reHydrateAfterPlatformSwitch
 * - 防止并发切换（同一时间只允许一次）
 */

import { create } from 'zustand';
import type { PlatformType, PlatformUserRecord, PlatformAccountRecord, UserSettingsRecord } from '../db/types';
import { loadSetting, saveSetting, setPlatformStoreRef } from './persist';
import { getDB } from '../db/database';

const ACTIVE_USER_SETTING_KEY = 'active-platform-user';

/** 当前平台上下文 */
export interface PlatformContext {
  /** 当前平台 */
  platform: PlatformType;
  /** 当前用户 ID (platform_users.id) */
  userId: string;
  /** 当前用户资料 */
  user: PlatformUserRecord;
  /** 当前平台账户凭证 */
  account: PlatformAccountRecord;
}

export interface PlatformStoreState {
  // ─── 状态 ───

  /** 当前活跃的平台上下文 */
  activeContext: PlatformContext | null;
  /** 所有已注册的平台用户 */
  registeredUsers: PlatformUserRecord[];
  /** 所有已注册的平台账户 */
  registeredAccounts: PlatformAccountRecord[];
  /** 是否已加载 */
  hydrated: boolean;
  /** 是否正在切换用户（防止并发） */
  switching: boolean;
  /** 切换错误 */
  switchError: string | null;

  // ─── 初始化 ───

  /** 从数据库加载平台用户数据 */
  hydrate: () => Promise<void>;

  // ─── 平台切换 ───

  /**
   * 切换到指定平台+用户
   * 自动完成：保存活跃 ID → 重新水合 userSettingsStore → 重新水合所有业务 Store
   */
  switchUser: (platform: PlatformType, platformUserId: string) => Promise<void>;
  /** 切换到默认用户 */
  switchToDefault: () => Promise<void>;

  // ─── 用户管理 ───

  /** 添加新平台用户（含凭证） */
  addUser: (user: PlatformUserRecord, account: PlatformAccountRecord) => Promise<void>;
  /** 更新用户资料 */
  updateUser: (userId: string, updates: Partial<PlatformUserRecord>) => Promise<void>;
  /** 移除用户（及其所有数据） */
  removeUser: (userId: string) => Promise<void>;
  /** 更新平台凭证 */
  updateAccount: (accountId: string, updates: Partial<PlatformAccountRecord>) => Promise<void>;

  // ─── 查询辅助 ───

  /** 获取指定平台的所有用户 */
  getUsersByPlatform: (platform: PlatformType) => PlatformUserRecord[];
  /** 获取当前平台的凭证 */
  getActiveAccount: () => PlatformAccountRecord | null;
  /** 是否有指定平台的用户 */
  hasPlatform: (platform: PlatformType) => boolean;
}

export const usePlatformStore = create<PlatformStoreState>((set, get) => {
  // 注入自身引用，让 persist.getActivePlatformContext 可以同步访问
  // 这是 ESM 下替代 require('./platformStore') 的合规做法
  const storeRef = { usePlatformStore: { getState: () => get() } };
  setPlatformStoreRef(storeRef);

  return {
    activeContext: null,
    registeredUsers: [],
    registeredAccounts: [],
    hydrated: false,
    switching: false,
    switchError: null,

    hydrate: async () => {
      try {
        const db = getDB();
        const users = await db.table('platform_users').toArray() as PlatformUserRecord[];
        const accounts = await db.table('platform_accounts').toArray() as PlatformAccountRecord[];

        // 读取上次活跃的用户 ID
        const lastActiveUserId = await loadSetting(ACTIVE_USER_SETTING_KEY) as string | null;

        let activeContext: PlatformContext | null = null;

        if (lastActiveUserId) {
          const user = users.find(u => u.id === lastActiveUserId);
          const account = accounts.find(a => a.id === lastActiveUserId);
          if (user && account) {
            activeContext = {
              platform: user.platform,
              userId: user.id,
              user,
              account,
            };
          }
        }

        // 如果没有上次活跃用户，使用默认账户
        if (!activeContext && accounts.length > 0) {
          const defaultAccount = accounts.find(a => a.isDefault) || accounts[0];
          const user = users.find(u => u.id === defaultAccount.userId);
          if (user) {
            activeContext = {
              platform: user.platform,
              userId: user.id,
              user,
              account: defaultAccount,
            };
          }
        }

        set({
          activeContext,
          registeredUsers: users,
          registeredAccounts: accounts,
          hydrated: true,
        });

        // hydrate 完成后，加载当前用户的 user_settings
        if (activeContext) {
          try {
            const { useUserSettingsStore, recordToMemory } = await import('./userSettingsStore');
            const record = await db.table('user_settings').get(activeContext.userId) as UserSettingsRecord | undefined;
            const mem = await recordToMemory(record, activeContext.platform, activeContext.userId);
            useUserSettingsStore.setState({ current: mem, hydrated: true, loadError: null });
          } catch (err) {
            console.warn('[PlatformStore] 加载 userSettingsStore 失败:', err);
          }
        }
      } catch (err) {
        console.warn('[PlatformStore] 加载平台数据失败:', err);
        set({ hydrated: true });
      }
    },

    switchUser: async (platform, platformUserId) => {
      // 防止并发切换
      if (get().switching) {
        console.warn('[PlatformStore] 已有切换任务在进行中，跳过本次');
        return;
      }

      set({ switching: true, switchError: null });
      try {
        const { registeredUsers, registeredAccounts } = get();
        const userId = `${platform}:${platformUserId}`;
        const user = registeredUsers.find(u => u.id === userId);
        const account = registeredAccounts.find(a => a.id === userId);

        if (!user || !account) {
          throw new Error(`用户 ${userId} 未注册`);
        }

        const now = Date.now();
        const context: PlatformContext = {
          platform,
          userId,
          user: { ...user, lastActiveAt: now },
          account,
        };

        set({ activeContext: context });
        await saveSetting(ACTIVE_USER_SETTING_KEY, userId);

        // 更新用户最后活跃时间
        await get().updateUser(userId, { lastActiveAt: now });

        // ─── 关键：切换后自动重新加载 user_settings ───
        // 这避免了之前"切换用户后必须手动调 reHydrate"的问题
        try {
          const { useUserSettingsStore, recordToMemory } = await import('./userSettingsStore');
          const db = getDB();
          const record = await db.table('user_settings').get(userId) as UserSettingsRecord | undefined;
          const mem = await recordToMemory(record, platform, userId);
          useUserSettingsStore.setState({ current: mem, hydrated: true, loadError: null });
        } catch (err) {
          console.warn('[PlatformStore] 切换后加载 userSettingsStore 失败:', err);
        }
        // ─── 关键：重新水合所有业务 Store ───
        // 之前这部分逻辑散落在 UserPanel / UserSelectionModal 中，现在统一收敛到 switchUser 内部
        try {
          const { reHydrateAfterPlatformSwitch } = await import('./index');
          await reHydrateAfterPlatformSwitch();
        } catch (err) {
          console.warn('[PlatformStore] 切换后 reHydrate 失败:', err);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        set({ switchError: msg });
        console.error('[PlatformStore] 切换用户失败:', err);
        throw err;
      } finally {
        set({ switching: false });
      }
    },

    switchToDefault: async () => {
      const { registeredAccounts } = get();
      const defaultAccount = registeredAccounts.find(a => a.isDefault);
      if (defaultAccount) {
        await get().switchUser(defaultAccount.platform, defaultAccount.platformUserId);
      }
    },

    addUser: async (user, account) => {
      const db = getDB();
      await db.table('platform_users').put(user);
      await db.table('platform_accounts').put(account);

      const users = [...get().registeredUsers, user];
      const accounts = [...get().registeredAccounts, account];
      set({ registeredUsers: users, registeredAccounts: accounts });

      // 同时初始化 user_settings 记录（明文默认 + 加密占位）
      try {
        const { useUserSettingsStore, getDefaultUserSettings, memoryToRecord } = await import('./userSettingsStore');
        const defaults = getDefaultUserSettings(user.platform, user.id);
        const record = await memoryToRecord(defaults, undefined);
        await db.table('user_settings').put(record);
        // 如果是第一个用户，自动设为活跃；切换会自动加载该用户的 settings
        if (users.length === 1) {
          await get().switchUser(user.platform, user.platformUserId);
        } else {
          // 仅刷新当前 store 中的 current（不影响已激活用户）
          void useUserSettingsStore;
        }
      } catch (err) {
        console.warn('[PlatformStore] 初始化 userSettingsStore 失败:', err);
        if (users.length === 1) {
          await get().switchUser(user.platform, user.platformUserId);
        }
      }    },

    updateUser: async (userId, updates) => {
      const db = getDB();
      const existing = await db.table('platform_users').get(userId) as PlatformUserRecord;
      if (!existing) return;

      const updated = { ...existing, ...updates, updatedAt: Date.now() };
      await db.table('platform_users').put(updated);

      const users = get().registeredUsers.map(u =>
        u.id === userId ? updated : u
      );
      set({ registeredUsers: users });

      // 如果是当前活跃用户，同步更新 context
      if (get().activeContext?.userId === userId) {
        set({
          activeContext: {
            ...get().activeContext!,
            user: updated,
          },
        });
      }
    },

    removeUser: async (userId) => {
      const db = getDB();

      // 解析 platform 和 userId（userId = `${platform}:${platformUserId}`）
      // 复合索引 [platform+userId] 的值是 [platform, userId（完整ID）]
      const colonIdx = userId.indexOf(':');
      const platform = colonIdx > 0 ? userId.slice(0, colonIdx) : userId;

      // 删除用户的所有业务数据（含 user_settings）
      // 注意：delisted_games 是全局共享数据，不按用户隔离，不在此清理
      const dataTables = [
        'games', 'transactions', 'playtime', 'wishlist', 'licenses',
        'collections', 'badges', 'friends', 'achievements',
        'local_games', 'playtime_sessions', 'family', 'career_cache',
        'price_alerts', 'card_prices',
      ];

      for (const tableName of dataTables) {
        try {
          // 使用 clearDexieByPlatform：按 [platform+userId] 复合索引精确删除
          // 索引值 = [platform, userId（完整ID）]，而非 userId.split(':')
          const table = db.table(tableName);
          const keys = await table
            .where('[platform+userId]')
            .equals([platform, userId])
            .primaryKeys();
          if (keys.length > 0) {
            await table.bulkDelete(keys);
          }
        } catch (err) {
          console.warn(`[PlatformStore] 删除 ${tableName} 中用户 ${userId} 数据失败:`, err);
        }
      }

      // user_settings 主键就是 userId，直接按主键删除
      try {
        await db.table('user_settings').delete(userId);
      } catch (err) {
        console.warn(`[PlatformStore] 删除 user_settings 中用户 ${userId} 数据失败:`, err);
      }

      // 删除用户和账户记录
      await db.table('platform_users').delete(userId);
      await db.table('platform_accounts').delete(userId);

      const users = get().registeredUsers.filter(u => u.id !== userId);
      const accounts = get().registeredAccounts.filter(a => a.id !== userId);
      set({ registeredUsers: users, registeredAccounts: accounts });

      // 如果删除的是当前活跃用户，切换到默认
      if (get().activeContext?.userId === userId) {
        set({ activeContext: null });
        // 清空 userSettingsStore 当前配置
        try {
          const { useUserSettingsStore } = await import('./userSettingsStore');
          useUserSettingsStore.setState({ current: null, hydrated: false, loadError: null });
        } catch {
          /* ignore */
        }
        if (accounts.length > 0) {
          await get().switchToDefault();
        }
      }
    },

    updateAccount: async (accountId, updates) => {
      const db = getDB();
      const existing = await db.table('platform_accounts').get(accountId) as PlatformAccountRecord;
      if (!existing) return;

      const updated = { ...existing, ...updates, updatedAt: Date.now() };
      await db.table('platform_accounts').put(updated);

      const accounts = get().registeredAccounts.map(a =>
        a.id === accountId ? updated : a
      );
      set({ registeredAccounts: accounts });
    },

    getUsersByPlatform: (platform) => {
      return get().registeredUsers.filter(u => u.platform === platform);
    },

    getActiveAccount: () => {
      return get().activeContext?.account ?? null;
    },

    hasPlatform: (platform) => {
      return get().registeredUsers.some(u => u.platform === platform);
    },
  };
});
