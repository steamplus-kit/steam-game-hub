/**
 * 迁移适配器单元测试
 *
 * 覆盖：
 * - detectSource：自动检测数据来源
 * - convertAllAnalyticsData：旧版分析数据 → Unified 类型
 * - convertAllLibraryData：旧版游戏库数据 → Unified 类型
 * - parseMigrationFile：端到端解析预览
 */

import { describe, it, expect } from 'vitest';
import {
  detectSource,
  convertAllAnalyticsData,
  convertAllLibraryData,
  parseMigrationFile,
} from '../src/index.js';

// ============================================================
// detectSource
// ============================================================

describe('detectSource', () => {
  it('detects steam-analytics by source field', () => {
    expect(detectSource({ source: 'steam-analytics' })).toBe('steam-analytics');
  });

  it('detects steam-game-library by source field', () => {
    expect(detectSource({ source: 'steam-game-library' })).toBe('steam-game-library');
  });

  it('detects steam-analytics by gameCollections field', () => {
    expect(detectSource({ gameCollections: [] })).toBe('steam-analytics');
  });

  it('detects steam-game-library by cover_image field', () => {
    expect(detectSource({ cover_image: 'url' })).toBe('steam-game-library');
  });

  it('detects steam-game-library by games[].appid', () => {
    expect(detectSource({ games: [{ appid: 123 }] })).toBe('steam-game-library');
  });

  it('returns unknown for unrecognizable payloads', () => {
    expect(detectSource({ foo: 'bar' })).toBe('unknown');
    expect(detectSource({})).toBe('unknown');
  });
});

// ============================================================
// convertAllAnalyticsData
// ============================================================

describe('convertAllAnalyticsData', () => {
  const sampleGames = [
    {
      appId: 730,
      name: 'Counter-Strike 2',
      nameCn: '反恐精英2',
      nameEn: 'Counter-Strike 2',
      rating: 88.5,
      reviewCount: 1500000,
      cnPrice: 0,
      lowestPrice: 0,
      lowestRegion: '',
      priceDiff: 0,
      coverUrl: 'https://example.com/cs2.jpg',
      storeUrl: 'https://store.steampowered.com/app/730',
      releaseDate: '2023-09-27',
      type: 'game',
      regionPrices: {
        CN: { code: 'CN', price_cny: 0, original: 'Free' },
      },
    },
  ];

  const sampleTransactions = [
    {
      date: '2024-06-15',
      itemName: 'Counter-Strike 2',
      action: 'purchase',
      category: 'store',
      totalAmount: 0,
      walletChange: 0,
      paymentMethod: '支付宝',
      relatedAppId: 730,
    },
  ];

  const samplePlaytime = [
    {
      id: 'pt-730',
      appId: 730,
      name: 'Counter-Strike 2',
      playtimeForeverMinutes: 12345,
      playtimeForeverHours: 205.75,
      playtime2WeeksMinutes: 300,
      playtime2WeeksHours: 5,
      lastPlayedTimestamp: 1718500000,
      lastPlayedDate: '2024-06-15',
      recordDate: '2024-06-15',
    },
  ];

  const sampleWishlist = [
    {
      id: 'ws-123',
      appId: 123,
      name: 'Test Game',
      addedDate: '2024-01-01',
      isInLibrary: false,
    },
  ];

  const sampleLicenses = [
    {
      id: 'lic-1',
      date: '2024-03-01',
      itemName: 'Test Game',
      category: 'store',
      details: 'Steam Store',
      relatedAppId: 123,
    },
  ];

  it('converts analytics games to UnifiedGame', () => {
    const result = convertAllAnalyticsData({ games: sampleGames });

    expect(result.games).toHaveLength(1);
    const game = result.games[0];
    expect(game.appId).toBe(730);
    expect(game.name.cn).toBe('反恐精英2');
    expect(game.name.en).toBe('Counter-Strike 2');
    expect(game.metadata.rating).toBe(88.5);
    expect(game.pricing.regionPrices.CN.price_cny).toBe(0);
  });

  it('converts analytics transactions to UnifiedTransaction', () => {
    const result = convertAllAnalyticsData({ transactions: sampleTransactions });

    expect(result.transactions).toHaveLength(1);
    const tx = result.transactions[0];
    expect(tx.date).toBe('2024-06-15');
    expect(tx.item).toBe('Counter-Strike 2');
    expect(tx.action).toBe('purchase');
    expect(tx.payments[0].method).toBe('支付宝');
    expect(tx.relatedAppId).toBe(730);
  });

  it('converts analytics playtime to UnifiedPlaytime', () => {
    const result = convertAllAnalyticsData({ playtime: samplePlaytime });

    expect(result.playtime).toHaveLength(1);
    const pt = result.playtime[0];
    expect(pt.appId).toBe(730);
    expect(pt.foreverMinutes).toBe(12345);
    expect(pt.twoWeeksMinutes).toBe(300);
    expect(pt.lastPlayedTimestamp).toBe(1718500000);
  });

  it('converts analytics wishlist to UnifiedWishlist', () => {
    const result = convertAllAnalyticsData({ wishlist: sampleWishlist });

    expect(result.wishlist).toHaveLength(1);
    expect(result.wishlist[0].appId).toBe(123);
    expect(result.wishlist[0].isInLibrary).toBe(false);
  });

  it('converts analytics licenses to UnifiedLicense', () => {
    const result = convertAllAnalyticsData({ licenses: sampleLicenses });

    expect(result.licenses).toHaveLength(1);
    expect(result.licenses[0].date).toBe('2024-03-01');
    expect(result.licenses[0].name).toBe('Test Game');
    expect(result.licenses[0].relatedAppId).toBe(123);
  });

  it('handles empty input gracefully', () => {
    const result = convertAllAnalyticsData({});
    expect(result.games).toHaveLength(0);
    expect(result.transactions).toHaveLength(0);
    expect(result.playtime).toHaveLength(0);
    expect(result.wishlist).toHaveLength(0);
    expect(result.licenses).toHaveLength(0);
  });

  it('filters out invalid records (missing appId/date)', () => {
    const result = convertAllAnalyticsData({
      games: [{ appId: 0 } as any],
      transactions: [{ date: '', itemName: '' } as any],
      playtime: [{ appId: 0 } as any],
    });
    expect(result.games).toHaveLength(1); // appId=0 is falsy but valid
    expect(result.transactions).toHaveLength(0);
    expect(result.playtime).toHaveLength(1);
  });
});

// ============================================================
// convertAllLibraryData
// ============================================================

describe('convertAllLibraryData', () => {
  const sampleGames = [
    {
      appid: 570,
      name_cn: 'Dota 2',
      name_en: 'Dota 2',
      rating: 90.2,
      review_count: 800000,
      discount: '-25%',
      cn_price: 0,
      lowest_price: 0,
      lowest_region: '',
      price_diff: 0,
      cover_image: 'https://example.com/dota2.jpg',
      steam_url: 'https://store.steampowered.com/app/570',
      region_prices: {
        CN: { code: 'CN', price_cny: 0, original: 'Free' },
      },
      playtime_forever_minutes: 50000,
      playtime_2weeks_minutes: 1200,
      last_played_timestamp: 1718500000,
      achievements_total: 50,
      achievements_unlocked: 30,
      achievements_percentage: 60,
      has_dlc: true,
      has_workshop: true,
      has_market: true,
      has_leaderboards: true,
      dlc_count: 5,
    },
  ];

  const sampleTransactions = [
    {
      date: '2024-06-15',
      item: 'Dota 2',
      action: 'purchase',
      category: 'store',
      total: '¥0.00',
      wallet_change: '0',
      payments: [{ method: '支付宝', amount: '¥0.00' }],
      related_appid: 570,
    },
  ];

  it('converts library games to UnifiedGame with extensions', () => {
    const result = convertAllLibraryData({ games: sampleGames });

    expect(result.games).toHaveLength(1);
    const game = result.games[0];
    expect(game.appId).toBe(570);
    expect(game.name.cn).toBe('Dota 2');
    expect(game.metadata.rating).toBe(90.2);
    expect(game.extensions?.achievements?.total).toBe(50);
    expect(game.extensions?.dlc?.hasDLC).toBe(true);
  });

  it('extracts playtime from library games into separate UnifiedPlaytime', () => {
    const result = convertAllLibraryData({ games: sampleGames });

    expect(result.playtime).toHaveLength(1);
    const pt = result.playtime[0];
    expect(pt.appId).toBe(570);
    expect(pt.foreverMinutes).toBe(50000);
    expect(pt.twoWeeksMinutes).toBe(1200);
  });

  it('converts library transactions', () => {
    const result = convertAllLibraryData({ transactions: sampleTransactions });

    expect(result.transactions).toHaveLength(1);
    const tx = result.transactions[0];
    expect(tx.date).toBe('2024-06-15');
    expect(tx.item).toBe('Dota 2');
    expect(tx.payments[0].method).toBe('支付宝');
  });

  it('handles snake_case and camelCase fields', () => {
    const result = convertAllLibraryData({
      transactions: [
        {
          date: '2024-01-01',
          itemName: 'Game A',
          totalAmount: 100,
          walletChange: -100,
          paymentMethod: '微信',
        },
      ],
    });
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0].item).toBe('Game A');
    expect(result.transactions[0].total).toBe('100');
    expect(result.transactions[0].walletChange).toBe('-100');
    expect(result.transactions[0].payments[0].method).toBe('微信');
  });

  it('filters out games without appId', () => {
    const result = convertAllLibraryData({
      games: [
        { name_cn: 'No ID Game' } as any,
        { appid: 100, name_cn: 'Valid Game' } as any,
      ],
    });
    expect(result.games).toHaveLength(1);
    expect(result.games[0].appId).toBe(100);
  });

  it('handles empty input gracefully', () => {
    const result = convertAllLibraryData({});
    expect(result.games).toHaveLength(0);
    expect(result.transactions).toHaveLength(0);
    expect(result.playtime).toHaveLength(0);
    expect(result.wishlist).toHaveLength(0);
    expect(result.licenses).toHaveLength(0);
  });
});

// ============================================================
// parseMigrationFile (端到端)
// ============================================================

describe('parseMigrationFile', () => {
  it('parses a valid steam-analytics JSON', () => {
    const payload = {
      schemaVersion: 1,
      exportedAt: '2024-06-15T10:00:00Z',
      source: 'steam-analytics',
      games: [
        { appId: 730, nameCn: 'CS2', nameEn: 'Counter-Strike 2', rating: 88 },
      ],
      transactions: [
        { date: '2024-06-15', itemName: 'CS2', action: 'purchase' },
      ],
    };
    const { preview, data, errors } = parseMigrationFile(JSON.stringify(payload));

    expect(errors).toHaveLength(0);
    expect(preview.source).toBe('steam-analytics');
    expect(preview.exportedAt).toBe('2024-06-15T10:00:00Z');
    expect(preview.tables.games.count).toBe(1);
    expect(preview.tables.games.sample[0]).toContain('CS2');
    expect(data).not.toBeNull();
    expect(data!.games).toHaveLength(1);
    expect(data!.transactions).toHaveLength(1);
  });

  it('parses a valid steam-game-library JSON', () => {
    const payload = {
      schemaVersion: 1,
      exportedAt: '2024-06-15T10:00:00Z',
      source: 'steam-game-library',
      games: [
        { appid: 570, name_cn: 'Dota 2', name_en: 'Dota 2', rating: 90 },
      ],
    };
    const { preview, data, errors } = parseMigrationFile(JSON.stringify(payload));

    expect(errors).toHaveLength(0);
    expect(preview.source).toBe('steam-game-library');
    expect(preview.tables.games.count).toBe(1);
    expect(data!.games[0].appId).toBe(570);
  });

  it('auto-detects source from structure', () => {
    const payload = {
      games: [{ appid: 100, name_cn: 'Test', cover_image: 'url' }],
    };
    const { preview, errors } = parseMigrationFile(JSON.stringify(payload));

    expect(errors).toHaveLength(0);
    expect(preview.source).toBe('steam-game-library');
  });

  it('returns errors for invalid JSON', () => {
    const { preview, data, errors } = parseMigrationFile('not json');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('JSON');
    expect(data).toBeNull();
  });

  it('returns errors for unknown source', () => {
    const { preview, data, errors } = parseMigrationFile(
      JSON.stringify({ source: 'unknown-app' })
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('无法识别');
    expect(data).toBeNull();
  });
});
