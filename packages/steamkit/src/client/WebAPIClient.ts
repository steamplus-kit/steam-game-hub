/**
 * Steam Web API 客户端
 * 
 * 基于 SteamKit2 的 WebAPI 实现，提供统一的 Steam Web API 交互接口
 * 支持：
 * - 类式调用（WebAPIClient 实例方法）
 * - 动态接口代理（client.getInterface('ISteamUser').GetPlayerSummaries_v2(...)）
 * - 函数式调用（独立导出 fetchXxx 函数）
 * - 自动重试和指数退避
 * - 请求限流保护
 * 
 * 配置 baseUrl 可适配不同代理环境：
 * - 直连: 'https://api.steampowered.com'
 * - Vite 代理: '/api/steamweb'
 */

import { fetchWithRetry, fetchWithTimeout, sleep, DEFAULT_TIMEOUT, DEFAULT_MAX_RETRIES } from './retry.js';
import {
  buildFarmableGame,
  buildBadgeMap,
  inferCardDropProgress,
  isGameBadge,
  type ExactCardDropStatus,
} from '../utils/card-drop.js';
import type {
  SteamPlayerSummary,
  SteamOwnedGame,
  SteamRecentlyPlayedGamesResponse,
  SteamBadgesResponse,
  SteamCommunityBadgeProgress,
  SteamPlayerBan,
  SteamFriend,
  SteamFriendsResponse,
  SteamUserGroupsResponse,
  SteamVanityURLResponse,
  SteamPlayerAchievementsResponse,
  SteamGlobalAchievement,
  SteamUserStatsResponse,
  SteamGameSchema,
  SteamAppListResponse,
  SteamAppBetasResponse,
  SteamAppDepotVersionsResponse,
  SteamNewsResponse,
  SteamMostPlayedGamesResponse,
  FarmableGame,
  CardDropProgress,
} from '../types/api.js';

/** 默认 Steam Web API 基础地址 */
export const DEFAULT_WEB_API_BASE = 'https://api.steampowered.com';

/** 默认请求间隔基础延迟（毫秒） */
const REQUEST_DELAY_BASE = 200;

/**
 * Web API 客户端配置
 */
export interface WebAPIClientConfig {
  /** API Key */
  apiKey?: string;
  /**
   * 基础 URL
   * - 'https://api.steampowered.com'（直连）
   * - '/api/steamweb'（Vite 代理）
   */
  baseUrl?: string;
  /** 请求超时时间（毫秒） */
  timeout?: number;
  /** 最大重试次数 */
  maxRetries?: number;
  /** 是否启用请求间隔限流 */
  enableThrottle?: boolean;
  /** 请求间隔（毫秒） */
  requestDelay?: number;
}

/** 接口信息 */
export interface InterfaceInfo {
  name: string;
  methods: MethodInfo[];
}

/** 方法信息 */
export interface MethodInfo {
  name: string;
  version: number;
  httpmethod: string;
  parameters: ParameterInfo[];
}

/** 参数信息 */
export interface ParameterInfo {
  name: string;
  type: string;
  optional: boolean;
  description?: string;
}

/** API 响应接口 */
export interface WebAPIResponse<T = unknown> {
  response: T;
}

/**
 * Steam Web API 客户端
 */
export class WebAPIClient {
  private config: Required<WebAPIClientConfig>;
  private lastRequestTime = 0;

  constructor(config: WebAPIClientConfig = {}) {
    this.config = {
      apiKey: config.apiKey || '',
      baseUrl: config.baseUrl || DEFAULT_WEB_API_BASE,
      timeout: config.timeout || DEFAULT_TIMEOUT,
      maxRetries: config.maxRetries ?? DEFAULT_MAX_RETRIES,
      enableThrottle: config.enableThrottle ?? true,
      requestDelay: config.requestDelay || REQUEST_DELAY_BASE,
    };
  }

  /** 获取 API Key */
  get apiKey(): string {
    return this.config.apiKey;
  }

  /** 设置 API Key */
  set apiKey(value: string) {
    this.config.apiKey = value;
  }

  /** 获取基础 URL */
  get baseUrl(): string {
    return this.config.baseUrl;
  }

  // ============================================================
  // 底层请求方法
  // ============================================================

  /**
   * 限流等待（如果启用）
   */
  private async throttle(): Promise<void> {
    if (!this.config.enableThrottle) return;
    const now = Date.now();
    const elapsed = now - this.lastRequestTime;
    if (elapsed < this.config.requestDelay) {
      await sleep(this.config.requestDelay - elapsed);
    }
    this.lastRequestTime = Date.now();
  }

  /**
   * 调用 Web API 接口（核心方法）
   * @param interfaceName 接口名称（如 ISteamUser）
   * @param methodName 方法名称（如 GetPlayerSummaries）
   * @param version 方法版本（如 2 或 'v0002'）
   * @param params 请求参数
   * @param method HTTP 方法
   */
  async call<T = Record<string, unknown>>(
    interfaceName: string,
    methodName: string,
    version: number | string = 1,
    params: Record<string, unknown> = {},
    method: 'GET' | 'POST' = 'GET'
  ): Promise<T> {
    const versionStr = typeof version === 'number'
      ? `v${String(version).padStart(4, '0')}`
      : version;
    const endpoint = `/${interfaceName}/${methodName}/${versionStr}/`;
    // 支持相对路径 baseUrl（如 '/api/steamweb'），解析到当前页面 origin 走 Vite 代理规避 CORS
    const base = this.config.baseUrl;
    const url = base.startsWith('/')
      ? new URL(`${base}${endpoint}`, typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
      : new URL(endpoint, base);

    // 添加 API Key
    if (this.config.apiKey && !params.key) {
      url.searchParams.append('key', this.config.apiKey);
    }

    // 添加格式参数
    if (!params.format) {
      url.searchParams.append('format', 'json');
    }

    // 添加其他参数
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        if (Array.isArray(value)) {
          value.forEach((item, index) => {
            url.searchParams.append(`${key}[${index}]`, String(item));
          });
        } else {
          url.searchParams.append(key, String(value));
        }
      }
    });

    await this.throttle();

    const data = await fetchWithRetry(
      url.toString(),
      { method, headers: { 'Accept': 'application/json' } },
      this.config.maxRetries,
      this.config.timeout,
    );

    return data as T;
  }

  /**
   * 使用函数式 fetchWithRetry 直接调用指定 URL
   * 适用于非标准 API 端点（如 /api/steam/appdetails）
   */
  async fetchRaw(url: string, options: RequestInit = {}): Promise<Record<string, unknown>> {
    return fetchWithRetry(url, options, this.config.maxRetries, this.config.timeout);
  }

  /**
   * 带超时的原始 fetch（不经过重试逻辑）
   */
  async fetchDirect(url: string, options: RequestInit = {}): Promise<Response> {
    return fetchWithTimeout(url, options, this.config.timeout);
  }

  /**
   * 创建接口代理
   * 支持动态方法调用，如：client.getInterface('ISteamUser').GetPlayerSummaries_v2({ steamids: 'xxx' })
   */
  getInterface(interfaceName: string): Record<string, (params?: Record<string, unknown>) => Promise<unknown>> {
    return new Proxy({}, {
      get: (_target, methodName: string) => {
        const match = methodName.match(/^([a-zA-Z]+)(?:_v(\d+))?$/);
        if (!match) {
          throw new Error(`Invalid method name format: ${methodName}. Expected: MethodName or MethodName_v2`);
        }
        const name = match[1];
        const version = match[2] ? parseInt(match[2]) : 1;
        return (params: Record<string, unknown> = {}) => this.call(interfaceName, name, version, params);
      }
    });
  }

  // ============================================================
  // ISteamUser 接口
  // ============================================================

  /** 获取玩家摘要信息 */
  async getPlayerSummaries(steamIds: string | string[]): Promise<SteamPlayerSummary[]> {
    const ids = Array.isArray(steamIds) ? steamIds.join(',') : steamIds;
    const data = await this.call<{ response: { players: SteamPlayerSummary[] } }>(
      'ISteamUser', 'GetPlayerSummaries', 2, { steamids: ids }
    );
    return (data as { response?: { players?: SteamPlayerSummary[] } })?.response?.players || [];
  }

  /** 获取好友列表 */
  async getFriendList(steamId: string, relationship: 'all' | 'friend' = 'all'): Promise<SteamFriend[]> {
    const data = await this.call<{ friendslist: SteamFriendsResponse }>(
      'ISteamUser', 'GetFriendList', 1, { steamid: steamId, relationship }
    );
    return (data as { friendslist?: SteamFriendsResponse })?.friendslist?.friends || [];
  }

  /** 获取玩家封禁信息 */
  async getPlayerBans(steamIds: string | string[]): Promise<SteamPlayerBan[]> {
    const ids = Array.isArray(steamIds) ? steamIds.join(',') : steamIds;
    const data = await this.call<{ players: SteamPlayerBan[] }>(
      'ISteamUser', 'GetPlayerBans', 1, { steamids: ids }
    );
    return (data as { players?: SteamPlayerBan[] })?.players || [];
  }

  /** 获取用户组列表 */
  async getUserGroupList(steamId: string): Promise<SteamUserGroupsResponse> {
    const data = await this.call<{ response: SteamUserGroupsResponse }>(
      'ISteamUser', 'GetUserGroupList', 1, { steamid: steamId }
    );
    return (data as { response?: SteamUserGroupsResponse })?.response || { success: 0, groups: [] };
  }

  /** 通过自定义 URL 获取 Steam ID */
  async resolveVanityURL(vanityUrl: string, urlType: number = 1): Promise<SteamVanityURLResponse> {
    const data = await this.call<{ response: SteamVanityURLResponse }>(
      'ISteamUser', 'ResolveVanityURL', 1, { vanityurl: vanityUrl, url_type: urlType }
    );
    return (data as { response?: SteamVanityURLResponse })?.response || { success: 0 };
  }

  // ============================================================
  // IPlayerService 接口
  // ============================================================

  /** 获取玩家拥有的游戏 */
  async getOwnedGames(
    steamId: string,
    includeAppInfo: boolean = true,
    includePlayedFreeGames: boolean = true
  ): Promise<{ game_count: number; games: SteamOwnedGame[] }> {
    const data = await this.call<{ response: { game_count: number; games: SteamOwnedGame[] } }>(
      'IPlayerService', 'GetOwnedGames', 1, {
        steamid: steamId,
        include_appinfo: includeAppInfo ? 1 : 0,
        include_played_free_games: includePlayedFreeGames ? 1 : 0,
      }
    );
    const ownedGames = (data as { response?: { game_count?: number; games?: SteamOwnedGame[] } })?.response;
    return { game_count: ownedGames?.game_count ?? 0, games: ownedGames?.games ?? [] };
  }

  /** 获取最近玩过的游戏 */
  async getRecentlyPlayedGames(steamId: string, count?: number): Promise<SteamRecentlyPlayedGamesResponse> {
    const params: Record<string, unknown> = { steamid: steamId };
    if (count && count > 0) params.count = count;

    const data = await this.call<{ response: SteamRecentlyPlayedGamesResponse }>(
      'IPlayerService', 'GetRecentlyPlayedGames', 1, params
    );
    return (data as { response?: SteamRecentlyPlayedGamesResponse })?.response || { total_count: 0, games: [] };
  }

  /** 获取玩家 Steam 等级 */
  async getSteamLevel(steamId: string): Promise<number> {
    const data = await this.call<{ response: { player_level: number } }>(
      'IPlayerService', 'GetSteamLevel', 1, { steamid: steamId }
    );
    return (data as { response?: { player_level?: number } })?.response?.player_level || 0;
  }

  /** 批量获取多个玩家的 Steam 等级 */
  async getSteamLevels(steamIds: string[], batchSize: number = 50): Promise<Map<string, number>> {
    const levelMap = new Map<string, number>();
    for (let i = 0; i < steamIds.length; i += batchSize) {
      const batch = steamIds.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map(sid => this.getSteamLevel(sid).then(level => ({ sid, level })))
      );
      results.forEach(r => {
        if (r.status === 'fulfilled') levelMap.set(r.value.sid, r.value.level);
      });
    }
    return levelMap;
  }

  /** 获取玩家徽章 */
  async getBadges(steamId: string): Promise<SteamBadgesResponse> {
    const data = await this.call<{ response: SteamBadgesResponse }>(
      'IPlayerService', 'GetBadges', 1, { steamid: steamId }
    );
    return (data as { response?: SteamBadgesResponse })?.response || {
      badges: [], player_xp: 0, player_level: 0,
      player_xp_needed_to_level_up: 0, player_xp_needed_current_level: 0,
    };
  }

  /** 获取社区徽章进度 */
  async getCommunityBadgeProgress(steamId: string, badgeId?: number): Promise<SteamCommunityBadgeProgress> {
    const params: Record<string, unknown> = { steamid: steamId };
    if (badgeId) params.badgeid = badgeId;

    const data = await this.call<{ response: SteamCommunityBadgeProgress }>(
      'IPlayerService', 'GetCommunityBadgeProgress', 1, params
    );
    return (data as { response?: SteamCommunityBadgeProgress })?.response || {};
  }

  // ============================================================
  // 卡牌挂卡 (Card Farming) - 基于 GetBadges 差量推断
  // ============================================================

  /**
   * 获取指定游戏的卡牌掉落进度
   *
   * 并发调用 getBadges + getOwnedGames，获取徽章与游玩时长数据，
   * 基于两者推断卡牌掉落进度。
   *
   * 注意：进度为估算值，非精确值（Steam Web API 不直接返回剩余卡牌数）。
   *
   * @param steamId Steam ID
   * @param appId 游戏 App ID
   * @returns 卡牌掉落进度
   */
  async getCardDropProgress(steamId: string, appId: number): Promise<CardDropProgress> {
    const [badgesResp, ownedResult] = await Promise.all([
      this.getBadges(steamId),
      this.getOwnedGames(steamId),
    ]);
    const badge = badgesResp.badges.find(b => isGameBadge(b) && b.appid === appId);
    const game = ownedResult.games.find(g => g.appid === appId);
    const playtime = game?.playtime_forever ?? 0;
    return inferCardDropProgress(appId, playtime, badge);
  }

  /**
   * 获取可挂卡游戏列表
   *
   * 并发调用 getOwnedGames 和 getBadges，结合两者数据筛选出有卡牌掉落
   * potential 的游戏，并计算每个游戏的剩余卡牌数和预估挂卡时长。
   *
   * 筛选规则：
   * - 游戏在拥有列表中
   * - 存在对应的游戏徽章（badge.appid 匹配）或从未合成过徽章
   * - 徽章未满级（level < MAX_BADGE_LEVEL）
   *
   * @param steamId Steam ID
   * @returns 可挂卡游戏列表（已按剩余卡牌数降序排列）
   */
  async getFarmableGames(
    steamId: string,
    externalCardStatus?: Map<number, ExactCardDropStatus>
  ): Promise<FarmableGame[]> {
    const [ownedResult, badgesResp] = await Promise.all([
      this.getOwnedGames(steamId),
      this.getBadges(steamId),
    ]);

    const badgeMap = buildBadgeMap(badgesResp.badges);
    const farmableGames: FarmableGame[] = [];

    for (const game of ownedResult.games) {
      const badge = badgeMap.get(game.appid);
      const status = externalCardStatus?.get(game.appid);
      const farmable = buildFarmableGame(game, badge, status);
      // 仅保留仍可挂卡的游戏（有剩余卡牌且未满级）
      if (farmable.is_farmable) {
        farmableGames.push(farmable);
      }
    }

    // 按剩余卡牌数降序排列（参考 Idle Master "mostcards" 排序）
    return farmableGames.sort((a, b) => b.card_drop_remaining - a.card_drop_remaining);
  }

  // ============================================================
  // ISteamUserStats 接口
  // ============================================================

  /** 获取玩家游戏成就 */
  async getPlayerAchievements(
    steamId: string,
    appId: number,
    language: string = 'schinese'
  ): Promise<SteamPlayerAchievementsResponse> {
    const data = await this.call<{ playerstats: SteamPlayerAchievementsResponse }>(
      'ISteamUserStats', 'GetPlayerAchievements', 1,
      { steamid: steamId, appid: appId, l: language }
    );
    return (data as { playerstats?: SteamPlayerAchievementsResponse })?.playerstats || {
      steamID: steamId, gameName: '', achievements: [], success: false,
    };
  }

  /** 获取游戏成就全球完成百分比 */
  async getGlobalAchievementPercentages(appId: number): Promise<SteamGlobalAchievement[]> {
    const data = await this.call<{ achievementpercentages: { achievements: SteamGlobalAchievement[] } }>(
      'ISteamUserStats', 'GetGlobalAchievementPercentagesForApp', 2,
      { gameid: appId }
    );
    return (data as { achievementpercentages?: { achievements?: SteamGlobalAchievement[] } })
      ?.achievementpercentages?.achievements || [];
  }

  /** 获取游戏统计数据 Schema */
  async getSchemaForGame(appId: number, language: string = 'schinese'): Promise<SteamGameSchema> {
    const data = await this.call<{ game: SteamGameSchema }>(
      'ISteamUserStats', 'GetSchemaForGame', 2,
      { appid: appId, l: language }
    );
    return (data as { game?: SteamGameSchema })?.game || { gameName: '', gameVersion: '' };
  }

  /** 获取玩家游戏统计 */
  async getUserStatsForGame(steamId: string, appId: number): Promise<SteamUserStatsResponse> {
    const data = await this.call<{ playerstats: SteamUserStatsResponse }>(
      'ISteamUserStats', 'GetUserStatsForGame', 2,
      { steamid: steamId, appid: appId }
    );
    return (data as { playerstats?: SteamUserStatsResponse })?.playerstats || { steamID: steamId, gameName: '' };
  }

  /** 获取游戏当前在线人数 */
  async getNumberOfCurrentPlayers(appId: number): Promise<number> {
    const data = await this.call<{ response: { player_count: number } }>(
      'ISteamUserStats', 'GetNumberOfCurrentPlayers', 1,
      { appid: appId }
    );
    return (data as { response?: { player_count?: number } })?.response?.player_count || 0;
  }

  // ============================================================
  // ISteamApps 接口
  // ============================================================

  /** 获取应用列表 */
  async getAppList(): Promise<SteamAppListResponse> {
    const data = await this.call<{ applist: SteamAppListResponse }>(
      'ISteamApps', 'GetAppList', 2
    );
    return (data as { applist?: SteamAppListResponse })?.applist || { apps: [] };
  }

  /** 获取应用 Beta 版本列表 */
  async getAppBetas(appId: number): Promise<SteamAppBetasResponse> {
    const data = await this.call<{ response: SteamAppBetasResponse }>(
      'ISteamApps', 'GetAppBetas', 1, { appid: appId }
    );
    return (data as { response?: SteamAppBetasResponse })?.response || { betas: [] };
  }

  /** 获取应用 Depot 版本 */
  async getAppDepotVersions(appId: number): Promise<SteamAppDepotVersionsResponse> {
    const data = await this.call<{ response: SteamAppDepotVersionsResponse }>(
      'ISteamApps', 'GetAppDepotVersions', 1, { appid: appId }
    );
    return (data as { response?: SteamAppDepotVersionsResponse })?.response || { depot_versions: {} };
  }

  // ============================================================
  // ISteamNews 接口
  // ============================================================

  /** 获取应用新闻 */
  async getNewsForApp(appId: number, count: number = 5, maxLength: number = 300): Promise<SteamNewsResponse> {
    const data = await this.call<{ appnews: SteamNewsResponse }>(
      'ISteamNews', 'GetNewsForApp', 2,
      { appid: appId, count, maxlength: maxLength }
    );
    return (data as { appnews?: SteamNewsResponse })?.appnews || { appid: appId, newsitems: [] };
  }

  // ============================================================
  // ISteamChartsService 接口
  // ============================================================

  /** 获取最受欢迎游戏 */
  async getMostPlayedGames(): Promise<SteamMostPlayedGamesResponse> {
    const data = await this.call<{ response: SteamMostPlayedGamesResponse }>(
      'ISteamChartsService', 'GetMostPlayedGames', 1
    );
    return (data as { response?: SteamMostPlayedGamesResponse })?.response || { ranks: [] };
  }

  /** 获取热门游戏 */
  async getTopPlayedGames(): Promise<SteamMostPlayedGamesResponse> {
    const data = await this.call<{ response: SteamMostPlayedGamesResponse }>(
      'ISteamChartsService', 'GetTopPlayedGames', 1
    );
    return (data as { response?: SteamMostPlayedGamesResponse })?.response || { ranks: [] };
  }

  // ============================================================
  // 辅助方法
  // ============================================================

  /** 批量获取玩家信息（分批处理，避免超过 API 限制） */
  async getPlayerSummariesBatch(steamIds: string[], batchSize: number = 100): Promise<SteamPlayerSummary[]> {
    const results: SteamPlayerSummary[] = [];
    for (let i = 0; i < steamIds.length; i += batchSize) {
      const batch = steamIds.slice(i, i + batchSize);
      const players = await this.getPlayerSummaries(batch);
      results.push(...players);
    }
    return results;
  }

  /** 获取完整玩家信息 */
  async getFullPlayerInfo(steamId: string): Promise<{
    profile: SteamPlayerSummary | null;
    level: number;
    badges: SteamBadgesResponse;
    games: { game_count: number; games: SteamOwnedGame[] };
    recentGames: SteamRecentlyPlayedGamesResponse;
    friends: SteamFriend[];
    stats: {
      totalPlaytime: number;
      playedGamesCount: number;
      averagePlaytime: number;
      topGames: SteamOwnedGame[];
    };
  }> {
    const [players, level, badges, games, recentGames, friends] = await Promise.all([
      this.getPlayerSummaries(steamId),
      this.getSteamLevel(steamId),
      this.getBadges(steamId),
      this.getOwnedGames(steamId),
      this.getRecentlyPlayedGames(steamId),
      this.getFriendList(steamId).catch(() => [] as SteamFriend[]),
    ]);

    const profile = players[0] || null;
    const playedGames = games.games.filter((g: SteamOwnedGame) => g.playtime_forever > 0);
    const totalPlaytime = games.games.reduce((sum: number, g: SteamOwnedGame) => sum + g.playtime_forever, 0);
    const averagePlaytime = playedGames.length > 0 ? totalPlaytime / playedGames.length : 0;
    const topGames = [...games.games]
      .sort((a, b) => b.playtime_forever - a.playtime_forever)
      .slice(0, 10);

    return {
      profile,
      level,
      badges,
      games,
      recentGames,
      friends,
      stats: {
        totalPlaytime,
        playedGamesCount: playedGames.length,
        averagePlaytime,
        topGames,
      },
    };
  }
}

/**
 * 创建默认的 Web API 客户端实例
 */
export function createWebAPIClient(apiKey?: string, options?: Omit<WebAPIClientConfig, 'apiKey'>): WebAPIClient {
  return new WebAPIClient({ apiKey, ...options });
}

export default WebAPIClient;
