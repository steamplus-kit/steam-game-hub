/**
 * 通知服务数据提供者
 *
 * 三个 Provider 分别封装价格、愿望单、好友状态的数据获取，
 * 供触发器通过依赖注入使用。默认实现对接项目既有的：
 * - SteamClient.getAppDetailsSingle（商店详情含价格）
 * - Dexie prices / wishlist 表（历史价格与愿望单）
 * - FriendStatusMonitor（好友状态变更回调）
 *
 * 接口设计为最小集合，触发器只用到 Provider 暴露的方法。
 */

import { loadFromDexie } from '@/store/persist';
import type { PriceRecord, WishlistRecord } from '@/db/types';
import { getSteamClient } from '@/services/index';
import { getFriendStatusMonitor, type StatusChangeEvent } from '@/services/friend-status-monitor';
import { getFriendAchievementMonitor, type AchievementChangeEvent } from '@/services/friend-achievement-monitor';

// ============================================================
// 价格数据提供者
// ============================================================

/** 当前价格快照 */
export interface PriceSnapshot {
  appId: number;
  name: string;
  coverUrl?: string;
  /** 当前最终价（CNY 分制或元，与 Steam API 一致用分） */
  final: number;
  /** 原价 */
  initial: number;
  /** 折扣百分比 0-100 */
  discountPercent: number;
  currency: string;
}

/** 价格提供者接口 */
export interface PriceProvider {
  /** 获取关注/愿望单游戏的 appId 列表 */
  getTrackedAppIds(): Promise<number[]>;
  /** 获取某游戏当前价格快照（调用 Steam 商店 API） */
  fetchCurrent(appId: number): Promise<PriceSnapshot | null>;
  /** 获取 Dexie 中记录的上次价格（currentPrice，CNY 元） */
  getLastPrice(appId: number): Promise<number | null>;
  /** 获取 Dexie 中记录的史低价 */
  getHistoricalLow(appId: number): Promise<number | null>;
}

/**
 * 默认价格提供者
 *
 * - getTrackedAppIds 读取愿望单表（wishlist）的 appId 列表
 * - fetchCurrent 调用 SteamClient.getAppDetailsSingle 获取实时价格
 * - getLastPrice / getHistoricalLow 读取 Dexie prices 表
 *
 * 注意：Steam API 返回的 initial/final 单位取决于 currency，
 * CNY 时为分；Dexie PriceRecord.currentPrice 为元。触发器内统一转换。
 */
export function createPriceProvider(): PriceProvider {
  return {
    async getTrackedAppIds(): Promise<number[]> {
      const records = await loadFromDexie<WishlistRecord>('wishlist');
      return records.map((r) => r.appId);
    },

    async fetchCurrent(appId: number): Promise<PriceSnapshot | null> {
      try {
        const client = getSteamClient();
        // filters=price_overview,basic 只取价格与基础信息，减少响应体
        const details = await client.getAppDetailsSingle(appId, 'price_overview,basic');
        const data = details?.data;
        if (!data) return null;
        const po = data.price_overview;
        if (!po) return null;
        return {
          appId,
          name: data.name,
          coverUrl: data.header_image,
          // Steam API 价格为分，转为元
          final: po.final / 100,
          initial: po.initial / 100,
          discountPercent: po.discount_percent,
          currency: po.currency,
        };
      } catch (err) {
        console.warn(`[PriceProvider] 获取 ${appId} 价格失败:`, err);
        return null;
      }
    },

    async getLastPrice(appId: number): Promise<number | null> {
      const records = await loadFromDexie<PriceRecord>('prices');
      const rec = records.find((r) => r.appId === appId);
      return rec?.currentPrice ?? null;
    },

    async getHistoricalLow(appId: number): Promise<number | null> {
      const records = await loadFromDexie<PriceRecord>('prices');
      const rec = records.find((r) => r.appId === appId);
      return rec?.historicalLow ?? null;
    },
  };
}

// ============================================================
// 愿望单数据提供者（game-discount 触发器用）
// ============================================================

/** 愿望单项 */
export interface WishlistItem {
  appId: number;
  name?: string;
  priority?: number;
}

/** 愿望单提供者接口 */
export interface WishlistProvider {
  /** 获取愿望单列表 */
  getWishlist(): Promise<WishlistItem[]>;
  /** 获取愿望单 appId 集合（快速判断是否在愿望单） */
  getWishlistAppIds(): Promise<Set<number>>;
}

export function createWishlistProvider(): WishlistProvider {
  return {
    async getWishlist(): Promise<WishlistItem[]> {
      const records = await loadFromDexie<WishlistRecord>('wishlist');
      return records.map((r) => ({
        appId: r.appId,
        priority: r.priority,
      }));
    },

    async getWishlistAppIds(): Promise<Set<number>> {
      const records = await loadFromDexie<WishlistRecord>('wishlist');
      return new Set(records.map((r) => r.appId));
    },
  };
}

// ============================================================
// 好友状态提供者（friend-playing 触发器用）
// ============================================================

/**
 * 好友状态提供者接口
 *
 * 封装 FriendStatusMonitor 的 setOnStatusChange 回调为订阅式接口，
 * 触发器通过 subscribe 注册回调，返回取消函数。
 */
export interface FriendStatusProvider {
  /** 订阅好友状态变更事件 */
  subscribe(callback: (events: StatusChangeEvent[]) => void): () => void;
}

export function createFriendStatusProvider(): FriendStatusProvider {
  return {
    subscribe(callback: (events: StatusChangeEvent[]) => void): () => void {
      const monitor = getFriendStatusMonitor();
      monitor.setOnStatusChange(callback);
      // FriendStatusMonitor 的 setOnStatusChange 是覆盖式设置，
      // 取消时置空避免回调残留
      return () => {
        monitor.setOnStatusChange(() => {});
      };
    },
  };
}

// ============================================================
// 好友成就数据提供者（friend-achievement 触发器用）
// ============================================================

/**
 * 好友成就提供者接口
 *
 * 封装 FriendAchievementMonitor 的 setOnAchievementChange 回调为订阅式接口，
 * 触发器通过 subscribe 注册回调，返回取消函数。
 */
export interface FriendAchievementProvider {
  /** 订阅好友成就变更事件 */
  subscribe(callback: (events: AchievementChangeEvent[]) => void): () => void;
}

export function createFriendAchievementProvider(): FriendAchievementProvider {
  return {
    subscribe(callback: (events: AchievementChangeEvent[]) => void): () => void {
      const monitor = getFriendAchievementMonitor();
      monitor.setOnAchievementChange(callback);
      return () => {
        monitor.setOnAchievementChange(null);
      };
    },
  };
}
