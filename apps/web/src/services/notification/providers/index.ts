/**
 * 通知服务数据提供者层
 *
 * Provider 的作用（参考 nice-today-web-2.0 的 EnergyScoreProvider）：
 * - 依赖注入：解耦触发器与底层 Steam 客户端 / Dexie 的直接依赖
 * - 可测试性：单元测试可注入 mock 实现
 * - 灵活性：未来可替换数据源（如换用 ITAD 价格历史）
 *
 * 触发器通过 Provider 获取数据，而非直接调用 SteamClient 或读取 Dexie。
 */

export type {
  PriceProvider,
  WishlistProvider,
  FriendStatusProvider,
  FriendAchievementProvider,
} from './priceProvider';
export {
  createPriceProvider,
  createWishlistProvider,
  createFriendStatusProvider,
  createFriendAchievementProvider,
} from './priceProvider';
