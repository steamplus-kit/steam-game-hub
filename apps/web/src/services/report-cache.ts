/**
 * 报表计算缓存
 *
 * 背景：
 * - 消费/入库页面的统计数据（总支出、月度趋势、分类占比等）每次重渲染都重算
 * - 数据量增加时（几千条交易）会触发明显的 useMemo 重算和 ECharts 重渲染
 * - 当导入新数据后，必须能立即失效并重算
 *
 * 策略：
 * - 把"计算结果 + 数据指纹"缓存到 Dexie 的 reportCache 表
 * - key = `${reportId}:${version}`，如 consumption:v1、library:v1
 * - version：消费报告用 transactions+licenses 数量+最后更新时间
 *   入库报告用 licenses 数量+最后更新时间
 * - 命中缓存：直接返回；未命中：调用 calculator 计算并写入
 * - 任何写操作（import/clear/dedupe）后只需失效（version 变化），下次读时自动重算
 *
 * 表结构：
 *   reportCache: key, dataHash, data (JSON), computedAt, expiresAt
 */

import { getDB } from '../db/database';
import type { TransactionRecord, LicenseRecord } from '../db/types';
import { getTauriInvoke } from '../lib/tauri';
import { mergeCrossReports, type UnifiedReportEvent } from './report-dedupe';
import { getRateToCNY } from './exchange-rate-service';

// ═══ 类型定义 ═══

/** 后端缓存记录（对应 Rust ReportStatsCacheRecord） */
export interface NativeReportCacheRecord {
  app_id?: number;
  stat_date: string;
  expense: number;
  inbound_status?: string;
  name?: string;
  action?: string;
  uids?: string;
  currency?: string;
  updated_at: number;
}

/** 消费报告计算结果 */
export interface ConsumptionReportResult {
  totalExpense: number;
  refundAmount: number;
  net: number;
  purchaseCount: number;
  refundCount: number;
  monthExpense: number;
  monthRefund: number;
  monthlyTrend: { months: string[]; values: number[] };
  categoryStats: Array<{ name: string; value: number }>;
  primaryCurrency: string | null;
  cdkGames: Array<{ name: string; date: string; category: string }>;
}

/** 入库报告计算结果 */
export interface LibraryReportResult {
  totalGames: number;
  totalLicenses: number;
  cdkCount: number;
  giftCount: number;
  storeCount: number;
  freeCount: number;
  sourceCounts: Record<string, number>;
  monthlyTrend: { months: string[]; values: number[] };
  monthGroups: Array<{ month: string; items: LicenseRecord[] }>;
}

/** 缓存条目 */
export interface ReportCacheEntry {
  /** 主键 = `${reportId}:${version}` */
  key: string;
  /** 报告 ID */
  reportId: string;
  /** 数据指纹 = 数据量 + 最后更新时间 */
  version: string;
  /** 计算结果（JSON） */
  data: unknown;
  /** 计算时间 */
  computedAt: number;
  /** 过期时间（默认 7 天后失效，强制重算） */
  expiresAt: number;
}

// ═══ 数据指纹 ═══

/** 消费报告数据指纹：交易数 + 许可证数 + 最后更新时间 */
export function makeConsumptionVersion(
  transactions: TransactionRecord[],
  licenses: LicenseRecord[],
): string {
  const txLatest = transactions.reduce((m, t) => Math.max(m, t.updatedAt || 0), 0);
  const licLatest = licenses.reduce((m, l) => Math.max(m, l.updatedAt || 0), 0);
  return `tx=${transactions.length},lic=${licenses.length},t=${txLatest},l=${licLatest}`;
}

/** 入库报告数据指纹：许可证数 + 最后更新时间 */
export function makeLibraryVersion(licenses: LicenseRecord[]): string {
  const latest = licenses.reduce((m, l) => Math.max(m, l.updatedAt || 0), 0);
  return `lic=${licenses.length},l=${latest}`;
}

// ═══ 工具函数 ═══

function nowMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * 从金额字符串集合中识别主要货币
 */
function detectPrimaryCurrency(transactions: TransactionRecord[]): string | null {
  const counts: Record<string, number> = {};
  for (const tx of transactions) {
    // 优先使用已检测的 currency 字段
    if (tx.currency) {
      counts[tx.currency] = (counts[tx.currency] || 0) + 1;
      continue;
    }
    const total = tx.total || '';
    const wallet = tx.walletChange || '';
    const text = `${total} ${wallet}`;
    const m = text.match(/¥|\$|€|£|₩|₽|₴|₸|₺|₹|R\$|₫|₪/);
    if (m) {
      const symbol = m[0];
      const symbolMap: Record<string, string> = {
        '¥': 'CNY', '$': 'USD', '€': 'EUR', '£': 'GBP', '₩': 'KRW', '₽': 'RUB',
        '₴': 'UAH', '₸': 'KZT', '₺': 'TRY', '₹': 'INR', 'R$': 'BRL', '₫': 'VND', '₪': 'ILS',
      };
      const code = symbolMap[symbol] || symbol;
      counts[code] = (counts[code] || 0) + 1;
    }
  }
  const sorted = Object.entries(counts).sort(([, a], [, b]) => b - a);
  return sorted[0]?.[0] || null;
}

const CATEGORY_LABELS: Record<string, string> = {
  store: '商店购买',
  in_game: '游戏内购买',
  market: '社区市场',
  wallet: '钱包充值',
  gift: '礼物赠送',
  other: '其他',
};

// ═══ 计算函数 ═══

/**
 * 将事件金额转换为 CNY
 * 如果汇率可用则转换，否则返回原始金额（降级处理）
 */
function toCNY(amount: number, currency?: string): number {
  if (!currency || currency === 'CNY' || currency === 'RMB') return amount;
  const rate = getRateToCNY(currency);
  if (rate === null || rate <= 0) return amount; // 降级：无汇率时按原始值
  return Math.round(amount * rate * 100) / 100;
}

/**
 * 计算消费报告统计（基于归一化事件流）
 * 所有金额统一转换为 CNY 进行汇总
 */
export function computeConsumptionReport(
  events: UnifiedReportEvent[],
  originalTransactions: TransactionRecord[],
): ConsumptionReportResult {
  let totalExpense = 0;
  let refundAmount = 0;
  let purchaseCount = 0;
  let refundCount = 0;
  let monthExpense = 0;
  let monthRefund = 0;
  const thisMonth = nowMonthKey();

  for (const event of events) {
    const rawAmount = Math.abs(event.amount);
    const amount = toCNY(rawAmount, event.currency);
    const action = event.action;
    const isRefund = action === '退款';
    const isWallet = action === '钱包充值';

    if (isRefund) {
      refundCount++;
      refundAmount += amount;
      if (event.date?.startsWith(thisMonth)) monthRefund += amount;
    } else if (!isWallet && action !== '入库') {
      totalExpense += amount;
      purchaseCount++;
      if (event.date?.startsWith(thisMonth)) monthExpense += amount;
    }
  }

  // 月度趋势（统一转换为 CNY）
  const monthly: Record<string, number> = {};
  for (const event of events) {
    const month = event.date?.substring(0, 7);
    if (!month) continue;
    const rawAmount = Math.abs(event.amount);
    monthly[month] = (monthly[month] || 0) + toCNY(rawAmount, event.currency);
  }
  const sortedMonths = Object.entries(monthly)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-24);
  const monthlyTrend = {
    months: sortedMonths.map(([m]) => m),
    values: sortedMonths.map(([, v]) => Math.round(v * 100) / 100),
  };

  // 分类统计（统一转换为 CNY）
  const cats: Record<string, number> = {};
  for (const event of events) {
    const cat = event.category || 'other';
    const rawAmount = Math.abs(event.amount);
    cats[cat] = (cats[cat] || 0) + toCNY(rawAmount, event.currency);
  }
  const categoryStats = Object.entries(cats)
    .map(([name, value]) => ({ name: CATEGORY_LABELS[name] || name, value: Math.round(value * 100) / 100 }))
    .sort((a, b) => b.value - a.value);

  // CDK 游戏（基于 License 维度）
  const cdkGames = events
    .filter(e => e.category === 'retail' || e.category === 'gift')
    .map(e => ({ name: e.name, date: e.date, category: e.category }))
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    totalExpense: Math.round(totalExpense * 100) / 100,
    refundAmount: Math.round(refundAmount * 100) / 100,
    net: Math.round((totalExpense - refundAmount) * 100) / 100,
    purchaseCount,
    refundCount,
    monthExpense: Math.round(monthExpense * 100) / 100,
    monthRefund: Math.round(monthRefund * 100) / 100,
    monthlyTrend,
    categoryStats,
    primaryCurrency: detectPrimaryCurrency(originalTransactions),
    cdkGames,
  };
}

// ═══ 原生持久化缓存逻辑 ═══

/**
 * 将去重后的事件全量同步到原生数据库
 */
export async function syncToNativeCache(events: UnifiedReportEvent[]) {
  const invoke = await getTauriInvoke();
  if (!invoke) return;

  const records: NativeReportCacheRecord[] = events.map(e => ({
    app_id: e.appId,
    stat_date: e.date,
    expense: e.amount,
    inbound_status: e.category,
    name: e.name,
    action: e.action,
    uids: e.uids.join(','),
    currency: e.currency,
    updated_at: Math.floor(Date.now() / 1000),
  }));

  try {
    await invoke('save_report_cache', { records });
    console.log(`[Cache] Successfully synced ${records.length} records to native DB.`);
  } catch (err) {
    console.error('[Cache] Failed to sync to native DB:', err);
  }
}

/**
 * 增量同步新记录到原生数据库
 */
export async function updateNativeCache(events: UnifiedReportEvent[]) {
  const invoke = await getTauriInvoke();
  if (!invoke) return;

  const records: NativeReportCacheRecord[] = events.map(e => ({
    app_id: e.appId,
    stat_date: e.date,
    expense: e.amount,
    inbound_status: e.category,
    name: e.name,
    action: e.action,
    uids: e.uids.join(','),
    currency: e.currency,
    updated_at: Math.floor(Date.now() / 1000),
  }));

  try {
    await invoke('update_report_cache', { records });
    console.log(`[Cache] Successfully updated ${records.length} incremental records to native DB.`);
  } catch (err) {
    console.error('[Cache] Failed to update native DB:', err);
  }
}

/**
 * 从原生数据库读取缓存并合并新数据
 */
export async function getMergedReportData(
  newTransactions: TransactionRecord[],
  newLicenses: LicenseRecord[]
): Promise<UnifiedReportEvent[]> {
  const invoke = await getTauriInvoke();
  if (!invoke) {
    // 非 Tauri 环境，回退到全量计算
    return mergeCrossReports(newTransactions, newLicenses);
  }

  try {
    // 1. 读取原生缓存
    const cachedRecords = await invoke('get_report_cache') as NativeReportCacheRecord[];
    
    // 2. 将缓存转换为事件格式
    const cachedEvents: UnifiedReportEvent[] = cachedRecords.map(r => ({
      appId: r.app_id,
      name: r.name || 'Unknown',
      date: r.stat_date,
      amount: r.expense,
      category: r.inbound_status || 'store',
      action: r.action || '购买',
      currency: r.currency,
      uids: r.uids?.split(',') || [],
    }));

    // 3. 如果没有新数据，直接返回缓存
    if (newTransactions.length === 0 && newLicenses.length === 0) {
      return cachedEvents;
    }

    // 4. 对新导入的数据进行去重合并
    const newEvents = mergeCrossReports(newTransactions, newLicenses);

    // 5. 执行增量合并逻辑：以 uid 追踪为准，过滤掉已存在于缓存中的记录
    const existingUids = new Set<string>();
    cachedEvents.forEach(e => e.uids.forEach(uid => existingUids.add(uid)));

    // 1. Separate truly new events from cached duplicates (no side effects)
    const filteredNewEvents = newEvents.filter(ne =>
      !ne.uids.some(uid => existingUids.has(uid))
    );

    // 2. incrementalEvents = filteredNewEvents (these are the truly new ones)
    const incrementalEvents = filteredNewEvents;

    if (incrementalEvents.length > 0) {
      // 写入增量到原生库
      await updateNativeCache(incrementalEvents);
      return [...cachedEvents, ...incrementalEvents].sort((a, b) => b.date.localeCompare(a.date));
    }

    return cachedEvents;
  } catch (err) {
    console.error('[Cache] Failed to get merged report data:', err);
    return mergeCrossReports(newTransactions, newLicenses);
  }
}

/**
 * 计算入库报告统计
 */
export function computeLibraryReport(
  licenses: LicenseRecord[],
  totalGamesFromStore: number,
): LibraryReportResult {
  const sourceCounts: Record<string, number> = {};
  let cdkCount = 0;
  let giftCount = 0;
  let storeCount = 0;
  let freeCount = 0;

  for (const lic of licenses) {
    const cat = lic.category || 'other';
    sourceCounts[cat] = (sourceCounts[cat] || 0) + 1;
    if (cat === 'retail') cdkCount++;
    else if (cat === 'gift') giftCount++;
    else if (cat === 'store') storeCount++;
    else if (cat === 'free') freeCount++;
  }

  // 月度趋势
  const monthly: Record<string, number> = {};
  for (const lic of licenses) {
    const month = lic.date?.substring(0, 7);
    if (!month) continue;
    monthly[month] = (monthly[month] || 0) + 1;
  }
  const sortedMonths = Object.entries(monthly)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-24);
  const monthlyTrend = {
    months: sortedMonths.map(([m]) => m),
    values: sortedMonths.map(([, v]) => v),
  };

  // 按月分组
  const groups: Record<string, LicenseRecord[]> = {};
  for (const lic of licenses) {
    const month = lic.date?.substring(0, 7) || 'unknown';
    if (!groups[month]) groups[month] = [];
    groups[month].push(lic);
  }
  for (const month of Object.keys(groups)) {
    groups[month].sort((a, b) => b.date.localeCompare(a.date));
  }
  const monthGroups = Object.entries(groups)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 12)
    .map(([month, items]) => ({ month, items }));

  return {
    totalGames: totalGamesFromStore,
    totalLicenses: licenses.length,
    cdkCount,
    giftCount,
    storeCount,
    freeCount,
    sourceCounts,
    monthlyTrend,
    monthGroups,
  };
}

// ═══ 缓存读写 ═══

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天

async function readCache<T>(reportId: string, version: string): Promise<T | null> {
  const db = getDB();
  const table = db.table('reportCache');
  const key = `${reportId}:${version}`;
  const entry = (await table.get(key)) as ReportCacheEntry | undefined;
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    await table.delete(key);
    return null;
  }
  if (entry.version !== version) return null;
  return entry.data as T;
}

async function writeCache<T>(
  reportId: string,
  version: string,
  data: T,
): Promise<void> {
  const db = getDB();
  const table = db.table('reportCache');
  const key = `${reportId}:${version}`;
  const now = Date.now();
  await table.put({
    key,
    reportId,
    version,
    data,
    computedAt: now,
    expiresAt: now + CACHE_TTL_MS,
  });
}

/**
 * 读取消费报告（命中缓存则直接返回）
 */
export async function getConsumptionReport(
  transactions: TransactionRecord[],
  licenses: LicenseRecord[],
): Promise<{ result: ConsumptionReportResult; cached: boolean }> {
  const version = makeConsumptionVersion(transactions, licenses);
  const cached = await readCache<ConsumptionReportResult>('consumption', version);
  if (cached) {
    return { result: cached, cached: true };
  }
  
  // 获取归一化后的去重事件流（包含原生缓存逻辑）
  const events = await getMergedReportData(transactions, licenses);
  
  const result = computeConsumptionReport(events, transactions);
  await writeCache('consumption', version, result);
  return { result, cached: false };
}

/**
 * 读取入库报告（命中缓存则直接返回）
 */
export async function getLibraryReport(
  licenses: LicenseRecord[],
  totalGamesFromStore: number,
): Promise<{ result: LibraryReportResult; cached: boolean }> {
  const version = makeLibraryVersion(licenses);
  const cached = await readCache<LibraryReportResult>('library', version);
  if (cached) {
    return { result: cached, cached: true };
  }
  const result = computeLibraryReport(licenses, totalGamesFromStore);
  await writeCache('library', version, result);
  return { result, cached: false };
}

/**
 * 清空所有报表缓存（不删除原始数据）
 * 用于回归测试 / 强制重算
 */
export async function clearReportCache(): Promise<number> {
  const db = getDB();
  const table = db.table('reportCache');
  const count = await table.count();
  await table.clear();
  return count;
}

/**
 * 查询缓存统计信息（调试用）
 */
export async function getReportCacheStats(): Promise<{
  count: number;
  entries: Array<{ reportId: string; version: string; computedAt: number }>;
}> {
  const db = getDB();
  const table = db.table('reportCache');
  const all = (await table.toArray()) as ReportCacheEntry[];
  return {
    count: all.length,
    entries: all.map((e) => ({
      reportId: e.reportId,
      version: e.version,
      computedAt: e.computedAt,
    })),
  };
}
