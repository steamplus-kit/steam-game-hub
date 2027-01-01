/**
 * Player Store — Steam 玩家资料状态管理
 *
 * 管理从 Steam API 同步的玩家资料数据。
 * 包含：steamid、昵称、头像、在线状态、个人资料URL等。
 */

import { create } from 'zustand';
import type { PlayerRecord } from '../db/types';
import { loadSetting, saveSetting, getActivePlatformContext, requirePlatformContext, platformSettingKey } from './persist';

const PLAYER_CACHE_KEY = 'sync-cached-player';

export interface PlayerStoreState {
  /** 当前玩家资料 */
  player: PlayerRecord | null;
  /** 是否已加载 */
  hydrated: boolean;

  /** 从缓存加载玩家资料 */
  hydrate: () => Promise<void>;
  /** 更新玩家资料 */
  updatePlayer: (player: PlayerRecord) => Promise<void>;
  /** 清空玩家资料 */
  clearAll: () => Promise<void>;
}

export const usePlayerStore = create<PlayerStoreState>((set) => ({
  player: null,
  hydrated: false,

  hydrate: async () => {
    try {
      const ctx = getActivePlatformContext();
      if (!ctx) {
        set({ hydrated: true });
        return;
      }
      const cached = await loadSetting(platformSettingKey(PLAYER_CACHE_KEY, ctx.platform, ctx.userId));
      if (cached && typeof cached === 'object') {
        set({ player: cached as PlayerRecord, hydrated: true });
      } else {
        set({ hydrated: true });
      }
    } catch {
      set({ hydrated: true });
    }
  },

  updatePlayer: async (player) => {
    const ctx = requirePlatformContext();
    const updated: PlayerRecord = {
      ...player,
      updatedAt: Date.now(),
    };
    set({ player: updated });
    await saveSetting(platformSettingKey(PLAYER_CACHE_KEY, ctx.platform, ctx.userId), updated);
  },

  clearAll: async () => {
    const ctx = requirePlatformContext();
    set({ player: null });
    await saveSetting(platformSettingKey(PLAYER_CACHE_KEY, ctx.platform, ctx.userId), null);
  },
}));
