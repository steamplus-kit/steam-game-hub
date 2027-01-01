/**
 * 货币检测服务
 * 统一两个项目中的货币识别逻辑
 */

import { CURRENCY_CONFIG, SYMBOL_TO_CODE } from './config.js';

/**
 * 从文本中检测货币代码
 */
export function detectCurrencyFromText(text: string): string | null {
  if (!text || typeof text !== 'string') return null;

  // 1. ISO 4217 货币代码检测（3个大写字母）
  const isoMatch = text.match(/\b([A-Z]{3})\s/);
  if (isoMatch && CURRENCY_CONFIG[isoMatch[1]]) {
    return isoMatch[1];
  }

  // 2. 货币符号检测
  for (const [symbol, code] of Object.entries(SYMBOL_TO_CODE)) {
    if (text.includes(symbol)) {
      return code;
    }
  }

  // 3. 中文货币名称检测
  const chineseNames: Record<string, string> = {
    '人民币': 'CNY',
    '美元': 'USD',
    '欧元': 'EUR',
    '英镑': 'GBP',
    '日元': 'JPY',
    '韩元': 'KRW',
    '卢布': 'RUB',
    '格里夫纳': 'UAH',
    '坚戈': 'KZT',
    '里拉': 'TRY',
    '卢比': 'INR',
    '雷亚尔': 'BRL',
    '越南盾': 'VND',
    '新谢克尔': 'ILS',
  };

  for (const [name, code] of Object.entries(chineseNames)) {
    if (text.includes(name)) {
      return code;
    }
  }

  return null;
}

/**
 * 从金额字符串中提取货币和数值
 */
export function parsePriceWithCurrency(priceStr: string): { currency: string | null; amount: number | null } {
  if (!priceStr || typeof priceStr !== 'string') {
    return { currency: null, amount: null };
  }

  const currency = detectCurrencyFromText(priceStr);

  // 提取数值
  const cleaned = priceStr
    .replace(/[¥$€£₩₽₴₸₺₹₫₪]/g, '')
    .replace(/[A-Z]{3}\s*/g, '')
    .replace(/,/g, '')
    .trim();

  const amount = parseFloat(cleaned);

  return {
    currency,
    amount: isNaN(amount) ? null : amount,
  };
}

/**
 * 检测主货币
 * 基于交易记录的频率和金额
 */
export function detectPrimaryCurrency(
  records: Array<{ currency?: string; amount?: number }>,
  strategy: 'latest' | 'most_frequent' | 'highest_amount' = 'most_frequent'
): string {
  if (!records || records.length === 0) return 'USD';

  const currencyStats = new Map<string, { count: number; totalAmount: number; latestDate: number }>();

  for (const record of records) {
    const currency = record.currency;
    if (!currency) continue;

    const existing = currencyStats.get(currency) || { count: 0, totalAmount: 0, latestDate: 0 };
    existing.count++;
    existing.totalAmount += record.amount || 0;
    currencyStats.set(currency, existing);
  }

  if (currencyStats.size === 0) return 'USD';

  let bestCurrency = 'USD';
  let bestScore = 0;

  for (const [currency, stats] of currencyStats) {
    let score = 0;

    switch (strategy) {
      case 'latest':
        score = stats.latestDate;
        break;
      case 'most_frequent':
        score = stats.count;
        break;
      case 'highest_amount':
        score = stats.totalAmount;
        break;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCurrency = currency;
    }
  }

  return bestCurrency;
}

/**
 * 货币校验
 */
export function isValidCurrencyCode(code: string): boolean {
  return !!CURRENCY_CONFIG[code.toUpperCase()];
}

/**
 * 获取所有支持的货币代码
 */
export function getSupportedCurrencies(): string[] {
  return Object.keys(CURRENCY_CONFIG);
}
