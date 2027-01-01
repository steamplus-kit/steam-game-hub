/**
 * 报表数据去重与归一化工具
 *
 * ⚠️ 此文件现在是从 @steam/career-core 的 re-export 层。
 * 所有纯逻辑已迁移到 packages/career-core/src/。
 * 此文件保留是为了向后兼容——所有现有的 import 路径无需修改。
 *
 * 新代码应直接从 @steam/career-core 导入：
 *   import { dedupeTransactions, makeTransactionUid } from '@steam/career-core';
 */

// ── 从 career-core re-export 所有公开 API ──

export {
  fullWidthToHalfWidth,
  normalizeDate,
  normalizeAmount,
  normalizeItemKey,
  normalizeCategory,
  normalizeAction,
  detectCurrencyInline,
  DEDUPE_SYMBOL_MAP,
  makeTransactionUid,
  makeLicenseUid,
  dedupeTransactions,
  dedupeLicenses,
  mergeCrossReports,
} from '@steam/career-core';

export type {
  DedupeResult,
  UnifiedReportEvent,
} from '@steam/career-core';

// ── 本地类型兼容：让现有代码的 TransactionRecord/LicenseRecord 参数继续工作 ──
// TransactionRecord 和 LicenseRecord 满足 career-core 的 TransactionLike/LicenseLike 接口，
// 所以函数签名兼容，无需额外适配代码。
