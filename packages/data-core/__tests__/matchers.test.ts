/**
 * 匹配算法单元测试
 * 验证原版（Levenshtein）与融合版（Jaccard-like）算法的匹配质量
 */

import { describe, it, expect } from 'vitest';
import {
  normalizeName,
  calculateSimilarity,
  normalizeNameFused,
  calculateSimilarityFused,
} from '../src/matchers/normalizer.js';
import { matchGames, buildGameIndex } from '../src/matchers/engine.js';
import type { UnifiedGame } from '../src/types/game.js';

describe('normalizeName（原版）', () => {
  it('应转小写并移除商标符号', () => {
    // - 属于非字母数字中文空格，被正则移除
    expect(normalizeName('Half-Life® 2™')).toBe('halflife 2');
  });

  it('应移除冠词 the/a/an', () => {
    expect(normalizeName('The Witcher 3')).toBe('witcher 3');
    expect(normalizeName('A Hat in Time')).toBe('hat in time');
  });

  it('应只保留字母数字中文空格', () => {
    // ：和. 被移除，结果无空格分隔
    expect(normalizeName('游戏：始.md')).toBe('游戏始md');
  });

  it('应处理空值', () => {
    expect(normalizeName(undefined)).toBe('');
    expect(normalizeName(null)).toBe('');
    expect(normalizeName('')).toBe('');
  });
});

describe('normalizeNameFused（融合版）', () => {
  it('应转小写并移除商标符号', () => {
    expect(normalizeNameFused('Half-Life® 2™')).toBe('half life 2');
  });

  it('应移除圆括号内容', () => {
    expect(normalizeNameFused('游戏名(原版)')).toBe('游戏名');
    expect(normalizeNameFused('Game (Original)')).toBe('game');
  });

  it('应移除方括号内容', () => {
    expect(normalizeNameFused('游戏名[限定版]')).toBe('游戏名');
    expect(normalizeNameFused('Game [Deluxe]')).toBe('game');
  });

  it('应将标点 :-_–— 替换为空格', () => {
    expect(normalizeNameFused('Half-Life_2')).toBe('half life 2');
    // 全角：不在替换集，会被后续正则移除
    expect(normalizeNameFused('游戏：始')).toBe('游戏始');
    // 半角: 在替换集中
    expect(normalizeNameFused('游戏:始')).toBe('游戏 始');
  });

  it('应只保留字母数字中文空格', () => {
    // @ 和 # 被移除，始是中文保留
    expect(normalizeNameFused('游戏@始#123')).toBe('游戏始123');
  });

  it('不应移除冠词 the/a/an', () => {
    expect(normalizeNameFused('The Witcher 3')).toBe('the witcher 3');
  });

  it('应合并多个空格并 trim', () => {
    expect(normalizeNameFused('  游戏   始  ')).toBe('游戏 始');
  });

  it('应处理空值', () => {
    expect(normalizeNameFused(undefined)).toBe('');
    expect(normalizeNameFused(null)).toBe('');
    expect(normalizeNameFused('')).toBe('');
  });
});

describe('calculateSimilarity（原版 Levenshtein）', () => {
  it('完全相同返回 1', () => {
    expect(calculateSimilarity('Witcher 3', 'Witcher 3')).toBe(1);
  });

  it('空字符串返回 0', () => {
    expect(calculateSimilarity('', 'test')).toBe(0);
    expect(calculateSimilarity('test', '')).toBe(0);
  });

  it('相似字符串返回高相似度', () => {
    const score = calculateSimilarity('Witcher 3', 'Witcher');
    expect(score).toBeGreaterThan(0.7);
  });

  it('不相似字符串返回低相似度', () => {
    const score = calculateSimilarity('abc', 'xyz');
    expect(score).toBeLessThan(0.3);
  });
});

describe('calculateSimilarityFused（融合版 Jaccard-like）', () => {
  it('完全相同返回 1', () => {
    expect(calculateSimilarityFused('Witcher 3', 'Witcher 3')).toBe(1);
  });

  it('空字符串返回 0', () => {
    expect(calculateSimilarityFused('', 'test')).toBe(0);
    expect(calculateSimilarityFused('test', '')).toBe(0);
    expect(calculateSimilarityFused(undefined, 'test')).toBe(0);
  });

  it('子串包含应返回 0.9', () => {
    expect(calculateSimilarityFused('GTA', 'GTA V')).toBe(0.9);
    expect(calculateSimilarityFused('Grand Theft Auto', 'Grand')).toBe(0.9);
  });

  it('中文字符交集相似度', () => {
    const score = calculateSimilarityFused('塞尔达传说', '塞尔达');
    // '塞尔达传说' 包含 '塞尔达' → 0.9
    expect(score).toBe(0.9);
  });

  it('无交集返回 0', () => {
    const score = calculateSimilarityFused('abc', 'xyz');
    expect(score).toBe(0);
  });
});

describe('matchGames 双算法对比', () => {
  const mockGames: UnifiedGame[] = [
    {
      appId: 570,
      name: { cn: 'Dota 2', en: 'Dota 2' },
      pricing: { cnPrice: 0, lowestPrice: 0, lowestRegion: '', priceDiff: 0, discount: '', regionPrices: {} },
      metadata: { rating: 90, reviewCount: 1000, coverUrl: '', storeUrl: '' },
    },
    {
      appId: 578080,
      name: { cn: '绝地求生', en: "PLAYERUNKNOWN'S BATTLEGROUNDS" },
      pricing: { cnPrice: 98, lowestPrice: 98, lowestRegion: 'CN', priceDiff: 0, discount: '', regionPrices: {} },
      metadata: { rating: 70, reviewCount: 500, coverUrl: '', storeUrl: '' },
    },
  ];

  it('原版算法应通过 AppID 精确匹配', () => {
    const result = matchGames(
      [{ appId: 570, name: 'Dota 2' }],
      mockGames,
      { algorithm: 'levenshtein' }
    );
    expect(result.matched).toHaveLength(1);
    expect(result.stats.exact).toBe(1);
  });

  it('融合算法应通过 AppID 精确匹配', () => {
    const result = matchGames(
      [{ appId: 570, name: 'Dota 2' }],
      mockGames,
      { algorithm: 'fused' }
    );
    expect(result.matched).toHaveLength(1);
    expect(result.stats.exact).toBe(1);
  });

  it('融合算法应通过中文名模糊匹配', () => {
    const result = matchGames(
      [{ name: '绝地求生' }],
      mockGames,
      { algorithm: 'fused', useAppIdMatch: false }
    );
    expect(result.matched).toHaveLength(1);
    expect(result.matched[0].matchedGame?.appId).toBe(578080);
  });

  it('融合算法子串包含应高置信度匹配', () => {
    const result = matchGames(
      [{ name: 'Dota' }],
      mockGames,
      { algorithm: 'fused', useAppIdMatch: false, fuzzyThreshold: 0.8 }
    );
    // 'Dota' 是 'Dota 2' 的子串 → 0.9 >= 0.8 → 模糊匹配
    expect(result.matched).toHaveLength(1);
    expect(result.stats.fuzzy).toBe(1);
  });

  it('无匹配项应返回 unmatched', () => {
    const result = matchGames(
      [{ name: '不存在的游戏' }],
      mockGames,
      { algorithm: 'fused', useAppIdMatch: false, fuzzyThreshold: 0.9 }
    );
    expect(result.unmatched).toHaveLength(1);
    expect(result.matched).toHaveLength(0);
  });

  it('buildGameIndex 融合版索引应包含中英文名', () => {
    const index = buildGameIndex(mockGames, 'fused');
    expect(index.byAppId.size).toBe(2);
    expect(index.byNormalizedName.has('dota 2')).toBe(true);
    expect(index.byNormalizedName.has('绝地求生')).toBe(true);
    // ' 被正则直接移除（非替换为空格）→ "playerunknowns battlegrounds"
    expect(index.byNormalizedName.has('playerunknowns battlegrounds')).toBe(true);
  });
});
