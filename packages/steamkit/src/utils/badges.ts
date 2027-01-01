/**
 * Steam 徽章解析工具
 *
 * 提供 Steam Web API `IPlayerService/GetBadges` 返回徽章的通用分类、
 * 命名补全与图标 URL 生成。不依赖具体业务项目，可被多项目复用。
 *
 * 设计原则：
 * - GetBadges 返回的 `appid` 对游戏/活动徽章可能缺失，因此所有分类函数
 *   优先使用 `badgeid`（Steam 内部 badge_type ID）作为兜底。
 * - 社区徽章（固定 badgeid）与活动徽章（部分有 badgeid、部分有 appid）
 *   统一处理，返回 `game | event | community | foil` 四类。
 */

import type { SteamBadge } from '../types/api.js';

// ============================================================
// 类型定义
// ============================================================

/** 徽章分类 */
export type SteamBadgeType = 'game' | 'event' | 'community' | 'foil' | 'unknown';

/** 活动勋章定义（参考 steam-badges-card-view 脚本整理） */
export interface SteamActivityBadgeDef {
  name: string;
  /** 游戏/活动 AppID（卡牌类活动） */
  appId?: string;
  /** 非卡牌类活动/社区徽章的 badge_type ID */
  badgeId?: number;
  type: 'sale' | 'collection' | 'awards' | 'nomination' | 'replay' | 'event' | 'community' | 'special';
  /** 最大等级；-1 表示无上限，0 表示未知 */
  maxLevel: number;
  hasFoil: boolean;
  /** 是否已绝版 */
  isRetired: boolean;
  year: number;
  season: string;
}

/** 活动勋章类型（与 SteamActivityBadgeDef['type'] 等价） */
export type ActivityBadgeType = SteamActivityBadgeDef['type'];

// ============================================================
// 常量：Steam 固定社区徽章（profile badges）
// ============================================================

/**
 * Steam 固定社区徽章 badgeid → 名称
 *
 * 来源：Steam 个人资料页固定徽章顺序 + 社区资料整理。
 * 对于不在表中的 badgeid，仍视为社区徽章，但显示为 "社区徽章 #${badgeid}"。
 */
export const STEAM_COMMUNITY_BADGE_NAMES: Record<number, string> = {
  1: 'Years of Service',
  2: 'Community Ambassador',
  3: 'Steam Translation Contribution',
  8: 'Steam Community Moderator',
  9: 'Steamworks Developer',
  12: 'Steam Translation Contribution',
  14: 'Community Patron',
  15: 'Years of Service',
  16: 'Steam Points Shop',
  17: 'Steam Deck Verified',
  18: 'Steam Beta Test',
  19: 'Years of Service',
  20: 'Years of Service',
  21: 'Years of Service',
  22: 'Years of Service',
  23: 'Years of Service',
  24: 'Years of Service',
  25: 'Years of Service',
  26: 'Years of Service',
  27: 'Years of Service',
  28: 'Years of Service',
};

/** 特卖/活动/节日徽章 AppID 映射（覆盖 2013-2026） */
export const STEAM_EVENT_APPID_MAP: Record<number, string> = {
  // 2026
  4761370: '2026 年夏日特卖',
  4844660: '2026 年夏日收藏',
  // 2025
  4113600: '2025 年冬日特卖',
  4098760: '2025 年夏日特卖',
  3902760: '2025 年春季特卖',
  3558920: '2025 年夏日特卖',
  3558940: '2025 年冬日特卖',
  4228010: '2025 年冬日收藏',
  3812610: '2025 年夏日收藏',
  // 2024
  3567630: '2024 年冬日特卖',
  3443010: '2024 年夏日特卖',
  3220140: '2024 年春季特卖',
  3412320: '2024 年冬日收藏',
  2861690: '2024 年夏日特卖',
  2861720: '2024 年冬日特卖',
  3027110: '2024 年夏日收藏',
  // 2023
  3091960: '2023 年冬日特卖',
  2881690: '2023 年夏日特卖',
  2700500: '2023 年春季特卖',
  2640280: '2023 年冬日特卖',
  2750340: '2023 年冬日收藏',
  2459330: '2023 年夏日特卖',
  2460510: '2023 年夏日收藏',
  // 2022
  2682730: '2022 年冬日特卖',
  2489650: '2022 年夏日特卖',
  2320430: '2022 年秋季特卖',
  2243720: '2022 Steam 大奖',
  2243810: '2022 年冬日收藏',
  2021850: '2022 年夏日特卖',
  2055870: '2022 年夏日收藏',
  // 2021
  2058740: '2021 年冬日特卖',
  1957300: '2021 年夏日特卖',
  1797760: '2021 Steam 大奖',
  1846860: '2021 年冬日收藏',
  1659580: '2021 年夏日收藏',
  1658760: '2021 年夏日特卖',
  1615900: '2021 年春季收藏',
  // 2020
  1824400: '2020 年冬日特卖',
  1703340: '2020 年夏日特卖',
  1465680: '2020 年冬日特卖',
  1492660: '2020 年冬日收藏',
  1343890: '2020 年夏日特卖',
  // 2019
  1531430: '2019 年冬日特卖',
  1411040: '2019 年夏日特卖',
  1283310: '2019 年秋季特卖',
  1264260: '2019 年冬日特卖',
  1264280: '2019 年春节特卖',
  // 2018
  1254900: '2018 年冬日特卖',
  1111370: '2018 年夏日特卖',
  977950: '2018 年秋季特卖',
  1264290: '2018 年冬日特卖',
  1264300: '2018 年夏日特卖',
  1264310: '2018 年春节特卖',
  // 2017
  991980: '2017 年冬日特卖',
  866930: '2017 年夏日特卖',
  748210: '2017 年秋日特卖',
  1264320: '2017 年冬日特卖',
  1264330: '2017 年夏日特卖',
  1264340: '2017 Steam 大奖',
  // 2016
  630870: '2016 年夏日特卖',
  516940: '2016 年冬日特卖',
  1264350: '2016 年冬日特卖',
  // 2015
  408590: '2015 年夏日特卖',
  302200: '2015 年冬日特卖',
  // 2014
  224260: '2014 年夏日特卖',
  161330: '2014 年冬日特卖',
  // 2013
  104700: '2013 年夏日特卖',
  57430: '2013 年冬日特卖',
  // 2012
  207250: '2012 年假日特卖',
  // Steam 大奖
  4770200: '2025 Steam 大奖投票',
  4149180: '2024 Steam 大奖投票',
  3934100: '2023 Steam 大奖投票',
  3711000: '2022 Steam 大奖投票',
  3510200: '2021 Steam 大奖投票',
  3326500: '2020 Steam 大奖投票',
  3125400: '2019 Steam 大奖投票',
  2944230: '2018 Steam 大奖投票',
  1510: 'Steam 大奖 (2016)',
  660: 'Steam 大奖 (2015)',
  531: 'Steam 大奖 (2014)',
  // 周年庆
  2519800: 'Steam 20 周年纪念',
  1978740: 'Steam 18 周年纪念',
};

/**
 * 活动/社区勋章静态数据库（2011-2026）
 * 包含 badgeId（非卡牌类）或 appId（卡牌类）
 */
export const STEAM_ACTIVITY_BADGES: SteamActivityBadgeDef[] = [
  // ---- 2026 ----
  { name: 'Summer Sale 2026', appId: '4761370', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: false, year: 2026, season: 'summer' },
  { name: 'Summer Collection 2026', appId: '4844660', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: false, year: 2026, season: 'summer' },
  // ---- 2025 ----
  { name: 'Winter Sale 2025', appId: '3558940', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2025, season: 'winter' },
  { name: 'Winter Collection 2025', appId: '4228010', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2025, season: 'winter' },
  { name: 'Steam Awards Nomination Committee 2025', badgeId: 70, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2025, season: 'awards' },
  { name: 'Steam Replay 2025', badgeId: 69, type: 'replay', maxLevel: 1, hasFoil: false, isRetired: true, year: 2025, season: 'special' },
  { name: 'Summer Sale 2025', appId: '3558920', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2025, season: 'summer' },
  { name: 'Summer Collection 2025', appId: '3812610', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2025, season: 'summer' },
  // ---- 2024 ----
  { name: 'Winter Collection 2024', appId: '3412320', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2024, season: 'winter' },
  { name: 'Winter Sale 2024', appId: '2861720', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2024, season: 'winter' },
  { name: 'Steam Replay 2024', badgeId: 68, type: 'replay', maxLevel: 1, hasFoil: false, isRetired: true, year: 2024, season: 'special' },
  { name: 'Steam Awards Nomination Committee 2024', badgeId: 67, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2024, season: 'awards' },
  { name: 'Summer Sale 2024', appId: '2861690', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2024, season: 'summer' },
  { name: 'Summer Collection 2024', appId: '3027110', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2024, season: 'summer' },
  // ---- 2023 ----
  { name: 'Winter Sale 2023', appId: '2640280', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2023, season: 'winter' },
  { name: 'Winter Collection 2023', appId: '2750340', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2023, season: 'winter' },
  { name: 'Steam Replay 2023', badgeId: 66, type: 'replay', maxLevel: 1, hasFoil: false, isRetired: true, year: 2023, season: 'special' },
  { name: 'Steam Awards Nomination Committee 2023', badgeId: 65, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2023, season: 'awards' },
  { name: 'Summer Sale 2023', appId: '2459330', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2023, season: 'summer' },
  { name: 'Summer Collection 2023', appId: '2460510', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2023, season: 'summer' },
  // ---- 2022 ----
  { name: 'Steam Replay 2022', badgeId: 64, type: 'replay', maxLevel: 1, hasFoil: false, isRetired: true, year: 2022, season: 'special' },
  { name: 'Steam Awards 2022', appId: '2243720', type: 'awards', maxLevel: -1, hasFoil: true, isRetired: true, year: 2022, season: 'awards' },
  { name: 'Winter Collection 2022', appId: '2243810', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2022, season: 'winter' },
  { name: 'Steam Awards Nomination Committee 2022', badgeId: 63, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2022, season: 'awards' },
  { name: 'Steam Next Fest October 2022', badgeId: 62, type: 'event', maxLevel: 6, hasFoil: false, isRetired: true, year: 2022, season: 'special' },
  { name: 'Summer Sale 2022', appId: '2021850', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2022, season: 'summer' },
  { name: "Clorthax's Paradox Party 2022", badgeId: 61, type: 'event', maxLevel: 10, hasFoil: false, isRetired: true, year: 2022, season: 'special' },
  { name: 'Summer Collection 2022', appId: '2055870', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2022, season: 'summer' },
  { name: 'Steam Next Fest June 2022', badgeId: 60, type: 'event', maxLevel: -1, hasFoil: false, isRetired: true, year: 2022, season: 'special' },
  { name: '2022 Steam Cup', badgeId: 59, type: 'event', maxLevel: 1, hasFoil: false, isRetired: true, year: 2022, season: 'special' },
  // ---- 2021 ----
  { name: 'Steam Awards 2021', appId: '1797760', type: 'awards', maxLevel: -1, hasFoil: true, isRetired: true, year: 2021, season: 'awards' },
  { name: 'Winter Sale 2021', appId: '1846860', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2021, season: 'winter' },
  { name: 'Steam Awards Nomination Committee 2021', badgeId: 56, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2021, season: 'awards' },
  { name: 'Steam Awards Nomination Committee 2021 Classic', badgeId: 57, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2021, season: 'awards' },
  { name: 'Summer Collection 2021', appId: '1659580', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2021, season: 'summer' },
  { name: 'The Masked Avenger', badgeId: 51, type: 'event', maxLevel: 1, hasFoil: false, isRetired: true, year: 2021, season: 'special' },
  { name: 'The Trailblazing Explorer', badgeId: 52, type: 'event', maxLevel: 1, hasFoil: false, isRetired: true, year: 2021, season: 'special' },
  { name: 'The Gorilla Scientist', badgeId: 53, type: 'event', maxLevel: 1, hasFoil: false, isRetired: true, year: 2021, season: 'special' },
  { name: 'The Paranormal Professor', badgeId: 54, type: 'event', maxLevel: 1, hasFoil: false, isRetired: true, year: 2021, season: 'special' },
  { name: 'The Ghost Detective', badgeId: 55, type: 'event', maxLevel: 1, hasFoil: false, isRetired: true, year: 2021, season: 'special' },
  { name: 'Summer Sale 2021', appId: '1658760', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2021, season: 'summer' },
  { name: 'Spring Collection 2021', appId: '1615900', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2021, season: 'spring' },
  // ---- 2020 ----
  { name: 'Winter Sale 2020', appId: '1465680', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2020, season: 'winter' },
  { name: 'Winter Collection 2020', appId: '1492660', type: 'collection', maxLevel: 40, hasFoil: false, isRetired: true, year: 2020, season: 'winter' },
  { name: 'Steam Awards Nomination Committee 2020', badgeId: 50, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2020, season: 'awards' },
  { name: 'Community Contributor', badgeId: 48, type: 'community', maxLevel: -1, hasFoil: false, isRetired: true, year: 2020, season: 'special' },
  { name: 'Community Patron', badgeId: 49, type: 'community', maxLevel: -1, hasFoil: false, isRetired: true, year: 2020, season: 'special' },
  { name: 'Summer Sale 2020', appId: '1343890', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2020, season: 'summer' },
  // ---- 2019 ----
  { name: 'Winter Sale 2019', appId: '1264260', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2019, season: 'winter' },
  { name: 'Steam Grand Prix 2019', badgeId: 45, type: 'event', maxLevel: -1, hasFoil: false, isRetired: true, year: 2019, season: 'summer' },
  { name: 'Steam Awards Nomination Committee 2019', badgeId: 47, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2019, season: 'awards' },
  { name: 'Lunar New Year Sale 2019', appId: '1264280', type: 'sale', maxLevel: -1, hasFoil: false, isRetired: true, year: 2019, season: 'lunar' },
  // ---- 2018 ----
  { name: 'Winter Sale 2018', appId: '1264290', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2018, season: 'winter' },
  { name: 'Steam Awards Nomination Committee 2018', badgeId: 44, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2018, season: 'awards' },
  { name: 'Summer Sale 2018', appId: '1264300', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2018, season: 'summer' },
  { name: 'Lunar New Year Sale 2018', appId: '1264310', type: 'sale', maxLevel: -1, hasFoil: false, isRetired: true, year: 2018, season: 'lunar' },
  // ---- 2017 ----
  { name: 'Winter Sale 2017', appId: '1264320', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2017, season: 'winter' },
  { name: 'Steam Awards 2017', appId: '1264340', type: 'awards', maxLevel: -1, hasFoil: true, isRetired: true, year: 2017, season: 'awards' },
  { name: 'Steam Awards Nomination Committee 2017', badgeId: 43, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2017, season: 'awards' },
  { name: 'Summer Sale 2017', appId: '1264330', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2017, season: 'summer' },
  // ---- 2016 ----
  { name: 'Winter Sale 2016', appId: '1264350', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2016, season: 'winter' },
  { name: 'Steam Awards Nomination Committee 2016', badgeId: 42, type: 'nomination', maxLevel: 4, hasFoil: false, isRetired: true, year: 2016, season: 'awards' },
  { name: 'Summer Sale 2016', appId: '630870', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2016, season: 'summer' },
  { name: 'Winter Sale 2016', appId: '516940', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2016, season: 'winter' },
  // ---- 2015 ----
  { name: 'Summer Sale 2015', appId: '408590', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2015, season: 'summer' },
  { name: 'Winter Sale 2015', appId: '302200', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2015, season: 'winter' },
  // ---- 2014 ----
  { name: 'Summer Sale 2014', appId: '224260', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2014, season: 'summer' },
  { name: 'Winter Sale 2014', appId: '161330', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2014, season: 'winter' },
  // ---- 2013 ----
  { name: 'Summer Sale 2013', appId: '104700', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2013, season: 'summer' },
  { name: 'Winter Sale 2013', appId: '57430', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2013, season: 'winter' },
  // ---- 2012 ----
  { name: '2012 年假日特卖', appId: '207250', type: 'sale', maxLevel: -1, hasFoil: true, isRetired: true, year: 2012, season: 'winter' },
];

/** 活动勋章类型中文标签 */
export const ACTIVITY_TYPE_LABELS: Record<SteamActivityBadgeDef['type'], string> = {
  sale: '特卖',
  collection: '收藏',
  awards: '颁奖',
  nomination: '提名',
  replay: '回顾',
  event: '活动',
  community: '社区',
  special: '特殊',
};

// ============================================================
// 纯函数：分类与命名
// ============================================================

/**
 * 判断是否为游戏徽章（存在有效 appid）
 */
export function isSteamGameBadge(badge: Pick<SteamBadge, 'appid'>): boolean {
  return typeof badge.appid === 'number' && badge.appid > 0;
}

/**
 * 根据 badgeid 查找活动/社区勋章定义
 */
export function findSteamActivityBadge(input: {
  appid?: number | string;
  badgeId?: number;
  name?: string;
}): SteamActivityBadgeDef | undefined {
  const appidStr = input.appid != null ? String(input.appid) : undefined;
  const nameLower = input.name?.toLowerCase();

  return STEAM_ACTIVITY_BADGES.find((ab) => {
    if (appidStr && ab.appId === appidStr) return true;
    if (input.badgeId != null && ab.badgeId === input.badgeId) return true;
    if (nameLower && ab.name.toLowerCase().includes(nameLower)) return true;
    return false;
  });
}

/**
 * 判断是否为固定社区徽章（通过 badgeid）
 */
export function isSteamCommunityBadge(badge: Pick<SteamBadge, 'badgeid' | 'appid'>): boolean {
  if (isSteamGameBadge(badge)) return false;
  if (badge.badgeid in STEAM_COMMUNITY_BADGE_NAMES) return true;
  return false;
}

/**
 * 获取固定社区徽章名称；未知时返回兜底名称
 */
export function getSteamCommunityBadgeName(badgeid: number): string {
  return STEAM_COMMUNITY_BADGE_NAMES[badgeid] ?? `社区徽章 #${badgeid}`;
}

/**
 * 分类 Steam 徽章
 *
 * 优先级：
 * 1. 有有效 appid → 可能是 game 或 event（查活动表）
 * 2. 无 appid 但命中活动/社区表 → event / community
 * 3. 无 appid 且不在表中 → 视为未知（unknown）而非默认 community
 */
export function classifySteamBadge(badge: SteamBadge): SteamBadgeType {
  const appid = badge.appid ?? 0;
  const badgeid = badge.badgeid;

  // 1. 有有效 appid
  if (appid > 0) {
    if (STEAM_EVENT_APPID_MAP[appid]) return 'event';
    const activity = findSteamActivityBadge({ appid });
    if (activity) {
      return activity.type === 'community' ? 'community' : 'event';
    }
    return 'game';
  }

  // 2. 无 appid，查活动/社区表
  const activity = findSteamActivityBadge({ badgeId: badgeid });
  if (activity) {
    return activity.type === 'community' ? 'community' : 'event';
  }

  // 3. 固定社区 badgeid
  if (badgeid in STEAM_COMMUNITY_BADGE_NAMES) return 'community';

  // 4. 兜底：unknown（避免把缺失 appid 的游戏徽章误判为社区）
  return 'unknown';
}

/**
 * 解析徽章名称（无需外部游戏库，纯基于 badgeid/appid 映射）
 *
 * 返回 { name, isActivity }，isActivity 表示是否命中活动/社区表。
 */
export function resolveSteamBadgeName(
  badge: SteamBadge
): { name: string; type: SteamBadgeType; activity?: SteamActivityBadgeDef } {
  const type = classifySteamBadge(badge);
  const appid = badge.appid ?? 0;

  // 活动 appid 映射
  const eventName = appid > 0 ? STEAM_EVENT_APPID_MAP[appid] : undefined;
  if (eventName) {
    return { name: eventName, type };
  }

  // 活动/社区表
  const activity = findSteamActivityBadge({ appid: appid || undefined, badgeId: badge.badgeid });
  if (activity) {
    return { name: activity.name, type, activity };
  }

  // 固定社区徽章
  if (type === 'community' || badge.badgeid in STEAM_COMMUNITY_BADGE_NAMES) {
    return { name: getSteamCommunityBadgeName(badge.badgeid), type: 'community' };
  }

  // 游戏徽章但名称未知
  if (type === 'game') {
    return { name: appid > 0 ? `App ${appid}` : '未知游戏徽章', type };
  }

  return { name: `徽章 #${badge.badgeid}`, type: 'unknown' };
}

// ============================================================
// 纯函数：图标 URL
// ============================================================

/**
 * 生成 Steam 社区徽章图标 URL
 *
 * 游戏徽章：返回商店胶囊图（基于 appid）
 * 活动/社区徽章：返回 Steam 社区物品图标（基于 appid）
 * 未知徽章：返回空字符串
 */
export function getSteamBadgeIconUrl(
  badge: SteamBadge,
  opts: { size?: 'small' | 'medium' | 'large' } = {}
): string {
  const { size = 'medium' } = opts;
  const appid = badge.appid ?? 0;

  if (appid > 0) {
    // 游戏/活动统一使用社区物品图标（部分活动有 appid）
    const iconSize = size === 'small' ? 64 : size === 'large' ? 256 : 128;
    return `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/items/${appid}/${iconSize}.png`;
  }

  return '';
}

/** 生成活动勋章图标 URL（兼容旧接口） */
export function getSteamActivityIconUrl(appid: number): string {
  if (!appid) return '';
  return `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/items/${appid}/icon_64x64.png`;
}

// ============================================================
// 纯函数：等级与进度
// ============================================================

/**
 * 获取徽章有效最大等级
 * - 游戏徽章默认 5 级
 * - 活动/社区徽章查静态表；表中 maxLevel = -1 表示无上限，返回 1
 */
export function getSteamBadgeMaxLevel(
  badge: SteamBadge,
  activity?: SteamActivityBadgeDef
): number {
  const type = classifySteamBadge(badge);
  if (type === 'game') return 5;
  if (activity && activity.maxLevel > 0) return activity.maxLevel;
  return 1;
}

/**
 * 判断徽章是否已完成（满级）
 */
export function isSteamBadgeCompleted(badge: SteamBadge): boolean {
  const type = classifySteamBadge(badge);
  if (type === 'event' || type === 'community') return badge.level >= 1;
  const maxLevel = getSteamBadgeMaxLevel(badge);
  return badge.level >= maxLevel;
}
