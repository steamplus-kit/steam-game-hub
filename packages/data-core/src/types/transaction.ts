/**
 * 统一交易/消费历史类型定义
 */

import type { Payment, SplitInfo } from './common.js';

/** 交易类型 */
export type TransactionAction = '购买' | '退款' | '礼物购买' | '市场交易' | '游戏内购买' | '钱包充值' | '其他';

/** 交易分类 */
export type TransactionCategory = 'store' | 'market' | 'in_game' | 'wallet' | 'gift' | 'other';

/** 统一交易记录 */
export interface UnifiedTransaction {
  /** 日期 YYYY-MM-DD */
  date: string;
  /** 物品名称 */
  item: string;
  /** 操作类型（原始中文） */
  action: TransactionAction | string;
  /** 分类（标准化后） */
  category: TransactionCategory | string;
  /** 总金额（带货币符号的原始字符串） */
  total: string;
  /** 钱包变动 */
  walletChange: string;
  /** 支付方式列表 */
  payments: Payment[];
  /** 分割支付信息 */
  splitInfo?: SplitInfo;
  /** 检测到的货币代码 */
  currency?: string;
  /** 关联的 App ID（通过匹配引擎关联） */
  relatedAppId?: number;
  /** 匹配类型 */
  matchType?: 'exact' | 'fuzzy' | 'none';
}

/** Steam_Report 原始历史记录格式 */
export interface SteamReportHistoryRaw {
  date: string;
  item: string;
  type: string;
  payment: string;
  total: string;
  wallet_change: string;
  original_price?: string;
  discount?: string;
}

/** Steam_Report 账户信息 */
export interface SteamReportAccount {
  nickname: string;
  avatar_base64?: string;
}

/** Steam_Report 原始许可记录格式 */
export interface SteamReportLicenseRaw {
  date: string;
  item: string;
  method: string;
}

/** Steam_Report 完整格式 */
export interface SteamReportRaw {
  account?: SteamReportAccount;
  history?: SteamReportHistoryRaw[];
  licenses?: SteamReportLicenseRaw[];
}

/** 解析后的 Steam_Report */
export interface ParsedSteamReport {
  account?: SteamReportAccount;
  histories: UnifiedTransaction[];
  licenses: UnifiedLicense[];
  cdkGames?: CdkGameEntry[];
}

/** CDK/礼物游戏条目 */
export interface CdkGameEntry {
  id: string;
  name: string;
  date: string;
  acq: 'cdk' | 'gift';
  search_q: string;
  steamdb?: string;
}

/** 统一许可记录 */
export interface UnifiedLicense {
  /** 日期 YYYY-MM-DD */
  date: string;
  /** 物品名称 */
  name: string;
  /** 分类 */
  category: 'store' | 'retail' | 'gift' | 'free' | string;
  /** 分类标签（中文） */
  categoryLabel: string;
  /** 详情 */
  details: string;
  /** 关联的 App ID（通过匹配引擎关联） */
  relatedAppId?: number;
  /** 匹配类型 */
  matchType?: 'exact' | 'fuzzy' | 'none';
}
