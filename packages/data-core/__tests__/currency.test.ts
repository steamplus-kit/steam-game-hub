/**
 * 货币服务测试
 * 覆盖 config（货币配置/格式化）和 detect（货币检测/解析）
 */

import { describe, it, expect } from 'vitest';
import {
  CURRENCY_CONFIG,
  getCurrencyInfo,
  getCurrencySymbol,
  getCurrencyNameCn,
  getCurrencyFlag,
  formatAmount,
} from '../src/currency/config.js';
import {
  detectCurrencyFromText,
  parsePriceWithCurrency,
  detectPrimaryCurrency,
  isValidCurrencyCode,
  getSupportedCurrencies,
} from '../src/currency/detect.js';

describe('Currency Config', () => {
  it('应包含 40+ 种货币', () => {
    expect(Object.keys(CURRENCY_CONFIG).length).toBeGreaterThanOrEqual(40);
  });

  it('应包含主要货币', () => {
    expect(CURRENCY_CONFIG['CNY']).toBeDefined();
    expect(CURRENCY_CONFIG['USD']).toBeDefined();
    expect(CURRENCY_CONFIG['EUR']).toBeDefined();
    expect(CURRENCY_CONFIG['JPY']).toBeDefined();
    expect(CURRENCY_CONFIG['KRW']).toBeDefined();
    expect(CURRENCY_CONFIG['RUB']).toBeDefined();
  });

  it('getCurrencyInfo 应返回货币信息', () => {
    const cny = getCurrencyInfo('CNY');
    expect(cny).not.toBeNull();
    expect(cny!.code).toBe('CNY');
    expect(cny!.symbol).toBe('¥');
    expect(cny!.nameCn).toBe('人民币');
    expect(cny!.decimal).toBe(2);
  });

  it('getCurrencyInfo 应处理未知货币', () => {
    expect(getCurrencyInfo('UNKNOWN')).toBeNull();
  });

  it('getCurrencyInfo 应大小写不敏感', () => {
    expect(getCurrencyInfo('cny')?.code).toBe('CNY');
    expect(getCurrencyInfo('usd')?.code).toBe('USD');
  });

  it('getCurrencySymbol 应返回符号', () => {
    expect(getCurrencySymbol('CNY')).toBe('¥');
    expect(getCurrencySymbol('USD')).toBe('$');
    expect(getCurrencySymbol('EUR')).toBe('€');
  });

  it('getCurrencySymbol 应对未知货币返回代码本身', () => {
    expect(getCurrencySymbol('XYZ')).toBe('XYZ');
  });

  it('getCurrencyNameCn 应返回中文名称', () => {
    expect(getCurrencyNameCn('CNY')).toBe('人民币');
    expect(getCurrencyNameCn('USD')).toBe('美元');
    expect(getCurrencyNameCn('JPY')).toBe('日元');
  });

  it('getCurrencyFlag 应返回国旗 emoji', () => {
    expect(getCurrencyFlag('CNY')).toBe('🇨🇳');
    expect(getCurrencyFlag('USD')).toBe('🇺🇸');
  });

  it('formatAmount 应格式化金额（含货币符号和小数位）', () => {
    expect(formatAmount(128.5, 'CNY')).toBe('¥ 128.50');
    expect(formatAmount(19.99, 'USD')).toBe('$ 19.99');
    // JPY decimal=0 → 无小数
    expect(formatAmount(1000, 'JPY')).toBe('¥ 1000');
  });

  it('formatAmount 应对未知货币返回原始数字', () => {
    expect(formatAmount(100, 'XYZ')).toBe('100');
  });
});

describe('detectCurrencyFromText', () => {
  it('应从货币符号检测', () => {
    expect(detectCurrencyFromText('¥ 128.00')).toBe('CNY');
    expect(detectCurrencyFromText('$19.99')).toBe('USD');
    expect(detectCurrencyFromText('€50.00')).toBe('EUR');
    expect(detectCurrencyFromText('£30')).toBe('GBP');
    expect(detectCurrencyFromText('₩50000')).toBe('KRW');
    expect(detectCurrencyFromText('₽2500')).toBe('RUB');
  });

  it('应从 ISO 4217 代码检测', () => {
    expect(detectCurrencyFromText('CNY 128.00')).toBe('CNY');
    expect(detectCurrencyFromText('USD 19.99')).toBe('USD');
  });

  it('应从中文货币名称检测', () => {
    expect(detectCurrencyFromText('人民币 128')).toBe('CNY');
    expect(detectCurrencyFromText('美元 19.99')).toBe('USD');
    expect(detectCurrencyFromText('欧元 50')).toBe('EUR');
    expect(detectCurrencyFromText('日元 1000')).toBe('JPY');
  });

  it('应处理空值和无效输入', () => {
    expect(detectCurrencyFromText('')).toBeNull();
    expect(detectCurrencyFromText('12345')).toBeNull();
    expect(detectCurrencyFromText('no currency here')).toBeNull();
  });
});

describe('parsePriceWithCurrency', () => {
  it('应同时提取货币和金额', () => {
    const result = parsePriceWithCurrency('¥ 128.00');
    expect(result.currency).toBe('CNY');
    expect(result.amount).toBe(128);
  });

  it('应处理 USD', () => {
    const result = parsePriceWithCurrency('$19.99');
    expect(result.currency).toBe('USD');
    expect(result.amount).toBe(19.99);
  });

  it('应处理千位分隔符', () => {
    const result = parsePriceWithCurrency('¥1,234.56');
    expect(result.amount).toBe(1234.56);
  });

  it('应处理无货币的金额', () => {
    const result = parsePriceWithCurrency('99.99');
    expect(result.currency).toBeNull();
    expect(result.amount).toBe(99.99);
  });

  it('应处理空值', () => {
    const result = parsePriceWithCurrency('');
    expect(result.currency).toBeNull();
    expect(result.amount).toBeNull();
  });
});

describe('detectPrimaryCurrency', () => {
  it('应按频率返回主货币', () => {
    const records = [
      { currency: 'CNY', amount: 100 },
      { currency: 'CNY', amount: 50 },
      { currency: 'USD', amount: 200 },
    ];
    expect(detectPrimaryCurrency(records, 'most_frequent')).toBe('CNY');
  });

  it('应按金额返回主货币', () => {
    const records = [
      { currency: 'CNY', amount: 100 },
      { currency: 'USD', amount: 500 },
    ];
    expect(detectPrimaryCurrency(records, 'highest_amount')).toBe('USD');
  });

  it('应处理空记录', () => {
    expect(detectPrimaryCurrency([])).toBe('USD');
  });

  it('应处理无货币记录', () => {
    const records = [{ amount: 100 }, { amount: 200 }];
    expect(detectPrimaryCurrency(records)).toBe('USD');
  });
});

describe('isValidCurrencyCode', () => {
  it('应验证有效货币代码', () => {
    expect(isValidCurrencyCode('CNY')).toBe(true);
    expect(isValidCurrencyCode('USD')).toBe(true);
    expect(isValidCurrencyCode('eur')).toBe(true); // 大小写不敏感
  });

  it('应拒绝无效货币代码', () => {
    expect(isValidCurrencyCode('XYZ')).toBe(false);
    expect(isValidCurrencyCode('')).toBe(false);
  });
});

describe('getSupportedCurrencies', () => {
  it('应返回货币代码列表', () => {
    const currencies = getSupportedCurrencies();
    expect(currencies).toContain('CNY');
    expect(currencies).toContain('USD');
    expect(currencies.length).toBeGreaterThanOrEqual(40);
  });
});
