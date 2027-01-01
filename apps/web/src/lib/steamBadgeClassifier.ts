/**
 * Steam 徽章分类器
 *
 *  / STEAM_EVENT_APPID_MAP
 *
 * 分类规则:
 *   1. appId > 0 + 命中事件表 → 节日/活动徽章 (event)
 *   2. appId > 0 + 未命中 → 游戏徽章 (game)
 *   3. appId = 0 → 社区徽章 (community)
 *
 * 季节徽章(夏日/冬日特卖等)属于节日徽章,多次参与即可合成专项成就大奖。
 */

import type { BadgeRecord } from '../db/types';

/** 节日/活动 appId 映射表(Steam 官方活动 appid) */
export const STEAM_EVENT_APPID_MAP: Record<string, string> = {
  // 2026
  '4761370': '2026 年夏日特卖',
  // 2025
  '4113600': '2025 年冬日特卖',
  '4098760': '2025 年夏日特卖',
  '3902760': '2025 年春季特卖',
  // 2024
  '3567630': '2024 年冬日特卖',
  '3443010': '2024 年夏日特卖',
  '3220140': '2024 年春季特卖',
  // 2023
  '3091960': '2023 年冬日特卖',
  '2881690': '2023 年夏日特卖',
  '2700500': '2023 年春季特卖',
  // 2022
  '2682730': '2022 年冬日特卖',
  '2489650': '2022 年夏日特卖',
  '2320430': '2022 年秋季特卖',
  // 2021
  '2285690': '2021 年冬日特卖',
  '2111170': '2021 年夏日特卖',
  '1977630': '2021 年秋季特卖',
  // 2020
  '1919510': '2020 年冬日特卖',
  '1708140': '2020 年夏日特卖',
  '1624910': '2020 年秋季特卖',
  // 2019
  '1531430': '2019 年冬日特卖',
  '1411040': '2019 年夏日特卖',
  '1283310': '2019 年秋季特卖',
  // 2018
  '1254900': '2018 年冬日特卖',
  '1111370': '2018 年夏日特卖',
  '977950': '2018 年秋季特卖',
  // 2017
  '991980': '2017 年冬日特卖',
  '866930': '2017 年夏日特卖',
  '748210': '2017 年冬日特卖',
  // 2016
  '630870': '2016 年夏日特卖',
  '516940': '2016 年冬日特卖',
  // 2015
  '408590': '2015 年夏日特卖',
  '302200': '2015 年冬日特卖',
  // 2014
  '224260': '2014 年夏日特卖',
  '161330': '2014 年冬日特卖',
  // 2013
  '104700': '2013 年夏日特卖',
  '57430': '2013 年冬日特卖',
  // 2012
  '207250': '2012 年假日特卖',

  // ===== Steam Awards (Steam 大奖) 投票活动 =====
  '4770200': '2025 Steam 大奖投票',
  '4149180': '2024 Steam 大奖投票',
  '3934100': '2023 Steam 大奖投票',
  '3711000': '2022 Steam 大奖投票',
  '3510200': '2021 Steam 大奖投票',
  '3326500': '2020 Steam 大奖投票',
  '3125400': '2019 Steam 大奖投票',
  '2944230': '2018 Steam 大奖投票',

  // ===== Steam 游戏庆祝/周年活动 =====
  '2519800': 'Steam 20 周年纪念',
  '1978740': 'Steam 18 周年纪念',

  // ===== 旧版特殊活动 =====
  '1510': 'Steam 大奖 (2016)',
  '660': 'Steam 大奖 (2015)',
  '531': 'Steam 大奖 (2014)',
};

/** 是否为 Steam 大奖相关的活动 */
const STEAM_AWARD_PATTERN = /steam.*(大奖|award)|steam.*周年|年度.*大奖/i;

export interface EventBadgeInfo {
  name: string;
  appId: number;
  /** 是否为 Steam 大奖 */
  isAward: boolean;
}

export interface ClassifiedBadges {
  /** 节日活动徽章 */
  eventBadges: BadgeRecord[];
  /** 游戏徽章 */
  gameBadges: BadgeRecord[];
  /** 社区徽章 */
  communityBadges: BadgeRecord[];
  /** Steam 大奖徽章 */
  awardBadges: BadgeRecord[];
  /** 分组: 活动名 → 徽章列表 */
  eventGroups: Record<string, BadgeRecord[]>;
  /** Steam 大奖分组 */
  awardGroups: Record<string, BadgeRecord[]>;
}

/**
 * 检测徽章是否属于 Steam 节日活动
 * 规则:
 *   1. 优先查 STEAM_EVENT_APPID_MAP
 *   2. appId > 3000000 且没有游戏名 → 可能是活动
 */
export function detectEventBadge(badge: BadgeRecord): EventBadgeInfo | null {
  if (!badge.appId || badge.appId <= 0) return null;
  const appIdStr = String(badge.appId);
  const eventName = STEAM_EVENT_APPID_MAP[appIdStr];
  if (eventName) {
    return { name: eventName, appId: badge.appId, isAward: STEAM_AWARD_PATTERN.test(eventName) };
  }
  if (badge.appId > 3000000 && !badge.gameName) {
    return { name: `Steam 活动 #${badge.appId}`, appId: badge.appId, isAward: false };
  }
  return null;
}

/**
 * 分类用户所有徽章
 */
export function classifyBadges(badges: BadgeRecord[]): ClassifiedBadges {
  const eventBadges: BadgeRecord[] = [];
  const gameBadges: BadgeRecord[] = [];
  const communityBadges: BadgeRecord[] = [];
  const awardBadges: BadgeRecord[] = [];
  const eventGroups: Record<string, BadgeRecord[]> = {};
  const awardGroups: Record<string, BadgeRecord[]> = {};

  for (const b of badges) {
    if (b.appId && b.appId > 0) {
      const evt = detectEventBadge(b);
      if (evt) {
        eventBadges.push(b);
        if (!eventGroups[evt.name]) eventGroups[evt.name] = [];
        eventGroups[evt.name].push(b);
        if (evt.isAward) {
          awardBadges.push(b);
          if (!awardGroups[evt.name]) awardGroups[evt.name] = [];
          awardGroups[evt.name].push(b);
        }
      } else {
        gameBadges.push(b);
      }
    } else {
      communityBadges.push(b);
    }
  }

  return { eventBadges, gameBadges, communityBadges, awardBadges, eventGroups, awardGroups };
}

/**
 * 用户勋章统计数据
 */
export function computeBadgeStats(badges: BadgeRecord[]) {
  const total = badges.length;
  const completed = badges.filter((b) => b.isCompleted).length;
  const totalXp = badges.reduce((s, b) => s + (b.xp || 0), 0);
  const maxLevel = badges.reduce((m, b) => Math.max(m, b.level || 1), 0);

  // 等级分布
  const levelDist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  badges.forEach((b) => {
    const lv = b.level || 1;
    levelDist[lv] = (levelDist[lv] || 0) + 1;
  });

  return { total, completed, totalXp, maxLevel, levelDist };
}
