/**
 * 成就批量同步回归测试
 * 重点覆盖限流降级后批次步进，确保不会永久跳过游戏
 */

import { describe, it, expect } from 'vitest';
import { batchSyncAchievements } from '../src/sync.js';
import type { SteamClientLike } from '../src/types.js';

function makeClient(): { client: SteamClientLike; calls: number[]; throttledOnce: { value: boolean } } {
  const calls: number[] = [];
  const throttledOnce = { value: false };

  const client: SteamClientLike = {
    async getPlayerAchievements(appId) {
      calls.push(appId);
      // 第一个游戏首次调用触发 429，验证后续批次不会跳号
      if (appId === 1 && !throttledOnce.value) {
        throttledOnce.value = true;
        throw new Error('429 rate limit exceeded');
      }
      return {
        success: true,
        gameName: `Game ${appId}`,
        achievements: [
          { apiname: 'ACH_1', achieved: 1, unlocktime: 1234567890 },
        ],
      };
    },
    async getSchemaForGame() {
      return { availableGameStats: { achievements: [] } };
    },
    async getGlobalAchievementPercentages() {
      return [];
    },
    async getRecentlyPlayedGames() {
      return { games: [] };
    },
  };

  return { client, calls, throttledOnce };
}

describe('batchSyncAchievements', () => {
  it('限流降级后仍处理全部游戏，不漏批', async () => {
    const games = Array.from({ length: 5 }, (_, i) => ({
      appId: i + 1,
      name: `Game ${i + 1}`,
    }));
    const { client, calls } = makeClient();

    const results = await batchSyncAchievements(client, games, {
      concurrency: 3,
      includeGlobalPercent: false,
    });

    // 每个游戏都应被尝试过（首个 429 的游戏也包含错误结果）
    const attempted = new Set(calls);
    for (const game of games) {
      expect(attempted.has(game.appId)).toBe(true);
    }
    expect(results).toHaveLength(games.length);
  }, 20000);
});
