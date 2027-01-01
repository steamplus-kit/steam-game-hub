/**
 * 消费分析服务 — 多货币支持
 *
 * 复用 @steam/data-core 的货币配置，为消费分析页面提供：
 * - parseAmount()                — 统一金额解析
 * - getCurrencySymbol()          — 获取货币符号
 * - getCurrencyFlag()            — 获取货币国旗
 * - getCurrencyChartColor()      — 获取货币图表色
 * - isMultiCurrency()            — 检测是否多货币数据
 * - filterByCurrency()           — 按货币筛选
 * - calculateMultiCurrencyBreakdown() — 多货币分组统计
 * - getResolvedPrimaryCurrency() — 自动检测主货币
 * - load/save/clearCurrencyPreference() — 主货币偏好持久化
 * - analyzeRegionCD()            — 转区冷却分析
 */

import {
  CURRENCY_CONFIG,
  getCurrencyInfo,
  getCurrencySymbol as coreGetCurrencySymbol,
  getCurrencyFlag as coreGetCurrencyFlag,
} from '@steam/data-core';

import type { TransactionRecord } from '../db/types';
import { convertToCNY } from './exchange-rate-service';

// ═══ 类型定义 ═══

export interface MultiCurrencyBreakdownEntry {
  currency: string;
  label: string;
  symbol: string;
  flag: string;
  totalExpense: number;
  count: number;
  percentageByCount: number;
  percentageByAmount: number;
}

export interface MultiCurrencyStats {
  isMulti: boolean;
  primaryCurrency: string;
  currencyBreakdown: MultiCurrencyBreakdownEntry[];
  totalCurrencies: number;
}

export interface RegionCDInfo {
  found: boolean;
  isFree: boolean;
  remainDays: number;
  elapsedDays: number;
  progress: number;
  changeDate: Date | null;
  expireDate: Date | null;
  currentCurrency: string | null;
  previousCurrency: string | null;
  conversionCount: number;
  allChanges: Array<{ date: Date; from: string | null; to: string }>;
}

// ═══ 常量 ═══

const CURRENCY_PREF_KEY = 'steam-hub-primary-currency';
const CD_DAYS = 90;

/** 货币图表色映射（每种货币分配独特颜色） */
const CURRENCY_CHART_COLORS: Record<string, string> = {
  CNY: '#e74c3c',
  USD: '#3b82f6',
  EUR: '#a855f7',
  GBP: '#f59e0b',
  JPY: '#ef4444',
  KRW: '#06b6d4',
  RUB: '#8b5cf6',
  TRY: '#f97316',
  BRL: '#10b981',
  ARS: '#6366f1',
  KZT: '#14b8a6',
  UAH: '#fbbf24',
  INR: '#ec4899',
  VND: '#84cc16',
  TWD: '#0ea5e9',
  HKD: '#d946ef',
  AUD: '#22c55e',
  CAD: '#dc2626',
  SGD: '#7c3aed',
  THB: '#059669',
  MYR: '#ea580c',
  IDR: '#2dd4bf',
  PHP: '#78716c',
  NZD: '#4ade80',
  PLN: '#fb923c',
  CZK: '#a78bfa',
  HUF: '#34d399',
  NOK: '#38bdf8',
  SEK: '#facc15',
  DKK: '#c084fc',
  CHF: '#f43f5e',
  CLP: '#a3e635',
  COP: '#fcd34d',
  PEN: '#fb7185',
  ZAR: '#818cf8',
  MXN: '#4ade80',
  ILS: '#60a5fa',
  AED: '#fbbf24',
  SAR: '#34d399',
  QAR: '#f472b6',
  EGP: '#c084fc',
};

// ═══ 金额解析 ═══

/**
 * 统一金额解析 — 支持多种货币格式
 * 处理: ¥68.00, $29.99, €19.99, -¥5.00, +₹ 186, 1.234,56 (欧洲格式) 等
 */
export function parseAmount(text: string): number {
  if (!text || typeof text !== 'string') return 0;

  // 移除括号注释（如 "(约 ¥45.00 CNY)"）
  const cleaned = text.replace(/\(约.*?CNY\)/g, '').trim();

  // 提取数值部分（含可选正负号）
  const match = cleaned.match(/[+\-−–]?[\d][\d.,]*/);
  if (!match) return 0;

  let numStr = match[0];

  // 处理欧洲格式 (1.234,56) 和标准格式 (1,234.56)
  if (numStr.includes('.') && numStr.includes(',')) {
    const lastDot = numStr.lastIndexOf('.');
    const lastComma = numStr.lastIndexOf(',');
    if (lastComma > lastDot) {
      // 欧洲格式：1.234,56 → 1234.56
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else {
      // 标准格式：1,234.56 → 1234.56
      numStr = numStr.replace(/,/g, '');
    }
  } else if (numStr.includes(',')) {
    // 只有逗号：判断是千分位还是小数
    if (/,[\d]{2}$/.test(numStr)) {
      numStr = numStr.replace(/,/g, '.');
    } else {
      numStr = numStr.replace(/,/g, '');
    }
  }

  return parseFloat(numStr) || 0;
}

/**
 * 安全解析日期
 */
export function safeParseDate(dateStr: string | undefined | null): Date | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * 从金额字符串中提取货币代码
 */
export function extractCurrencyCode(text: string): string | null {
  if (!text) return null;

  // 1. 匹配 ISO 4217 三位码
  const isoMatch = text.match(/\b([A-Z]{3})\b/);
  if (isoMatch && CURRENCY_CONFIG[isoMatch[1]]) {
    return isoMatch[1];
  }

  // 2. 匹配货币符号
  const symbolMap: Record<string, string> = {
    'CLP$': 'CLP', 'COL$': 'COP', 'Mex$': 'MXN', 'CDN$': 'CAD', 'ARS$': 'ARS',
    'NT$': 'TWD', 'HK$': 'HKD', 'NZ$': 'NZD', 'R$': 'BRL', 'A$': 'AUD', 'S$': 'SGD',
    'US$': 'USD', 'pуб': 'RUB',
    '€': 'EUR', '£': 'GBP', '₩': 'KRW', '₹': 'INR', '₫': 'VND', '₱': 'PHP',
    '฿': 'THB', '₽': 'RUB', '₺': 'TRY', '₴': 'UAH', '₸': 'KZT', '₪': 'ILS',
    'د.إ': 'AED', '﷼': 'SAR', 'E£': 'EGP', '₦': 'NGN', '₨': 'PKR', '৳': 'BDT',
  };

  // 按长度降序匹配，避免 $ 被先匹配
  const symbols = Object.keys(symbolMap).sort((a, b) => b.length - a.length);
  for (const symbol of symbols) {
    if (text.includes(symbol)) {
      return symbolMap[symbol];
    }
  }

  // ¥ 特殊处理：默认为 CNY（上下文无法区分 JPY）
  if (text.includes('¥')) return 'CNY';

  return null;
}

// ═══ 货币工具函数 ═══

/**
 * 获取货币符号（带 fallback）
 */
export function getCurrencySymbol(code: string): string {
  return coreGetCurrencySymbol(code);
}

/**
 * 获取货币国旗 emoji
 */
export function getCurrencyFlag(code: string): string {
  return coreGetCurrencyFlag(code);
}

/**
 * 获取货币中文名称
 */
export function getCurrencyLabel(code: string): string {
  const info = getCurrencyInfo(code);
  return info?.nameCn || code;
}

/**
 * 获取货币图表颜色
 */
export function getCurrencyChartColor(currency: string): string {
  return CURRENCY_CHART_COLORS[currency] || '#66c0f4';
}

/**
 * 格式化金额（带货币符号）
 */
export function formatAmount(amount: number, code: string): string {
  const info = getCurrencyInfo(code);
  if (!info) return `${amount.toFixed(2)}`;

  const decimals = info.decimal;
  const formatted = amount.toFixed(decimals);

  // 大数字简写
  if (Math.abs(amount) >= 10000) {
    const wan = amount / 10000;
    return `${info.symbol}${wan.toFixed(1)}万`;
  }

  return `${info.symbol}${formatted}`;
}

/**
 * 格式化金额（精确版，用于详情表格）
 */
export function formatAmountPrecise(amount: number, code: string): string {
  const info = getCurrencyInfo(code);
  if (!info) return `${amount.toFixed(2)}`;
  return `${info.symbol}${amount.toFixed(info.decimal)}`;
}

// ═══ 多货币分析 ═══

/**
 * 检测交易记录中是否涉及多种货币
 */
export function isMultiCurrency(transactions: TransactionRecord[]): boolean {
  const currencies = new Set<string>();
  for (const tx of transactions) {
    const currency = tx.currency || extractCurrencyCode(tx.total) || 'CNY';
    currencies.add(currency);
    if (currencies.size > 1) return true;
  }
  return false;
}

/**
 * 按货币筛选交易记录
 */
export function filterByCurrency(
  transactions: TransactionRecord[],
  currency: string,
): TransactionRecord[] {
  if (currency === 'ALL') return transactions;
  return transactions.filter((tx) => {
    const txCurrency = tx.currency || extractCurrencyCode(tx.total) || 'CNY';
    return txCurrency === currency;
  });
}

/**
 * 计算多货币分组统计
 * 使用汇率将所有金额转换为 CNY 来计算 percentageByAmount
 */
export function calculateMultiCurrencyBreakdown(
  transactions: TransactionRecord[],
): MultiCurrencyBreakdownEntry[] {
  const map = new Map<string, { totalExpense: number; totalExpenseCNY: number; count: number }>();

  for (const tx of transactions) {
    const currency = tx.currency || extractCurrencyCode(tx.total) || 'CNY';
    const amount = Math.abs(parseAmount(tx.total));
    const cnyAmount = convertToCNY(amount, currency) ?? amount;
    const existing = map.get(currency) || { totalExpense: 0, totalExpenseCNY: 0, count: 0 };
    existing.totalExpense += amount;
    existing.totalExpenseCNY += cnyAmount;
    existing.count++;
    map.set(currency, existing);
  }

  const totalCount = transactions.length;
  const totalCNY = Array.from(map.values()).reduce((s, d) => s + d.totalExpenseCNY, 0);

  return Array.from(map.entries())
    .map(([currency, data]) => ({
      currency,
      label: getCurrencyLabel(currency),
      symbol: getCurrencySymbol(currency),
      flag: getCurrencyFlag(currency),
      totalExpense: Math.round(data.totalExpense * 100) / 100,
      count: data.count,
      percentageByCount: totalCount > 0 ? (data.count / totalCount) * 100 : 0,
      percentageByAmount: totalCNY > 0 ? Math.round((data.totalExpenseCNY / totalCNY) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

/**
 * 获取多货币统计
 */
export function getMultiCurrencyStats(
  transactions: TransactionRecord[],
): MultiCurrencyStats {
  const breakdown = calculateMultiCurrencyBreakdown(transactions);
  return {
    isMulti: breakdown.length > 1,
    primaryCurrency: getResolvedPrimaryCurrency(transactions),
    currencyBreakdown: breakdown,
    totalCurrencies: breakdown.length,
  };
}

/**
 * 自动检测主货币（频率最高）
 */
export function getResolvedPrimaryCurrency(
  transactions: TransactionRecord[],
): string {
  const counts = new Map<string, number>();
  for (const tx of transactions) {
    const currency = tx.currency || extractCurrencyCode(tx.total) || 'CNY';
    counts.set(currency, (counts.get(currency) || 0) + 1);
  }

  let maxCount = 0;
  let primary = 'CNY';
  for (const [currency, count] of counts) {
    if (count > maxCount) {
      maxCount = count;
      primary = currency;
    }
  }
  return primary;
}

// ═══ 主货币偏好持久化 ═══

export function loadCurrencyPreference(): string {
  try {
    return localStorage.getItem(CURRENCY_PREF_KEY) || 'ALL';
  } catch {
    return 'ALL';
  }
}

export function saveCurrencyPreference(currency: string): void {
  try {
    localStorage.setItem(CURRENCY_PREF_KEY, currency);
  } catch {
    // silently fail
  }
}

export function clearCurrencyPreference(): void {
  try {
    localStorage.removeItem(CURRENCY_PREF_KEY);
  } catch {
    // silently fail
  }
}

// ═══ 转区 CD 分析 ═══

/**
 * 分析转区冷却期
 */
export function analyzeRegionCD(transactions: TransactionRecord[]): RegionCDInfo {
  const RE_CONVERT = /货币转换|貨幣轉換|Currency\s*Conversion/i;
  const RE_GIFT_CARD = /兑换数字礼物卡|兌換數字禮物卡|Redeem.*Gift/i;

  const conversionEvents = transactions
    .filter((tx) => RE_CONVERT.test(tx.item) && !RE_GIFT_CARD.test(tx.item))
    .map((tx) => ({
      date: safeParseDate(tx.date),
      from: extractPreviousCurrency(tx),
      to: tx.currency || extractCurrencyCode(tx.total) || 'CNY',
      raw: tx,
    }))
    .filter((e) => e.date !== null)
    .sort((a, b) => b.date!.getTime() - a.date!.getTime()) as Array<{
    date: Date;
    from: string | null;
    to: string;
    raw: TransactionRecord;
  }>;

  if (conversionEvents.length === 0) {
    return {
      found: false,
      isFree: true,
      remainDays: 0,
      elapsedDays: 0,
      progress: 100,
      changeDate: null,
      expireDate: null,
      currentCurrency: null,
      previousCurrency: null,
      conversionCount: 0,
      allChanges: [],
    };
  }

  const lastEvent = conversionEvents[0];
  const changeDate = lastEvent.date;
  const expireDate = new Date(changeDate);
  expireDate.setDate(expireDate.getDate() + CD_DAYS);

  const today = new Date();
  const elapsedDays = Math.floor((today.getTime() - changeDate.getTime()) / 86400000);
  const remainDays = Math.max(0, Math.ceil((expireDate.getTime() - today.getTime()) / 86400000));
  const isFree = remainDays <= 0;
  const progress = isFree ? 100 : Math.min(100, (elapsedDays / CD_DAYS) * 100);

  const allChanges = conversionEvents.map((e) => ({
    date: e.date as Date,
    from: e.from,
    to: e.to,
  }));

  return {
    found: true,
    isFree,
    remainDays,
    elapsedDays,
    progress: Math.round(progress * 10) / 10,
    changeDate,
    expireDate,
    currentCurrency: lastEvent.to,
    previousCurrency: lastEvent.from,
    conversionCount: conversionEvents.length,
    allChanges,
  };
}

/** 尝试从交易记录推断转区前的货币 */
function extractPreviousCurrency(tx: TransactionRecord): string | null {
  // 尝试从 item 或 total 中提取
  const itemCurrency = extractCurrencyCode(tx.item);
  const totalCurrency = extractCurrencyCode(tx.total);
  if (itemCurrency && totalCurrency && itemCurrency !== totalCurrency) {
    return itemCurrency;
  }
  return null;
}

// ═══ 送礼额度分析 ═══

export interface GiftAllowanceInfo {
  giftQuota: number;
  sentGiftTotal: number;
  remainingQuota: number;
  usageRate: number;
  storePurchaseTotal: number;
  refundTotal: number;
  sentGiftCount: number;
  storePurchaseCount: number;
  refundCount: number;
}

/**
 * 将交易金额转换为 CNY（无汇率时降级为原始值）
 */
function txToCNY(tx: TransactionRecord): number {
  const raw = Math.abs(parseAmount(tx.total));
  const currency = tx.currency || extractCurrencyCode(tx.total) || 'CNY';
  return convertToCNY(raw, currency) ?? raw;
}

/**
 * 计算送礼额度（所有金额统一为 CNY）
 */
export function calculateGiftAllowance(transactions: TransactionRecord[]): GiftAllowanceInfo {
  // 商店直购
  const storePurchases = transactions.filter(
    (tx) =>
      (tx.action === '购买' || tx.action === 'Purchase') &&
      (tx.category === 'store' || tx.category === '直购' || tx.category === '商店'),
  );
  const storePurchaseTotal = storePurchases.reduce((s, tx) => s + txToCNY(tx), 0);

  // 退款
  const refunds = transactions.filter(
    (tx) => tx.action === '退款' || tx.category === '退款' || tx.action === 'Refund',
  );
  const refundTotal = refunds.reduce((s, tx) => s + txToCNY(tx), 0);

  // 送礼额度 = 商店直购 - 退款
  const giftQuota = Math.max(0, storePurchaseTotal - refundTotal);

  // 已送礼（统一转换为 CNY）
  const sentGifts = transactions.filter(
    (tx) =>
      tx.category === 'gift' ||
      tx.action === '礼物购买' ||
      tx.action === 'Gift Purchase' ||
      tx.action === '送礼',
  );
  const sentGiftTotal = sentGifts.reduce((s, tx) => s + txToCNY(tx), 0);

  const remainingQuota = Math.max(0, giftQuota - sentGiftTotal);
  const usageRate = giftQuota > 0 ? (sentGiftTotal / giftQuota) * 100 : 0;

  return {
    giftQuota: Math.round(giftQuota * 100) / 100,
    sentGiftTotal: Math.round(sentGiftTotal * 100) / 100,
    remainingQuota: Math.round(remainingQuota * 100) / 100,
    usageRate: Math.round(usageRate * 10) / 10,
    storePurchaseTotal: Math.round(storePurchaseTotal * 100) / 100,
    refundTotal: Math.round(refundTotal * 100) / 100,
    sentGiftCount: sentGifts.length,
    storePurchaseCount: storePurchases.length,
    refundCount: refunds.length,
  };
}

// ═══ 区域消费分布分析 ═══

export interface RegionSpendingBreakdown {
  currency: string;
  flag: string;
  label: string;
  totalSpending: number;
  transactionCount: number;
  percentage: number;
  dateRange: { first: string; last: string };
}

/**
 * 计算各区域消费分布统计
 *
 * 按货币分组统计消费金额和笔数，并计算每个区域的时间跨度。
 * 金额统一转换为 CNY 进行占比计算。
 */
export function calculateRegionSpendingBreakdown(
  transactions: TransactionRecord[],
): RegionSpendingBreakdown[] {
  if (transactions.length === 0) return [];

  const map = new Map<string, {
    totalSpending: number;
    totalSpendingCNY: number;
    count: number;
    firstDate: string;
    lastDate: string;
  }>();

  let grandTotalCNY = 0;

  for (const tx of transactions) {
    // 跳过退款和钱包充值
    const action = tx.action || '';
    if (action === '退款' || action === 'Refund' || action === '钱包充值') continue;

    const currency = tx.currency || extractCurrencyCode(tx.total) || 'CNY';
    const rawAmount = Math.abs(parseAmount(tx.total));
    const cnyAmount = convertToCNY(rawAmount, currency) ?? rawAmount;
    grandTotalCNY += cnyAmount;

    const existing = map.get(currency);
    const dateStr = tx.date || '';

    if (existing) {
      existing.totalSpending += rawAmount;
      existing.totalSpendingCNY += cnyAmount;
      existing.count++;
      if (dateStr && dateStr < existing.firstDate) existing.firstDate = dateStr;
      if (dateStr && dateStr > existing.lastDate) existing.lastDate = dateStr;
    } else {
      map.set(currency, {
        totalSpending: rawAmount,
        totalSpendingCNY: cnyAmount,
        count: 1,
        firstDate: dateStr,
        lastDate: dateStr,
      });
    }
  }

  return Array.from(map.entries())
    .map(([currency, data]) => ({
      currency,
      flag: getCurrencyFlag(currency),
      label: getCurrencyLabel(currency),
      totalSpending: Math.round(data.totalSpending * 100) / 100,
      transactionCount: data.count,
      percentage: grandTotalCNY > 0
        ? Math.round((data.totalSpendingCNY / grandTotalCNY) * 1000) / 10
        : 0,
      dateRange: { first: data.firstDate, last: data.lastDate },
    }))
    .sort((a, b) => b.totalSpending - a.totalSpending);
}
