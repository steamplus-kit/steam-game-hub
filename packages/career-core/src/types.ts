/**
 * report-dedupe 所需的最小类型接口
 *
 * 设计原则：不依赖任何框架或数据库类型，
 * 只定义去重/归一化逻辑所需的字段子集。
 * 调用方（如 TransactionRecord）只需满足此接口即可。
 */

/** 交易记录的最小接口（用于去重） */
export interface TransactionLike {
  id?: number;
  uid?: string;
  date: string;
  item: string;
  total: string | number;
  action: string;
  category?: string;
  currency?: string;
  relatedAppId?: number;
  matchType?: string;
  updatedAt: number;
}

/** 许可证记录的最小接口（用于去重） */
export interface LicenseLike {
  id?: number;
  uid?: string;
  date: string;
  name: string;
  category: string;
  relatedAppId?: number;
  matchType?: string;
  updatedAt: number;
}
