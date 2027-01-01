/**
 * 绝版游戏类型定义
 *
 * 描述已从 Steam 下架或无法购买的游戏数据，
 * 主要供 delisted 页面与 game store 的绝版标记使用。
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

/** 绝版匹配结果 */
export interface DelistedMatchResult {
  /** 是否已绝版 */
  isDelisted: boolean;
  /** 绝版数据（仅当 isDelisted 为 true 时存在） */
  delistedData?: DelistedGameData;
}

/** 用户绝版游戏收藏统计 */
export interface UserDelistedCollection {
  /** 用户拥有的绝版游戏列表 */
  ownedDelistedGames: DelistedGameData[];
  /** 拥有数量 */
  ownedCount: number;
  /** 占游戏库百分比（0-100） */
  percentageOfLibrary: number;
  /** 最稀缺的前 N 款 */
  topScarcest: DelistedGameData[];
}

/** 下架类型中文标签 */
export const DELIST_TYPE_LABELS: Record<DelistType, string> = {
  delisted: '已下架',
  purchase_disabled: '停止购买',
  retail_only: '仅零售',
  f2p_unavailable: '免费不可用',
  test_app: '测试应用',
};

/** 下架类型稀缺度等级（1-5，越大越稀缺） */
export const DELIST_TYPE_SCARCITY: Record<DelistType, number> = {
  delisted: 5,
  purchase_disabled: 3,
  retail_only: 2,
  f2p_unavailable: 2,
  test_app: 1,
};
