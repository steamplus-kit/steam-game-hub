/**
 * Steam API 客户端
 *
 * 提供统一的 Steam Web API 调用接口。
 * 支持双形态运行：
 * - Web 形态：通过 WebAPIClient + Vite proxy 调用
 * - Tauri 形态：通过 ApiTransport invoke Rust 后端调用
 */

import {
  WebAPIClient,
  InternalWebAPIClient,
  buildBadgeMap,
  buildFarmableGame,
  fetchCommunityGameList,
} from '@steam/steamkit';
import type { CommunityGameInfo } from '@steam/steamkit';
import type {
  SteamPlayerSummary,
  SteamOwnedGame,
  SteamRecentlyPlayedGamesResponse,
  SteamBadgesResponse,
  SteamPlayerAchievementsResponse,
  SteamGameSchema,
  SteamGlobalAchievement,
  SteamFriend,
  SteamPlayerBan,
  SteamNewsResponse,
  SteamMostPlayedGamesResponse,
  FarmableGame,
} from '@steam/steamkit';
import type {
  SteamStoreAppDetailsBatch,
  SteamStoreAppDetails,
  SteamStoreReviewsResponse,
  SteamStoreGameReviewData,
  SteamStoreWishlistItem,
} from '@steam/steamkit/types';
import type { ApiTransport } from '../lib/api-transport.js';

// ═══ IFamilyGroupsService 响应类型 ═══

/** IFamilyGroupsService/GetFamilyGroupForUser 响应 */
interface FamilyGroupForUserResponse {
  response?: {
    family_groupid: string;
    family_group?: {
      groupid: string;
      name: string;
      members: Array<{
        steamid: string;
        role: number;
      }>;
    };
  };
}

/** 家庭共享库中的单个应用 */
export interface SharedLibraryApp {
  appid: number;
  name: string;
  owner_steamids?: string[];
  rt_time_acquired?: number;
  img_icon_hash?: string;
  exclude_reason?: number;
  playtime_forever?: number;
  playtime_2weeks?: number;
  rtime_last_played?: number;
}

/** Steam 新闻条目 */
export interface SteamNewsItem {
  gid: string;
  title: string;
  url: string;
  is_external_url: boolean;
  author: string;
  contents: string;
  feedlabel: string;
  date: number;
  feedname: string;
  feed_type?: number;
  appid?: number;
  tags?: string[];
}

/** ResolveVanityURL 响应 */
export interface SteamVanityURLResponse {
  success: number;
  steamid?: string;
  message?: string;
}

export interface SteamApiConfig {
  apiKey: string;
  steamId: string;
  /** 可选的 API 传输层（Tauri 形态使用） */
  transport?: ApiTransport;
}

/**
 * Steam API 客户端
 *
 * 对外接口保持不变，底层根据是否有 transport 参数自动切换调用方式：
 * - 无 transport（Web 形态）：使用 WebAPIClient
 * - 有 transport（Tauri 形态）：通过 ApiTransport 调用 Rust 后端
 */
export class SteamClient {
  private client: WebAPIClient | null;
  private internalClient: InternalWebAPIClient | null;
  private steamId: string;
  private apiKey: string;
  private transport: ApiTransport | null;

  constructor(config: SteamApiConfig) {
    this.steamId = config.steamId;
    this.apiKey = config.apiKey;
    this.transport = config.transport || null;

    // Web 形态下创建 WebAPIClient
    // Tauri 形态下不创建，通过 transport 调用
    if (this.transport) {
      this.client = null;
      this.internalClient = null;
    } else {
      this.client = new WebAPIClient({
        apiKey: config.apiKey,
        // Web 形态下走 Vite 代理（/api/steam -> https://api.steampowered.com）规避 CORS
        baseUrl: '/api/steam',
        enableThrottle: true,
      });
      this.internalClient = new InternalWebAPIClient({
        // Web 形态下走 Vite 代理（/api/steamstore -> https://store.steampowered.com）规避 CORS
        baseUrl: '/api/steamstore',
        enableThrottle: true,
      });
    }
  }


  /**
   * 通过 transport 调用 Steam API（Tauri 形态）
   *
   * @param interfaceName 接口名称，如 'IPlayerService'
   * @param methodName 方法名称，如 'GetOwnedGames'
   * @param version 方法版本
   * @param params 请求参数（不含 key 和 format）
   * @returns 解析后的响应数据
   */
  private async callViaTransport<T>(
    interfaceName: string,
    methodName: string,
    version: number,
    params: Record<string, unknown> = {},
  ): Promise<T> {
    if (!this.transport) {
      throw new Error('Transport not initialized');
    }

    const versionStr = `v${String(version).padStart(4, '0')}`;
    const endpoint = `/${interfaceName}/${methodName}/${versionStr}/`;

    // 注入 API Key 和格式参数
    const requestParams: Record<string, unknown> = {
      ...params,
      key: this.apiKey,
      format: 'json',
    };

    const data = await this.transport.get<{ response: T }>(endpoint, requestParams);
    return (data as { response?: T })?.response ?? (data as T);
  }

  async getOwnedGames(steamId?: string): Promise<SteamOwnedGame[]> {
    const targetSteamId = steamId || this.steamId;
    if (this.transport) {
      const result = await this.callViaTransport<{ game_count: number; games: SteamOwnedGame[] }>(
        'IPlayerService',
        'GetOwnedGames',
        1,
        {
          steamid: targetSteamId,
          include_appinfo: 1,
          include_played_free_games: 1,
        },
      );
      return result.games || [];
    }

    const { games } = await this.client!.getOwnedGames(targetSteamId);
    return games;
  }

  /**
   * 获取指定用户的游戏库（带降级策略）
   *
   * 优先使用 IPlayerService/GetOwnedGames API（传输层感知），
   * 失败时降级到 Steam Community XML API 和页面抓取。
   *
   * @param steamId 目标用户 Steam ID
   * @param communityBaseUrl Steam Community 基础 URL（默认 '/api/steamcommunity'）
   * @returns 游戏列表、是否私密库、使用的方法
   */
  async getFriendOwnedGames(
    steamId: string,
    communityBaseUrl: string = '/api/steamcommunity',
  ): Promise<{ games: SteamOwnedGame[]; isPrivate: boolean; method: string }> {
    // 方法1: IPlayerService/GetOwnedGames（优先，传输层感知）
    try {
      const result = await this.getOwnedGames(steamId);
      if (result.length > 0) {
        return { games: result, isPrivate: false, method: 'api' };
      }
    } catch (err) {
      console.warn('[SteamClient] GetOwnedGames API 失败，尝试 Community 降级:', err);
    }

    // 方法2: Steam Community 降级方案（XML API → 页面抓取）
    try {
      const { games: communityGames, method } = await fetchCommunityGameList(communityBaseUrl, steamId);
      if (communityGames.length > 0) {
        const games: SteamOwnedGame[] = communityGames.map((g: CommunityGameInfo) => ({
          appid: g.appid,
          name: g.name,
          playtime_forever: g.playtimeForever,
          playtime_2weeks: 0,
          img_icon_url: '',
          rtime_last_played: 0,
        }));
        return { games, isPrivate: false, method };
      }
    } catch (err) {
      console.warn('[SteamClient] Community 降级方案失败:', err);
    }

    return { games: [], isPrivate: true, method: 'none' };
  }

  async getPlayerSummary(): Promise<SteamPlayerSummary | null> {
    if (this.transport) {
      const result = await this.callViaTransport<{ players: SteamPlayerSummary[] }>(
        'ISteamUser',
        'GetPlayerSummaries',
        2,
        { steamids: this.steamId },
      );
      return result.players?.[0] || null;
    }

    const players = await this.client!.getPlayerSummaries(this.steamId);
    return players[0] || null;
  }

  async getRecentlyPlayedGames(count?: number): Promise<SteamRecentlyPlayedGamesResponse>;
  async getRecentlyPlayedGames(steamId?: string, count?: number): Promise<SteamRecentlyPlayedGamesResponse>;
  async getRecentlyPlayedGames(
    steamIdOrCount?: string | number,
    count?: number,
  ): Promise<SteamRecentlyPlayedGamesResponse> {
    const steamId = typeof steamIdOrCount === 'string' ? steamIdOrCount : undefined;
    const effectiveCount = typeof steamIdOrCount === 'number' ? steamIdOrCount : count;
    const targetSteamId = steamId || this.steamId;
    if (this.transport) {
      const params: Record<string, unknown> = { steamid: targetSteamId };
      if (effectiveCount && effectiveCount > 0) params.count = effectiveCount;
      return this.callViaTransport<SteamRecentlyPlayedGamesResponse>(
        'IPlayerService',
        'GetRecentlyPlayedGames',
        1,
        params,
      );
    }

    return this.client!.getRecentlyPlayedGames(targetSteamId, effectiveCount);
  }

  async getSteamLevel(): Promise<number> {
    if (this.transport) {
      const result = await this.callViaTransport<{ player_level: number }>(
        'IPlayerService',
        'GetSteamLevel',
        1,
        { steamid: this.steamId },
      );
      return result.player_level || 0;
    }

    return this.client!.getSteamLevel(this.steamId);
  }

  async getBadges(): Promise<SteamBadgesResponse> {
    if (this.transport) {
      return this.callViaTransport<SteamBadgesResponse>(
        'IPlayerService',
        'GetBadges',
        1,
        { steamid: this.steamId },
      );
    }

    return this.client!.getBadges(this.steamId);
  }

  async getPlayerAchievements(appId: number, language?: string): Promise<SteamPlayerAchievementsResponse> {
    if (this.transport) {
      // Steam API 返回 { playerstats: { success, achievements, ... } }
      // callViaTransport 的 response 解包不适用，需要手动解包 playerstats
      const raw = await this.callViaTransport<{ playerstats?: SteamPlayerAchievementsResponse }>(
        'ISteamUserStats',
        'GetPlayerAchievements',
        1,
        {
          steamid: this.steamId,
          appid: appId,
          l: language || 'schinese',
        },
      );
      // raw 可能是 { playerstats: {...} } 也可能被 callViaTransport 解包过
      const ps = (raw as { playerstats?: SteamPlayerAchievementsResponse })?.playerstats;
      if (ps && typeof ps === 'object' && 'success' in ps) {
        return ps;
      }
      // 如果 raw 本身就是 SteamPlayerAchievementsResponse（已被解包）
      if (raw && typeof raw === 'object' && 'success' in (raw as Record<string, unknown>)) {
        return raw as unknown as SteamPlayerAchievementsResponse;
      }
      // 无成就游戏或解析失败时返回安全默认值
      return { steamID: this.steamId, gameName: '', achievements: [], success: false };
    }

    return this.client!.getPlayerAchievements(this.steamId, appId, language);
  }

  /**
   * 获取指定 SteamID 玩家的游戏成就（用于好友成就监控）
   *
   * 与 getPlayerAchievements 不同，此方法接受任意 steamId 参数，
   * 用于监控好友的成就解锁情况（参考 astrbot 的 achievement_monitor）。
   *
   * @param steamId 目标玩家 SteamID64
   * @param appId 游戏 App ID
   * @param language 语言代码（默认 schinese）
   * @returns 玩家成就响应（含解锁状态）
   */
  async getPlayerAchievementsFor(
    steamId: string,
    appId: number,
    language?: string,
  ): Promise<SteamPlayerAchievementsResponse> {
    if (this.transport) {
      const raw = await this.callViaTransport<{ playerstats?: SteamPlayerAchievementsResponse }>(
        'ISteamUserStats',
        'GetPlayerAchievements',
        1,
        {
          steamid: steamId,
          appid: appId,
          l: language || 'schinese',
        },
      );
      const ps = (raw as { playerstats?: SteamPlayerAchievementsResponse })?.playerstats;
      if (ps && typeof ps === 'object' && 'success' in ps) {
        return ps;
      }
      if (raw && typeof raw === 'object' && 'success' in (raw as Record<string, unknown>)) {
        return raw as unknown as SteamPlayerAchievementsResponse;
      }
      return { steamID: steamId, gameName: '', achievements: [], success: false };
    }

    return this.client!.getPlayerAchievements(steamId, appId, language);
  }

  /**
   * 获取游戏成就 Schema（定义信息）
   *
   * 返回成就的图标、描述、隐藏状态等元数据。
   * 参考 SteamAchievementManager 的 LoadUserGameStatsSchema 实现，
   * 使用 ISteamUserStats/GetSchemaForGame/v2 API。
   *
   * @param appId 游戏 App ID
   * @param language 语言代码（默认 schinese）
   * @returns 游戏 Schema（包含成就定义列表）
   */
  async getSchemaForGame(appId: number, language?: string): Promise<SteamGameSchema> {
    if (this.transport) {
      // Steam API 返回 { game: { gameName, availableGameStats, ... } }
      // 需要手动解包 game 字段
      const raw = await this.callViaTransport<{ game?: SteamGameSchema }>(
        'ISteamUserStats',
        'GetSchemaForGame',
        2,
        {
          appid: appId,
          l: language || 'schinese',
        },
      );
      const game = (raw as { game?: SteamGameSchema })?.game;
      if (game && typeof game === 'object') {
        return game;
      }
      // 如果 raw 本身就是 SteamGameSchema
      if (raw && typeof raw === 'object' && 'availableGameStats' in (raw as Record<string, unknown>)) {
        return raw as unknown as SteamGameSchema;
      }
      // 返回空 Schema
      return { gameName: '', gameVersion: '', availableGameStats: { achievements: [], stats: [] } };
    }

    return this.client!.getSchemaForGame(appId, language);
  }

  /**
   * 获取游戏成就全球完成百分比
   *
   * @param appId 游戏 App ID
   * @returns 全球成就完成百分比列表
   */
  async getGlobalAchievementPercentages(appId: number): Promise<SteamGlobalAchievement[]> {
    if (this.transport) {
      // Steam API 返回 { achievementpercentages: { achievements: [...] } }
      const raw = await this.callViaTransport<{ achievementpercentages?: { achievements?: SteamGlobalAchievement[] } }>(
        'ISteamUserStats',
        'GetGlobalAchievementPercentagesForApp',
        2,
        { gameid: appId },
      );
      const pcts = (raw as { achievementpercentages?: { achievements?: SteamGlobalAchievement[] } })?.achievementpercentages;
      if (pcts?.achievements) return pcts.achievements;
      // 如果 raw 直接就是 { achievements: [...] }
      if (raw && typeof raw === 'object' && 'achievements' in (raw as Record<string, unknown>)) {
        return (raw as { achievements: SteamGlobalAchievement[] }).achievements || [];
      }
      return [];
    }

    return this.client!.getGlobalAchievementPercentages(appId);
  }

  /**
   * 获取可挂卡游戏列表
   *
   * 并发获取拥有游戏与徽章数据，结合两者筛选仍可掉落卡牌的游戏。
   * Web 形态走 Vite 代理，Tauri 形态走 Rust 后端，均规避 CORS。
   *
   * @returns 可挂卡游戏列表（按剩余卡牌数降序）
   */
  async getFarmableGames(): Promise<FarmableGame[]> {
    const [games, badgesResp] = await Promise.all([
      this.getOwnedGames(),
      this.getBadges(),
    ]);

    const badgeMap = buildBadgeMap(badgesResp.badges);
    const farmableGames: FarmableGame[] = [];

    for (const game of games) {
      const badge = badgeMap.get(game.appid);
      const farmable = buildFarmableGame(game, badge);
      if (farmable.is_farmable) {
        farmableGames.push(farmable);
      }
    }

    return farmableGames.sort((a, b) => b.card_drop_remaining - a.card_drop_remaining);
  }

  // ============================================================
  // ISteamUser / ISteamNews / ISteamUserStats / ISteamChartsService
  // ============================================================

  /**
   * 获取好友列表
   *
   * 默认查询当前用户的好友列表。可通过 steamId 参数查询其他用户（需公开资料）。
   *
   * @param steamId 目标用户 Steam ID（默认当前用户）
   * @returns 好友列表
   */
  async getFriendList(steamId?: string): Promise<SteamFriend[]> {
    const targetSteamId = steamId || this.steamId;
    if (this.transport) {
      const result = await this.callViaTransport<{ friendslist?: { friends?: SteamFriend[] } }>(
        'ISteamUser',
        'GetFriendList',
        1,
        { steamid: targetSteamId, relationship: 'friend' },
      );
      return result?.friendslist?.friends || [];
    }

    return this.client!.getFriendList(targetSteamId, 'friend');
  }

  /**
   * 获取好友列表（SyncEngine 兼容格式）
   *
   * 封装 getFriendList，返回 SteamFriend[] 格式，可直接用于 SyncEngine。
   *
   * @returns 好友列表
   */
  async getFriendListForSync(): Promise<SteamFriend[]> {
    return this.getFriendList();
  }

  /**
   * 获取玩家封禁信息
   *
   * 支持批量查询多个玩家的 VAC 封禁、社区封禁等信息。
   *
   * @param steamIds 目标用户 Steam ID 数组
   * @returns 封禁信息数组
   */
  async getPlayerBans(steamIds: string[]): Promise<SteamPlayerBan[]> {
    if (this.transport) {
      const result = await this.callViaTransport<{ players?: SteamPlayerBan[] }>(
        'ISteamUser',
        'GetPlayerBans',
        1,
        { steamids: steamIds.join(',') },
      );
      return result?.players || [];
    }

    return this.client!.getPlayerBans(steamIds);
  }

  /**
   * 获取应用新闻列表
   *
   * 获取指定游戏的最新新闻/更新公告。
   *
   * @param appId 游戏 App ID
   * @param count 返回条目数量（默认 5）
   * @returns 新闻条目列表
   */
  async getNewsForApp(appId: number, count: number = 5): Promise<SteamNewsItem[]> {
    if (this.transport) {
      const result = await this.callViaTransport<SteamNewsResponse>(
        'ISteamNews',
        'GetNewsForApp',
        2,
        { appid: appId, count, maxlength: 300 },
      );
      return result?.newsitems || [];
    }

    const resp = await this.client!.getNewsForApp(appId, count, 300);
    return resp.newsitems || [];
  }

  /**
   * 获取游戏当前在线人数
   *
   * @param appId 游戏 App ID
   * @returns 当前在线玩家数量
   */
  async getNumberOfCurrentPlayers(appId: number): Promise<number> {
    if (this.transport) {
      const result = await this.callViaTransport<{ player_count?: number }>(
        'ISteamUserStats',
        'GetNumberOfCurrentPlayers',
        1,
        { appid: appId },
      );
      return result?.player_count || 0;
    }

    return this.client!.getNumberOfCurrentPlayers(appId);
  }

  /**
   * 获取最热门游戏排行
   *
   * 获取 Steam 当前最热门游戏列表（按当前在线人数排序）。
   *
   * @returns 最热门游戏列表
   */
  async getMostPlayedGames(): Promise<SteamMostPlayedGamesResponse> {
    if (this.transport) {
      return this.callViaTransport<SteamMostPlayedGamesResponse>(
        'ISteamChartsService',
        'GetMostPlayedGames',
        1,
        {},
      );
    }

    return this.client!.getMostPlayedGames();
  }

  /**
   * 解析自定义 URL 获取 Steam ID
   *
   * 将用户的自定义 Steam 社区 URL（vanity URL）解析为实际的 Steam ID。
   *
   * @param vanityUrl 自定义 URL（如 'gabelogannewell'）
   * @returns 解析结果，包含 steamid 和 success 状态
   */
  async resolveVanityURL(vanityUrl: string): Promise<SteamVanityURLResponse> {
    if (this.transport) {
      return this.callViaTransport<SteamVanityURLResponse>(
        'ISteamUser',
        'ResolveVanityURL',
        1,
        { vanityurl: vanityUrl },
      );
    }

    return this.client!.resolveVanityURL(vanityUrl);
  }

  /**
   * 获取 WebAPIClient 实例
   *
   * 仅在 Web 形态下可用。Tauri 形态下返回 null。
   * 用于需要直接调用 WebAPIClient 特有方法的场景。
   */
  getWebAPIClient(): WebAPIClient | null {
    return this.client;
  }

  /**
   * 获取当前使用的 API 传输层
   *
   * 用于调试和测试。
   */
  getTransport(): ApiTransport | null {
    return this.transport;
  }

  /**
   * 是否运行在 Tauri 形态
   */
  isTauriMode(): boolean {
    return this.transport !== null;
  }

  // ============================================================
  // Internal Steam Store API 方法（P0 非鉴权端点）
  // ============================================================

  /**
   * 批量获取应用商店详情（含价格、DLC、类型等）
   *
   * 失败时返回空对象，业务层可降级到本地数据。
   */
  async getAppDetails(
    appIds: number[],
    filters: string = 'price_overview,basic,dlc',
    cc: string = 'cn',
    l: string = 'schinese',
  ): Promise<SteamStoreAppDetailsBatch> {
    if (this.transport) {
      const params = new URLSearchParams();
      params.set('appids', appIds.join(','));
      params.set('filters', filters);
      params.set('cc', cc);
      params.set('l', l);
      return this.transport.internalGet<SteamStoreAppDetailsBatch>('/api/appdetails', params);
    }
    return this.internalClient!.getAppDetails(appIds, filters, cc, l);
  }

  /**
   * 获取单个应用商店详情
   */
  async getAppDetailsSingle(
    appId: number,
    filters?: string,
    cc: string = 'cn',
    l: string = 'schinese',
  ): Promise<SteamStoreAppDetails | undefined> {
    const batch = await this.getAppDetails([appId], filters, cc, l);
    return batch[appId] || batch[String(appId)];
  }

  /**
   * 获取应用评测摘要（query_summary）
   */
  async getAppReviewSummary(appId: number): Promise<SteamStoreGameReviewData | null> {
    if (this.transport) {
      const params = new URLSearchParams();
      params.set('json', '1');
      params.set('language', 'all');
      params.set('num_per_page', '1');
      params.set('filter', 'all');
      const data = await this.transport.internalGet<SteamStoreReviewsResponse>(
        `/appreviews/${appId}`,
        params,
      );
      const qs = data?.query_summary;
      if (!qs) return null;
      const totalPositive = qs.total_positive || 0;
      const totalNegative = qs.total_negative || 0;
      const totalReviews = qs.total_reviews || totalPositive + totalNegative;
      const positiveRate = totalReviews > 0 ? Math.round((totalPositive / totalReviews) * 10000) / 100 : 0;
      const desc = qs.review_score_desc || 'No user reviews';
      const score = qs.review_score ?? 0;
      const descMap: Record<string, string> = {
        'Overwhelmingly Positive': '好评如潮',
        'Very Positive': '特别好评',
        'Mostly Positive': '多半好评',
        'Positive': '好评',
        'Mixed': '褒贬不一',
        'Mostly Negative': '多半差评',
        'Negative': '差评',
        'Very Negative': '差评如潮',
        'Overwhelmingly Negative': '差评如潮',
        'No user reviews': '暂无评测',
      };
      const scoreMap: Record<number, string> = {
        0: '暂无评测', 1: '差评如潮', 2: '多半差评', 3: '褒贬不一', 4: '褒贬不一',
        5: '多半好评', 6: '好评如潮', 7: '特别好评', 8: '特别好评', 9: '好评如潮',
      };
      return {
        appId,
        totalPositive,
        totalNegative,
        totalReviews,
        positiveRate,
        reviewScore: score,
        reviewScoreDesc: desc,
        reviewScoreDescCn: descMap[desc] || scoreMap[score] || '未知',
        fetchedAt: Date.now(),
      };
    }
    return this.internalClient!.getAppReviewSummary(appId);
  }

  /**
   * 获取应用 DLC 列表
   */
  async getDLCs(appId: number): Promise<number[]> {
    if (this.transport) {
      const params = new URLSearchParams({ appid: String(appId) });
      const data = await this.transport.internalGet<{ status: number; dlcids?: number[] }>(
        '/api/dlcforapp',
        params,
      );
      return data.dlcids || [];
    }
    return this.internalClient!.getDLCs(appId);
  }

  /**
   * 获取 Steam 用户公开愿望单数据
   *
   * 注意：该端点返回的是公开摘要，可能不完整。失败时降级为空数组。
   */
  async getWishlistData(steamId?: string): Promise<SteamStoreWishlistItem[]> {
    const targetSteamId = steamId || this.steamId;
    if (this.transport) {
      const data = await this.transport.internalGet<{ response?: { items?: SteamStoreWishlistItem[] } }>(
        `/wishlist/profiles/${targetSteamId}/wishlistdata`,
      );
      return data?.response?.items || [];
    }
    return this.internalClient!.getWishlistData(targetSteamId);
  }

  // ============================================================
  // IFamilyGroupsService 方法（access_token 鉴权，直接 fetch）
  // ============================================================

  /**
   * 获取用户所属的家庭组信息
   *
   * 通过 IFamilyGroupsService/GetFamilyGroupForUser/v1 获取家庭组 ID。
   * 使用 access_token 鉴权（非 API Key），无法通过标准 WebAPIClient，
   * 两种形态均使用直接 fetch（通过 Vite 代理 /api/steamweb/）。
   *
   * @param accessToken Steam access_token
   * @returns 家庭组 ID（如不存在则返回 null）
   */
  async getFamilyGroupForUser(accessToken: string): Promise<string | null> {
    const url = `/api/steamweb/IFamilyGroupsService/GetFamilyGroupForUser/v1/?access_token=${encodeURIComponent(accessToken)}&include_family_group_response=true`;

    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        console.warn('[SteamClient] 获取家庭组信息失败: HTTP', resp.status);
        return null;
      }

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        console.warn('[SteamClient] 获取家庭组信息返回非 JSON 响应');
        return null;
      }

      const data = (await resp.json()) as FamilyGroupForUserResponse;
      return data.response?.family_groupid || data.response?.family_group?.groupid || null;
    } catch (err) {
      console.warn('[SteamClient] 获取家庭组信息异常:', err);
      return null;
    }
  }

  /**
   * 获取家庭共享库游戏列表
   *
   * 通过 IFamilyGroupsService/GetSharedLibraryApps/v1 获取共享游戏列表。
   * 使用 access_token 鉴权，直接 fetch。
   *
   * @param accessToken Steam access_token
   * @param familyGroupId 家庭组 ID
   * @returns 共享库游戏列表（已过滤 exclude_reason != 0 的条目）
   */
  async getSharedLibraryApps(accessToken: string, familyGroupId: string): Promise<SharedLibraryApp[]> {
    const url = `/api/steamweb/IFamilyGroupsService/GetSharedLibraryApps/v1/?access_token=${encodeURIComponent(accessToken)}&family_groupid=${encodeURIComponent(familyGroupId)}&include_own=true&include_excluded=false&include_non_games=false`;

    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        console.warn('[SteamClient] 获取共享游戏库失败: HTTP', resp.status);
        return [];
      }

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        console.warn('[SteamClient] 获取共享游戏库返回非 JSON 响应');
        return [];
      }

      const data = (await resp.json()) as { response?: { apps?: SharedLibraryApp[] } };
      return data.response?.apps || [];
    } catch (err) {
      console.warn('[SteamClient] 获取共享游戏库异常:', err);
      return [];
    }
  }
}

