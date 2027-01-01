/**
 * Steam 报告解析服务
 *
 * 封装 @steam/data-core 的 Steam_Report 解析器，提供：
 * - parseSteamReport: 解析 Steam 官方消费报告 JSON
 * - extractCdkGames: 从交易/许可记录中提取 CDK 购买的游戏
 * - parseActivationHistory: 解析入库激活历史
 * - 统计计算（分类/月度分组等）
 */

import {
  parseSteamReport as coreParseSteamReport,
  extractCdkGames as coreExtractCdkGames,
  type UnifiedTransaction,
  type UnifiedLicense,
  type CdkGameEntry,
} from '@steam/data-core';

import type { TransactionRecord } from '../db/types';
import { makeTransactionUid } from './report-dedupe';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** 解析后的完整报告 */
export interface ParsedReport {
  transactions: TransactionRecord[];
  cdkGames: CdkGame[];
  activations: ActivationRecord[];
  stats: ReportStats;
}

/** CDK 购买的游戏条目 */
export interface CdkGame {
  name: string;
  date: string;
  price?: number;
  currency?: string;
}

/** 激活/入库记录 */
export interface ActivationRecord {
  date: string;
  name: string;
  type: string;
}

/** 报告统计数据 */
export interface ReportStats {
  totalTransactions: number;
  totalAmount: number;
  cdkCount: number;
  activationCount: number;
  categoryBreakdown: Record<string, number>;
  monthlyBreakdown: Record<string, number>;
}

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

/** 从金额字符串中提取数值 */
function extractAmount(text: string): number {
  if (!text) return 0;
  const match = text.match(/-?[\d,.]+/);
  if (!match) return 0;
  return parseFloat(match[0].replace(/,/g, '')) || 0;
}

/** 当前时间戳 */
function now(): number {
  return Date.now();
}

// ═══════════════════════════════════════════════════════
// 核心解析函数
// ═══════════════════════════════════════════════════════

/**
 * 解析 Steam 官方消费报告 JSON
 *
 * 从 Steam_Report 格式的 JSON 内容中提取：
 * - 消费交易记录 (TransactionRecord[])
 * - CDK/礼物游戏 (CdkGame[])
 * - 激活历史记录 (ActivationRecord[])
 * - 统计数据 (ReportStats)
 */
export function parseSteamReport(content: string): ParsedReport {
  const ts = now();

  // 委托 data-core 解析
  const report = coreParseSteamReport(content);

  // 将 UnifiedTransaction 转换为 TransactionRecord
  // 注意：uid 使用归一化的稳定哈希（跨模板去重），不再依赖自增计数器
  const transactions: TransactionRecord[] = report.histories.map((tx: UnifiedTransaction) => ({
    ...tx,
    uid: makeTransactionUid(tx),
    updatedAt: ts,
    source: 'steam-report' as const,
  }));

  // 提取 CDK 游戏
  const cdkGames = extractCdkGames(report.licenses);

  // 解析激活历史
  const activations = parseActivationFromLicenses(report.licenses);

  // 计算统计数据
  const stats = computeStats(transactions, cdkGames, activations);

  return { transactions, cdkGames, activations, stats };
}

/**
 * 从许可记录中提取 CDK 购买的游戏
 *
 * 筛选来源为"零售"或"礼物"的许可证，提取游戏名称与日期。
 * 支持 UnifiedLicense[] 和自定义输入格式。
 */
export function extractCdkGames(licenses: UnifiedLicense[]): CdkGame[] {
  const cdkEntries = coreExtractCdkGames(licenses);

  return cdkEntries.map((entry: CdkGameEntry) => ({
    name: entry.name,
    date: entry.date,
    price: undefined,
    currency: undefined,
  }));
}

/**
 * 解析入库/激活历史
 *
 * 从 Steam_Report 的许可证数据中解析激活记录。
 * 接受原始 JSON 字符串或已解析的许可证数组。
 */
export function parseActivationHistory(content: string): ActivationRecord[] {
  // 委托 data-core 解析完整 Steam_Report
  const report = coreParseSteamReport(content);
  return parseActivationFromLicenses(report.licenses);
}

// ═══════════════════════════════════════════════════════
// 内部辅助函数
// ═══════════════════════════════════════════════════════

/** 许可分类中文标签 */
const LICENSE_TYPE_LABELS: Record<string, string> = {
  store: '商店购买',
  retail: '零售 CDK',
  gift: '礼物赠送',
  free: '免费获取',
  other: '其他',
};

/** 从许可记录数组提取激活记录 */
function parseActivationFromLicenses(licenses: UnifiedLicense[]): ActivationRecord[] {
  return licenses.map((lic) => ({
    date: lic.date,
    name: lic.name,
    type: LICENSE_TYPE_LABELS[lic.category] || lic.categoryLabel || lic.category,
  }));
}

/** 计算报告统计 */
function computeStats(
  transactions: TransactionRecord[],
  cdkGames: CdkGame[],
  activations: ActivationRecord[],
): ReportStats {
  let totalAmount = 0;
  const categoryBreakdown: Record<string, number> = {};
  const monthlyBreakdown: Record<string, number> = {};

  for (const tx of transactions) {
    const amount = Math.abs(extractAmount(tx.total));
    totalAmount += amount;

    // 分类统计
    const cat = tx.category || 'other';
    categoryBreakdown[cat] = (categoryBreakdown[cat] || 0) + amount;

    // 月度统计
    const month = tx.date ? tx.date.substring(0, 7) : 'unknown';
    monthlyBreakdown[month] = (monthlyBreakdown[month] || 0) + amount;
  }

  // 四舍五入
  totalAmount = Math.round(totalAmount * 100) / 100;
  for (const key of Object.keys(categoryBreakdown)) {
    categoryBreakdown[key] = Math.round(categoryBreakdown[key] * 100) / 100;
  }
  for (const key of Object.keys(monthlyBreakdown)) {
    monthlyBreakdown[key] = Math.round(monthlyBreakdown[key] * 100) / 100;
  }

  return {
    totalTransactions: transactions.length,
    totalAmount,
    cdkCount: cdkGames.length,
    activationCount: activations.length,
    categoryBreakdown,
    monthlyBreakdown,
  };
}
