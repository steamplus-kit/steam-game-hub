/**
 * @steam/steamkit/utils/card-drop 卡牌掉落推断测试
 *
 * 测试纯函数推断逻辑，覆盖各种游玩时长、徽章等级组合及边界情况。
 * 参考 steampak / Idle Master Extended 的业务规则验证。
 */
import { describe, it, expect } from 'vitest';

import {
  APP_CATEGORY_CARDS,
  CARD_DROP_INTERVAL_MINUTES,
  FAST_DROP_PLAYTIME_THRESHOLD,
  MAX_BADGE_LEVEL,
  DEFAULT_TOTAL_CARDS,
  CARDS_PER_BADGE_LEVEL,
  isGameBadge,
  isBadgeFarmable,
  estimateTotalCards,
  estimateCardsDropped,
  calculateEstimatedTime,
  inferCardDropProgress,
  detectStall,
  buildFarmableGame,
  buildBadgeMap,
} from '../src/utils/card-drop.js';
import type { SteamBadge, SteamOwnedGame } from '../src/types/api.js';

// ============================================================
// 辅助：构造测试数据
// ============================================================

function makeBadge(overrides: Partial<SteamBadge> = {}): SteamBadge {
  return {
    badgeid: 1,
    appid: 730,
    level: 0,
    xp: 100,
    scarcity: 0,
    ...overrides,
  };
}

function makeGame(overrides: Partial<SteamOwnedGame> = {}): SteamOwnedGame {
  return {
    appid: 730,
    name: 'Counter-Strike 2',
    playtime_forever: 0,
    img_icon_url: 'abc',
    rtime_last_played: 0,
    ...overrides,
  };
}

// ============================================================
// 常量测试
// ============================================================

describe('card-drop constants', () => {
  it('APP_CATEGORY_CARDS 为 29（来源 steampak）', () => {
    expect(APP_CATEGORY_CARDS).toBe(29);
  });

  it('CARD_DROP_INTERVAL_MINUTES 为 30（PRD 8.3 经验值）', () => {
    expect(CARD_DROP_INTERVAL_MINUTES).toBe(30);
  });

  it('FAST_DROP_PLAYTIME_THRESHOLD 为 120（Idle Master 2 小时阈值）', () => {
    expect(FAST_DROP_PLAYTIME_THRESHOLD).toBe(120);
  });

  it('MAX_BADGE_LEVEL 为 5', () => {
    expect(MAX_BADGE_LEVEL).toBe(5);
  });

  it('DEFAULT_TOTAL_CARDS 为 8', () => {
    expect(DEFAULT_TOTAL_CARDS).toBe(8);
  });
});

// ============================================================
// isGameBadge / isBadgeFarmable 测试
// ============================================================

describe('isGameBadge', () => {
  it('有 appid 的徽章为游戏徽章', () => {
    expect(isGameBadge(makeBadge({ appid: 730 }))).toBe(true);
  });

  it('无 appid 的徽章非游戏徽章（社区/活动徽章）', () => {
    expect(isGameBadge(makeBadge({ appid: undefined }))).toBe(false);
  });

  it('appid 为 0 非游戏徽章', () => {
    expect(isGameBadge(makeBadge({ appid: 0 }))).toBe(false);
  });
});

describe('isBadgeFarmable', () => {
  it('level 0 的游戏徽章可挂卡', () => {
    expect(isBadgeFarmable(makeBadge({ appid: 730, level: 0 }))).toBe(true);
  });

  it('level 未达上限可挂卡', () => {
    expect(isBadgeFarmable(makeBadge({ appid: 730, level: 3 }))).toBe(true);
  });

  it('level 达到 MAX_BADGE_LEVEL 不可挂卡', () => {
    expect(isBadgeFarmable(makeBadge({ appid: 730, level: MAX_BADGE_LEVEL }))).toBe(false);
  });

  it('非游戏徽章不可挂卡', () => {
    expect(isBadgeFarmable(makeBadge({ appid: undefined }))).toBe(false);
  });
});

// ============================================================
// estimateTotalCards / estimateCardsDropped 测试
// ============================================================

describe('estimateTotalCards', () => {
  it('返回默认卡牌总数', () => {
    expect(estimateTotalCards(undefined)).toBe(DEFAULT_TOTAL_CARDS);
  });

  it('level=0 时仍返回默认值', () => {
    expect(estimateTotalCards(makeBadge({ level: 0 }))).toBe(DEFAULT_TOTAL_CARDS);
  });

  it('level > 0 时取 level 与默认值的较大值', () => {
    expect(estimateTotalCards(makeBadge({ level: 3 }))).toBe(DEFAULT_TOTAL_CARDS);
  });

  it('level 超过默认值时使用 level', () => {
    expect(estimateTotalCards(makeBadge({ level: 10 }))).toBe(10);
  });
});

describe('estimateCardsDropped', () => {
  it('游玩时长 0 掉落 0 张', () => {
    expect(estimateCardsDropped(0, undefined, DEFAULT_TOTAL_CARDS)).toBe(0);
  });

  it('快速掉卡阶段（< 2h）：120 分钟掉落 4 张', () => {
    const dropped = estimateCardsDropped(120, undefined, DEFAULT_TOTAL_CARDS);
    expect(dropped).toBe(4); // 120 / 30 = 4
  });

  it('快速阶段 + 稳定阶段：300 分钟掉落 7 张', () => {
    // 快速：120/30 = 4 张；稳定：(300-120)/60 = 3 张；合计 7 张
    const dropped = estimateCardsDropped(300, undefined, DEFAULT_TOTAL_CARDS);
    expect(dropped).toBe(7);
  });

  it('徽章等级优先：level 2，drop 为 ceil(total/2)*2', () => {
    // level=2 → 2 * ceil(8/2) = 8 张（PRD FR-5: 每级需 totalCards/2 张来自掉落）
    const dropped = estimateCardsDropped(0, makeBadge({ level: 2 }), DEFAULT_TOTAL_CARDS);
    expect(dropped).toBe(8);
  });

  it('取时长与徽章估算的较大值', () => {
    // 时长估算 4 张（120min），徽章估算 8 张（level 2），应取 8
    const dropped = estimateCardsDropped(120, makeBadge({ level: 2 }), DEFAULT_TOTAL_CARDS);
    expect(dropped).toBe(8);
  });

  it('掉落数不超过 total_cards 上限', () => {
    const dropped = estimateCardsDropped(99999, undefined, DEFAULT_TOTAL_CARDS);
    expect(dropped).toBe(DEFAULT_TOTAL_CARDS);
  });
});

// ============================================================
// calculateEstimatedTime 测试
// ============================================================

describe('calculateEstimatedTime', () => {
  it('剩余 0 张返回 0 分钟', () => {
    expect(calculateEstimatedTime(0)).toBe(0);
  });

  it('剩余 1 张返回 30 分钟', () => {
    expect(calculateEstimatedTime(1)).toBe(30);
  });

  it('剩余 4 张返回 120 分钟', () => {
    expect(calculateEstimatedTime(4)).toBe(120);
  });

  it('负数返回 0', () => {
    expect(calculateEstimatedTime(-5)).toBe(0);
  });
});

// ============================================================
// inferCardDropProgress 测试
// ============================================================

describe('inferCardDropProgress', () => {
  it('未游玩且无徽章：全部卡牌待掉落', () => {
    const progress = inferCardDropProgress(730, 0, undefined);
    expect(progress.appid).toBe(730);
    expect(progress.badge_level).toBe(0);
    expect(progress.cards_dropped).toBe(0);
    expect(progress.cards_remaining).toBe(DEFAULT_TOTAL_CARDS);
    expect(progress.is_completed).toBe(false);
    expect(progress.is_stalled).toBe(false);
    expect(progress.estimated_time_remaining).toBeGreaterThan(0);
  });

  it('满级徽章：标记为已完成', () => {
    const progress = inferCardDropProgress(
      730, 500, makeBadge({ level: MAX_BADGE_LEVEL })
    );
    expect(progress.is_completed).toBe(true);
    expect(progress.cards_remaining).toBe(0);
    expect(progress.estimated_time_remaining).toBe(0);
  });

  it('部分游玩：正确计算剩余卡牌', () => {
    const progress = inferCardDropProgress(730, 120, undefined); // 掉落 4 张
    expect(progress.cards_dropped).toBe(4);
    expect(progress.cards_remaining).toBe(DEFAULT_TOTAL_CARDS - 4);
    expect(progress.is_completed).toBe(false);
  });

  it('保留徽章 completion_time 作为 last_drop_time（徽章合成时间）', () => {
    const badge = makeBadge({ completion_time: 1700000000 });
    const progress = inferCardDropProgress(730, 100, badge);
    expect(progress.last_drop_time).toBe(1700000000);
  });
});

// ============================================================
// detectStall 测试
// ============================================================

describe('detectStall', () => {
  it('卡牌数变化时不停滞', () => {
    expect(detectStall(5, 4, false)).toBe(false);
    expect(detectStall(5, 4, true)).toBe(false);
  });

  it('第一次无变化不标记停滞（需连续 2 次）', () => {
    expect(detectStall(5, 5, false)).toBe(false);
  });

  it('连续两次无变化标记停滞', () => {
    expect(detectStall(5, 5, true)).toBe(true);
  });
});

// ============================================================
// buildBadgeMap 测试
// ============================================================

describe('buildBadgeMap', () => {
  it('筛选游戏徽章，排除社区/活动徽章', () => {
    const badges = [
      makeBadge({ appid: 730, level: 1 }),
      makeBadge({ appid: undefined, level: 5 }), // 社区徽章
      makeBadge({ appid: 440, level: 2 }),
    ];
    const map = buildBadgeMap(badges);
    expect(map.size).toBe(2);
    expect(map.has(730)).toBe(true);
    expect(map.has(440)).toBe(true);
  });

  it('同一 appid 多条记录保留 level 最高者', () => {
    const badges = [
      makeBadge({ appid: 730, level: 1, badgeid: 10 }),
      makeBadge({ appid: 730, level: 3, badgeid: 11 }), // foil 版本更高
    ];
    const map = buildBadgeMap(badges);
    expect(map.get(730)?.level).toBe(3);
  });

  it('空徽章列表返回空映射', () => {
    expect(buildBadgeMap([]).size).toBe(0);
  });
});

// ============================================================
// buildFarmableGame 测试
// ============================================================

describe('buildFarmableGame', () => {
  it('未游玩且无徽章：is_farmable 为 true', () => {
    const game = makeGame({ playtime_forever: 0 });
    const farmable = buildFarmableGame(game, undefined);
    expect(farmable.appid).toBe(730);
    expect(farmable.name).toBe('Counter-Strike 2');
    expect(farmable.is_farmable).toBe(true);
    expect(farmable.card_drop_remaining).toBeGreaterThan(0);
    expect(farmable.badge_level).toBe(0);
  });

  it('满级徽章：is_farmable 为 false', () => {
    const game = makeGame({ playtime_forever: 500 });
    const badge = makeBadge({ level: MAX_BADGE_LEVEL });
    const farmable = buildFarmableGame(game, badge);
    expect(farmable.is_farmable).toBe(false);
    expect(farmable.card_drop_remaining).toBe(0);
  });

  it('保留游戏元数据', () => {
    const game = makeGame({
      appid: 440,
      name: 'Team Fortress 2',
      img_icon_url: 'xyz',
      playtime_forever: 60,
      playtime_2weeks: 30,
    });
    const farmable = buildFarmableGame(game, undefined);
    expect(farmable.appid).toBe(440);
    expect(farmable.name).toBe('Team Fortress 2');
    expect(farmable.img_icon_url).toBe('xyz');
    expect(farmable.playtime_forever).toBe(60);
    expect(farmable.playtime_2weeks).toBe(30);
  });

  it('card_drop_total 使用估算值而非乘以 MAX_BADGE_LEVEL', () => {
    const game = makeGame({ playtime_forever: 0 });
    const farmable = buildFarmableGame(game, undefined);
    expect(farmable.card_drop_total).toBe(DEFAULT_TOTAL_CARDS);
  });
});

// ============================================================
// 边界场景测试
// ============================================================

describe('edge cases', () => {
  it('边界 1：游戏不在徽章列表中（从未游玩）→ 仍可挂卡', () => {
    const game = makeGame({ playtime_forever: 0 });
    const farmable = buildFarmableGame(game, undefined);
    expect(farmable.is_farmable).toBe(true);
    expect(farmable.card_drop_remaining).toBe(DEFAULT_TOTAL_CARDS);
  });

  it('边界 2：徽章满级 → 不可挂卡', () => {
    const badge = makeBadge({ level: MAX_BADGE_LEVEL });
    const game = makeGame({ playtime_forever: 1000 });
    const farmable = buildFarmableGame(game, badge);
    expect(farmable.is_farmable).toBe(false);
  });

  it('边界 3：playtime=0 但有卡牌 → 可挂卡且剩余为最大值', () => {
    const progress = inferCardDropProgress(730, 0, undefined);
    expect(progress.cards_remaining).toBe(DEFAULT_TOTAL_CARDS);
    expect(progress.is_completed).toBe(false);
  });

  it('边界 4：空徽章列表 → buildBadgeMap 返回空映射', () => {
    const map = buildBadgeMap([]);
    expect(map.size).toBe(0);
  });
});

// ============================================================
// WebAPIClient 集成测试（mock fetch）
// ============================================================

import { vi, beforeEach, afterEach } from 'vitest';
import { WebAPIClient } from '../src/client/WebAPIClient.js';

describe('WebAPIClient card-drop methods (mocked)', () => {
  let originalFetch: typeof globalThis.fetch;

  function makeMockResponse(data: unknown): Response {
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve(data),
    } as Response;
  }

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('getCardDropProgress 结合 getBadges + getOwnedGames 推断进度', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('GetBadges')) {
        return makeMockResponse({ response: { badges: [makeBadge({ appid: 730, level: 1, completion_time: 1700000000 })] } });
      }
      return makeMockResponse({ response: { game_count: 1, games: [makeGame({ appid: 730, playtime_forever: 240 })] } });
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const progress = await client.getCardDropProgress('76561198000000000', 730);
    expect(progress.appid).toBe(730);
    expect(progress.badge_level).toBe(1);
    expect(progress.last_drop_time).toBe(1700000000);
    expect(progress.cards_dropped).toBeGreaterThan(0);
  });

  it('getCardDropProgress 游戏不在 owned games 中时 playtime 兜底为 0', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('GetBadges')) {
        return makeMockResponse({ response: { badges: [] } });
      }
      return makeMockResponse({ response: { game_count: 0, games: [] } });
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const progress = await client.getCardDropProgress('76561198000000000', 730);
    expect(progress.appid).toBe(730);
    expect(progress.cards_dropped).toBe(0);
    expect(progress.cards_remaining).toBe(DEFAULT_TOTAL_CARDS);
    expect(progress.is_completed).toBe(false);
  });

  it('getFarmableGames 并发取 owned + badges，筛选可挂卡游戏', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('GetOwnedGames')) {
        return makeMockResponse({
          response: {
            game_count: 2,
            games: [
              makeGame({ appid: 730, name: 'CS2', playtime_forever: 240 }),
              makeGame({ appid: 440, name: 'TF2', playtime_forever: 60 }),
            ],
          },
        });
      }
      return makeMockResponse({
        response: {
          badges: [
            makeBadge({ appid: 730, level: 1 }),
            makeBadge({ appid: undefined, level: 5 }),
          ],
        },
      });
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const games = await client.getFarmableGames('76561198000000000');
    expect(games.length).toBeGreaterThanOrEqual(1);
    const cs2 = games.find(g => g.appid === 730);
    expect(cs2).toBeDefined();
    expect(cs2!.badge_level).toBe(1);
    expect(cs2!.card_drop_total).toBeGreaterThan(0);
  });

  it('getFarmableGames 满级游戏被过滤', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('GetOwnedGames')) {
        return makeMockResponse({
          response: { game_count: 1, games: [makeGame({ appid: 730, playtime_forever: 9999 })] },
        });
      }
      return makeMockResponse({
        response: { badges: [makeBadge({ appid: 730, level: MAX_BADGE_LEVEL })] },
      });
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const games = await client.getFarmableGames('76561198000000000');
    expect(games.length).toBe(0);
  });

  it('getFarmableGames 空 badges + 空 owned 返回空数组', async () => {
    globalThis.fetch = vi.fn(async () => makeMockResponse({}));

    const client = new WebAPIClient({ enableThrottle: false });
    const games = await client.getFarmableGames('76561198000000000');
    expect(games).toEqual([]);
  });
});
