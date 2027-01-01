/**
 * 内置触发器工厂
 *
 * 通过依赖注入组装四个内置触发器，参考 nice-today-web-2.0 的
 * createBuiltinTriggers(provider) 模式。
 *
 * 使用方式：
 * ```ts
 * const triggers = createBuiltinTriggers();
 * service.registerTriggers(triggers);
 * ```
 *
 * 工厂内部创建默认 Provider 实现（对接 SteamClient / Dexie / FriendStatusMonitor），
 * 也可通过 deps 参数注入自定义实现（测试用）。
 */

import { createPriceProvider, createFriendStatusProvider, createFriendAchievementProvider } from '../providers';
import { createPriceDropTrigger } from './priceDropTrigger';
import { createGameDiscountTrigger } from './gameDiscountTrigger';
import { createCardDropTrigger } from './cardDropTrigger';
import { createFriendPlayingTrigger } from './friendPlayingTrigger';
import { createFriendGameEndTrigger } from './friendGameEndTrigger';
import { createFriendStatusChangeTrigger } from './friendStatusChangeTrigger';
import { createFriendAchievementTrigger } from './friendAchievementTrigger';
import type { NotificationTrigger } from '@/types/notification';
import type {
  PriceProvider,
  WishlistProvider,
  FriendStatusProvider,
  FriendAchievementProvider,
} from '../providers';

export interface BuiltinTriggerDeps {
  /** 价格提供者（默认对接 SteamClient + Dexie） */
  priceProvider?: PriceProvider;
  /** 愿望单提供者（默认对接 Dexie wishlist 表） */
  wishlistProvider?: WishlistProvider;
  /** 好友状态提供者（默认对接 FriendStatusMonitor） */
  friendStatusProvider?: FriendStatusProvider;
  /** 好友成就提供者（默认对接 FriendAchievementMonitor） */
  friendAchievementProvider?: FriendAchievementProvider;
  /** 好友收藏判断函数（默认从 Dexie friends 表读取 favorite） */
  isFavoriteFriend?: (steamId: string) => Promise<boolean>;
}

/**
 * 创建内置触发器
 *
 * 返回顺序：price-drop, game-discount, card-drop, friend-playing,
 *           friend-game-end, friend-status, friend-achievement
 * 调度器注册时按此顺序，轮询型先于事件型启动。
 */
export function createBuiltinTriggers(deps: BuiltinTriggerDeps = {}): NotificationTrigger[] {
  const priceProvider = deps.priceProvider ?? createPriceProvider();
  const friendStatusProvider = deps.friendStatusProvider ?? createFriendStatusProvider();
  const friendAchievementProvider = deps.friendAchievementProvider ?? createFriendAchievementProvider();

  return [
    // 轮询型
    createPriceDropTrigger({ priceProvider }),
    createGameDiscountTrigger({ priceProvider }),
    // 事件型
    createCardDropTrigger(),
    createFriendPlayingTrigger({
      friendStatusProvider,
      isFavorite: deps.isFavoriteFriend,
    }),
    createFriendGameEndTrigger({
      friendStatusProvider,
      isFavorite: deps.isFavoriteFriend,
    }),
    createFriendStatusChangeTrigger({
      friendStatusProvider,
      isFavorite: deps.isFavoriteFriend,
    }),
    createFriendAchievementTrigger({
      friendAchievementProvider,
      isFavorite: deps.isFavoriteFriend,
    }),
  ];
}
