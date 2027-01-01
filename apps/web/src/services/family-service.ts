/**
 * 家庭组服务
 *
 * 通过 Steam Web API 获取家庭共享库数据并进行分析：
 * - fetchFamilyGroup(steamId)        — 获取家庭组信息
 * - fetchSharedLibrary(familyGroupId) — 获取共享游戏列表
 * - computeFamilyStats(games, members) — 计算家庭组统计
 * - parseFamilyJson(data)             — 解析家庭组 JSON
 * - parseFamilyCsv(content)           — 解析家庭组 CSV
 *
 * 管理操作（需认证增强客户端）：
 * - inviteMember(accessToken, groupId, steamId)     — 邀请成员
 * - removeMember(accessToken, groupId, steamId)     — 移除成员
 * - modifyMemberRole(accessToken, groupId, steamId, role) — 修改角色
 * - resolveFileLocks(accessToken, groupId, steamId) — 解决共享锁
 * - confirmInvite(accessToken, groupId)             — 确认邀请
 * - cancelInvite(accessToken, groupId, steamId)     — 取消邀请
 *
 * API端点：
 * - IFamilyGroupsService/GetFamilyGroupForUser/v1/
 * - IFamilyGroupsService/GetSharedLibraryApps/v1/
 * - IFamilyGroupsService/InviteToFamilyGroup/v1/
 * - IFamilyGroupsService/RemoveFamilyMember/v1/
 * - IFamilyGroupsService/ModifyFamilyGroupMemberRole/v1/
 * - IFamilyGroupsService/ResolveSharedFileLocks/v1/
 * - IFamilyGroupsService/ConfirmInviteToFamilyGroup/v1/
 * - IFamilyGroupsService/CancelFamilyGroupInvite/v1/
 * - IFamilyGroupsService/SetFamilyCooldownOverrides/v1/
 */

// ═══ 类型定义 ═══

export interface FamilyMember {
  steamid: string;
  name: string;
  role: 'Owner' | 'Adult' | 'Child';
}

export interface FamilyInfo {
  familyGroupId: string;
  familyName: string;
  members: FamilyMember[];
}

export interface SharedGame {
  appid: number;
  name: string;
  /** 拥有此游戏的成员 steamid 列表 */
  owners: string[];
  /** 最早入库时间（Unix 时间戳，秒） */
  acquiredAt: number;
  /** 游戏图标 hash */
  iconHash: string;
}

export interface FamilyGameList {
  games: SharedGame[];
  totalGames: number;
}

export interface MemberStat {
  steamid: string;
  name: string;
  ownedCount: number;
  soloCount: number;
  sharedCount: number;
  percentage: number;
  avatarUrl: string;
}

export interface FamilyStats {
  totalGames: number;
  totalMembers: number;
  recentAcquisitions: number;
  soloOwnedGames: number;
  sharedByMultiple: number;
  avgGamesPerMember: number;
  memberStats: MemberStat[];
  ownershipDistribution: { owners: number; count: number; label: string }[];
  recentGames: SharedGame[];
  topContributors: MemberStat[];
}

export interface ImportedFamilyData {
  exportTime: string;
  familyGroupId: string;
  familyName: string;
  memberCount: number;
  totalGames: number;
  singleOwnerCount: number;
  avgGamesPerMember: number;
  lastScanTime: string;
  members: { steamid: string; userName: string }[];
  games: {
    appid: number;
    name: string;
    owners: string[];
    ownerSteamids: string[];
    timeAcquired: number;
    timeReadable: string;
    iconHash: string;
  }[];
}

// ═══ Steam API Response 类型 ═══

interface SteamFamilyGroupResponse {
  response?: {
    family_groupid: string;
    family_group: {
      groupid: string;
      name: string;
      members: Array<{
        steamid: string;
        role: number; // 1=Owner, 2=Adult, 3=Child
      }>;
    };
  };
}

interface SteamSharedAppsResponse {
  response?: {
    apps: Array<{
      appid: number;
      name: string;
      owner_steamids: string[];
      rt_time_acquired: number;
      img_icon_hash: string;
      exclude_reason: number;
    }>;
  };
}

// ═══ API 调用 ═══

const BASE_URL = '/api/steamweb';

/**
 * 安全地解析 JSON 响应
 * 检查 Content-Type 是否为 JSON，避免解析 HTML 响应导致 "Unexpected token '<'" 错误
 */
async function safeParseJson<T>(resp: Response): Promise<T> {
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await resp.text().catch(() => '');
    const preview = text.slice(0, 120);
    throw new Error(
      `服务器返回了非 JSON 响应 (Content-Type: ${contentType || '未知'}): ${preview}`,
    );
  }
  return resp.json() as Promise<T>;
}

/**
 * 获取家庭组信息和成员列表
 */
export async function fetchFamilyGroup(accessToken: string): Promise<FamilyInfo> {
  const url = `${BASE_URL}/IFamilyGroupsService/GetFamilyGroupForUser/v1/?access_token=${encodeURIComponent(accessToken)}&include_family_group_response=true`;

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`获取家庭组信息失败: HTTP ${resp.status}`);
  }

  const data = await safeParseJson<SteamFamilyGroupResponse>(resp);
  if (!data.response?.family_group) {
    throw new Error('未找到家庭组，请确认已加入有效的 Steam 家庭组');
  }

  const group = data.response.family_group;
  const roleMap: Record<number, FamilyMember['role']> = { 1: 'Owner', 2: 'Adult', 3: 'Child' };

  return {
    familyGroupId: group.groupid,
    familyName: group.name || '我的家庭组',
    members: group.members.map((m) => ({
      steamid: m.steamid,
      name: `玩家 ${m.steamid.slice(-6)}`,
      role: roleMap[m.role] || 'Child',
    })),
  };
}

/**
 * 获取家庭共享游戏列表
 */
export async function fetchSharedLibrary(
  accessToken: string,
  familyGroupId: string,
): Promise<FamilyGameList> {
  const url = `${BASE_URL}/IFamilyGroupsService/GetSharedLibraryApps/v1/?access_token=${encodeURIComponent(accessToken)}&family_groupid=${familyGroupId}&include_own=true&include_excluded=false&include_non_games=false`;

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`获取共享游戏库失败: HTTP ${resp.status}`);
  }

  const data = await safeParseJson<SteamSharedAppsResponse>(resp);
  if (!data.response?.apps) {
    return { games: [], totalGames: 0 };
  }

  const games: SharedGame[] = data.response.apps
    .filter((app) => app.exclude_reason === 0)
    .map((app) => ({
      appid: app.appid,
      name: app.name,
      owners: app.owner_steamids || [],
      acquiredAt: app.rt_time_acquired || 0,
      iconHash: app.img_icon_hash || '',
    }))
    .sort((a, b) => b.acquiredAt - a.acquiredAt);

  return { games, totalGames: games.length };
}

/**
 * 根据 steamid 获取玩家基础信息（头像、昵称等）
 */
export async function fetchMembersProfiles(
  steamids: string[],
  apiKey: string,
): Promise<Map<string, { name: string; avatar: string }>> {
  if (steamids.length === 0) return new Map();

  const result = new Map<string, { name: string; avatar: string }>();

  for (let i = 0; i < steamids.length; i += 100) {
    const batch = steamids.slice(i, i + 100);
    const idsParam = batch.join(',');
    const url = `/api/steam/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(apiKey)}&steamids=${idsParam}`;

    try {
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const data = await safeParseJson<{
        response?: {
          players?: Array<{
            steamid: string;
            personaname: string;
            avatarmedium?: string;
            avatar?: string;
          }>;
        };
      }>(resp);
      const players = data.response?.players || [];
      for (const p of players) {
        result.set(p.steamid, {
          name: p.personaname,
          avatar: p.avatarmedium || p.avatar || '',
        });
      }
    } catch {
      console.warn('[FamilyService] 获取玩家资料批次失败');
    }
  }

  return result;
}

/**
 * 获取完整的家庭数据（信息 + 游戏列表 + 成员资料）
 */
export async function fetchFullFamilyData(
  accessToken: string,
  apiKey: string,
): Promise<{
  familyInfo: FamilyInfo;
  gameList: FamilyGameList;
  memberProfiles: Map<string, { name: string; avatar: string }>;
}> {
  const familyInfo = await fetchFamilyGroup(accessToken);
  const gameList = await fetchSharedLibrary(accessToken, familyInfo.familyGroupId);

  let memberProfiles = new Map<string, { name: string; avatar: string }>();
  if (apiKey) {
    memberProfiles = await fetchMembersProfiles(
      familyInfo.members.map((m) => m.steamid),
      apiKey,
    );
    familyInfo.members = familyInfo.members.map((m) => ({
      ...m,
      name: memberProfiles.get(m.steamid)?.name || m.name,
    }));
  }

  return { familyInfo, gameList, memberProfiles };
}

// ═══ 家庭组管理操作（需认证增强客户端） ═══

/** 家庭组管理操作结果 */
export interface FamilyActionResponse {
  success: boolean;
  error?: string;
}

/**
 * 通用家庭组管理 API 调用
 *
 * 通过 auth-service 代理调用 IFamilyGroupsService 的管理端点，
 * 自动注入 access_token。
 */
async function callFamilyGroupAction(
  action: string,
  accessToken: string,
  params: Record<string, string>,
): Promise<FamilyActionResponse> {
  const url = `/api/proxy/steamweb/IFamilyGroupsService/${action}/v1/`;

  try {
    const body = new URLSearchParams({
      access_token: accessToken,
      ...params,
    });

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { success: false, error: `HTTP ${resp.status}: ${text.slice(0, 200)}` };
    }

    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await resp.json();
      // Steam API 通常在 response 中包含 error 字段
      if (data.response?.error) {
        return { success: false, error: data.response.error };
      }
      return { success: true };
    }

    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : '网络错误';
    return { success: false, error: message };
  }
}

/**
 * 邀请成员加入家庭组
 *
 * @param accessToken Steam access_token
 * @param familyGroupId 家庭组 ID
 * @param steamId 被邀请用户的 Steam ID
 */
export async function inviteMember(
  accessToken: string,
  familyGroupId: string,
  steamId: string,
): Promise<FamilyActionResponse> {
  return callFamilyGroupAction('InviteToFamilyGroup', accessToken, {
    family_groupid: familyGroupId,
    steamid_to_invite: steamId,
  });
}

/**
 * 移除家庭组成员
 *
 * @param accessToken Steam access_token
 * @param familyGroupId 家庭组 ID
 * @param steamId 被移除用户的 Steam ID
 */
export async function removeMember(
  accessToken: string,
  familyGroupId: string,
  steamId: string,
): Promise<FamilyActionResponse> {
  return callFamilyGroupAction('RemoveFamilyMember', accessToken, {
    family_groupid: familyGroupId,
    steamid_to_remove: steamId,
  });
}

/**
 * 修改家庭成员角色
 *
 * @param accessToken Steam access_token
 * @param familyGroupId 家庭组 ID
 * @param steamId 目标用户 Steam ID
 * @param role 新角色 (1=Owner, 2=Adult, 3=Child)
 */
export async function modifyMemberRole(
  accessToken: string,
  familyGroupId: string,
  steamId: string,
  role: number,
): Promise<FamilyActionResponse> {
  return callFamilyGroupAction('ModifyFamilyGroupMemberRole', accessToken, {
    family_groupid: familyGroupId,
    steamid_to_modify: steamId,
    new_role: String(role),
  });
}

/**
 * 解决共享文件锁
 *
 * 当某个成员正在游玩共享游戏时，其他成员无法同时游玩。
 * 此操作可以强制解决锁定。
 *
 * @param accessToken Steam access_token
 * @param familyGroupId 家庭组 ID
 * @param steamId 被锁定游戏的 Steam ID
 */
export async function resolveFileLocks(
  accessToken: string,
  familyGroupId: string,
  steamId: string,
): Promise<FamilyActionResponse> {
  return callFamilyGroupAction('ResolveSharedFileLocks', accessToken, {
    family_groupid: familyGroupId,
    steamid: steamId,
  });
}

/**
 * 确认加入家庭组邀请
 *
 * @param accessToken Steam access_token
 * @param familyGroupId 家庭组 ID
 */
export async function confirmInvite(
  accessToken: string,
  familyGroupId: string,
): Promise<FamilyActionResponse> {
  return callFamilyGroupAction('ConfirmInviteToFamilyGroup', accessToken, {
    family_groupid: familyGroupId,
  });
}

/**
 * 取消家庭组邀请
 *
 * @param accessToken Steam access_token
 * @param familyGroupId 家庭组 ID
 * @param steamId 被取消邀请的用户 Steam ID
 */
export async function cancelInvite(
  accessToken: string,
  familyGroupId: string,
  steamId: string,
): Promise<FamilyActionResponse> {
  return callFamilyGroupAction('CancelFamilyGroupInvite', accessToken, {
    family_groupid: familyGroupId,
    steamid_to_cancel: steamId,
  });
}

/**
 * 设置家庭组冷却覆盖
 *
 * 用于覆盖家庭成员的游戏时间冷却限制。
 *
 * @param accessToken Steam access_token
 * @param familyGroupId 家庭组 ID
 * @param steamId 目标用户 Steam ID
 * @param cooldownTime 冷却时间（秒）
 */
export async function setCooldownOverrides(
  accessToken: string,
  familyGroupId: string,
  steamId: string,
  cooldownTime: number,
): Promise<FamilyActionResponse> {
  return callFamilyGroupAction('SetFamilyCooldownOverrides', accessToken, {
    family_groupid: familyGroupId,
    steamid: steamId,
    cooldown_time: String(cooldownTime),
  });
}

// ═══ 数据分析 ═══

/**
 * 计算家庭组统计数据
 */
export function computeFamilyStats(
  familyInfo: FamilyInfo,
  gameList: FamilyGameList,
  memberProfiles: Map<string, { name: string; avatar: string }>,
): FamilyStats {
  const { members } = familyInfo;
  const { games } = gameList;
  const now = Date.now() / 1000;
  const thirtyDaysAgo = now - 30 * 24 * 3600;

  const recentGames = games.filter((g) => g.acquiredAt > thirtyDaysAgo && g.owners.length === 1);

  let soloOwnedGames = 0;
  let sharedByMultiple = 0;
  const ownerCountDist: Record<number, number> = {};

  for (const g of games) {
    const n = g.owners.length;
    ownerCountDist[n] = (ownerCountDist[n] || 0) + 1;
    if (n === 1) soloOwnedGames++;
    else sharedByMultiple++;
  }

  const ownershipDistribution = Object.entries(ownerCountDist)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([owners, count]) => ({
      owners: Number(owners),
      count,
      label: Number(owners) === 1 ? '1人独有' : `${owners}人共享`,
    }));

  const memberStats: MemberStat[] = members.map((m) => {
    const owned = games.filter((g) => g.owners.includes(m.steamid));
    const soloCount = owned.filter((g) => g.owners.length === 1).length;
    const sharedCount = owned.filter((g) => g.owners.length > 1).length;
    const profile = memberProfiles.get(m.steamid);

    return {
      steamid: m.steamid,
      name: profile?.name || m.name,
      ownedCount: owned.length,
      soloCount,
      sharedCount,
      percentage: games.length > 0 ? Math.round((owned.length / games.length) * 100) : 0,
      avatarUrl: profile?.avatar || '',
    };
  });

  const topContributors = [...memberStats].sort((a, b) => b.ownedCount - a.ownedCount);

  const avgGamesPerMember =
    memberStats.length > 0
      ? Math.round(memberStats.reduce((s, m) => s + m.ownedCount, 0) / memberStats.length)
      : 0;

  return {
    totalGames: games.length,
    totalMembers: members.length,
    recentAcquisitions: recentGames.length,
    soloOwnedGames,
    sharedByMultiple,
    avgGamesPerMember,
    memberStats,
    ownershipDistribution,
    recentGames: recentGames.slice(0, 15),
    topContributors: topContributors.slice(0, 5),
  };
}

/**
 * 根据购入时间分组（按月统计）
 */
export function computeMonthlyTrend(games: SharedGame[]): {
  monthly: { month: string; count: number; cumulative: number }[];
} {
  const monthMap = new Map<string, number>();
  let cumulative = 0;

  const sorted = [...games].sort((a, b) => a.acquiredAt - b.acquiredAt);

  for (const g of sorted) {
    if (g.acquiredAt === 0) continue;
    const d = new Date(g.acquiredAt * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthMap.set(key, (monthMap.get(key) || 0) + 1);
  }

  const monthly = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, count]) => {
      cumulative += count;
      return { month, count, cumulative };
    })
    .slice(-24);

  return { monthly };
}

/**
 * 计算每个成员的游戏库增长趋势（按月累计）
 *
 * 返回每个成员在时间轴上的累计游戏数量，
 * 以及家庭组总累计趋势，用于多线折线图展示。
 */
export interface MemberGrowthPoint {
  /** 月份标签 YYYY-MM */
  month: string;
  /** 该成员截至此月的累计游戏数 */
  count: number;
}

export interface MemberGrowthSeries {
  steamid: string;
  name: string;
  /** 该成员在时间轴上每月的累计游戏数 */
  data: MemberGrowthPoint[];
  /** 最终累计游戏数 */
  total: number;
}

export interface FamilyGrowthTrend {
  /** 所有月份标签（时间轴） */
  months: string[];
  /** 每个成员的增长序列 */
  members: MemberGrowthSeries[];
  /** 家庭组总累计序列 */
  total: { month: string; count: number }[];
  /** 首条日期 YYYY-MM-DD */
  firstDate: string;
  /** 最新日期 YYYY-MM-DD */
  lastDate: string;
  /** 月份数 */
  monthCount: number;
  /** 总游戏数 */
  grandTotal: number;
}

export function computeMemberGrowthTrend(
  games: SharedGame[],
  members: FamilyMember[],
  memberProfiles?: Map<string, { name: string; avatar: string }>,
): FamilyGrowthTrend {
  // 收集所有有入库时间的游戏，按时间排序
  const validGames = games.filter((g) => g.acquiredAt > 0);
  validGames.sort((a, b) => a.acquiredAt - b.acquiredAt);

  // 构建月份集合
  const monthSet = new Set<string>();
  for (const g of validGames) {
    const d = new Date(g.acquiredAt * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthSet.add(key);
  }

  const months = Array.from(monthSet).sort((a, b) => a.localeCompare(b));

  // 为每个成员构建月度增量映射
  const memberIncrementMap = new Map<string, Map<string, number>>();
  for (const m of members) {
    memberIncrementMap.set(m.steamid, new Map());
  }

  // 同时构建总增量
  const totalIncrementMap = new Map<string, number>();

  for (const g of validGames) {
    const d = new Date(g.acquiredAt * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    // 每个拥有者都计入其月度增量
    for (const ownerSteamid of g.owners) {
      const incMap = memberIncrementMap.get(ownerSteamid);
      if (incMap) {
        incMap.set(key, (incMap.get(key) || 0) + 1);
      }
    }

    // 总量只计一次（去重 by appid）
    totalIncrementMap.set(key, (totalIncrementMap.get(key) || 0) + 1);
  }

  // 构建每个成员的累计序列
  const memberSeries: MemberGrowthSeries[] = members.map((m) => {
    const incMap = memberIncrementMap.get(m.steamid) || new Map<string, number>();
    let cumulative = 0;
    const data: MemberGrowthPoint[] = months.map((month) => {
      cumulative += incMap.get(month) || 0;
      return { month, count: cumulative };
    });

    const profileName = memberProfiles?.get(m.steamid)?.name;
    return {
      steamid: m.steamid,
      name: profileName || m.name,
      data,
      total: cumulative,
    };
  });

  // 构建总累计序列
  let totalCumulative = 0;
  const totalSeries = months.map((month) => {
    totalCumulative += totalIncrementMap.get(month) || 0;
    return { month, count: totalCumulative };
  });

  // 计算首条/最新日期
  let firstDate = '';
  let lastDate = '';
  if (validGames.length > 0) {
    const first = new Date(validGames[0].acquiredAt * 1000);
    const last = new Date(validGames[validGames.length - 1].acquiredAt * 1000);
    firstDate = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(first.getDate()).padStart(2, '0')}`;
    lastDate = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  }

  return {
    months,
    members: memberSeries,
    total: totalSeries,
    firstDate,
    lastDate,
    monthCount: months.length,
    grandTotal: totalCumulative,
  };
}

/**
 * 计算年度入库统计
 */
export function computeYearlyTrend(games: SharedGame[]): {
  year: string;
  count: number;
  cumulative: number;
}[] {
  const yearMap = new Map<string, number>();
  let cumulative = 0;

  const sorted = [...games].filter((g) => g.acquiredAt > 0).sort((a, b) => a.acquiredAt - b.acquiredAt);

  for (const g of sorted) {
    const d = new Date(g.acquiredAt * 1000);
    const key = String(d.getFullYear());
    yearMap.set(key, (yearMap.get(key) || 0) + 1);
  }

  return Array.from(yearMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, count]) => {
      cumulative += count;
      return { year, count, cumulative };
    });
}

// ═══ 高级分析（热力图 / 雷达 / 矩阵） ═══

/** 单格入库热力图数据点 */
export interface HeatmapCell {
  /** YYYY-MM-DD */
  date: string;
  /** 该日入库数 */
  count: number;
}

/** 单成员月×年热力图数据 */
export interface MemberHeatmap {
  steamid: string;
  name: string;
  /** 年份升序 */
  years: string[];
  /** 7×N 矩阵：6 月在顶、1 月在底（GitHub 风格），值 = 入库数 */
  matrix: number[][];
  /** 每年入库合计 */
  yearTotals: number[];
  /** 月份入库合计（1-12） */
  monthTotals: number[];
  /** 总入库数 */
  total: number;
  /** 最活跃的 (年, 月) 单元格 */
  peak: { year: string; month: number; count: number } | null;
}

/** 家庭聚合热力图（不区分成员，按日聚合） */
export interface FamilyDailyHeatmap {
  cells: HeatmapCell[];
  /** 日最大入库数（用于颜色映射） */
  maxDaily: number;
  /** 日均入库数 */
  avgDaily: number;
  /** 总入库数（有效时间） */
  total: number;
  /** 首条日期 */
  firstDate: string;
  /** 最新日期 */
  lastDate: string;
}

/** 成员对比雷达图指标 */
export interface MemberRadarMetric {
  steamid: string;
  name: string;
  /** 0-1 归一化 */
  totalGames: number;
  soloCount: number;
  sharedCount: number;
  /** 月均入库数（归一化） */
  monthlyAvg: number;
  /** 共享率（0-1） */
  shareRate: number;
  /** 库龄（月，从首条入库到最新；归一化） */
  libraryAge: number;
  /** 原始值（用于 tooltip） */
  raw: {
    total: number;
    solo: number;
    shared: number;
    monthlyAvg: number;
    shareRate: number;
    libraryAgeMonths: number;
  };
}

/** 成员 × 成员 共同游戏矩阵 */
export interface MemberOverlapCell {
  a: string;
  b: string;
  aName: string;
  bName: string;
  /** 共同入库游戏数 */
  sharedGames: number;
  /** 共同入库游戏占 A 库的比例 */
  ratioA: number;
  /** 共同入库游戏占 B 库的比例 */
  ratioB: number;
}

export interface MemberOverlapMatrix {
  /** 按成员顺序排列的矩阵（二维） */
  matrix: number[][];
  members: { steamid: string; name: string }[];
  pairs: MemberOverlapCell[];
  /** 对角线恒 0（成员自身不构成对比） */
  diagonal: number;
}

/** 成员活跃度 */
export interface MemberActivity {
  steamid: string;
  name: string;
  role: FamilyMember['role'];
  /** 库内游戏数 */
  total: number;
  /** 首条入库距今天数 */
  daysSinceFirst: number;
  /** 最新入库距今天数（-1 表示从未入库） */
  daysSinceLatest: number;
  /** 状态：active=90 天内新增；warm=180 天内；cold=365 天内；dormant=更早；never=无入库 */
  status: 'active' | 'warm' | 'cold' | 'dormant' | 'never';
  /** 月均入库数 */
  monthlyAvg: number;
  /** 活跃月份数（有过入库的月份） */
  activeMonths: number;
  /** 状态对应颜色 */
  color: string;
  statusLabel: string;
}

export interface FamilyActivitySummary {
  members: MemberActivity[];
  activeCount: number;
  warmCount: number;
  coldCount: number;
  dormantCount: number;
  /** 全员平均活跃度（0-100） */
  healthScore: number;
}

/**
 * 计算家庭组每日入库热力图（ECharts calendar heatmap 友好）
 */
export function computeFamilyDailyHeatmap(games: SharedGame[]): FamilyDailyHeatmap | null {
  const valid = games.filter((g) => g.acquiredAt > 0);
  if (valid.length === 0) return null;

  const dayMap = new Map<string, number>();
  for (const g of valid) {
    const d = new Date(g.acquiredAt * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    dayMap.set(key, (dayMap.get(key) || 0) + 1);
  }

  const cells: HeatmapCell[] = Array.from(dayMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));

  const maxDaily = cells.reduce((m, c) => Math.max(m, c.count), 0);
  const total = cells.reduce((s, c) => s + c.count, 0);

  // 计算跨度的天数（避免除零）
  const firstTs = valid[0].acquiredAt;
  const lastTs = valid[valid.length - 1].acquiredAt;
  const spanDays = Math.max(1, Math.ceil((lastTs - firstTs) / 86400) + 1);
  const avgDaily = total / spanDays;

  return {
    cells,
    maxDaily,
    avgDaily,
    total,
    firstDate: cells[0].date,
    lastDate: cells[cells.length - 1].date,
  };
}

/**
 * 计算每位成员的月×年热力图（GitHub Contributions 风格）
 *
 * 返回的 matrix 行索引 0 对应 12 月、11 对应 1 月（视觉上 12 月在上、1 月在下）
 */
export function computeMemberHeatmap(
  games: SharedGame[],
  members: FamilyMember[],
  memberProfiles?: Map<string, { name: string; avatar: string }>,
): MemberHeatmap[] {
  if (members.length === 0) return [];

  const valid = games.filter((g) => g.acquiredAt > 0);
  if (valid.length === 0) return [];

  // 收集所有出现的年份
  const yearSet = new Set<string>();
  for (const g of valid) {
    yearSet.add(String(new Date(g.acquiredAt * 1000).getFullYear()));
  }
  const years = Array.from(yearSet).sort();

  // member -> year -> month -> count
  const buckets = new Map<string, Map<string, number[]>>(); // steamid -> year -> [12]
  for (const m of members) {
    const yearMap = new Map<string, number[]>();
    for (const y of years) yearMap.set(y, new Array(12).fill(0));
    buckets.set(m.steamid, yearMap);
  }

  for (const g of valid) {
    const d = new Date(g.acquiredAt * 1000);
    const year = String(d.getFullYear());
    const monthIdx = d.getMonth(); // 0-11
    for (const sid of g.owners) {
      const yearMap = buckets.get(sid);
      if (!yearMap) continue;
      const arr = yearMap.get(year);
      if (!arr) continue;
      arr[monthIdx] += 1;
    }
  }

  return members.map((m) => {
    const yearMap = buckets.get(m.steamid) || new Map<string, number[]>();
    const yearTotals: number[] = [];
    for (const y of years) {
      const arr = yearMap.get(y) || new Array(12).fill(0);
      yearTotals.push(arr.reduce((s, v) => s + v, 0));
    }

    // matrix[0] 对应 12 月（顶部），matrix[11] 对应 1 月（底部）
    const matrix: number[][] = [];
    for (let displayMonth = 11; displayMonth >= 0; displayMonth--) {
      const row: number[] = [];
      for (const y of years) {
        const arr = yearMap.get(y) || new Array(12).fill(0);
        row.push(arr[displayMonth]);
      }
      matrix.push(row);
    }

    const monthTotals: number[] = new Array(12).fill(0);
    for (let mon = 0; mon < 12; mon++) {
      for (const y of years) {
        const arr = yearMap.get(y) || new Array(12).fill(0);
        monthTotals[mon] += arr[mon];
      }
    }

    const total = yearTotals.reduce((s, v) => s + v, 0);

    // 找峰值格
    let peak: MemberHeatmap['peak'] = null;
    let peakVal = 0;
    for (let yi = 0; yi < years.length; yi++) {
      for (let mon = 0; mon < 12; mon++) {
        const arr = yearMap.get(years[yi]) || new Array(12).fill(0);
        if (arr[mon] > peakVal) {
          peakVal = arr[mon];
          peak = { year: years[yi], month: mon + 1, count: peakVal };
        }
      }
    }

    const profileName = memberProfiles?.get(m.steamid)?.name;
    return {
      steamid: m.steamid,
      name: profileName || m.name,
      years,
      matrix,
      yearTotals,
      monthTotals,
      total,
      peak,
    };
  });
}

/**
 * 计算成员×成员 共同入库游戏矩阵
 */
export function computeMemberOverlapMatrix(
  games: SharedGame[],
  members: FamilyMember[],
  memberProfiles?: Map<string, { name: string; avatar: string }>,
): MemberOverlapMatrix {
  if (members.length === 0) {
    return { matrix: [], members: [], pairs: [], diagonal: 0 };
  }

  const memberApps = new Map<string, Set<number>>();
  for (const m of members) memberApps.set(m.steamid, new Set());

  for (const g of games) {
    for (const sid of g.owners) {
      const set = memberApps.get(sid);
      if (set) set.add(g.appid);
    }
  }

  const labelOf = (sid: string) =>
    memberProfiles?.get(sid)?.name || members.find((m) => m.steamid === sid)?.name || sid.slice(-6);

  const matrix: number[][] = [];
  const pairs: MemberOverlapCell[] = [];

  for (let i = 0; i < members.length; i++) {
    const row: number[] = [];
    const a = members[i];
    const aSet = memberApps.get(a.steamid) || new Set<number>();
    for (let j = 0; j < members.length; j++) {
      const b = members[j];
      if (i === j) {
        row.push(0);
        continue;
      }
      const bSet = memberApps.get(b.steamid) || new Set<number>();
      let shared = 0;
      for (const appid of aSet) if (bSet.has(appid)) shared++;
      row.push(shared);
      if (i < j) {
        pairs.push({
          a: a.steamid,
          b: b.steamid,
          aName: labelOf(a.steamid),
          bName: labelOf(b.steamid),
          sharedGames: shared,
          ratioA: aSet.size > 0 ? shared / aSet.size : 0,
          ratioB: bSet.size > 0 ? shared / bSet.size : 0,
        });
      }
    }
    matrix.push(row);
  }

  return {
    matrix,
    members: members.map((m) => ({ steamid: m.steamid, name: labelOf(m.steamid) })),
    pairs: pairs.sort((a, b) => b.sharedGames - a.sharedGames),
    diagonal: 0,
  };
}

/**
 * 计算成员对比雷达数据
 */
export function computeMemberRadar(
  games: SharedGame[],
  members: FamilyMember[],
  memberProfiles?: Map<string, { name: string; avatar: string }>,
): MemberRadarMetric[] {
  if (members.length === 0) return [];

  const maxes = {
    total: 0,
    solo: 0,
    shared: 0,
    monthlyAvg: 0,
    shareRate: 0,
    libraryAge: 0,
  };

  const raw = members.map((m) => {
    const owned = games.filter((g) => g.owners.includes(m.steamid));
    const solo = owned.filter((g) => g.owners.length === 1).length;
    const shared = owned.length - solo;
    const ownValid = owned.filter((g) => g.acquiredAt > 0);
    let ageMonths = 0;
    if (ownValid.length > 0) {
      const ts = ownValid.map((g) => g.acquiredAt).sort((a, b) => a - b);
      ageMonths = Math.max(0, Math.ceil((ts[ts.length - 1] - ts[0]) / (30 * 86400)));
    }
    const monthlyAvg = ageMonths > 0 ? owned.length / ageMonths : 0;
    const shareRate = owned.length > 0 ? shared / owned.length : 0;
    const r = {
      steamid: m.steamid,
      name: memberProfiles?.get(m.steamid)?.name || m.name,
      raw: {
        total: owned.length,
        solo,
        shared,
        monthlyAvg: Number(monthlyAvg.toFixed(2)),
        shareRate: Number(shareRate.toFixed(3)),
        libraryAgeMonths: ageMonths,
      },
    };
    maxes.total = Math.max(maxes.total, owned.length);
    maxes.solo = Math.max(maxes.solo, solo);
    maxes.shared = Math.max(maxes.shared, shared);
    maxes.monthlyAvg = Math.max(maxes.monthlyAvg, monthlyAvg);
    maxes.shareRate = Math.max(maxes.shareRate, shareRate);
    maxes.libraryAge = Math.max(maxes.libraryAge, ageMonths);
    return r;
  });

  return raw.map((r) => {
    const safe = (v: number, max: number) => (max > 0 ? v / max : 0);
    return {
      ...r,
      totalGames: safe(r.raw.total, maxes.total),
      soloCount: safe(r.raw.solo, maxes.solo),
      sharedCount: safe(r.raw.shared, maxes.shared),
      monthlyAvg: safe(r.raw.monthlyAvg, maxes.monthlyAvg),
      shareRate: safe(r.raw.shareRate, maxes.shareRate),
      libraryAge: safe(r.raw.libraryAgeMonths, maxes.libraryAge),
    };
  });
}

const STATUS_COLORS: Record<MemberActivity['status'], string> = {
  active: '#10b981',
  warm: '#3b82f6',
  cold: '#f59e0b',
  dormant: '#ef4444',
  never: '#6b7280',
};

const STATUS_LABELS: Record<MemberActivity['status'], string> = {
  active: '活跃',
  warm: '温热',
  cold: '冷淡',
  dormant: '沉睡',
  never: '从未入库',
};

/**
 * 计算家庭组成员活跃度
 */
export function computeMemberActivity(
  familyInfo: FamilyInfo,
  games: SharedGame[],
  memberProfiles?: Map<string, { name: string; avatar: string }>,
): FamilyActivitySummary {
  const now = Date.now() / 1000;
  const oneDay = 86400;
  const activeThreshold = 90 * oneDay;
  const warmThreshold = 180 * oneDay;
  const coldThreshold = 365 * oneDay;

  const members = familyInfo.members.map((m) => {
    const owned = games.filter((g) => g.owners.includes(m.steamid));
    const valid = owned.filter((g) => g.acquiredAt > 0).map((g) => g.acquiredAt);
    const latest = valid.length > 0 ? Math.max(...valid) : 0;
    const earliest = valid.length > 0 ? Math.min(...valid) : 0;

    const daysSinceLatest = latest > 0 ? now - latest : -1;
    const daysSinceFirst = earliest > 0 ? now - earliest : -1;
    const ageMonths = daysSinceFirst > 0 ? daysSinceFirst / 30 : 0;
    const monthlyAvg = ageMonths > 0 ? owned.length / ageMonths : 0;

    // 计算有入库的月份数（粗略按 YYYY-MM 去重）
    const monthSet = new Set<string>();
    for (const ts of valid) {
      const d = new Date(ts * 1000);
      monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }

    let status: MemberActivity['status'];
    if (owned.length === 0 || valid.length === 0) {
      status = 'never';
    } else if (daysSinceLatest <= activeThreshold) {
      status = 'active';
    } else if (daysSinceLatest <= warmThreshold) {
      status = 'warm';
    } else if (daysSinceLatest <= coldThreshold) {
      status = 'cold';
    } else {
      status = 'dormant';
    }

    return {
      steamid: m.steamid,
      name: memberProfiles?.get(m.steamid)?.name || m.name,
      role: m.role,
      total: owned.length,
      daysSinceFirst: Math.max(0, Math.floor(daysSinceFirst)),
      daysSinceLatest: daysSinceLatest >= 0 ? Math.floor(daysSinceLatest) : -1,
      status,
      monthlyAvg: Number(monthlyAvg.toFixed(2)),
      activeMonths: monthSet.size,
      color: STATUS_COLORS[status],
      statusLabel: STATUS_LABELS[status],
    };
  });

  const activeCount = members.filter((m) => m.status === 'active').length;
  const warmCount = members.filter((m) => m.status === 'warm').length;
  const coldCount = members.filter((m) => m.status === 'cold').length;
  const dormantCount = members.filter((m) => m.status === 'dormant' || m.status === 'never').length;

  // 健康分 = 活跃 50% + 温热 30% + 冷淡 15% + 沉睡 5%
  const total = familyInfo.members.length;
  const healthScore = total > 0
    ? Math.round(((activeCount * 50 + warmCount * 30 + coldCount * 15 + dormantCount * 5) / total))
    : 0;

  return {
    members: members.sort((a, b) => {
      // 按状态优先级排序
      const order: Record<MemberActivity['status'], number> = {
        active: 0,
        warm: 1,
        cold: 2,
        dormant: 3,
        never: 4,
      };
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return b.total - a.total;
    }),
    activeCount,
    warmCount,
    coldCount,
    dormantCount,
    healthScore,
  };
}

// ═══ 文件导入解析 ═══

/**
 * 解析 JSON 格式的家庭组数据文件
 */
export function parseFamilyJson(text: string): ImportedFamilyData {
  const data = JSON.parse(text) as Record<string, unknown>;

  const membersRaw = (data.family_members ?? data.members ?? []) as Array<Record<string, unknown>>;
  const gamesRaw = (data.games ?? []) as Array<Record<string, unknown>>;

  return {
    exportTime: (data.export_time as string) || '',
    familyGroupId: (data.family_groupid as string) || '',
    familyName: (data.family_name as string) || '',
    memberCount: (data.member_count as number) || 0,
    totalGames: (data.total_games as number) || 0,
    singleOwnerCount: (data.single_owner_count as number) || 0,
    avgGamesPerMember: (data.avg_games_per_member as number) || 0,
    lastScanTime: (data.last_scan_time as string) || '',
    members: membersRaw.map((m) => ({
      steamid: (m.steamid as string) || '',
      userName: (m.userName as string) || (m.user_name as string) || '',
    })),
    games: gamesRaw.map((g) => ({
      appid: (g.appid as number) || 0,
      name: (g.name as string) || '',
      owners: (g.owners as string[]) || [],
      ownerSteamids: (g.owner_steamids as string[]) || [],
      timeAcquired: (g.time_acquired as number) || 0,
      timeReadable: (g.time_readable as string) || '',
      iconHash: (g.icon_hash as string) || '',
    })),
  };
}

/**
 * 解析 CSV 格式的家庭组数据文件
 */
export function parseFamilyCsv(text: string): ImportedFamilyData {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let familyName = '';
  let familyGroupId = '';
  let memberCount = 0;
  let totalGames = 0;
  let singleOwnerCount = 0;
  let avgGamesPerMember = 0;
  let exportTime = '';
  let lastScanTime = '';

  const games: ImportedFamilyData['games'] = [];

  // 解析注释头部元数据
  const metaLines = lines.filter((l) => l.startsWith('#'));
  for (const line of metaLines) {
    const content = line.replace(/^#\s*/, '');
    const nameMatch = content.match(/^家庭组:\s*(.+?)\s*\(ID:\s*(\d+)\)/);
    if (nameMatch) {
      familyName = nameMatch[1];
      familyGroupId = nameMatch[2];
    }
    const statMatch = content.match(
      /^成员数:\s*(\d+)\s*\|\s*游戏总数:\s*(\d+)\s*\|\s*独占贡献:\s*(\d+)\s*\|\s*人均:\s*(\d+)/,
    );
    if (statMatch) {
      memberCount = Number(statMatch[1]);
      totalGames = Number(statMatch[2]);
      singleOwnerCount = Number(statMatch[3]);
      avgGamesPerMember = Number(statMatch[4]);
    }
    const exportMatch = content.match(/^导出时间:\s*(.+)/);
    if (exportMatch) exportTime = exportMatch[1];
    const scanMatch = content.match(/^上次扫描:\s*(.+)/);
    if (scanMatch) lastScanTime = scanMatch[1];
  }

  const memberSet = new Set<string>();

  const dataLines = lines.filter((l) => !l.startsWith('#') && !l.startsWith('游戏名称,'));
  for (const line of dataLines) {
    const fields = parseCsvLine(line);
    if (fields.length < 6) continue;

    const gameName = fields[0];
    const appid = Number(fields[1]);
    const timeReadable = fields[2];
    const ownerNamesStr = fields[5];

    const ownerNames = ownerNamesStr
      .split(/\s*;\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    ownerNames.forEach((n) => memberSet.add(n));

    const timeAcquired = timeReadable
      ? Math.floor(new Date(timeReadable.replace(' ', 'T') + '+08:00').getTime() / 1000)
      : 0;

    if (!isNaN(appid)) {
      games.push({
        appid,
        name: gameName,
        owners: ownerNames,
        ownerSteamids: [],
        timeAcquired,
        timeReadable,
        iconHash: '',
      });
    }
  }

  const members = Array.from(memberSet).map((name) => ({
    steamid: `csv_${name}`,
    userName: name,
  }));

  return {
    exportTime,
    familyGroupId,
    familyName,
    memberCount,
    totalGames,
    singleOwnerCount,
    avgGamesPerMember,
    lastScanTime,
    members,
    games,
  };
}

/** 简单 CSV 行解析（支持引号包裹含逗号的字段） */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

/**
 * 将导入数据转换为 FamilyInfo + FamilyGameList 格式
 * 如果已有数据则进行合并追加
 */
export function mergeImportedData(
  imported: ImportedFamilyData,
  existingInfo: FamilyInfo | null,
  existingGames: FamilyGameList | null,
): {
  familyInfo: FamilyInfo;
  gameList: FamilyGameList;
  memberProfiles: Map<string, { name: string; avatar: string }>;
} {
  const memberProfiles = new Map<string, { name: string; avatar: string }>();

  const memberMap = new Map<string, FamilyMember>();

  if (existingInfo) {
    for (const m of existingInfo.members) {
      memberMap.set(m.steamid, m);
    }
  }

  for (const m of imported.members) {
    memberProfiles.set(m.steamid, { name: m.userName, avatar: '' });
    if (!memberMap.has(m.steamid)) {
      memberMap.set(m.steamid, {
        steamid: m.steamid,
        name: m.userName,
        role: 'Adult',
      });
    }
  }

  const nameToSteamid = new Map<string, string>();
  for (const m of memberMap.values()) {
    nameToSteamid.set(m.name, m.steamid);
  }
  for (const m of imported.members) {
    nameToSteamid.set(m.userName, m.steamid);
  }

  const importedGames: SharedGame[] = imported.games.map((g) => ({
    appid: g.appid,
    name: g.name,
    owners:
      g.ownerSteamids.length > 0
        ? g.ownerSteamids
        : g.owners.map((name) => nameToSteamid.get(name) || `csv_${name}`),
    acquiredAt: g.timeAcquired,
    iconHash: g.iconHash,
  }));

  const existingGameMap = new Map<number, SharedGame>();
  if (existingGames) {
    for (const g of existingGames.games) {
      existingGameMap.set(g.appid, g);
    }
  }

  for (const g of importedGames) {
    const existing = existingGameMap.get(g.appid);
    if (existing) {
      const mergedOwners = [...new Set([...existing.owners, ...g.owners])];
      existing.owners = mergedOwners;
      if (g.acquiredAt > 0 && (existing.acquiredAt === 0 || g.acquiredAt < existing.acquiredAt)) {
        existing.acquiredAt = g.acquiredAt;
      }
      if (!existing.iconHash && g.iconHash) {
        existing.iconHash = g.iconHash;
      }
    } else {
      existingGameMap.set(g.appid, g);
    }
  }

  const mergedGames = Array.from(existingGameMap.values()).sort(
    (a, b) => b.acquiredAt - a.acquiredAt,
  );

  const familyName = existingInfo?.familyName || imported.familyName || '导入的家庭组';
  const familyGroupId = existingInfo?.familyGroupId || imported.familyGroupId || 'imported';

  const familyInfo: FamilyInfo = {
    familyGroupId,
    familyName,
    members: Array.from(memberMap.values()),
  };

  const gameList: FamilyGameList = {
    games: mergedGames,
    totalGames: mergedGames.length,
  };

  return { familyInfo, gameList, memberProfiles };
}
