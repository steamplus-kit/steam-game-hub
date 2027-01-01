/**
 * 功能开关状态管理
 *
 * 提供运行时功能开关控制，支持：
 * 1. 用户自定义启用/禁用功能模块
 * 2. 实验性功能的独立开关
 * 3. 组件级和路由级的功能门控
 * 4. 持久化到 Dexie
 */

import { create } from 'zustand';
import type { FeatureId, FeatureFlags } from '@steam/shared';
import { DEFAULT_FEATURE_FLAGS } from '@steam/shared';
import { loadSetting, saveSetting } from './persist';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

interface FeatureFlagState {
  /** 功能开关配置 */
  flags: FeatureFlags;
  /** 是否已初始化 */
  hydrated: boolean;

  // ── 操作 ──

  /** 从持久化存储加载功能开关 */
  hydrate: () => Promise<void>;

  /** 检查某个功能是否启用 */
  isEnabled: (featureId: FeatureId) => boolean;

  /** 检查某个实验性功能是否启用 */
  isExperimentalEnabled: (featureId: FeatureId) => boolean;

  /** 启用功能 */
  enableFeature: (featureId: FeatureId) => void;

  /** 禁用功能 */
  disableFeature: (featureId: FeatureId) => void;

  /** 切换实验性功能 */
  toggleExperimental: (featureId: FeatureId) => void;

  /** 重置为默认配置 */
  resetToDefaults: () => void;

  /** 批量更新功能开关 */
  updateFlags: (flags: Partial<FeatureFlags>) => void;
}

// ═══════════════════════════════════════════════════════
// 持久化键
// ═══════════════════════════════════════════════════════

const STORAGE_KEY = 'feature-flags';

// ═══════════════════════════════════════════════════════
// Store 实现
// ═══════════════════════════════════════════════════════

export const useFeatureFlagStore = create<FeatureFlagState>((set, get) => ({
  flags: { ...DEFAULT_FEATURE_FLAGS },
  hydrated: false,

  // ── 初始化 ──
  hydrate: async () => {
    if (get().hydrated) return;

    try {
      const stored = await loadSetting<FeatureFlags>(STORAGE_KEY);
      if (stored && Array.isArray(stored.enabled)) {
        // 合并存储的配置与默认配置（确保新增的功能有默认值）
        const merged: FeatureFlags = {
          enabled: [...new Set([...stored.enabled, ...DEFAULT_FEATURE_FLAGS.enabled])],
          experimental: stored.experimental ?? DEFAULT_FEATURE_FLAGS.experimental,
        };
        set({ flags: merged, hydrated: true });
      } else {
        set({ hydrated: true });
      }
    } catch {
      set({ hydrated: true });
    }
  },

  // ── 查询 ──
  isEnabled: (featureId: FeatureId): boolean => {
    const { flags } = get();
    return flags.enabled.includes(featureId);
  },

  isExperimentalEnabled: (featureId: FeatureId): boolean => {
    const { flags } = get();
    // 实验性功能需要同时在 experimental 列表中且被显式启用
    return flags.experimental.includes(featureId) && flags.enabled.includes(featureId);
  },

  // ── 修改 ──
  enableFeature: (featureId: FeatureId) => {
    const { flags } = get();
    if (flags.enabled.includes(featureId)) return;

    const newFlags: FeatureFlags = {
      ...flags,
      enabled: [...flags.enabled, featureId],
    };
    set({ flags: newFlags });
    saveSetting(STORAGE_KEY, newFlags);
  },

  disableFeature: (featureId: FeatureId) => {
    const { flags } = get();
    const newFlags: FeatureFlags = {
      ...flags,
      enabled: flags.enabled.filter((id) => id !== featureId),
    };
    set({ flags: newFlags });
    saveSetting(STORAGE_KEY, newFlags);
  },

  toggleExperimental: (featureId: FeatureId) => {
    const { flags } = get();
    const isCurrentlyEnabled = flags.enabled.includes(featureId);

    const newEnabled = isCurrentlyEnabled
      ? flags.enabled.filter((id) => id !== featureId)
      : [...flags.enabled, featureId];

    const newFlags: FeatureFlags = {
      ...flags,
      enabled: newEnabled,
    };
    set({ flags: newFlags });
    saveSetting(STORAGE_KEY, newFlags);
  },

  resetToDefaults: () => {
    const newFlags = { ...DEFAULT_FEATURE_FLAGS };
    set({ flags: newFlags });
    saveSetting(STORAGE_KEY, newFlags);
  },

  updateFlags: (partial: Partial<FeatureFlags>) => {
    const { flags } = get();
    const newFlags: FeatureFlags = {
      enabled: partial.enabled ?? flags.enabled,
      experimental: partial.experimental ?? flags.experimental,
    };
    set({ flags: newFlags });
    saveSetting(STORAGE_KEY, newFlags);
  },
}));

// ═══════════════════════════════════════════════════════
// 便捷 Hooks
// ═══════════════════════════════════════════════════════

/**
 * 检查单个功能是否启用
 *
 * @example
 * ```tsx
 * const isEnabled = useFeatureFlag('card-farm');
 * if (!isEnabled) return null;
 * return <CardFarmPanel />;
 * ```
 */
export function useFeatureFlag(featureId: FeatureId): boolean {
  return useFeatureFlagStore((state) => state.flags.enabled.includes(featureId));
}

/**
 * 检查多个功能是否启用
 *
 * @example
 * ```tsx
 * const { cardFarm, playerStats } = useFeatureFlags(['card-farm', 'player-statistics']);
 * ```
 */
export function useFeatureFlags(featureIds: FeatureId[]): Record<FeatureId, boolean> {
  return useFeatureFlagStore((state) => {
    const result: Record<string, boolean> = {};
    for (const id of featureIds) {
      result[id] = state.flags.enabled.includes(id);
    }
    return result as Record<FeatureId, boolean>;
  });
}
