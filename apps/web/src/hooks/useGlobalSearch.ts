/**
 * 全局搜索 Hook
 *
 * 从 useGameStore 构建搜索索引，支持 4 级匹配：
 * 1. 原文名子串（100 分）
 * 2. 去标点名子串（95 分）
 * 3. 拼音首字母子串（80 分）
 * 4. 去标点拼音首字母子串（75 分）
 *
 * 性能策略：useMemo 缓存索引，仅在 games 数组引用变化时重建
 */

import { useMemo, useCallback } from 'react';
import { useGameStore } from '../store';
import type { GameRecord } from '../db/types';
import { getPinyinInitials } from '../lib/pinyin';

// 标点/空格剥离正则
const PUNCT_STRIP_RE = /[\s\-_:：·、，,.\/\\()（）\[\]【】''""]/g;

export interface SearchResult {
  game: GameRecord;
  score: number;
  displayName: string;
}

interface IndexedGame {
  game: GameRecord;
  name: string;
  nameLower: string;
  nameNoPunct: string;
  abbr: string;
  abbrNoPunct: string;
}

function buildDisplayName(game: GameRecord): string {
  return game.name?.cn || game.name?.en || (game.appId > 0 ? `App ${game.appId}` : '未知游戏');
}

/**
 * 全局搜索 Hook
 * @returns { results, search, isLoading } 搜索结果、搜索函数、加载状态
 */
export function useGlobalSearch() {
  const games = useGameStore((s) => s.games);
  const hydrated = useGameStore((s) => s.hydrated);

  // 构建搜索索引（仅在 games 引用变化时重建）
  const index = useMemo<IndexedGame[]>(() => {
    if (!games?.length) return [];
    return games.map((game) => {
      const name = buildDisplayName(game);
      const nameLower = name.toLowerCase();
      const nameNoPunct = nameLower.replace(PUNCT_STRIP_RE, '');
      const abbr = getPinyinInitials(name);
      const abbrNoPunct = abbr.replace(PUNCT_STRIP_RE, '');
      return { game, name, nameLower, nameNoPunct, abbr, abbrNoPunct };
    });
  }, [games]);

  // 搜索函数
  const search = useCallback(
    (query: string, limit = 20): SearchResult[] => {
      const q = query.trim().toLowerCase();
      if (!q || !index.length) return [];

      const qNoPunct = q.replace(PUNCT_STRIP_RE, '');
      const qAbbr = getPinyinInitials(q);
      const qAbbrNoPunct = qAbbr.replace(PUNCT_STRIP_RE, '');

      const results: SearchResult[] = [];

      for (const entry of index) {
        let score = 0;

        // 1. 原文名子串匹配
        const idx1 = entry.nameLower.indexOf(q);
        if (idx1 >= 0) {
          score = 100 - idx1 * 5;
        } else if (qNoPunct) {
          // 2. 去标点名子串匹配
          const idx2 = entry.nameNoPunct.indexOf(qNoPunct);
          if (idx2 >= 0) {
            score = 95 - idx2 * 5;
          } else if (qAbbr) {
            // 3. 拼音首字母匹配
            const idx3 = entry.abbr.indexOf(qAbbr);
            if (idx3 >= 0) {
              score = 80 - idx3 * 5;
            } else if (qAbbrNoPunct) {
              // 4. 去标点拼音首字母匹配
              const idx4 = entry.abbrNoPunct.indexOf(qAbbrNoPunct);
              if (idx4 >= 0) {
                score = 75 - idx4 * 5;
              }
            }
          }
        }

        if (score > 0) {
          // 收藏加权
          if (entry.game.isFavorite) score += 5;
          results.push({ game: entry.game, score, displayName: entry.name });
        }
      }

      // 按分数降序，同分按名称长度升序
      results.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.displayName.length - b.displayName.length;
      });

      return results.slice(0, limit);
    },
    [index],
  );

  return { search, isLoading: !hydrated, totalCount: index.length };
}
