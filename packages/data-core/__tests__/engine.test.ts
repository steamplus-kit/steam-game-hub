/**
 * 匹配引擎测试
 * 覆盖 mergeGameRecords、matchByName、buildGameIndex、辅助函数
 */

import { describe, it, expect } from 'vitest';
import {
  matchGames,
  buildGameIndex,
  matchByAppId,
  matchByName,
  mergeGameRecords,
} from '../src/matchers/engine.js';
import {
  extractDiscountFromName,
  cleanGameName,
  generateSearchQuery,
} from '../src/matchers/normalizer.js';
import type { UnifiedGame } from '../src/types/game.js';

const mockGames: UnifiedGame[] = [
  {
    appId: 570,
    name: { cn: 'Dota 2', en: 'Dota 2' },
    pricing: { cnPrice: 0, lowestPrice: 0, lowestRegion: 'CN', priceDiff: 0, discount: '', regionPrices: {} },
    metadata: { rating: 90, reviewCount: 1000000, coverUrl: '', storeUrl: '' },
  },
  {
    appId: 578080,
    name: { cn: '绝地求生', en: "PLAYERUNKNOWN'S BATTLEGROUNDS" },
    pricing: { cnPrice: 98, lowestPrice: 98, lowestRegion: 'CN', priceDiff: 0, discount: '', regionPrices: {} },
    metadata: { rating: 70, reviewCount: 500000, coverUrl: '', storeUrl: '' },
  },
  {
    appId: 730,
    name: { cn: '反恐精英 2', en: 'Counter-Strike 2' },
    pricing: { cnPrice: 0, lowestPrice: 0, lowestRegion: 'CN', priceDiff: 0, discount: '', regionPrices: {} },
    metadata: { rating: 88, reviewCount: 8000000, coverUrl: '', storeUrl: '' },
  },
];

describe('buildGameIndex', () => {
  it('应构建 AppID 和名称索引', () => {
    const index = buildGameIndex(mockGames, 'fused');

    expect(index.byAppId.size).toBe(3);
    expect(index.byAppId.has(570)).toBe(true);
    expect(index.byAppId.has(730)).toBe(true);
  });

  it('应索引中英文名称', () => {
    const index = buildGameIndex(mockGames, 'fused');

    expect(index.byNormalizedName.has('dota 2')).toBe(true);
    expect(index.byNormalizedName.has('绝地求生')).toBe(true);
  });

  it('原版算法索引应移除冠词', () => {
    const games: UnifiedGame[] = [
      {
        appId: 100,
        name: { cn: '', en: 'The Witcher 3' },
        pricing: { cnPrice: 0, lowestPrice: 0, lowestRegion: '', priceDiff: 0, discount: '', regionPrices: {} },
        metadata: { rating: 0, reviewCount: 0, coverUrl: '', storeUrl: '' },
      },
    ];
    const index = buildGameIndex(games, 'levenshtein');
    // 'The Witcher 3' → 移除 'the' → 'witcher 3'
    expect(index.byNormalizedName.has('witcher 3')).toBe(true);
  });
});

describe('matchByAppId', () => {
  it('应通过 AppID 精确匹配', () => {
    const index = buildGameIndex(mockGames, 'fused');
    const game = matchByAppId(570, index);

    expect(game).not.toBeNull();
    expect(game!.appId).toBe(570);
  });

  it('应返回 null 当 AppID 不存在', () => {
    const index = buildGameIndex(mockGames, 'fused');
    expect(matchByAppId(99999, index)).toBeNull();
  });
});

describe('matchByName', () => {
  it('应通过标准化名称精确匹配', () => {
    const index = buildGameIndex(mockGames, 'fused');
    const result = matchByName('Dota 2', index, 0.6, 'fused');

    expect(result).not.toBeNull();
    expect(result!.game.appId).toBe(570);
    expect(result!.score).toBe(1);
  });

  it('应通过模糊名称匹配', () => {
    const index = buildGameIndex(mockGames, 'fused');
    const result = matchByName('Dota', index, 0.8, 'fused');

    expect(result).not.toBeNull();
    expect(result!.game.appId).toBe(570);
  });

  it('应通过中文名匹配', () => {
    const index = buildGameIndex(mockGames, 'fused');
    const result = matchByName('绝地求生', index, 0.6, 'fused');

    expect(result).not.toBeNull();
    expect(result!.game.appId).toBe(578080);
  });

  it('应返回 null 当无匹配', () => {
    const index = buildGameIndex(mockGames, 'fused');
    const result = matchByName('完全不存在的游戏', index, 0.9, 'fused');

    expect(result).toBeNull();
  });

  it('应处理空名称', () => {
    const index = buildGameIndex(mockGames, 'fused');
    expect(matchByName('', index, 0.6, 'fused')).toBeNull();
  });
});

describe('matchGames', () => {
  it('应通过 AppID 精确匹配', () => {
    const result = matchGames(
      [{ appId: 570, name: 'Dota 2' }],
      mockGames,
      { algorithm: 'fused' },
    );

    expect(result.matched).toHaveLength(1);
    expect(result.stats.exact).toBe(1);
    expect(result.matched[0].matchedGame?.appId).toBe(570);
  });

  it('应通过名称模糊匹配（AppID 不存在时）', () => {
    const result = matchGames(
      [{ name: '绝地求生' }],
      mockGames,
      { algorithm: 'fused', useAppIdMatch: false },
    );

    expect(result.matched).toHaveLength(1);
    expect(result.matched[0].matchedGame?.appId).toBe(578080);
  });

  it('应将未匹配项放入 unmatched', () => {
    const result = matchGames(
      [{ name: '不存在的游戏' }],
      mockGames,
      { algorithm: 'fused', useAppIdMatch: false, fuzzyThreshold: 0.9 },
    );

    expect(result.unmatched).toHaveLength(1);
    expect(result.matched).toHaveLength(0);
  });

  it('应支持原版 Levenshtein 算法', () => {
    const result = matchGames(
      [{ appId: 570, name: 'Dota 2' }],
      mockGames,
      { algorithm: 'levenshtein' },
    );

    expect(result.matched).toHaveLength(1);
    expect(result.stats.exact).toBe(1);
  });

  it('应处理批量匹配', () => {
    const items = [
      { appId: 570, name: 'Dota 2' },
      { appId: 730, name: 'CS2' },
      { name: '不存在的游戏' },
    ];
    const result = matchGames(items, mockGames, { algorithm: 'fused', fuzzyThreshold: 0.9 });

    expect(result.matched).toHaveLength(2);
    expect(result.unmatched).toHaveLength(1);
    expect(result.stats.total).toBe(3);
  });
});

describe('mergeGameRecords', () => {
  const existing: UnifiedGame = {
    appId: 570,
    name: { cn: 'Dota 2' },
    pricing: { cnPrice: 0, lowestPrice: 0, lowestRegion: 'CN', priceDiff: 0, discount: '', regionPrices: {} },
    metadata: { rating: 90, reviewCount: 1000000, coverUrl: 'old.jpg', storeUrl: '' },
  };

  const incoming: UnifiedGame = {
    appId: 570,
    name: { en: 'Dota 2' },
    pricing: {
      cnPrice: 0,
      lowestPrice: 0,
      lowestRegion: 'CN',
      priceDiff: 0,
      discount: '-50%',
      regionPrices: { TR: { code: 'TR', price_cny: 5, original: '₺10' } },
    },
    metadata: { rating: 92, reviewCount: 0, coverUrl: 'new.jpg', storeUrl: '', genres: ['MOBA'] },
  };

  it('max 策略应合并名称（保留两者）', () => {
    const merged = mergeGameRecords(existing, incoming, 'max');

    expect(merged.name.cn).toBe('Dota 2');
    expect(merged.name.en).toBe('Dota 2');
  });

  it('max 策略应合并区域价格', () => {
    const merged = mergeGameRecords(existing, incoming, 'max');

    expect(merged.pricing.regionPrices['TR']).toBeDefined();
    expect(merged.pricing.regionPrices['TR'].price_cny).toBe(5);
  });

  it('max 策略应取较高的评分', () => {
    const merged = mergeGameRecords(existing, incoming, 'max');

    expect(merged.metadata.rating).toBe(92);
  });

  it('replace 策略应完全替换价格', () => {
    const merged = mergeGameRecords(existing, incoming, 'replace');

    expect(merged.pricing.discount).toBe('-50%');
  });

  it('keep_existing 策略应保留原价格', () => {
    const merged = mergeGameRecords(existing, incoming, 'keep_existing');

    expect(merged.pricing.discount).toBe('');
  });

  it('应合并扩展数据', () => {
    const existingWithExt: UnifiedGame = {
      ...existing,
      extensions: {
        playtime: { foreverMinutes: 100, twoWeeksMinutes: 10, lastPlayedTimestamp: null },
      },
    };
    const incomingWithExt: UnifiedGame = {
      ...incoming,
      extensions: {
        achievements: { total: 100, unlocked: 50, percentage: 50 },
      },
    };
    const merged = mergeGameRecords(existingWithExt, incomingWithExt, 'max');

    expect(merged.extensions?.playtime).toBeDefined();
    expect(merged.extensions?.achievements).toBeDefined();
  });

  it('应合并元数据数组（去重）', () => {
    const existingWithGenres: UnifiedGame = {
      ...existing,
      metadata: { ...existing.metadata, genres: ['MOBA', 'Strategy'] },
    };
    const incomingWithGenres: UnifiedGame = {
      ...incoming,
      metadata: { ...incoming.metadata, genres: ['MOBA', 'Action'] },
    };
    const merged = mergeGameRecords(existingWithGenres, incomingWithGenres, 'max');

    expect(merged.metadata.genres).toContain('MOBA');
    expect(merged.metadata.genres).toContain('Strategy');
    expect(merged.metadata.genres).toContain('Action');
    // 去重后 3 个
    expect(new Set(merged.metadata.genres).size).toBe(3);
  });
});

describe('辅助函数', () => {
  it('extractDiscountFromName 应提取折扣百分比', () => {
    expect(extractDiscountFromName('Portal 2 -50%')).toBe(50);
    expect(extractDiscountFromName('Game -75%')).toBe(75);
  });

  it('extractDiscountFromName 应处理无折扣', () => {
    expect(extractDiscountFromName('Portal 2')).toBeNull();
  });

  it('cleanGameName 应移除折扣和版本号', () => {
    expect(cleanGameName('Game -50%')).toBe('Game');
    expect(cleanGameName('Game v1.2.3')).toBe('Game');
  });

  it('generateSearchQuery 应生成无空格的搜索词', () => {
    const query = generateSearchQuery('The Witcher 3');
    // 移除冠词 + 移除空格
    expect(query).not.toContain(' ');
    expect(query.length).toBeLessThanOrEqual(50);
  });
});
