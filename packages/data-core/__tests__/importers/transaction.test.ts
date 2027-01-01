/**
 * 交易/消费历史导入器测试
 * 覆盖 Steam_Report JSON / 普通 JSON / CSV 格式
 */

import { describe, it, expect } from 'vitest';
import {
  parseTransactionData,
  parseSteamReport,
  parseHistoryJSON,
  parseHistoryCSV,
  parseLicenseData,
  parseLicenseJSON,
  parseLicenseCSV,
  extractCdkGames,
} from '../../src/importers/transaction.js';
import type { SteamReportRaw } from '../../src/types/transaction.js';

// ═══ Steam_Report 格式 ═══

const steamReport: SteamReportRaw = {
  account: {
    nickname: 'TestPlayer',
    avatar_base64: 'data:image/png;base64,xxx',
  },
  history: [
    {
      date: '2024-01-15',
      item: 'Portal 2',
      type: '购买',
      payment: '支付宝 ¥32.80',
      total: '¥32.80',
      wallet_change: '¥0.00',
    },
    {
      date: '2024-02-01',
      item: 'Counter-Strike 2',
      type: '游戏内购买',
      payment: '钱包 ¥10.00',
      total: '¥10.00',
      wallet_change: '-¥10.00',
    },
    {
      date: '2024-02-10',
      item: 'Portal 2',
      type: '退款',
      payment: '原路退回 ¥32.80',
      total: '-¥32.80',
      wallet_change: '¥0.00',
    },
    {
      date: '2024-03-01',
      item: 'Steam 钱包充值',
      type: '钱包充值',
      payment: '支付宝 ¥100.00',
      total: '¥100.00',
      wallet_change: '¥100.00',
    },
    {
      date: '2024-03-05',
      item: '3 市场交易',
      type: '3 市场交易',
      payment: '钱包 ¥5.50',
      total: '¥5.50',
      wallet_change: '-¥5.50',
    },
  ],
  licenses: [
    {
      date: '2024-01-15',
      item: 'Portal 2',
      method: 'Steam 商店',
    },
    {
      date: '2024-02-20',
      item: 'Half-Life 2',
      method: '零售',
    },
    {
      date: '2024-01-01',
      item: 'Team Fortress 2',
      method: '免费赠送',
    },
    {
      date: '2024-02-25',
      item: 'Left 4 Dead 2',
      method: '礼物',
    },
  ],
};

// ═══ 普通交易 JSON 数组格式 ═══

const historyArray = [
  {
    date: '2024-01-15',
    item: 'Portal 2',
    action: '购买',
    total: '¥32.80',
    wallet_change: '¥0.00',
    payment: '支付宝 ¥32.80',
  },
  {
    date: '2024-02-01',
    item: 'CS2 Key',
    action: '市场交易',
    total: '¥5.50',
    wallet_change: '-¥5.50',
    payment: '钱包 ¥5.50',
  },
];

// ═══ 消费历史 CSV ═══

const historyCSV = [
  '日期,物品,操作类型,总金额,钱包变动,支付方式',
  '2024-01-15,Portal 2,购买,¥32.80,¥0.00,支付宝 ¥32.80',
  '2024-02-01,CS2 Key,市场交易,¥5.50,-¥5.50,钱包 ¥5.50',
].join('\n');

// ═══ 许可 CSV ═══

const licenseCSV = [
  'Date,Name,Category,Details',
  '2024-01-15,Portal 2,Steam Store,Purchased',
  '2024-02-20,Half-Life 2,Retail,CD Key',
].join('\n');

describe('parseSteamReport', () => {
  it('应解析 Steam_Report 完整格式', () => {
    const content = JSON.stringify(steamReport);
    const result = parseSteamReport(content);

    expect(result.account?.nickname).toBe('TestPlayer');
    expect(result.histories).toHaveLength(5);
    expect(result.licenses).toHaveLength(4);
  });

  it('应正确归一化交易类型和分类', () => {
    const content = JSON.stringify(steamReport);
    const result = parseSteamReport(content);

    expect(result.histories[0].action).toBe('购买');
    expect(result.histories[0].category).toBe('store');

    expect(result.histories[1].action).toBe('游戏内购买');
    expect(result.histories[1].category).toBe('in_game');

    expect(result.histories[2].action).toBe('退款');
    expect(result.histories[2].category).toBe('store');

    expect(result.histories[3].action).toBe('钱包充值');
    expect(result.histories[3].category).toBe('wallet');

    // 带数量前缀的类型应被正确清理
    expect(result.histories[4].action).toBe('市场交易');
    expect(result.histories[4].category).toBe('market');
  });

  it('应检测货币代码', () => {
    const content = JSON.stringify(steamReport);
    const result = parseSteamReport(content);

    expect(result.histories[0].currency).toBe('CNY');
  });

  it('应解析支付方式', () => {
    const content = JSON.stringify(steamReport);
    const result = parseSteamReport(content);

    expect(result.histories[0].payments).toHaveLength(1);
    expect(result.histories[0].payments[0].method).toBe('支付宝');
    expect(result.histories[0].payments[0].amount).toBe('¥32.80');
  });

  it('应解析许可分类', () => {
    const content = JSON.stringify(steamReport);
    const result = parseSteamReport(content);

    expect(result.licenses[0].category).toBe('store');
    expect(result.licenses[1].category).toBe('retail');
    expect(result.licenses[2].category).toBe('free');
    expect(result.licenses[3].category).toBe('gift');
  });

  it('应从许可中提取 CDK/礼物游戏', () => {
    const content = JSON.stringify(steamReport);
    const result = parseSteamReport(content);

    // retail + gift = 2 个 CDK 条目
    expect(result.cdkGames).toHaveLength(2);
    expect(result.cdkGames[0].acq).toBe('cdk');
    expect(result.cdkGames[1].acq).toBe('gift');
  });

  it('应将礼物购买归类为 gift 而非 store', () => {
    const giftReport: SteamReportRaw = {
      history: [
        {
          date: '2024-06-01',
          item: 'Elden Ring',
          type: '礼物购买',
          payment: '钱包 ¥298.00',
          total: '¥298.00',
          wallet_change: '-¥298.00',
        },
      ],
      licenses: [],
    };
    const content = JSON.stringify(giftReport);
    const result = parseSteamReport(content);

    expect(result.histories[0].action).toBe('礼物购买');
    expect(result.histories[0].category).toBe('gift');
  });

  it('应处理无效 JSON', () => {
    const result = parseSteamReport('{invalid}');

    expect(result.histories).toHaveLength(0);
    expect(result.licenses).toHaveLength(0);
  });
});

describe('parseHistoryJSON', () => {
  it('应解析普通交易数组 JSON', () => {
    const content = JSON.stringify(historyArray);
    const result = parseHistoryJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(result.data[0].item).toBe('Portal 2');
    expect(result.data[0].action).toBe('购买');
  });

  it('应自动检测 Steam_Report 格式并解析', () => {
    const content = JSON.stringify(steamReport);
    const result = parseHistoryJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(5);
  });

  it('应处理无效 JSON', () => {
    const result = parseHistoryJSON('{invalid}');

    expect(result.success).toBe(false);
  });

  it('应跳过缺少日期或物品的记录', () => {
    const content = JSON.stringify([
      { date: '', item: 'NoDate' },
      { date: '2024-01-01', item: '' },
      { date: '2024-01-01', item: 'Valid' },
    ]);
    const result = parseHistoryJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.stats.skipped).toBe(2);
  });
});

describe('parseHistoryCSV', () => {
  it('应解析消费历史 CSV', () => {
    const result = parseHistoryCSV(historyCSV);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(result.data[0].item).toBe('Portal 2');
    expect(result.data[0].action).toBe('购买');
    expect(result.data[0].currency).toBe('CNY');
  });

  it('应拒绝非历史 CSV', () => {
    const csv = 'name,age\nAlice,30';
    const result = parseHistoryCSV(csv);

    expect(result.success).toBe(false);
  });
});

describe('parseTransactionData（自动检测）', () => {
  it('应自动检测 JSON 格式', () => {
    const content = JSON.stringify(steamReport);
    const result = parseTransactionData(content);

    expect(result.success).toBe(true);
    expect(result.format).toBe('json');
  });

  it('应自动检测 CSV 格式', () => {
    const result = parseTransactionData(historyCSV);

    expect(result.success).toBe(true);
    expect(result.format).toBe('csv');
  });

  it('应处理无法识别的格式', () => {
    const result = parseTransactionData('???random???');

    expect(result.success).toBe(false);
  });
});

describe('parseLicenseJSON', () => {
  it('应从 Steam_Report 中提取许可', () => {
    const content = JSON.stringify(steamReport);
    const result = parseLicenseJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(4);
  });

  it('应解析普通许可数组', () => {
    const content = JSON.stringify([
      { date: '2024-01-01', name: 'Game1', category: 'Steam 商店', details: 'test' },
    ]);
    const result = parseLicenseJSON(content);

    expect(result.success).toBe(true);
    expect(result.data[0].category).toBe('store');
  });

  it('应跳过缺少日期或名称的记录', () => {
    const content = JSON.stringify([
      { date: '', name: 'NoDate' },
      { date: '2024-01-01', name: 'Valid' },
    ]);
    const result = parseLicenseJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
  });
});

describe('parseLicenseCSV', () => {
  it('应解析许可 CSV', () => {
    const result = parseLicenseCSV(licenseCSV);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(result.data[0].name).toBe('Portal 2');
  });

  it('应拒绝非许可 CSV', () => {
    const csv = 'name,age\nAlice,30';
    const result = parseLicenseCSV(csv);

    expect(result.success).toBe(false);
  });
});

describe('parseLicenseData（自动检测）', () => {
  it('应自动检测 JSON 格式', () => {
    const content = JSON.stringify(steamReport);
    const result = parseLicenseData(content);

    expect(result.success).toBe(true);
  });

  it('应自动检测 CSV 格式', () => {
    const result = parseLicenseData(licenseCSV);

    expect(result.success).toBe(true);
  });
});

describe('extractCdkGames', () => {
  it('应从许可记录中提取 CDK 和礼物游戏', () => {
    const content = JSON.stringify(steamReport);
    const report = parseSteamReport(content);
    const cdkGames = extractCdkGames(report.licenses);

    expect(cdkGames).toHaveLength(2);
    expect(cdkGames[0].name).toBe('Half-Life 2');
    expect(cdkGames[0].acq).toBe('cdk');
    expect(cdkGames[1].name).toBe('Left 4 Dead 2');
    expect(cdkGames[1].acq).toBe('gift');
  });

  it('应生成搜索关键词（移除特殊字符）', () => {
    const content = JSON.stringify(steamReport);
    const report = parseSteamReport(content);
    const cdkGames = extractCdkGames(report.licenses);

    // Half-Life 2 → half-life 2 → 去掉 - → halflife 2
    expect(cdkGames[0].search_q).toMatch(/halflife/);
  });

  it('应处理空许可列表', () => {
    const result = extractCdkGames([]);
    expect(result).toHaveLength(0);
  });
});
