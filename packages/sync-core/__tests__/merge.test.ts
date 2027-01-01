/**
 * 合并策略回归测试
 * 重点覆盖 playtime_2weeks 滑动窗口语义（归零必须同步归零）
 */

import { describe, it, expect } from 'vitest';
import { mergeFieldStrategy, mergeGames } from '../src/merge.js';
import type { UnifiedGame } from '@steam/data-core';

function makeGame(appId: number, forever: number, twoWeeks: number): UnifiedGame {
  return {
    appId,
    name: { en: `Game ${appId}` },
    pricing: {
      cnPrice: null,
      lowestPrice: null,
      lowestRegion: '',
      priceDiff: 0,
      discount: '0%',
      regionPrices: {},
    },
    metadata: {
      rating: 0,
      reviewCount: 0,
      coverUrl: '',
      storeUrl: '',
      type: 'game',
    },
    extensions: {
      playtime: {
        foreverMinutes: forever,
        twoWeeksMinutes: twoWeeks,
        lastPlayedTimestamp: null,
      },
    },
  };
}

describe('mergeFieldStrategy', () => {
  it('累计时长与最近游玩时间取 max', () => {
    expect(mergeFieldStrategy('playtime_forever')).toBe('max');
    expect(mergeFieldStrategy('rtime_last_played')).toBe('max');
  });

  it('近两周时长使用 replace（滑动窗口）', () => {
    expect(mergeFieldStrategy('playtime_2weeks')).toBe('replace');
  });

  it('价格字段保留旧值', () => {
    expect(mergeFieldStrategy('pricing')).toBe('keep-old');
  });
});

describe('mergeGames', () => {
  it('playtime_2weeks 归零时同步归零，forever 仍取最大值', () => {
    const existing = [makeGame(1, 600, 120)];
    const incoming = [makeGame(1, 700, 0)];

    const result = mergeGames(existing, incoming);

    expect(result.updatedCount).toBe(1);
    expect(result.merged[0].extensions?.playtime?.foreverMinutes).toBe(700);
    expect(result.merged[0].extensions?.playtime?.twoWeeksMinutes).toBe(0);
  });

  it('新游戏直接加入', () => {
    const result = mergeGames([], [makeGame(2, 10, 5)]);
    expect(result.newCount).toBe(1);
    expect(result.merged).toHaveLength(1);
  });
});
