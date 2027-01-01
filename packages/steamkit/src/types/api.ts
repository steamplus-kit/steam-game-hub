/**
 * Steam Web API 响应类型定义
 * 
 * 覆盖 Steam 官方 Web API 的主要接口响应结构
 * 包括 ISteamUser、IPlayerService、ISteamUserStats、ISteamApps、ISteamNews、ISteamChartsService
 */

// ============================================================
// 通用结构
// ============================================================

/** 通用 API 响应结构 */
export interface SteamAPIResponse<T> {
  response: T;
}

// ============================================================
// ISteamUser - 玩家摘要、好友、封禁
// ============================================================

/** 玩家摘要信息 */
export interface SteamPlayerSummary {
  steamid: string;
  personaname: string;
  profileurl: string;
  avatar: string;
  avatarmedium: string;
  avatarfull: string;
  personastate: number;
  communityvisibilitystate: number;
  profilestate: number;
  lastlogoff?: number;
  commentpermission?: number;
  realname?: string;
  primaryclanid?: string;
  timecreated?: number;
  gameid?: string;
  gameserverip?: string;
  gameextrainfo?: string;
  loccountrycode?: string;
  locstatecode?: string;
  loccityid?: number;
}

/** 好友信息 */
export interface SteamFriend {
  steamid: string;
  relationship: string;
  friend_since: number;
}

/** 好友列表响应 */
export interface SteamFriendsResponse {
  friends: SteamFriend[];
}

/** 玩家封禁信息 */
export interface SteamPlayerBan {
  SteamId: string;
  CommunityBanned: boolean;
  VACBanned: boolean;
  NumberOfVACBans: number;
  DaysSinceLastBan: number;
  NumberOfGameBans: number;
  EconomyBan: string;
}

/** 用户组信息 */
export interface SteamUserGroup {
  gid: number;
}

/** 用户组列表响应 */
export interface SteamUserGroupsResponse {
  success: number;
  groups: SteamUserGroup[];
}

/** 自定义 URL 解析响应 */
export interface SteamVanityURLResponse {
  steamid?: string;
  success: number;
  message?: string;
}

// ============================================================
// IPlayerService - 游戏库、等级、徽章
// ============================================================

/** 拥有的游戏 */
export interface SteamOwnedGame {
  appid: number;
  name: string;
  playtime_forever: number;
  playtime_2weeks?: number;
  img_icon_url: string;
  rtime_last_played: number;
  has_community_visible_stats?: boolean;
}

/** 最近游玩的游戏 */
export interface SteamRecentlyPlayedGame {
  appid: number;
  name: string;
  playtime_2weeks: number;
  playtime_forever: number;
  img_icon_url: string;
  rtime_last_played: number;
}

/** 最近游玩游戏响应 */
export interface SteamRecentlyPlayedGamesResponse {
  total_count: number;
  games: SteamRecentlyPlayedGame[];
}

/** 徽章信息 */
export interface SteamBadge {
  badgeid: number;
  appid?: number;
  level: number;
  completion_time?: number;
  xp: number;
  scarcity: number;
}

/** 徽章列表响应 */
export interface SteamBadgesResponse {
  badges: SteamBadge[];
  player_xp: number;
  player_level: number;
  player_xp_needed_to_level_up: number;
  player_xp_needed_current_level: number;
}

/** 社区徽章进度 */
export interface SteamCommunityBadgeProgress {
  quests?: {
    questid: number;
    completed: boolean;
  }[];
}

/**
 * 徽章卡牌信息
 * 关联徽章与合成所需卡牌数
 */
export interface BadgeCardInfo {
  /** 徽章 ID */
  badgeid: number;
  /** 游戏 App ID */
  appid: number;
  /** 徽章等级 */
  level: number;
  /** 每套卡牌数量 */
  cards_per_set: number;
}

// ============================================================
// ISteamUserStats - 成就、统计、Schema
// ============================================================

/** 成就信息 */
export interface SteamAchievement {
  apiname: string;
  achieved: number;
  unlocktime: number;
  name?: string;
  description?: string;
}

/** 玩家成就响应 */
export interface SteamPlayerAchievementsResponse {
  steamID: string;
  gameName: string;
  achievements: SteamAchievement[];
  success: boolean;
}

/** 全球成就百分比 */
export interface SteamGlobalAchievement {
  name: string;
  percent: number;
}

/** 游戏统计项 */
export interface SteamGameStat {
  name: string;
  value: number;
}

/** 游戏成就项（Schema 用） */
export interface SteamGameAchievement {
  name: string;
  achieved: number;
}

/** 玩家游戏统计响应 */
export interface SteamUserStatsResponse {
  steamID: string;
  gameName: string;
  stats?: SteamGameStat[];
  achievements?: SteamGameAchievement[];
}

/** 游戏 Schema */
export interface SteamGameSchema {
  gameName: string;
  gameVersion: string;
  availableGameStats?: {
    achievements?: {
      name: string;
      defaultvalue: number;
      displayName: string;
      hidden: number;
      description?: string;
      icon: string;
      icongray: string;
    }[];
    stats?: {
      name: string;
      defaultvalue: number;
      displayName: string;
    }[];
  };
}

// ============================================================
// ISteamApps - 应用列表、Beta、Depot
// ============================================================

/** 应用信息 */
export interface SteamApp {
  appid: number;
  name: string;
}

/** 应用列表响应 */
export interface SteamAppListResponse {
  apps: SteamApp[];
}

/** 应用 Beta 版本 */
export interface SteamAppBeta {
  betaname: string;
  betapassword: string;
  description: string;
}

/** 应用 Beta 版本响应 */
export interface SteamAppBetasResponse {
  betas: SteamAppBeta[];
}

/** 应用 Depot 版本 */
export interface SteamAppDepotVersion {
  depot_id: number;
  version: number;
}

/** 应用 Depot 版本响应 */
export interface SteamAppDepotVersionsResponse {
  depot_versions: Record<string, number>;
}

// ============================================================
// ISteamNews - 新闻
// ============================================================

/** 新闻条目 */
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
}

/** 新闻响应 */
export interface SteamNewsResponse {
  appid: number;
  newsitems: SteamNewsItem[];
}

// ============================================================
// ISteamChartsService - 排行榜
// ============================================================

/** 最热门游戏 */
export interface SteamMostPlayedGame {
  appid: number;
  name: string;
  current_players: number;
  peak_today: number;
}

/** 最热门游戏响应 */
export interface SteamMostPlayedGamesResponse {
  ranks: SteamMostPlayedGame[];
}

// ============================================================
// Steam Store API - appdetails
// ============================================================

/** 应用详情价格信息 */
export interface SteamPriceOverview {
  currency: string;
  initial: number;
  final: number;
  discount_percent: number;
  initial_formatted?: string;
  final_formatted?: string;
}

/** 应用详情数据 */
export interface SteamAppDetailsData {
  type: string;
  name: string;
  steam_appid: number;
  required_age?: number | string;
  is_free?: boolean;
  dlc?: number[];
  detailed_description?: string;
  about_the_game?: string;
  short_description?: string;
  supported_languages?: string;
  header_image?: string;
  capsule_image?: string;
  website?: string;
  pc_requirements?: { minimum?: string; recommended?: string };
  developers?: string[];
  publishers?: string[];
  price_overview?: SteamPriceOverview;
  packages?: number[];
  platforms?: { windows: boolean; mac: boolean; linux: boolean };
  categories?: { id: number; description: string }[];
  genres?: { id: string; description: string }[];
  release_date?: { coming_soon: boolean; date: string };
  screenshots?: { id: number; path_thumbnail: string; path_full: string }[];
  movies?: { id: number; name: string; thumbnail: string; webm: { 480: string; max: string }; mp4: { 480: string; max: string } }[];
}

/** 应用详情响应 */
export interface SteamAppDetails {
  success: boolean;
  data?: SteamAppDetailsData;
}

// ============================================================
// 卡牌挂卡 (Card Farming) - 基于 GetBadges 差量推断
// ============================================================

/**
 * 可挂卡游戏
 * 表示一个仍有卡牌掉落 potential 的 Steam 游戏
 */
export interface FarmableGame {
  /** 游戏 App ID */
  appid: number;
  /** 游戏名称 */
  name: string;
  /** 游戏图标 URL（来自 getOwnedGames） */
  img_icon_url: string;
  /** 当前总游玩时长（分钟） */
  playtime_forever: number;
  /** 最近两周游玩时长（分钟，可选） */
  playtime_2weeks?: number;
  /** 预计剩余可掉落卡牌数（估算值） */
  card_drop_remaining: number;
  /** 预计总可掉落卡牌数（估算值） */
  card_drop_total: number;
  /** 预计剩余挂卡时长（分钟，估算值） */
  estimated_time_remaining: number;
  /** 是否仍可挂卡（有剩余卡牌且未满级） */
  is_farmable: boolean;
  /** 当前游戏徽章等级（0 表示未合成过徽章） */
  badge_level: number;
}

/**
 * 卡牌掉落进度
 * 描述单个游戏的卡牌掉落状态，用于挂卡进度监控
 */
export interface CardDropProgress {
  /** 游戏 App ID */
  appid: number;
  /** 当前游戏徽章等级 */
  badge_level: number;
  /** 已掉落卡牌数（估算值） */
  cards_dropped: number;
  /** 剩余卡牌数（估算值） */
  cards_remaining: number;
  /** 总卡牌数（估算值） */
  total_cards: number;
  /** 最近掉卡时间戳（Unix 秒，可选） */
  last_drop_time?: number;
  /** 是否已完成掉落（无剩余卡牌） */
  is_completed: boolean;
  /** 是否停滞（连续轮询无变化） */
  is_stalled: boolean;
  /** 预估剩余时长（分钟，估算值） */
  estimated_time_remaining: number;
}
