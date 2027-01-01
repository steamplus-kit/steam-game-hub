/**
 * 家庭组价值洞察 & 我的贡献服务
 *
 * 参考 steam-family-game-analysis-v1.83.js 的价值洞察和我的贡献功能，
 * 在 hub 2.0 的 React/TypeScript 架构中重新实现并增强。
 *
 * 数据来源：
 * - IStoreBrowseService/GetItems（批量价格）
 * - IPlayerService/GetOwnedGames（per-game 游玩时长）
 *
 * 主要功能：
 * - fetchGamePrices()          — 批量获取游戏价格（100个/批并发）
 * - fetchMemberPlaytime()      — 获取成员 per-game 游玩时长
 * - fetchValueInsightsData()   — 并发获取价格+时长，聚合为价值洞察数据
 * - computeValueInsights()     — 计算家庭库价值统计（总价值/人均/性价比/趋势/散点/热力图）
 * - computeMyContribution()    — 计算个人贡献统计（独占/共享/近30天/DLC/排名）
 */

import type { FamilyInfo, FamilyGameList, FamilyMember } from './family-service';

// ═══ 类型定义 ═══

/** 单个游戏的价格信息 */
export interface GamePriceInfo {
  appid: number;
  originalPrice: number;
  finalPrice: number;
  discountPct: number;
  isFree: boolean;
  isComingSoon: boolean;
  currency: string;
}

/** 单个游戏的聚合游玩时长 */
export interface GamePlaytimeInfo {
  appid: number;
  /** 总游玩时长（分钟） */
  totalMinutes: number;
  /** 近两周游玩时长（分钟） */
  recentMinutes: number;
  /** 各成员的游玩时长映射 */
  members: Record<string, number>;
}

/** 价值洞察数据包 */
export interface ValueInsightsData {
  priceData: Record<number, GamePriceInfo>;
  playtimeData: Record<number, GamePlaytimeInfo>;
  fetchedAt: number;
}

/** 成员价值统计 */
export interface MemberValueStat {
  steamid: string;
  name: string;
  /** 贡献游戏原价合计 */
  originalTotal: number;
  /** 贡献游戏实付合计 */
  actualTotal: number;
  /** 贡献游戏数 */
  gameCount: number;
  /** 总游玩时长（分钟） */
  playtimeMinutes: number;
  /** 平均折扣百分比 */
  avgDiscount: number;
  /** 性价比（实付/小时） */
  costPerHour: number;
  /** 贡献占比（0-100） */
  contributionPct: number;
}

/** 月度价值趋势点 */
export interface MonthlyValuePoint {
  month: string;
  original: number;
  actual: number;
  count: number;
  /** 各价格档位实付合计 */
  tiers: number[];
  /** 各成员原价贡献 */
  memberContributions: Record<string, number>;
}

/** 累计价值趋势点 */
export interface CumulativeValuePoint {
  month: string;
  cumulativeOriginal: number;
  cumulativeActual: number;
  cumulativeSavings: number;
  memberCumulative: Record<string, number>;
}

/** 价格-时长散点数据点 */
export interface PricePlaytimePoint {
  appid: number;
  name: string;
  price: number;
  playtimeHours: number;
  recentHours: number;
  ownerIdx: number;
  isRegret: boolean;
}

/** 价格档位定义 */
export interface PriceTier {
  name: string;
  min: number;
  max: number;
}

/** 价值洞察计算结果 */
export interface ValueInsightsResult {
  /** KPI 卡片数据 */
  kpi: {
    totalOriginal: number;
    totalActual: number;
    totalSavings: number;
    savingsPct: number;
    perCapita: number;
    new90Original: number;
    costPerHour: number;
    totalPlaytimeHours: number;
    memberCount: number;
    gameCount: number;
  };
  /** 成员价值贡献列表 */
  memberValueStats: MemberValueStat[];
  /** 月度价值趋势 */
  monthlyTrend: MonthlyValuePoint[];
  /** 累计价值趋势 */
  cumulativeTrend: CumulativeValuePoint[];
  /** 价格-时长散点数据 */
  scatterPoints: PricePlaytimePoint[];
  /** 价格档位定义 */
  priceTiers: PriceTier[];
  /** 货币符号 */
  currencySymbol: string;
}

/** 我的贡献统计 */
export interface MyContributionResult {
  /** KPI 卡片数据 */
  kpi: {
    totalGames: number;
    exclusiveCount: number;
    sharedCount: number;
    recent30Count: number;
    dlcCount: number;
    contributionPct: string;
    rank: number;
    totalMembers: number;
  };
  /** 最近贡献的游戏列表 */
  recentContributions: Array<{
    appid: number;
    name: string;
    acquiredAt: number;
    owners: string[];
    isExclusive: boolean;
  }>;
  /** 最近游玩的游戏列表 */
  recentPlaytime: Array<{
    appid: number;
    name: string;
    playtime2weeks: number;
    playtimeForever: number;
  }>;
  /** 成员贡献排名 */
  memberRanking: Array<{
    steamid: string;
    name: string;
    count: number;
  }>;
  /** 我的 Steam ID */
  mySteamId: string;
}

// ═══ 数据获取 ═══

const BASE_URL = '/api/steamweb';
const STORE_BROWSE_URL = '/api/steam/IStoreBrowseService';

/**
 * 安全解析 JSON 响应
 */
async function safeParseJson<T>(resp: Response): Promise<T> {
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await resp.text().catch(() => '');
    throw new Error(
      `服务器返回了非 JSON 响应 (Content-Type: ${contentType || '未知'}): ${text.slice(0, 120)}`,
    );
  }
  return resp.json() as Promise<T>;
}

/**
 * 批量获取游戏价格（IStoreBrowseService/GetItems，100个/批，3路并发）
 *
 * 参考 v1.83 faWlEnrichFromStoreBrowse 的批量并发策略
 */
export async function fetchGamePrices(
  appids: number[],
  accessToken: string,
): Promise<Record<number, GamePriceInfo>> {
  if (appids.length === 0) return {};

  const result: Record<number, GamePriceInfo> = {};
  const BATCH_SIZE = 100;
  const MAX_CONCURRENT = 3;

  const batches: number[][] = [];
  for (let i = 0; i < appids.length; i += BATCH_SIZE) {
    batches.push(appids.slice(i, i + BATCH_SIZE));
  }

  // 信号量控制并发
  let activeCount = 0;

  async function processBatch(batch: number[], idx: number): Promise<void> {
    const inputApps = batch.map((id) => ({ appid: id }));

    try {
      const url = `${STORE_BROWSE_URL}/GetItems/v1/?access_token=${encodeURIComponent(accessToken)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          input_json: JSON.stringify({ ids: inputApps }),
          country_code: 'CN',
          language: 'schinese',
        }).toString(),
      });

      if (!resp.ok) {
        console.warn(`[FamilyValue] GetItems 批次 ${idx} 失败: HTTP ${resp.status}`);
        return;
      }

      const data = await safeParseJson<{
        response?: {
          store_items?: Record<string, {
            name?: string;
            is_free?: boolean;
            is_coming_soon?: boolean;
            best_purchase_option?: {
              formatted_final_price?: string;
              final_price?: number;
              original_price?: number;
              discount_pct?: number;
              currency_code?: string;
            };
          }>;
        };
      }>(resp);

      const items = data.response?.store_items || {};
      for (const [idStr, item] of Object.entries(items)) {
        const appid = Number(idStr);
        const bp = item.best_purchase_option;
        const finalPrice = bp?.final_price ? bp.final_price / 100 : 0;
        const originalPrice = bp?.original_price ? bp.original_price / 100 : 0;
        const discountPct = bp?.discount_pct || 0;

        result[appid] = {
          appid,
          originalPrice,
          finalPrice,
          discountPct,
          isFree: item.is_free || false,
          isComingSoon: item.is_coming_soon || false,
          currency: bp?.currency_code || 'CNY',
        };
      }
    } catch (err) {
      console.warn(`[FamilyValue] GetItems 批次 ${idx} 异常:`, err);
    }
  }

  // 并发处理批次
  const promises: Promise<void>[] = [];
  for (let i = 0; i < batches.length; i++) {
    if (activeCount >= MAX_CONCURRENT) {
      await promises[i - MAX_CONCURRENT];
    }
    activeCount++;
    const p = processBatch(batches[i], i).finally(() => { activeCount--; });
    promises.push(p);
  }
  await Promise.all(promises);

  return result;
}

/**
 * 获取单个成员的 per-game 游玩时长（IPlayerService/GetOwnedGames）
 */
export async function fetchMemberPlaytime(
  accessToken: string,
  steamid: string,
): Promise<GamePlaytimeInfo[]> {
  try {
    const url = `${BASE_URL}/IPlayerService/GetOwnedGames/v1/?access_token=${encodeURIComponent(accessToken)}&steamid=${steamid}&include_appinfo=true&include_played_free_games=false&appids_filter=`;

    const resp = await fetch(url);
    if (!resp.ok) {
      console.warn(`[FamilyValue] GetOwnedGames(${steamid.slice(-6)}) 失败: HTTP ${resp.status}`);
      return [];
    }

    const data = await safeParseJson<{
      response?: {
        games?: Array<{
          appid: number;
          name?: string;
          playtime_forever?: number;
          playtime_2weeks?: number;
        }>;
      };
    }>(resp);

    const games = data.response?.games || [];
    return games.map((g) => ({
      appid: g.appid,
      totalMinutes: g.playtime_forever || 0,
      recentMinutes: g.playtime_2weeks || 0,
      members: { [steamid]: g.playtime_forever || 0 },
    }));
  } catch (err) {
    console.warn(`[FamilyValue] GetOwnedGames(${steamid.slice(-6)}) 异常:`, err);
    return [];
  }
}

/**
 * 并发获取所有成员的游玩时长，聚合为 { appid: { total, recent, members } }
 */
export async function fetchAllMemberPlaytime(
  accessToken: string,
  members: FamilyMember[],
): Promise<Record<number, GamePlaytimeInfo>> {
  const results = await Promise.all(
    members.map((m) => fetchMemberPlaytime(accessToken, m.steamid)),
  );

  const aggregated: Record<number, GamePlaytimeInfo> = {};
  members.forEach((m, i) => {
    const games = results[i] || [];
    for (const g of games) {
      if (!aggregated[g.appid]) {
        aggregated[g.appid] = {
          appid: g.appid,
          totalMinutes: 0,
          recentMinutes: 0,
          members: {},
        };
      }
      aggregated[g.appid].totalMinutes += g.totalMinutes;
      aggregated[g.appid].recentMinutes += g.recentMinutes;
      aggregated[g.appid].members[m.steamid] = g.totalMinutes;
    }
  });

  return aggregated;
}

/**
 * 获取完整的价值洞察数据（价格 + 游玩时长并发获取）
 *
 * 参考 v1.83 refreshValueInsightsData 的渐进式渲染策略：
 * 价格先到先渲染，时长到达后自动刷新
 */
export async function fetchValueInsightsData(
  accessToken: string,
  gameList: FamilyGameList,
  members: FamilyMember[],
): Promise<ValueInsightsData> {
  const appids = gameList.games.map((g) => g.appid);

  const [priceData, playtimeData] = await Promise.all([
    fetchGamePrices(appids, accessToken),
    fetchAllMemberPlaytime(accessToken, members),
  ]);

  return {
    priceData,
    playtimeData,
    fetchedAt: Date.now(),
  };
}

// ═══ 价值洞察计算 ═══

/** 默认价格档位（CNY） */
export const DEFAULT_PRICE_TIERS: PriceTier[] = [
  { name: '免费', min: 0, max: 0.01 },
  { name: '<¥50', min: 0.01, max: 50 },
  { name: '¥50-100', min: 50, max: 100 },
  { name: '¥100-200', min: 100, max: 200 },
  { name: '¥200-500', min: 200, max: 500 },
  { name: '≥¥500', min: 500, max: Infinity },
];

/**
 * 计算家庭库价值洞察
 *
 * 参考 v1.83 renderValueInsightsContent 的统计逻辑
 */
export function computeValueInsights(
  familyInfo: FamilyInfo,
  gameList: FamilyGameList,
  valueData: ValueInsightsData,
  memberProfiles?: Map<string, { name: string; avatar: string }>,
  currencySymbol = '¥',
): ValueInsightsResult {
  const { members } = familyInfo;
  const { games } = gameList;
  const { priceData, playtimeData } = valueData;
  const nowSec = Date.now() / 1000;
  const D90 = 90 * 86400;

  let totalOriginal = 0;
  let totalActual = 0;
  let totalPlaytimeMin = 0;
  let new90Original = 0;

  const memberStats: Record<string, {
    original: number;
    actual: number;
    games: number;
    playtime: number;
    discountSum: number;
    discountCount: number;
  }> = {};
  members.forEach((m) => {
    memberStats[m.steamid] = { original: 0, actual: 0, games: 0, playtime: 0, discountSum: 0, discountCount: 0 };
  });

  const monthlyMap: Record<string, MonthlyValuePoint> = {};
  const scatterPoints: PricePlaytimePoint[] = [];

  for (const game of games) {
    const pr = priceData[game.appid];
    const pt = playtimeData[game.appid];

    const op = pr?.originalPrice || 0;
    const fp = pr?.finalPrice || 0;
    const dp = pr?.discountPct || 0;
    const isFree = pr?.isFree || false;

    const actualPaid = fp > 0 ? fp : op;
    if (!isFree && op > 0) {
      totalOriginal += op;
      totalActual += actualPaid;
    }

    const playtimeMin = pt?.totalMinutes || 0;
    const recentMin = pt?.recentMinutes || 0;
    totalPlaytimeMin += playtimeMin;

    // 近90天新增价值
    if (game.acquiredAt > 0 && (nowSec - game.acquiredAt) < D90 && !isFree && op > 0) {
      new90Original += op;
    }

    // 成员价值统计
    for (const sid of game.owners) {
      if (memberStats[sid]) {
        if (!isFree && op > 0) {
          memberStats[sid].original += op;
          memberStats[sid].actual += actualPaid;
        }
        memberStats[sid].games++;
        memberStats[sid].playtime += playtimeMin;
        if (dp > 0) {
          memberStats[sid].discountSum += dp;
          memberStats[sid].discountCount++;
        }
      }
    }

    // 月度价值趋势
    if (game.acquiredAt > 0) {
      const d = new Date(game.acquiredAt * 1000);
      const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthlyMap[mk]) {
        monthlyMap[mk] = {
          month: mk,
          original: 0,
          actual: 0,
          count: 0,
          tiers: new Array(DEFAULT_PRICE_TIERS.length).fill(0),
          memberContributions: {},
        };
      }
      monthlyMap[mk].original += op;
      monthlyMap[mk].actual += actualPaid;
      monthlyMap[mk].count++;

      // 价格档位归类
      for (let ti = 0; ti < DEFAULT_PRICE_TIERS.length; ti++) {
        if (actualPaid >= DEFAULT_PRICE_TIERS[ti].min && actualPaid < DEFAULT_PRICE_TIERS[ti].max) {
          monthlyMap[mk].tiers[ti] += actualPaid;
          break;
        }
      }

      // 成员贡献
      for (const sid of game.owners) {
        if (!monthlyMap[mk].memberContributions[sid]) {
          monthlyMap[mk].memberContributions[sid] = 0;
        }
        if (!isFree && op > 0) {
          monthlyMap[mk].memberContributions[sid] += op;
        }
      }
    }

    // 散点图数据（价格-时长）
    if (!isFree && op > 0 && playtimeMin > 0) {
      const firstOwner = game.owners[0] || '';
      const ownerIdx = members.findIndex((m) => m.steamid === firstOwner);
      scatterPoints.push({
        appid: game.appid,
        name: game.name,
        price: op,
        playtimeHours: playtimeMin / 60,
        recentHours: recentMin / 60,
        ownerIdx,
        isRegret: op >= 100 && playtimeMin / 60 < 10,
      });
    }
  }

  const totalSavings = totalOriginal - totalActual;
  const savingsPct = totalOriginal > 0 ? Math.round((totalSavings / totalOriginal) * 100) : 0;
  const perCapita = members.length > 0 ? totalOriginal / members.length : 0;
  const totalPlaytimeH = totalPlaytimeMin / 60;
  const costPerHour = totalPlaytimeH > 0 ? totalActual / totalPlaytimeH : 0;

  // 成员价值贡献列表
  const memberValueStats: MemberValueStat[] = members.map((m) => {
    const s = memberStats[m.steamid] || { original: 0, actual: 0, games: 0, playtime: 0, discountSum: 0, discountCount: 0 };
    const avgDisc = s.discountCount > 0 ? Math.round(s.discountSum / s.discountCount) : 0;
    const cph = s.playtime > 0 ? s.actual / (s.playtime / 60) : 0;
    const profileName = memberProfiles?.get(m.steamid)?.name;
    return {
      steamid: m.steamid,
      name: profileName || m.name,
      originalTotal: s.original,
      actualTotal: s.actual,
      gameCount: s.games,
      playtimeMinutes: s.playtime,
      avgDiscount: avgDisc,
      costPerHour: Number(cph.toFixed(2)),
      contributionPct: totalOriginal > 0 ? Number(((s.original / totalOriginal) * 100).toFixed(1)) : 0,
    };
  });

  // 月度趋势排序
  const monthlyTrend = Object.values(monthlyMap).sort((a, b) => a.month.localeCompare(b.month));

  // 累计趋势
  let cumO = 0, cumA = 0;
  const memberCum: Record<string, number> = {};
  members.forEach((m) => { memberCum[m.steamid] = 0; });

  const cumulativeTrend: CumulativeValuePoint[] = monthlyTrend.map((point) => {
    cumO += point.original;
    cumA += point.actual;
    for (const sid of Object.keys(memberCum)) {
      memberCum[sid] += point.memberContributions[sid] || 0;
    }
    return {
      month: point.month,
      cumulativeOriginal: cumO,
      cumulativeActual: cumA,
      cumulativeSavings: cumO - cumA,
      memberCumulative: { ...memberCum },
    };
  });

  return {
    kpi: {
      totalOriginal,
      totalActual,
      totalSavings,
      savingsPct,
      perCapita: Math.round(perCapita),
      new90Original: Math.round(new90Original),
      costPerHour: Number(costPerHour.toFixed(2)),
      totalPlaytimeHours: Math.round(totalPlaytimeH),
      memberCount: members.length,
      gameCount: games.length,
    },
    memberValueStats,
    monthlyTrend,
    cumulativeTrend,
    scatterPoints,
    priceTiers: DEFAULT_PRICE_TIERS,
    currencySymbol,
  };
}

// ═══ 我的贡献计算 ═══

/**
 * 简单 DLC 检测（名称启发式）
 * 参考 v1.75 的名称回退方案
 */
function isDlcByName(name: string): boolean {
  const lower = name.toLowerCase();
  return /\b(dlc|soundtrack|season pass|ost|demo|bundle|expansion|content pack|upgrade|deluxe edition|complete edition)\b/.test(lower);
}

/**
 * 计算我的贡献统计
 *
 * 参考 v1.75 renderMyContributionOverlay 的统计逻辑
 */
export function computeMyContribution(
  mySteamId: string,
  familyInfo: FamilyInfo,
  gameList: FamilyGameList,
  valueData?: ValueInsightsData,
  memberProfiles?: Map<string, { name: string; avatar: string }>,
): MyContributionResult {
  const { members } = familyInfo;
  const { games } = gameList;
  const nowSec = Date.now() / 1000;
  const D30 = 30 * 86400;

  const myGames: Array<{
    appid: number;
    name: string;
    acquiredAt: number;
    owners: string[];
    isExclusive: boolean;
  }> = [];

  let myExclusive = 0;
  let myShared = 0;
  let myRecent30 = 0;
  let myDlcCount = 0;

  for (const game of games) {
    if (!game.owners.includes(mySteamId)) continue;

    const isExclusive = game.owners.length === 1;
    const isRecent = game.acquiredAt > 0 && (nowSec - game.acquiredAt) < D30;

    myGames.push({
      appid: game.appid,
      name: game.name,
      acquiredAt: game.acquiredAt,
      owners: game.owners,
      isExclusive,
    });

    if (isExclusive) myExclusive++;
    else myShared++;
    if (isRecent) myRecent30++;

    // DLC 检测：名称启发式
    if (isDlcByName(game.name)) myDlcCount++;
  }

  // 按入库时间倒序
  myGames.sort((a, b) => b.acquiredAt - a.acquiredAt);
  const myTotal = myGames.length;

  // 成员贡献排名
  const memberCounts: Record<string, number> = {};
  members.forEach((m) => { memberCounts[m.steamid] = 0; });

  for (const game of games) {
    for (const sid of game.owners) {
      if (memberCounts[sid] !== undefined) {
        memberCounts[sid]++;
      }
    }
  }

  const memberRanking = members.map((m) => ({
    steamid: m.steamid,
    name: memberProfiles?.get(m.steamid)?.name || m.name,
    count: memberCounts[m.steamid] || 0,
  })).sort((a, b) => b.count - a.count);

  let myRank = 0;
  for (let i = 0; i < memberRanking.length; i++) {
    if (memberRanking[i].steamid === mySteamId) {
      myRank = i + 1;
      break;
    }
  }

  // 最近贡献（前10）
  const recentContributions = myGames.slice(0, 10);

  // 最近游玩（从 valueData 中提取）
  const recentPlaytime: MyContributionResult['recentPlaytime'] = [];
  if (valueData?.playtimeData) {
    const myPlaytime: Array<{
      appid: number;
      name: string;
      playtime2weeks: number;
      playtimeForever: number;
    }> = [];

    for (const game of games) {
      const pt = valueData.playtimeData[game.appid];
      if (pt && pt.members[mySteamId] && pt.members[mySteamId] > 0) {
        myPlaytime.push({
          appid: game.appid,
          name: game.name,
          playtime2weeks: pt.recentMinutes,
          playtimeForever: pt.members[mySteamId],
        });
      }
    }

    myPlaytime.sort((a, b) => {
      return (b.playtime2weeks || 0) - (a.playtime2weeks || 0) ||
             (b.playtimeForever || 0) - (a.playtimeForever || 0);
    });

    recentPlaytime.push(...myPlaytime.slice(0, 10));
  }

  const myPct = games.length > 0 ? ((myTotal / games.length) * 100).toFixed(1) : '0';

  return {
    kpi: {
      totalGames: myTotal,
      exclusiveCount: myExclusive,
      sharedCount: myShared,
      recent30Count: myRecent30,
      dlcCount: myDlcCount,
      contributionPct: myPct,
      rank: myRank,
      totalMembers: members.length,
    },
    recentContributions,
    recentPlaytime,
    memberRanking,
    mySteamId,
  };
}

// ═══ 工具函数 ═══

/** 格式化货币值（大数缩写） */
export function fmtMoney(v: number, symbol = '¥'): string {
  if (v >= 10000) return `${symbol}${(v / 1000).toFixed(1)}k`;
  return `${symbol}${Math.round(v)}`;
}

/** 格式化时长（分钟 → 小时） */
export function fmtPlaytime(minutes: number): string {
  if (minutes < 60) return `${minutes}分钟`;
  const hours = minutes / 60;
  if (hours < 100) return `${hours.toFixed(1)}小时`;
  return `${Math.round(hours)}小时`;
}

/** 获取成员显示名称 */
export function getMemberDisplayName(
  steamid: string,
  familyInfo: FamilyInfo,
  memberProfiles?: Map<string, { name: string; avatar: string }>,
): string {
  const profile = memberProfiles?.get(steamid);
  if (profile?.name) return profile.name;
  const member = familyInfo.members.find((m) => m.steamid === steamid);
  return member?.name || `ID:${steamid.slice(-4)}`;
}

/** 成员颜色调色板（与 v1.83 growthColors 一致） */
export const MEMBER_COLORS = [
  '#06cfbe', '#54a0ff', '#ff9f43', '#a78bfa',
  '#2ed573', '#ff6b6b', '#fbbf24', '#f472b6',
];
