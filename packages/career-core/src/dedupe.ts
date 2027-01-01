/**
 * 去重与跨报告合并逻辑
 *
 * 关键问题：
 * - 同一份 Steam 报告可被不同模板（Steam_Report JSON / CSV / steam-analytics JSON）
 *   多次导入，原始数据可能存在大小写/空格差异
 * - 同一天、同一款游戏、同一种来源（CDK/礼物/商店）一般不会重复入库，
 *   退款审核也需要时间，当天入库只可能因为「导入重复」导致
 * - 数据库中可能已积累历史重复数据，需要修复工具
 *
 * 设计原则：
 * - 用「归一化后的关键字段」生成稳定 uid，跨模板/跨来源均可识别同一笔记录
 * - uid = `${normalizedDate}|${normalizedItemKey}|${source}|${signAmount}`
 * - 不在 uid 中保留货币符号（避免 "¥32.80" vs "32.80元" 误判）
 * - 不在 uid 中保留 store vs retail vs gift 等（因为同一游戏的入库来源可能跨模板）
 *   —— 但保留 action / category 以区分购买/退款
 */

import {
  normalizeDate,
  normalizeAmount,
  normalizeItemKey,
  normalizeCategory,
  normalizeAction,
  detectCurrencyInline,
} from './normalize.js';
import type { TransactionLike, LicenseLike } from './types.js';

// ═══ uid 生成（稳定、可识别） ═══

/**
 * 交易记录 uid：归一化日期 + 归一化物品 + 动作 + 金额（保留正负号以区分退款）
 * 不含 category（同一游戏可能跨类型归一化）
 */
export function makeTransactionUid(t: {
  date: string;
  item: string;
  action: string;
  total: string | number;
  relatedAppId?: number;
}): string {
  const d = normalizeDate(t.date);
  const k = normalizeItemKey(t.item);
  const a = normalizeAction(t.action);
  const amt = normalizeAmount(t.total);
  // 优先使用 appId 作为标识，如果没有则使用归一化后的名称
  const idPart = t.relatedAppId ? `app:${t.relatedAppId}` : `name:${k}`;
  return `tx:${d}|${idPart}|${a}|${amt.toFixed(2)}`;
}

/**
 * 许可证 uid：归一化日期 + 归一化物品 + 归一化分类
 * 同一款游戏同一天不会重复入库（退款不计入），所以不需要 action 维度
 */
export function makeLicenseUid(l: {
  date: string;
  name: string;
  category: string;
  relatedAppId?: number;
}): string {
  const d = normalizeDate(l.date);
  const k = normalizeItemKey(l.name);
  const c = normalizeCategory(l.category);
  // 优先使用 appId 作为标识，如果没有则使用归一化后的名称
  const idPart = l.relatedAppId ? `app:${l.relatedAppId}` : `name:${k}`;
  return `lic:${d}|${idPart}|${c}`;
}

// ═══ 存量数据去重 ═══

export interface DedupeResult<T> {
  /** 去重后的数据 */
  unique: T[];
  /** 被合并的重复记录（用于诊断） */
  duplicates: Array<{ primary: T; dups: T[] }>;
  /** 节省的记录数 */
  removed: number;
}

/**
 * 消费记录去重
 *
 * 规则：同一天 + 同一物品 + 同一动作 + 同一金额 视为同一条
 * - 保留最早 updatedAt 的版本（视为首次有效数据）
 * - 合并的重复项中若有 relatedAppId，补全到主记录
 */
export function dedupeTransactions(records: TransactionLike[]): DedupeResult<TransactionLike> {
  const map = new Map<string, { primary: TransactionLike; dups: TransactionLike[] }>();

  for (const r of records) {
    // 去重键忽略 relatedAppId：同一笔交易可能一次导入有 appId、一次没有，
    // 二者必须归到同一组，再由下面的合并逻辑补全 relatedAppId。
    const uid = makeTransactionUid({ ...r, relatedAppId: undefined });
    const existing = map.get(uid);
    if (!existing) {
      map.set(uid, { primary: r, dups: [] });
    } else {
      // 保留最早 updatedAt 的版本作为主
      if (r.updatedAt < existing.primary.updatedAt) {
        existing.dups.push(existing.primary);
        existing.primary = r;
      } else {
        existing.dups.push(r);
      }
    }
  }

  const unique: TransactionLike[] = [];
  const duplicates: Array<{ primary: TransactionLike; dups: TransactionLike[] }> = [];

  for (const { primary, dups } of map.values()) {
    // 把 dups 中的相关字段补全到 primary
    for (const dup of dups) {
      if (!primary.relatedAppId && dup.relatedAppId) {
        primary.relatedAppId = dup.relatedAppId;
      }
      if (primary.matchType === 'none' && dup.matchType && dup.matchType !== 'none') {
        primary.matchType = dup.matchType;
      }
    }
    // 用稳定 uid 覆盖旧 uid
    primary.uid = makeTransactionUid(primary);
    unique.push(primary);
    if (dups.length > 0) duplicates.push({ primary, dups });
  }

  return {
    unique,
    duplicates,
    removed: records.length - unique.length,
  };
}

/**
 * 入库记录去重
 *
 * 规则：同一天 + 同一物品 + 同一分类 视为同一条
 * 注意：保留所有分类（store/retail/gift/free）的记录，但同分类内不重复
 */
export function dedupeLicenses(records: LicenseLike[]): DedupeResult<LicenseLike> {
  const map = new Map<string, { primary: LicenseLike; dups: LicenseLike[] }>();

  for (const r of records) {
    const uid = makeLicenseUid(r);
    const existing = map.get(uid);
    if (!existing) {
      map.set(uid, { primary: r, dups: [] });
    } else {
      if (r.updatedAt < existing.primary.updatedAt) {
        existing.dups.push(existing.primary);
        existing.primary = r;
      } else {
        existing.dups.push(r);
      }
    }
  }

  const unique: LicenseLike[] = [];
  const duplicates: Array<{ primary: LicenseLike; dups: LicenseLike[] }> = [];

  for (const { primary, dups } of map.values()) {
    for (const dup of dups) {
      if (!primary.relatedAppId && dup.relatedAppId) {
        primary.relatedAppId = dup.relatedAppId;
      }
    }
    primary.uid = makeLicenseUid(primary);
    unique.push(primary);
    if (dups.length > 0) duplicates.push({ primary, dups });
  }

  return {
    unique,
    duplicates,
    removed: records.length - unique.length,
  };
}

// ═══ 跨报告去重 ═══

/**
 * 跨报告归一化事件
 */
export interface UnifiedReportEvent {
  /** 核心标识：AppID */
  appId?: number;
  /** 物品名称 */
  name: string;
  /** 日期 (YYYY-MM-DD) */
  date: string;
  /** 金额 (数值) */
  amount: number;
  /** 分类 (store/retail/gift/free/etc) */
  category: string;
  /** 动作 (购买/退款/钱包充值等) */
  action: string;
  /** ISO 4217 货币代码 (CNY/INR/USD/...) */
  currency?: string;
  /** 原始记录 ID (可选) */
  txId?: number;
  licId?: number;
  /** 原始 uid 追踪 */
  uids: string[];
}

/**
 * 跨报告去重逻辑
 *
 * 目标：将 TransactionLike 和 LicenseLike 合并为统一的事件流
 * 规则：
 * 1. 同一 appid + 同一日期：
 *    - 如果有 License (store/retail/gift) 且有 Transaction (购买)，则合并，保留 Transaction 的金额
 *    - 如果有多笔 Transaction 且金额不同，视为「多笔小额交易」（如 DLC 或内购），不合并
 *    - 如果有多笔 Transaction 且金额相同，视为「重复导入」，合并
 * 2. 如果没有 appid，则降级为「归一化名称」匹配
 */
export function mergeCrossReports(
  transactions: TransactionLike[],
  licenses: LicenseLike[],
): UnifiedReportEvent[] {
  const events: UnifiedReportEvent[] = [];

  // 1. 先将所有交易转换为事件
  const txMap = new Map<string, UnifiedReportEvent[]>();

  for (const tx of transactions) {
    const d = normalizeDate(tx.date);
    const idPart = tx.relatedAppId ? `app:${tx.relatedAppId}` : `name:${normalizeItemKey(tx.item)}`;
    const key = `${d}|${idPart}`;

    const event: UnifiedReportEvent = {
      appId: tx.relatedAppId,
      name: tx.item,
      date: d,
      amount: normalizeAmount(tx.total),
      category: tx.category || 'store',
      action: normalizeAction(tx.action),
      currency: tx.currency || detectCurrencyInline(String(tx.total)) || 'CNY',
      txId: tx.id,
      uids: [tx.uid || makeTransactionUid(tx)],
    };

    const existing = txMap.get(key) || [];
    // 检查是否是完全重复的交易（日期+物品+动作+金额都相同）
    const isDuplicate = existing.some(e =>
      e.action === event.action &&
      Math.abs(e.amount - event.amount) < 0.01
    );

    if (!isDuplicate) {
      existing.push(event);
      txMap.set(key, existing);
    } else {
      // 如果是重复，则把 uid 合并进去
      const dup = existing.find(e => e.action === event.action && Math.abs(e.amount - event.amount) < 0.01);
      if (dup) dup.uids.push(...event.uids);
    }
  }

  // 2. 将许可证合并到事件中，或者创建新事件

  for (const lic of licenses) {
    const d = normalizeDate(lic.date);
    const idPart = lic.relatedAppId ? `app:${lic.relatedAppId}` : `name:${normalizeItemKey(lic.name)}`;
    const key = `${d}|${idPart}`;
    const uid = lic.uid || makeLicenseUid(lic);

    const existingEvents = txMap.get(key);

    if (existingEvents && existingEvents.length > 0) {
      // 找到最匹配的一个事件（通常是「购买」动作）
      let bestMatch = existingEvents.find(e => e.action === '购买' || e.action === 'Purchase');
      if (!bestMatch) bestMatch = existingEvents[0];

      bestMatch.licId = lic.id;
      bestMatch.category = normalizeCategory(lic.category);
      bestMatch.uids.push(uid);
    } else {
      // 没有对应的交易记录，创建纯许可证事件（金额为 0）
      events.push({
        appId: lic.relatedAppId,
        name: lic.name,
        date: d,
        amount: 0,
        category: normalizeCategory(lic.category),
        action: '入库',
        licId: lic.id,
        uids: [uid],
      });
    }
  }

  // 3. 收集所有事件
  for (const txEvents of txMap.values()) {
    events.push(...txEvents);
  }

  return events.sort((a, b) => b.date.localeCompare(a.date));
}
