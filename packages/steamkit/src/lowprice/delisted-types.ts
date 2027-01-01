/**
 * 绝版游戏数据类型（本地副本）
 *
 * 与 `@steam/data-core` 的 `src/types/delisted.ts` 保持结构一致。
 * steamkit 打包为独立离线包时不依赖其他 @steam/* 包，因此在此内联最小类型集。
 */

/** 下架类型 */
export type DelistType =
  | 'delisted'
  | 'purchase_disabled'
  | 'retail_only'
  | 'f2p_unavailable'
  | 'test_app';

/** 绝版游戏数据项 */
export interface DelistedGameData {
  /** Steam App ID */
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 下架类型 */
  delistType: DelistType;
  /** 下架时间（YYYY-MM 格式） */
  delistedAt: string;
  /** 拥有者占比（0-100） */
  ownerPercentage: number;
  /** 成就数量（可选） */
  achievementCount?: number;
  /** Keyshop 价格（可选，USD） */
  keyshopPrice?: number;
  /** 数据来源标识（可选） */
  source?: string;
  /** 数据抓取时间（ISO 8601，可选） */
  fetchedAt?: string;
}
