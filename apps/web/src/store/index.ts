import { useGameStore } from './gameStore';
import { useTransactionStore } from './transactionStore';
import { usePriceStore } from './priceStore';
import { useSettingsStore } from './settingsStore';
import { useAnalyticsStore } from './analyticsStore';
import { useBadgeStore } from './badgeStore';
import { useFriendsStore } from './friendsStore';
import { usePlayerStore } from './playerStore';
import { useIdleStore } from './idleStore';
import { useAchievementStore } from './achievementStore';
import { useReviewStore } from './reviewStore';
import { useRunningStatusStore } from './runningStatusStore';
import { useAppStatusStore } from './appStatusStore';
import { useDLCStore } from './dlcStore';
import { useFamilyStore } from './familyStore';
import { usePlaytimeStore } from './playtimeStore';
import { useLocalGameStore } from './localGameStore';
import { usePlatformStore } from './platformStore';
import { useUserSettingsStore } from './userSettingsStore';
import { useDelistedStore } from './delistedStore';
import { usePriceAlertStore } from './priceAlertStore';
import { useCardPriceStore } from './cardPriceStore';
import { useFriendMonitorStore } from './friendMonitorStore';
import { useNintendoStore } from './nintendoStore';
import {
  loadFromDexie, loadFromDexieByPlatform, bulkPutWithPlatform,
  loadSetting, saveSetting, bulkPutToDexie, clearDexieTable, deleteFromDexie,
  getActivePlatformContext, requirePlatformContext, clearDexieByPlatform,
  deleteFromDexieByPlatform, platformSettingKey, setPlatformStoreRef,
} from './persist';

export { useGameStore };
export type { GameStoreState, GameFilters } from './gameStore';
export { useTransactionStore };
export type { TransactionStoreState } from './transactionStore';
export { usePriceStore };
export type { PriceStoreState } from './priceStore';
export { useSettingsStore };
export type { SettingsStoreState, Settings } from './settingsStore';
export { useAnalyticsStore };
export type { AnalyticsStoreState, DashboardStats } from './analyticsStore';
export { useBadgeStore };
export type { BadgeStoreState } from './badgeStore';
export { useFriendsStore };
export type { FriendsStoreState } from './friendsStore';
export { usePlayerStore };
export type { PlayerStoreState } from './playerStore';
export { useIdleStore };
export type { IdleStoreState, IdleLogEntry, IdleLogType } from './idleStore';
export { useAchievementStore };
export type { AchievementStoreState, AchievementSyncProgress, AchievementSummary } from './achievementStore';
export { useReviewStore };
export type { ReviewStoreState } from './reviewStore';
export { useRunningStatusStore };
export type { RunningStatusStoreState } from './runningStatusStore';
export { useAppStatusStore };
export type { AppStatusStoreState } from './appStatusStore';
export { useDLCStore };
export type { DLCStoreState } from './dlcStore';
export { useFamilyStore };
export type { FamilyStoreState } from './familyStore';
export { usePlaytimeStore };
export type { PlaytimeStoreState, PlaytimeSummaryRecord, TotalPlaytimeStats } from './playtimeStore';
export * from './localGameStore';
export { usePlatformStore };
export type { PlatformStoreState, PlatformContext } from './platformStore';
export { useUserSettingsStore };
export type { UserSettingsStoreState, UserSettingsMemory } from './userSettingsStore';
export { useDelistedStore };
export type { DelistedStoreState, DelistedFilters } from './delistedStore';
export { usePriceAlertStore };
export type { PriceAlertStoreState } from './priceAlertStore';
export { useCardPriceStore };
export type { CardPriceStoreState, CardValueSummary, CardPriceSyncProgress } from './cardPriceStore';
export { useFriendMonitorStore };
export type { FriendMonitorStoreState } from './friendMonitorStore';
export { useNintendoStore };
export type { NintendoStoreState } from './nintendoStore';
export {
  loadFromDexie, loadFromDexieByPlatform, bulkPutWithPlatform,
  loadSetting, saveSetting, bulkPutToDexie, clearDexieTable, deleteFromDexie,
  getActivePlatformContext, requirePlatformContext, clearDexieByPlatform,
  deleteFromDexieByPlatform, platformSettingKey, setPlatformStoreRef,
};

export async function hydrateAllStores(): Promise<void> {
  // 先注入 platformStore 引用，再开始 hydrate（避免循环依赖）
  setPlatformStoreRef({ usePlatformStore: { getState: () => usePlatformStore.getState() } });

  // 关键：先水合 platformStore（决定 activeContext），其它 store 才能基于正确的 userId 加载
  await usePlatformStore.getState().hydrate().catch((err) => {
    console.warn('[hydrateAllStores] PlatformStore 水合失败:', err);
  });

  const stores = [
    { name: 'UserSettingsStore', fn: useUserSettingsStore.getState().hydrate },
    { name: 'GameStore', fn: useGameStore.getState().hydrate },
    { name: 'TransactionStore', fn: useTransactionStore.getState().hydrate },
    { name: 'PriceStore', fn: usePriceStore.getState().hydrate },
    { name: 'SettingsStore', fn: useSettingsStore.getState().hydrate },
    { name: 'BadgeStore', fn: useBadgeStore.getState().hydrate },
    { name: 'FriendsStore', fn: useFriendsStore.getState().hydrate },
    { name: 'PlayerStore', fn: usePlayerStore.getState().hydrate },
    { name: 'AchievementStore', fn: useAchievementStore.getState().hydrate },
    { name: 'ReviewStore', fn: useReviewStore.getState().hydrate },
    { name: 'RunningStatusStore', fn: useRunningStatusStore.getState().hydrate },
    { name: 'AppStatusStore', fn: useAppStatusStore.getState().initialize },
    { name: 'DLCStore', fn: useDLCStore.getState().hydrate },
    { name: 'FamilyStore', fn: useFamilyStore.getState().hydrate },
    { name: 'PlaytimeStore', fn: usePlaytimeStore.getState().hydrate },
    { name: 'LocalGameStore', fn: useLocalGameStore.getState().hydrate },
    { name: 'PriceAlertStore', fn: usePriceAlertStore.getState().hydrate },
    { name: 'CardPriceStore', fn: useCardPriceStore.getState().hydrate },
    { name: 'DelistedStore', fn: useDelistedStore.getState().hydrate },
    { name: 'NintendoStore', fn: useNintendoStore.getState().hydrate },
  ];

  const results = await Promise.allSettled(stores.map((s) => s.fn()));

  // 记录失败的 store，但不阻塞整体流程
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === 'rejected') {
      console.warn(`[hydrateAllStores] ${stores[i].name} 水合失败:`, r.reason);
    }
  }
}

/**
 * 平台/用户切换后重新水合所有业务 Store
 * 确保 UI 展示新用户的数据而非旧用户缓存
 *
 * 所有业务 Store 已迁移至 loadFromDexieByPlatform / bulkPutWithPlatform，
 * 按 [platform+userId] 复合索引精确过滤数据，实现真正的多平台多租户隔离。
 * 切换平台/用户时：1) 重置 hydrated 标志 → 2) 重新 hydrate 加载新用户数据。
 *
 * 注意：platformStore.switchUser 内部已经做了完整 reHydrate，
 * 这里仍然保留导出，方便特殊场景（如：单独重置业务 Store）调用。
 */
export async function reHydrateAfterPlatformSwitch(): Promise<void> {
  // 1) 重新注入引用（防止 platformStore 被重建）
  setPlatformStoreRef({ usePlatformStore: { getState: () => usePlatformStore.getState() } });

  // 2) 重新加载 userSettings（切换后必跑）
  try {
    await useUserSettingsStore.getState().hydrate();
  } catch (err) {
    console.warn('[reHydrateAfterPlatformSwitch] UserSettingsStore 失败:', err);
  }

  // 3) 重置所有业务 Store 的 hydrated 标志，强制重新加载
  const resetStores = [
    useGameStore, useTransactionStore, usePriceStore, useSettingsStore,
    useBadgeStore, useFriendsStore, usePlayerStore, useAchievementStore,
    useReviewStore, useRunningStatusStore, useDLCStore, useFamilyStore,
    usePlaytimeStore, useLocalGameStore, usePriceAlertStore, useCardPriceStore,
    useDelistedStore, useNintendoStore,
  ];

  for (const store of resetStores) {
    (store as { setState: (partial: Record<string, unknown>) => void }).setState({ hydrated: false });
  }

  // 4) 重新水合业务 Store（业务 store 内部读取 getActivePlatformContext 自动按新 userId 加载）
  const businessStores = [
    { name: 'GameStore', fn: useGameStore.getState().hydrate },
    { name: 'TransactionStore', fn: useTransactionStore.getState().hydrate },
    { name: 'PriceStore', fn: usePriceStore.getState().hydrate },
    { name: 'SettingsStore', fn: useSettingsStore.getState().hydrate },
    { name: 'BadgeStore', fn: useBadgeStore.getState().hydrate },
    { name: 'FriendsStore', fn: useFriendsStore.getState().hydrate },
    { name: 'PlayerStore', fn: usePlayerStore.getState().hydrate },
    { name: 'AchievementStore', fn: useAchievementStore.getState().hydrate },
    { name: 'ReviewStore', fn: useReviewStore.getState().hydrate },
    { name: 'RunningStatusStore', fn: useRunningStatusStore.getState().hydrate },
    { name: 'DLCStore', fn: useDLCStore.getState().hydrate },
    { name: 'FamilyStore', fn: useFamilyStore.getState().hydrate },
    { name: 'PlaytimeStore', fn: usePlaytimeStore.getState().hydrate },
    { name: 'LocalGameStore', fn: useLocalGameStore.getState().hydrate },
    { name: 'PriceAlertStore', fn: usePriceAlertStore.getState().hydrate },
    { name: 'CardPriceStore', fn: useCardPriceStore.getState().hydrate },
    { name: 'DelistedStore', fn: useDelistedStore.getState().hydrate },
    { name: 'NintendoStore', fn: useNintendoStore.getState().hydrate },
  ];

  const results = await Promise.allSettled(businessStores.map((s) => s.fn()));
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === 'rejected') {
      console.warn(`[reHydrateAfterPlatformSwitch] ${businessStores[i].name} 失败:`, r.reason);
    }
  }
}
