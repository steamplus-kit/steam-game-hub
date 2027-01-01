/**
 * Steam 节日活动 appid 映射表
 *
 * 覆盖 2012-2026 冬夏秋春季特卖 + Steam Awards + 周年纪念
 * 数据来源:Steam 社区维护
 *
 * 辅助检测规则(appid > 3000000 && 不在用户游戏库中,很可能是节日活动)
 */

export interface SteamEventInfo {
  appid: number;
  name: string;
  category: 'sale' | 'awards' | 'anniversary' | 'special';
  year?: number;
}

const RAW_MAP: Record<number, [string, SteamEventInfo['category'], number?]> = {
  // 2026
  4761370: ['2026 年夏日特卖', 'sale', 2026],
  // 2025
  4113600: ['2025 年冬日特卖', 'sale', 2025],
  4098760: ['2025 年夏日特卖', 'sale', 2025],
  3902760: ['2025 年春季特卖', 'sale', 2025],
  // 2024
  3567630: ['2024 年冬日特卖', 'sale', 2024],
  3443010: ['2024 年夏日特卖', 'sale', 2024],
  3220140: ['2024 年春季特卖', 'sale', 2024],
  // 2023
  3091960: ['2023 年冬日特卖', 'sale', 2023],
  2881690: ['2023 年夏日特卖', 'sale', 2023],
  2700500: ['2023 年春季特卖', 'sale', 2023],
  // 2022
  2682730: ['2022 年冬日特卖', 'sale', 2022],
  2489650: ['2022 年夏日特卖', 'sale', 2022],
  2320430: ['2022 年秋季特卖', 'sale', 2022],
  // 2021
  2285690: ['2021 年冬日特卖', 'sale', 2021],
  2111170: ['2021 年夏日特卖', 'sale', 2021],
  1977630: ['2021 年秋季特卖', 'sale', 2021],
  // 2020
  1919510: ['2020 年冬日特卖', 'sale', 2020],
  1708140: ['2020 年夏日特卖', 'sale', 2020],
  1624910: ['2020 年秋季特卖', 'sale', 2020],
  // 2019
  1531430: ['2019 年冬日特卖', 'sale', 2019],
  1411040: ['2019 年夏日特卖', 'sale', 2019],
  1283310: ['2019 年秋季特卖', 'sale', 2019],
  // 2018
  1254900: ['2018 年冬日特卖', 'sale', 2018],
  1111370: ['2018 年夏日特卖', 'sale', 2018],
  977950: ['2018 年秋季特卖', 'sale', 2018],
  // 2017
  991980: ['2017 年冬日特卖', 'sale', 2017],
  866930: ['2017 年夏日特卖', 'sale', 2017],
  748210: ['2017 年冬日特卖', 'sale', 2017],
  // 2016
  630870: ['2016 年夏日特卖', 'sale', 2016],
  516940: ['2016 年冬日特卖', 'sale', 2016],
  // 2015
  408590: ['2015 年夏日特卖', 'sale', 2015],
  302200: ['2015 年冬日特卖', 'sale', 2015],
  // 2014
  224260: ['2014 年夏日特卖', 'sale', 2014],
  161330: ['2014 年冬日特卖', 'sale', 2014],
  // 2013
  104700: ['2013 年夏日特卖', 'sale', 2013],
  57430: ['2013 年冬日特卖', 'sale', 2013],
  // 2012
  207250: ['2012 年假日特卖', 'sale', 2012],

  // Steam Awards
  4770200: ['2025 Steam 大奖投票', 'awards', 2025],
  4149180: ['2024 Steam 大奖投票', 'awards', 2024],
  3934100: ['2023 Steam 大奖投票', 'awards', 2023],
  3711000: ['2022 Steam 大奖投票', 'awards', 2022],
  3510200: ['2021 Steam 大奖投票', 'awards', 2021],
  3326500: ['2020 Steam 大奖投票', 'awards', 2020],
  3125400: ['2019 Steam 大奖投票', 'awards', 2019],
  2944230: ['2018 Steam 大奖投票', 'awards', 2018],
  1510: ['Steam 大奖 (2016)', 'awards', 2016],
  660: ['Steam 大奖 (2015)', 'awards', 2015],
  531: ['Steam 大奖 (2014)', 'awards', 2014],

  // Steam 周年纪念
  2519800: ['Steam 20 周年纪念', 'anniversary', 2023],
  1978740: ['Steam 18 周年纪念', 'anniversary', 2021],
};

const EVENT_MAP: Map<number, SteamEventInfo> = new Map(
  Object.entries(RAW_MAP).map(([appid, [name, category, year]]) => [
    Number(appid),
    { appid: Number(appid), name, category, year },
  ]),
);

/** 查找节日活动 */
export function findSteamEvent(appid: number): SteamEventInfo | null {
  return EVENT_MAP.get(appid) ?? null;
}

/** 推断 appid 是否属于 Steam 节日活动(精确匹配 + 启发式) */
export function detectEventBadge(appid: number, hasGameName = false): SteamEventInfo | null {
  if (!appid) return null;
  const exact = findSteamEvent(appid);
  if (exact) return exact;
  // 启发式:appid > 3000000 且不在用户游戏库中,很可能是节日活动
  if (appid > 3000000 && !hasGameName) {
    return { appid, name: `Steam 活动 #${appid}`, category: 'special' };
  }
  return null;
}

/** 获取所有活动 appid(用于徽章分类) */
export function getAllEventAppIds(): number[] {
  return Array.from(EVENT_MAP.keys());
}

/** 按类别分组 */
export function getEventsByCategory(): Record<SteamEventInfo['category'], SteamEventInfo[]> {
  const groups: Record<SteamEventInfo['category'], SteamEventInfo[]> = {
    sale: [],
    awards: [],
    anniversary: [],
    special: [],
  };
  for (const info of EVENT_MAP.values()) {
    groups[info.category].push(info);
  }
  for (const key of Object.keys(groups) as SteamEventInfo['category'][]) {
    groups[key].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  }
  return groups;
}
