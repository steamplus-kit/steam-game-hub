/**
 * 统一交易/消费历史导入器
 * 支持 Steam_Report JSON、普通 JSON、CSV 等格式
 */

import type { UnifiedTransaction, UnifiedLicense, SteamReportRaw, SteamReportHistoryRaw, SteamReportLicenseRaw, ParsedSteamReport, CdkGameEntry } from '../types/transaction.js';
import type { ParseResult } from '../types/common.js';
import { parseCSV, isHistoryCSV, isLicenseCSV } from '../parsers/csv.js';
import { safeParseJSON } from '../parsers/json.js';
import { isSteamReportFormat } from '../parsers/detector.js';

/** 交易类型映射表 */
const TYPE_TO_ACTION: Record<string, string> = {
  '购买': '购买',
  '礼物购买': '礼物购买',
  '退款': '退款',
  '游戏内购买': '游戏内购买',
  '市场交易': '市场交易',
  '钱包充值': '钱包充值',
};

/** 交易分类映射表 */
const TYPE_TO_CATEGORY: Record<string, string> = {
  // action 中文
  '购买': 'store',
  '礼物购买': 'gift',
  '退款': 'store',
  '游戏内购买': 'in_game',
  '市场交易': 'market',
  '钱包充值': 'wallet',
  // 原始 category 中文（如 Steam History Array 格式的 "直购"/"卖出"/"充值"）
  '直购': 'store',
  '商店': 'store',
  '商店购买': 'store',
  '礼物': 'gift',
  '礼物赠送': 'gift',
  '内购': 'in_game',
  '游戏内': 'in_game',
  '市场': 'market',
  '社区市场': 'market',
  '充值': 'wallet',
  '钱包': 'wallet',
  '卖出': 'market',
  '买入': 'market',
  // 英文
  'Store': 'store',
  'Store Purchase': 'store',
  'Gift': 'gift',
  'In-game': 'in_game',
  'In-game Purchase': 'in_game',
  'Market': 'market',
  'Wallet': 'wallet',
  'Refund': 'store',
};

/**
 * 归一化交易分类（支持 action 和 category 两种输入）
 */
function normalizeCategory(input: string): string {
  if (!input) return 'other';
  const cleaned = normalizeType(input);
  // 优先精确匹配
  if (TYPE_TO_CATEGORY[cleaned]) return TYPE_TO_CATEGORY[cleaned];
  // 尝试直接匹配（用户填的可能是 category 而非 action）
  if (TYPE_TO_CATEGORY[input]) return TYPE_TO_CATEGORY[input];
  // 关键字模糊匹配
  if (/退款|退货|return|refund/i.test(input)) return 'store';
  if (/充值|钱包|wallet|topup/i.test(input)) return 'wallet';
  if (/礼物|gift/i.test(input)) return 'gift';
  if (/市场|market|卖出|买入/i.test(input)) return 'market';
  if (/内购|游戏内|in.?game/i.test(input)) return 'in_game';
  if (/商店|直购|store/i.test(input)) return 'store';
  return 'other';
}

/** 许可分类映射表 */
const METHOD_TO_CATEGORY: Record<string, string> = {
  'Steam 商店': 'store',
  '零售': 'retail',
  '免费赠送': 'free',
  '礼物': 'gift',
  'Steam Store': 'store',
  'Retail': 'retail',
  'Free': 'free',
  'Gift': 'gift',
};

/**
 * 归一化交易类型（处理带数量前缀的情况）
 */
function normalizeType(type: string): string {
  if (!type) return '其他';

  // 移除数量前缀，如 "3 市场交易" -> "市场交易"
  const cleaned = type.replace(/^\d+\s+/, '').trim();

  return TYPE_TO_ACTION[cleaned] || cleaned;
}

/**
 * 从金额字符串提取货币代码
 */
function extractCurrency(text: string): string | null {
  if (!text) return null;

  // ISO 4217 货币代码检测
  const isoMatch = text.match(/^([A-Z]{3})\s/);
  if (isoMatch) return isoMatch[1];

  // 货币符号映射
  const symbolMap: Record<string, string> = {
    '¥': 'CNY',
    '$': 'USD',
    '€': 'EUR',
    '£': 'GBP',
    '₩': 'KRW',
    '₽': 'RUB',
    '₴': 'UAH',
    '₸': 'KZT',
    '₺': 'TRY',
    '₹': 'INR',
    'R$': 'BRL',
    '₫': 'VND',
    '₪': 'ILS',
  };

  for (const [symbol, code] of Object.entries(symbolMap)) {
    if (text.includes(symbol)) return code;
  }

  return null;
}

/**
 * 解析支付方式字符串为 Payment 数组
 */
function parsePayments(paymentStr: string): Array<{ method: string; amount: string }> {
  if (!paymentStr) return [];

  // 格式: "支付宝 ¥32.80 + 钱包 ¥10.00"
  const payments: Array<{ method: string; amount: string }> = [];
  const parts = paymentStr.split('+').map(s => s.trim());

  for (const part of parts) {
    // 尝试匹配 "方法 金额" 格式
    const match = part.match(/^(.+?)\s+([¥$€£₩₽₴₸₺₹R$₫₪]?\s*[\d,.]+[A-Z]?)$/);
    if (match) {
      payments.push({
        method: match[1].trim(),
        amount: match[2].trim(),
      });
    } else {
      // 整体作为方法
      payments.push({
        method: part,
        amount: '',
      });
    }
  }

  return payments;
}

/**
 * 将 Steam_Report 历史记录转换为统一交易类型（旧格式，type + payment 字符串）
 */
function convertHistoryRecord(record: SteamReportHistoryRaw): UnifiedTransaction {
  const action = normalizeType(record.type);
  const category = normalizeCategory(record.type);
  const payments = parsePayments(record.payment);
  const currency = extractCurrency(record.total) || extractCurrency(record.wallet_change);

  return {
    date: record.date,
    item: record.item,
    action,
    category,
    total: record.total,
    walletChange: record.wallet_change,
    payments,
    currency: currency ?? undefined,
  };
}

/**
 * 将新版记录格式转换为统一交易类型（records 格式，action + category + payments 数组）
 * 支持分类器脚本 2.1.23+ 导出的 JSON 格式
 */
function convertHistoryRecordV2(record: Record<string, unknown>): UnifiedTransaction {
  const actionRaw = String(record.action ?? record.type ?? '');
  const categoryRaw = String(record.category ?? '');
  const action = normalizeType(actionRaw) || actionRaw;
  // 优先用 category 字段（更细粒度），回退到 action 归一化
  const categoryFromAction = normalizeCategory(actionRaw);
  const categoryFromRaw = normalizeCategory(categoryRaw);
  const category = (categoryFromRaw !== 'other' ? categoryFromRaw : null)
    ?? (categoryFromAction !== 'other' ? categoryFromAction : null)
    ?? categoryRaw
    ?? 'other';

  // payments: 优先使用数组格式，回退到 payment 字符串解析
  let payments: Array<{ method: string; amount: string }> = [];
  if (Array.isArray(record.payments)) {
    payments = (record.payments as Array<Record<string, unknown>>)
      .map(p => ({
        method: String(p.method ?? ''),
        amount: String(p.amount ?? ''),
      }))
      .filter(p => p.method || p.amount);
  } else if (record.payment) {
    payments = parsePayments(String(record.payment));
  }

  // 货币：优先使用 currency 字段，回退到从金额文本提取
  const currency = String(record.currency ?? '')
    || extractCurrency(String(record.total ?? ''))
    || extractCurrency(String(record.wallet_change ?? ''));

  return {
    date: String(record.date ?? ''),
    item: String(record.item ?? ''),
    action,
    category,
    total: String(record.total ?? ''),
    walletChange: String(record.wallet_change ?? record.walletChange ?? ''),
    payments,
    currency: currency || undefined,
  };
}

/**
 * 将 Steam_Report 许可记录转换为统一许可类型
 */
function convertLicenseRecord(record: SteamReportLicenseRaw): UnifiedLicense {
  const category = METHOD_TO_CATEGORY[record.method] || record.method.toLowerCase();

  return {
    date: record.date,
    name: record.item,
    category,
    categoryLabel: record.method,
    details: '',
  };
}

/**
 * 解析 Steam_Report 格式
 * 支持旧格式 { account, history, licenses } 和新格式 { account, records }
 */
export function parseSteamReport(content: string): ParsedSteamReport {
  const result: ParsedSteamReport = {
    histories: [],
    licenses: [],
    cdkGames: [],
  };

  const jsonResult = safeParseJSON<SteamReportRaw>(content);
  if (!jsonResult.success || !jsonResult.data) {
    return result;
  }

  const data = jsonResult.data as Record<string, unknown>;

  // 检查是否为 Steam_Report 格式
  if (!isSteamReportFormat(data)) {
    return result;
  }

  // 解析账户信息
  if (data.account) {
    const acc = data.account as Record<string, unknown>;
    result.account = {
      nickname: String(acc.nickname ?? ''),
      avatar_base64: acc.avatar_base64 as string | undefined,
    };
  }

  // 新格式: records 数组（分类器脚本 2.1.23+ 导出）
  if (Array.isArray(data.records)) {
    for (const record of data.records) {
      try {
        result.histories.push(convertHistoryRecordV2(record as Record<string, unknown>));
      } catch (err) {
        // 跳过无效记录
      }
    }
  }

  // 旧格式: history 数组
  if (Array.isArray(data.history)) {
    for (const record of data.history) {
      try {
        result.histories.push(convertHistoryRecord(record as SteamReportHistoryRaw));
      } catch (err) {
        // 跳过无效记录
      }
    }
  }

  // 解析许可记录（旧格式才有 licenses）
  if (Array.isArray(data.licenses)) {
    for (const record of data.licenses) {
      try {
        result.licenses.push(convertLicenseRecord(record as SteamReportLicenseRaw));
      } catch (err) {
        // 跳过无效记录
      }
    }
  }

  // 提取 CDK/礼物游戏
  result.cdkGames = extractCdkGames(result.licenses);

  return result;
}

/**
 * 从许可记录中提取 CDK/礼物游戏
 */
export function extractCdkGames(licenses: UnifiedLicense[]): CdkGameEntry[] {
  const games: CdkGameEntry[] = [];

  for (const license of licenses) {
    if (license.category === 'retail' || license.category === 'gift') {
      const name = license.name;
      if (!name) continue;

      // 生成搜索关键词
      const search_q = name
        .toLowerCase()
        .replace(/[®™©]/g, '')
        .replace(/[^a-z0-9\u4e00-\u9fa5\s]/g, '')
        .trim();

      games.push({
        id: `cdk_${license.date}_${search_q}`,
        name,
        date: license.date,
        acq: license.category === 'gift' ? 'gift' : 'cdk',
        search_q,
      });
    }
  }

  return games;
}

/**
 * 解析消费历史 JSON 数据
 */
export function parseHistoryJSON(content: string): ParseResult<UnifiedTransaction> {
  const result: ParseResult<UnifiedTransaction> = {
    success: false,
    data: [],
    format: 'json',
    type: 'history',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const jsonResult = safeParseJSON<unknown>(content);
  if (!jsonResult.success || !jsonResult.data) {
    result.errors.push(`JSON 解析失败: ${jsonResult.error}`);
    return result;
  }

  // 检查是否为 Steam_Report 格式
  if (isSteamReportFormat(jsonResult.data)) {
    const report = parseSteamReport(content);
    result.data = report.histories;
    result.stats.total = report.histories.length;
    result.stats.parsed = report.histories.length;
    result.success = report.histories.length > 0;
    return result;
  }

  // 普通数组格式
  if (!Array.isArray(jsonResult.data)) {
    result.errors.push('JSON 数据不是数组格式');
    return result;
  }

  const data = jsonResult.data;
  result.stats.total = data.length;

  for (const item of data) {
    try {
      const record = item as Record<string, unknown>;

      // 兼容中英文字段名
      const date = (record.date || record['日期'] || record['Date'] || '') as string;
      const item_name = (record.item || record['物品'] || record['Item'] || record['name'] || record['名称'] || '') as string;
      const action = (record.action || record['操作类型'] || record['Action'] || record.type || record['Type'] || '') as string;
      const categoryRaw = (record.category || record['分类'] || record['Category'] || '') as string;
      const total = (record.total || record['总金额'] || record['Total'] || record['amount'] || '') as string;
      const walletChange = (record.wallet_change || record['钱包变动'] || record['walletChange'] || record['Wallet'] || '') as string;

      if (!date || !item_name) {
        result.warnings.push('跳过缺少日期或物品名称的记录');
        result.stats.skipped++;
        continue;
      }

      // 跳过 split_info 中的从记录（避免重复计费）
      const splitInfo = record.split_info as { is_first?: boolean; total_items?: number } | undefined;
      if (splitInfo && splitInfo.is_first === false) {
        result.warnings.push(`跳过拆分从记录: ${item_name} on ${date}`);
        result.stats.skipped++;
        continue;
      }

      const payments = record.payments
        ? (record.payments as Array<{ method: string; amount: string }>)
        : parsePayments((record.payment || record['支付方式'] || record['Payment'] || '') as string);

      // 优先用 category 字段（更细粒度），回退到 action 归一化
      const normalizedAction = normalizeType(action);
      const categoryFromAction = normalizeCategory(action);
      const categoryFromRaw = normalizeCategory(categoryRaw);
      // 优先级：raw category 更具体 > action category > 兜底
      const finalCategory = (categoryFromRaw !== 'other' ? categoryFromRaw : null)
        ?? (categoryFromAction !== 'other' ? categoryFromAction : null)
        ?? categoryRaw
        ?? 'other';

      result.data.push({
        date,
        item: item_name,
        action: normalizedAction,
        category: finalCategory,
        total,
        walletChange,
        payments,
        currency: extractCurrency(total) ?? extractCurrency(walletChange) ?? undefined,
      });
      result.stats.parsed++;
    } catch (err) {
      result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
      result.stats.skipped++;
    }
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 解析消费历史 CSV 数据
 */
export function parseHistoryCSV(content: string): ParseResult<UnifiedTransaction> {
  const result: ParseResult<UnifiedTransaction> = {
    success: false,
    data: [],
    format: 'csv',
    type: 'history',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const csvResult = parseCSV(content);

  if (csvResult.errors.length > 0) {
    result.errors.push(...csvResult.errors);
  }

  if (csvResult.rows.length === 0) {
    result.errors.push('CSV 文件为空或无有效数据行');
    return result;
  }

  // 检查是否为消费历史格式
  if (!isHistoryCSV(csvResult.headers)) {
    result.errors.push('CSV 不是消费历史格式（缺少日期或物品列）');
    return result;
  }

  result.stats.total = csvResult.rows.length;

  for (const row of csvResult.rows) {
    try {
      const date = row['日期'] || row['Date'] || '';
      const item = row['物品'] || row['Item'] || '';

      if (!date || !item) {
        result.stats.skipped++;
        continue;
      }

      const action = row['操作类型'] || row['Action'] || row['type'] || '';
      const categoryRaw = row['分类'] || row['Category'] || '';
      const total = row['总金额'] || row['Total'] || '';
      // 兼容新旧 CSV 列名: 钱包变动(旧) / 钱包变更(新)
      const walletChange = row['钱包变动'] || row['钱包变更'] || row['Wallet'] || '';
      const currency = row['货币'] || row['Currency'] || '';
      // 兼容新旧 CSV: 支付方式(旧, 单列) / 支付方式1(新, 多列)
      const paymentStr = row['支付方式'] || row['Payment'] || '';
      const payments = paymentStr
        ? parsePayments(paymentStr)
        : Array.from({ length: 3 }, (_, i) => {
            const method = row[`支付方式${i + 1}`] || row[`Payment Method ${i + 1}`] || '';
            const amount = row[`支付金额${i + 1}`] || row[`Payment Amount ${i + 1}`] || '';
            return (method || amount) ? { method, amount } : null;
          }).filter((p): p is { method: string; amount: string } => p !== null);

      // 优先用 category 字段，回退到 action 归一化
      const normalizedAction = normalizeType(action);
      const categoryFromAction = normalizeCategory(action);
      const categoryFromRaw = normalizeCategory(categoryRaw);
      const finalCategory = (categoryFromRaw !== 'other' ? categoryFromRaw : null)
        ?? (categoryFromAction !== 'other' ? categoryFromAction : null)
        ?? categoryRaw
        ?? 'other';

      result.data.push({
        date,
        item,
        action: normalizedAction,
        category: finalCategory,
        total,
        walletChange,
        payments,
        currency: currency || extractCurrency(total) || undefined,
      });
      result.stats.parsed++;
    } catch (err) {
      result.warnings.push(`跳过无效行: ${err instanceof Error ? err.message : String(err)}`);
      result.stats.skipped++;
    }
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 解析许可记录 JSON 数据
 */
export function parseLicenseJSON(content: string): ParseResult<UnifiedLicense> {
  const result: ParseResult<UnifiedLicense> = {
    success: false,
    data: [],
    format: 'json',
    type: 'license',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const jsonResult = safeParseJSON<unknown>(content);
  if (!jsonResult.success || !jsonResult.data) {
    result.errors.push(`JSON 解析失败: ${jsonResult.error}`);
    return result;
  }

  // 检查是否为 Steam_Report 格式
  if (isSteamReportFormat(jsonResult.data)) {
    const report = parseSteamReport(content);
    result.data = report.licenses;
    result.stats.total = report.licenses.length;
    result.stats.parsed = report.licenses.length;
    result.success = report.licenses.length > 0;
    return result;
  }

  // 普通数组格式
  if (!Array.isArray(jsonResult.data)) {
    result.errors.push('JSON 数据不是数组格式');
    return result;
  }

  const data = jsonResult.data;
  result.stats.total = data.length;

  for (const item of data) {
    try {
      const record = item as Record<string, unknown>;

      const date = (record.date || record['日期'] || '') as string;
      const name = (record.name || record['物品'] || record.item || '') as string;
      const category = (record.category || record['分类'] || '') as string;
      const details = (record.details || record['详情'] || '') as string;

      if (!date || !name) {
        result.warnings.push('跳过缺少日期或名称的记录');
        result.stats.skipped++;
        continue;
      }

      result.data.push({
        date,
        name,
        category: METHOD_TO_CATEGORY[category] || category,
        categoryLabel: category,
        details,
      });
      result.stats.parsed++;
    } catch (err) {
      result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
      result.stats.skipped++;
    }
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 解析许可记录 CSV 数据
 */
export function parseLicenseCSV(content: string): ParseResult<UnifiedLicense> {
  const result: ParseResult<UnifiedLicense> = {
    success: false,
    data: [],
    format: 'csv',
    type: 'license',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const csvResult = parseCSV(content);

  if (csvResult.errors.length > 0) {
    result.errors.push(...csvResult.errors);
  }

  if (csvResult.rows.length === 0) {
    result.errors.push('CSV 文件为空或无有效数据行');
    return result;
  }

  // 检查是否为许可记录格式
  if (!isLicenseCSV(csvResult.headers)) {
    result.errors.push('CSV 不是许可记录格式（缺少 Date 或 Name 列）');
    return result;
  }

  result.stats.total = csvResult.rows.length;

  for (const row of csvResult.rows) {
    try {
      const date = row['Date'] || row['日期'] || '';
      const name = row['Name'] || row['物品'] || '';
      const category = row['Category'] || row['分类'] || '';
      const details = row['Details'] || row['详情'] || '';

      if (!date || !name) {
        result.stats.skipped++;
        continue;
      }

      result.data.push({
        date,
        name,
        category: METHOD_TO_CATEGORY[category] || category,
        categoryLabel: category,
        details,
      });
      result.stats.parsed++;
    } catch (err) {
      result.warnings.push(`跳过无效行: ${err instanceof Error ? err.message : String(err)}`);
      result.stats.skipped++;
    }
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 自动检测并解析交易/消费数据
 */
export function parseTransactionData(content: string, _fileName?: string): ParseResult<UnifiedTransaction> {
  // 先尝试 JSON
  if (content.trim().startsWith('{') || content.trim().startsWith('[')) {
    const jsonResult = parseHistoryJSON(content);
    if (jsonResult.success) return jsonResult;
  }

  // 再尝试 CSV
  const csvResult = parseHistoryCSV(content);
  if (csvResult.success) return csvResult;

  return {
    success: false,
    data: [],
    format: 'unknown',
    type: 'history',
    errors: ['无法识别的数据格式'],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };
}

/**
 * 自动检测并解析许可数据
 */
export function parseLicenseData(content: string, _fileName?: string): ParseResult<UnifiedLicense> {
  // 先尝试 JSON
  if (content.trim().startsWith('{') || content.trim().startsWith('[')) {
    const jsonResult = parseLicenseJSON(content);
    if (jsonResult.success) return jsonResult;
  }

  // 再尝试 CSV
  const csvResult = parseLicenseCSV(content);
  if (csvResult.success) return csvResult;

  return {
    success: false,
    data: [],
    format: 'unknown',
    type: 'license',
    errors: ['无法识别的数据格式'],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };
}
