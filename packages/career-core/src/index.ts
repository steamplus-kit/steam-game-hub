/**
 * @steam/career-core — Steam 生涯报告核心逻辑
 *
 * 统一导出入口：数据归一化、UID 生成、去重、跨报告合并
 */

// ── 类型 ──
export type { TransactionLike, LicenseLike } from './types.js';

// ── 归一化函数 ──
export {
  fullWidthToHalfWidth,
  normalizeDate,
  normalizeAmount,
  normalizeItemKey,
  normalizeCategory,
  normalizeAction,
  detectCurrencyInline,
  DEDUPE_SYMBOL_MAP,
} from './normalize.js';

// ── UID 生成 ──
export { makeTransactionUid, makeLicenseUid } from './dedupe.js';

// ── 去重与合并 ──
export {
  dedupeTransactions,
  dedupeLicenses,
  mergeCrossReports,
} from './dedupe.js';
export type { DedupeResult, UnifiedReportEvent } from './dedupe.js';
