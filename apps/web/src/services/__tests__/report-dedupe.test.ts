/**
 * 消费报告/入库报告去重工具的回归测试
 *
 * 覆盖场景：
 * 1. 同一份报告导入 N 次 → 应该全部识别为重复
 * 2. 跨模板（Steam_Report JSON vs CSV）→ 应当识别为同一条
 * 3. 同一天+同游戏+同动作+不同金额 → 应视为不同记录（避免误合并）
 * 4. 跨分类（store/retail/gift）应保留所有分类
 * 5. 不同日期的相同游戏 → 不应被合并
 */

import { describe, it, expect } from 'vitest';
import {
  makeTransactionUid,
  makeLicenseUid,
  normalizeDate,
  normalizeAmount,
  normalizeItemKey,
  normalizeCategory,
  dedupeTransactions,
  dedupeLicenses,
} from '../report-dedupe';
import type { TransactionRecord, LicenseRecord } from '../../db/types';

const tx = (overrides: Partial<TransactionRecord> = {}): TransactionRecord => ({
  date: '2024-01-15',
  item: 'Portal 2',
  action: '购买',
  category: 'store',
  total: '¥32.80',
  walletChange: '¥0.00',
  payments: [],
  currency: 'CNY',
  uid: '',
  updatedAt: 0,
  source: 'steam-report',
  ...overrides,
} as TransactionRecord);

const lic = (overrides: Partial<LicenseRecord> = {}): LicenseRecord => ({
  date: '2024-02-20',
  name: 'Half-Life 2',
  category: 'retail',
  categoryLabel: '零售',
  details: '',
  uid: '',
  updatedAt: 0,
  source: 'steam-report',
  ...overrides,
} as LicenseRecord);

describe('normalizeDate', () => {
  it('应支持 YYYY-MM-DD', () => {
    expect(normalizeDate('2024-01-15')).toBe('2024-01-15');
  });
  it('应支持 YYYY/MM/DD', () => {
    expect(normalizeDate('2024/01/15')).toBe('2024-01-15');
  });
  it('应支持 YYYY.MM.DD', () => {
    expect(normalizeDate('2024.01.15')).toBe('2024-01-15');
  });
  it('应支持带时间的 YYYY-MM-DD HH:mm:ss', () => {
    expect(normalizeDate('2024-01-15 10:30:00')).toBe('2024-01-15');
  });
  it('空串/null 返回空', () => {
    expect(normalizeDate('')).toBe('');
    expect(normalizeDate(null)).toBe('');
    expect(normalizeDate(undefined)).toBe('');
  });
});

describe('normalizeAmount', () => {
  it('应解析 ¥32.80', () => {
    expect(normalizeAmount('¥32.80')).toBeCloseTo(32.80, 2);
  });
  it('应解析 1,234.56', () => {
    expect(normalizeAmount('1,234.56')).toBeCloseTo(1234.56, 2);
  });
  it('应保留负号', () => {
    expect(normalizeAmount('-¥32.80')).toBeCloseTo(-32.80, 2);
  });
});

describe('normalizeItemKey', () => {
  it('应去除 ®™©', () => {
    expect(normalizeItemKey('Portal® 2™')).toBe('portal2');
  });
  it('应统一大小写', () => {
    expect(normalizeItemKey('PORTAL 2')).toBe('portal2');
  });
  it('应去除括号内容', () => {
    expect(normalizeItemKey('Half-Life 2 (黑色高地)')).toBe('half-life2');
  });
  it('应去除所有空白', () => {
    expect(normalizeItemKey('  Portal   2  ')).toBe('portal2');
  });
  it('全角转半角', () => {
    expect(normalizeItemKey('Ｈａｌｆ‐Ｌｉｆｅ')).toBe('half-life');
  });
});

describe('normalizeCategory', () => {
  it('同义词归并到 store', () => {
    expect(normalizeCategory('Steam 商店')).toBe('store');
    expect(normalizeCategory('商店购买')).toBe('store');
  });
  it('同义词归并到 retail', () => {
    expect(normalizeCategory('零售')).toBe('retail');
    expect(normalizeCategory('CDK')).toBe('retail');
  });
  it('同义词归并到 gift', () => {
    expect(normalizeCategory('礼物')).toBe('gift');
    expect(normalizeCategory('礼物购买')).toBe('gift');
  });
});

describe('makeTransactionUid', () => {
  it('相同内容应生成相同 uid', () => {
    const a = makeTransactionUid({ date: '2024-01-15', item: 'Portal 2', action: '购买', total: '¥32.80' });
    const b = makeTransactionUid({ date: '2024-01-15', item: 'Portal 2', action: '购买', total: '¥32.80' });
    expect(a).toBe(b);
  });

  it('金额不同应生成不同 uid（避免合并购买/退款）', () => {
    const a = makeTransactionUid({ date: '2024-01-15', item: 'Portal 2', action: '购买', total: '¥32.80' });
    const b = makeTransactionUid({ date: '2024-01-15', item: 'Portal 2', action: '退款', total: '-¥32.80' });
    expect(a).not.toBe(b);
  });

  it('跨日期格式应生成相同 uid', () => {
    const a = makeTransactionUid({ date: '2024-01-15', item: 'Portal 2', action: '购买', total: '32.80' });
    const b = makeTransactionUid({ date: '2024/01/15', item: 'Portal 2', action: '购买', total: '¥32.80' });
    expect(a).toBe(b);
  });

  it('跨大小写应生成相同 uid', () => {
    const a = makeTransactionUid({ date: '2024-01-15', item: 'PORTAL 2', action: '购买', total: '¥32.80' });
    const b = makeTransactionUid({ date: '2024-01-15', item: 'portal 2', action: '购买', total: '¥32.80' });
    expect(a).toBe(b);
  });
});

describe('makeLicenseUid', () => {
  it('同一天同游戏同分类应生成相同 uid', () => {
    const a = makeLicenseUid({ date: '2024-02-20', name: 'Half-Life 2', category: 'retail' });
    const b = makeLicenseUid({ date: '2024-02-20', name: 'Half-Life 2', category: '零售' });
    expect(a).toBe(b);
  });

  it('不同分类应生成不同 uid（保留所有来源）', () => {
    const a = makeLicenseUid({ date: '2024-02-20', name: 'Half-Life 2', category: 'retail' });
    const b = makeLicenseUid({ date: '2024-02-20', name: 'Half-Life 2', category: 'gift' });
    expect(a).not.toBe(b);
  });
});

describe('dedupeTransactions', () => {
  it('同一条交易重复 3 次应去重为 1 条', () => {
    const records = [tx(), tx({ updatedAt: 100 }), tx({ updatedAt: 200 })];
    const result = dedupeTransactions(records);
    expect(result.unique.length).toBe(1);
    expect(result.removed).toBe(2);
  });

  it('保留最早 updatedAt 的版本', () => {
    const records = [tx({ updatedAt: 300 }), tx({ updatedAt: 100 }), tx({ updatedAt: 200 })];
    const result = dedupeTransactions(records);
    expect(result.unique[0].updatedAt).toBe(100);
  });

  it('跨金额应保留为不同记录', () => {
    const records = [
      tx({ total: '¥32.80' }),
      tx({ total: '¥100.00' }),
    ];
    const result = dedupeTransactions(records);
    expect(result.unique.length).toBe(2);
  });

  it('跨日期应保留为不同记录', () => {
    const records = [
      tx({ date: '2024-01-15' }),
      tx({ date: '2024-01-16' }),
    ];
    const result = dedupeTransactions(records);
    expect(result.unique.length).toBe(2);
  });

  it('跨动作（购买 vs 退款）应保留为不同记录', () => {
    const records = [
      tx({ action: '购买', total: '¥32.80' }),
      tx({ action: '退款', total: '-¥32.80' }),
    ];
    const result = dedupeTransactions(records);
    expect(result.unique.length).toBe(2);
  });

  it('合并 dups 中的 relatedAppId 到 primary', () => {
    const records = [
      tx({ updatedAt: 100, relatedAppId: undefined }),
      tx({ updatedAt: 200, relatedAppId: 400 }),
    ];
    const result = dedupeTransactions(records);
    expect(result.unique.length).toBe(1);
    expect(result.unique[0].relatedAppId).toBe(400);
  });

  it('uid 字段在去重后被替换为稳定哈希', () => {
    const records = [
      tx({ uid: 'old|1' }),
      tx({ uid: 'old|2' }),
    ];
    const result = dedupeTransactions(records);
    expect(result.unique[0].uid).toMatch(/^tx:/);
  });
});

describe('dedupeLicenses', () => {
  it('同一天同游戏同分类应去重', () => {
    const records = [lic(), lic({ updatedAt: 100 })];
    const result = dedupeLicenses(records);
    expect(result.unique.length).toBe(1);
    expect(result.removed).toBe(1);
  });

  it('保留所有分类（store/retail/gift/free）', () => {
    const records = [
      lic({ category: 'retail' }),
      lic({ category: 'gift' }),
      lic({ category: 'store' }),
      lic({ category: 'free' }),
    ];
    const result = dedupeLicenses(records);
    expect(result.unique.length).toBe(4);
  });

  it('跨日期应保留为不同记录', () => {
    const records = [
      lic({ date: '2024-02-20' }),
      lic({ date: '2024-02-21' }),
    ];
    const result = dedupeLicenses(records);
    expect(result.unique.length).toBe(2);
  });
});

describe('回归测试：原 bug 场景', () => {
  /**
   * 场景：用户导入 5 次相同的 Steam_Report 报告
   * 期望：只有 1 份数据进入数据库
   */
  it('5 次导入同一份报告 → 5 份全应去重为 1', () => {
    const oneReport = [
      tx({ date: '2024-01-15', item: 'Portal 2', total: '¥32.80' }),
      tx({ date: '2024-02-01', item: 'Counter-Strike 2', total: '¥10.00' }),
      tx({ date: '2024-02-10', item: 'Portal 2', action: '退款', total: '-¥32.80' }),
    ];
    const fiveImports = Array.from({ length: 5 }, () => oneReport).flat();
    const result = dedupeTransactions(fiveImports);
    expect(result.unique.length).toBe(3);
    expect(result.removed).toBe(12);
  });

  /**
   * 场景：用户分别用 Steam_Report JSON 和 CSV 导入同一笔交易
   * 期望：识别为同一条
   */
  it('跨模板（JSON vs CSV）应识别为同一条', () => {
    const fromJson = tx({ date: '2024-01-15 10:00:00', item: 'PORTAL 2', total: '¥32.80' });
    const fromCsv = tx({ date: '2024-01-15', item: 'Portal 2', total: '32.80' });
    const result = dedupeTransactions([fromJson, fromCsv]);
    expect(result.unique.length).toBe(1);
  });
});
