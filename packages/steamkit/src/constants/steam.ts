/**
 * Steam 常量定义
 * 
 * 包括 API 地址、接口名、方法名、枚举值、语言列表等
 */

// ============================================================
// API 基础地址
// ============================================================

/** Steam Web API 地址 */
export const STEAM_WEB_API_BASE = 'https://api.steampowered.com';

/** Steam 商店 API 地址 */
export const STEAM_STORE_API_BASE = 'https://store.steampowered.com';

/** Steam 社区地址 */
export const STEAM_COMMUNITY_BASE = 'https://steamcommunity.com';

/** Steam CDN 地址 */
export const STEAM_CDN_BASE = 'https://cdn.akamai.steamstatic.com';

// ============================================================
// Steam 接口列表
// ============================================================

export const STEAM_INTERFACES = {
  STEAM_USER: 'ISteamUser',
  PLAYER_SERVICE: 'IPlayerService',
  USER_STATS: 'ISteamUserStats',
  STEAM_APPS: 'ISteamApps',
  STEAM_FRIENDS: 'ISteamFriends',
  STEAM_CLOUD: 'ISteamCloud',
  STEAM_WORKSHOP: 'ISteamWorkshop',
  GAME_COORDINATOR: 'ISteamGameCoordinator',
  MATCHMAKING: 'ISteamMatchmaking',
  STEAM_NETWORKING: 'ISteamNetworking',
  UNIFIED_MESSAGES: 'ISteamUnifiedMessages',
  SCREENSHOTS: 'ISteamScreenshots',
  STEAM_CONTENT: 'ISteamContent',
  BROADCAST: 'ISteamBroadcast',
  STREAMING: 'ISteamStreaming',
  REMOTE_STORAGE: 'ISteamRemoteStorage',
  USER_PREFERENCES: 'ISteamUserPreferences',
  GAME_SERVER: 'ISteamGameServer',
  GAME_SERVER_ACCOUNTS: 'ISteamGameServerAccounts',
  MASTER_SERVER: 'ISteamMasterServerUpdater',
  HTTP: 'ISteamHTTP',
  AUTHENTICATION: 'IAuthenticationService',
  SMS: 'ISteamTwoFactorService',
  STORE: 'ISteamStoreService',
  ACCOUNT: 'ISteamAccount',
  MESSAGING: 'ISteamPartners',
  FAMILY_SHARING: 'ISteamFamilySharing',
  PARENTAL: 'ISteamParentalSettings',
  ECONOMY: 'ISteamEconomy',
  AUCTION: 'ISteamAuction',
  COMMUNITY: 'ISteamCommunity',
  VIDEO: 'ISteamVideo',
  ADVERTISING: 'ISteamAdvertising',
  STEAM_NEWS: 'ISteamNews',
  STEAM_CHARTS: 'ISteamChartsService',
} as const;

// ============================================================
// Steam 常用方法
// ============================================================

export const STEAM_METHODS = {
  GET_PLAYER_SUMMARIES: 'GetPlayerSummaries',
  GET_FRIEND_LIST: 'GetFriendList',
  GET_PLAYER_BANS: 'GetPlayerBans',
  GET_OWNED_GAMES: 'GetOwnedGames',
  GET_RECENTLY_PLAYED_GAMES: 'GetRecentlyPlayedGames',
  GET_STEAM_LEVEL: 'GetSteamLevel',
  GET_BADGES: 'GetBadges',
  GET_PLAYER_ACHIEVEMENTS: 'GetPlayerAchievements',
  GET_GLOBAL_ACHIEVEMENT_PERCENTAGES: 'GetGlobalAchievementPercentagesForApp',
  GET_SCHEMA_FOR_GAME: 'GetSchemaForGame',
  GET_USER_STATS_FOR_GAME: 'GetUserStatsForGame',
  GET_APP_DETAILS: 'GetAppDetails',
  GET_NEWS_FOR_APP: 'GetNewsForApp',
  GET_USER_GROUP_LIST: 'GetUserGroupList',
  GET_RECOMMENDED_FRIENDS: 'GetRecommendedFriends',
  RESOLVE_VANITY_URL: 'ResolveVanityURL',
  GET_COMMUNITY_BADGE_PROGRESS: 'GetCommunityBadgeProgress',
  GET_APP_LIST: 'GetAppList',
  GET_NUMBER_OF_CURRENT_PLAYERS: 'GetNumberOfCurrentPlayers',
  GET_MOST_PLAYED_GAMES: 'GetMostPlayedGames',
} as const;

// ============================================================
// 枚举值
// ============================================================

/** Steam 账户在线状态 */
export enum EPersonaState {
  Offline = 0,
  Online = 1,
  Busy = 2,
  Away = 3,
  Snooze = 4,
  LookingToTrade = 5,
  LookingToPlay = 6,
  Invisible = 7,
}

/** 在线状态名称映射 */
export const PERSONA_STATE_NAMES: Record<EPersonaState, string> = {
  [EPersonaState.Offline]: '离线',
  [EPersonaState.Online]: '在线',
  [EPersonaState.Busy]: '忙碌',
  [EPersonaState.Away]: '离开',
  [EPersonaState.Snooze]: '打盹',
  [EPersonaState.LookingToTrade]: '想要交易',
  [EPersonaState.LookingToPlay]: '想要游戏',
  [EPersonaState.Invisible]: '隐身',
};

/** Steam 好友关系 */
export enum EFriendRelationship {
  None = 0,
  Blocked = 1,
  RequestRecipient = 2,
  Friend = 3,
  RequestInitiator = 4,
  Ignored = 5,
  IgnoredFriend = 6,
  SuggestedFriend = 7,
}

/** 好友关系名称映射 */
export const FRIEND_RELATIONSHIP_NAMES: Record<EFriendRelationship, string> = {
  [EFriendRelationship.None]: '无',
  [EFriendRelationship.Blocked]: '已屏蔽',
  [EFriendRelationship.RequestRecipient]: '待接受',
  [EFriendRelationship.Friend]: '好友',
  [EFriendRelationship.RequestInitiator]: '已发送请求',
  [EFriendRelationship.Ignored]: '已忽略',
  [EFriendRelationship.IgnoredFriend]: '已忽略的好友',
  [EFriendRelationship.SuggestedFriend]: '推荐好友',
};

// ============================================================
// 游戏语言列表
// ============================================================

export const GAME_LANGUAGES = [
  { code: 'schinese', name: '简体中文' },
  { code: 'tchinese', name: '繁體中文' },
  { code: 'english', name: 'English' },
  { code: 'japanese', name: '日本語' },
  { code: 'koreana', name: '한국어' },
  { code: 'thai', name: 'ไทย' },
  { code: 'bulgarian', name: 'Български' },
  { code: 'czech', name: 'Čeština' },
  { code: 'danish', name: 'Dansk' },
  { code: 'german', name: 'Deutsch' },
  { code: 'spanish', name: 'Español - España' },
  { code: 'latam', name: 'Español - Latinoamérica' },
  { code: 'greek', name: 'Ελληνικά' },
  { code: 'french', name: 'Français' },
  { code: 'italian', name: 'Italiano' },
  { code: 'hungarian', name: 'Magyar' },
  { code: 'dutch', name: 'Nederlands' },
  { code: 'norwegian', name: 'Norsk' },
  { code: 'polish', name: 'Polski' },
  { code: 'portuguese', name: 'Português' },
  { code: 'brazilian', name: 'Português - Brasil' },
  { code: 'romanian', name: 'Română' },
  { code: 'russian', name: 'Русский' },
  { code: 'finnish', name: 'Suomi' },
  { code: 'swedish', name: 'Svenska' },
  { code: 'turkish', name: 'Türkçe' },
  { code: 'vietnamese', name: 'Tiếng Việt' },
  { code: 'ukrainian', name: 'Українська' },
] as const;

/**
 * 获取语言名称
 */
export function getLanguageName(code: string): string {
  const lang = GAME_LANGUAGES.find(l => l.code === code);
  return lang?.name || code;
}

// ============================================================
// Steam 商店应用分类 (Store App Categories)
// ============================================================
//
// 来源：store.steampowered.com/api/appdetails 返回的 categories[].id
// 通过 filters=categories 可轻量获取，用于判定游戏是否支持
// 创意工坊、集换式卡牌、成就、云、家庭共享等特性。
//
// 关键 ID（已通过 appid=730 实测校验）：
//   29 = Steam 集换式卡牌 (Steam Trading Cards)
//   30 = Steam 创意工坊   (Steam Workshop)  ← 本批需求核心
//
// 注：category 41 实际为 "远程畅玩·手机" (Remote Play on Phone)，
//     并非家庭共享。家庭共享通过 DOM 或 AugmentedSteam family_sharing 字段判定。

/** Steam 商店分类 ID：单人游戏 */
export const APP_CATEGORY_SINGLEPLAYER = 2;

/** Steam 商店分类 ID：多人游戏 */
export const APP_CATEGORY_MULTIPLAYER = 1;

/** Steam 商店分类 ID：合作模式 */
export const APP_CATEGORY_COOP = 9;

/** Steam 商店分类 ID：Steam 成就 */
export const APP_CATEGORY_ACHIEVEMENTS = 22;

/** Steam 商店分类 ID：Steam 云 */
export const APP_CATEGORY_CLOUD = 23;

/** Steam 商店分类 ID：完全支持控制器 */
export const APP_CATEGORY_CONTROLLER = 28;

/** Steam 商店分类 ID：Steam 集换式卡牌（与 card-drop 模块 APP_CATEGORY_CARDS 一致） */
export const APP_CATEGORY_CARDS = 29;

/** Steam 商店分类 ID：Steam 创意工坊 */
export const APP_CATEGORY_WORKSHOP = 30;

/** Steam 商店分类 ID：应用内购买 */
export const APP_CATEGORY_IN_APP_PURCHASE = 35;

/** Steam 商店分类 ID：远程畅玩·手机 */
export const APP_CATEGORY_REMOTE_PLAY_PHONE = 41;

/** Steam 商店分类 ID：远程畅玩·平板 */
export const APP_CATEGORY_REMOTE_PLAY_TABLET = 42;

/** Steam 商店分类 ID：远程畅玩·电视 */
export const APP_CATEGORY_REMOTE_PLAY_TV = 43;

/** Steam 商店分类 ID：远程同乐 */
export const APP_CATEGORY_REMOTE_PLAY_TOGETHER = 44;

/** Steam 商店分类 ID：局域网 */
export const APP_CATEGORY_LAN = 47;

/** Steam 商店分类 ID：玩家对战 (PvP) */
export const APP_CATEGORY_PVP = 48;

/** Steam 商店分类 ID：排行榜 */
export const APP_CATEGORY_LEADERBOARDS = 49;

/**
 * Steam 商店分类 ID → 多语言名称映射
 * cn 为简体中文（l=schinese），en 为英文（l=english）
 *
 * 仅收录常见且稳定的分类，未收录的 ID 请通过 appdetails 实时获取 description。
 */
export const STEAM_STORE_CATEGORIES: Record<number, { cn: string; en: string }> = {
  1: { cn: '多人', en: 'Multi-player' },
  2: { cn: '单人', en: 'Single-player' },
  8: { cn: '已启用 Valve 反作弊保护', en: 'Valve Anti-Cheat enabled' },
  9: { cn: '合作', en: 'Co-op' },
  13: { cn: '跨平台联机', en: 'Cross-Platform Multiplayer' },
  15: { cn: '统计数据', en: 'Stats' },
  17: { cn: '包含关卡编辑器', en: 'Includes level editor' },
  18: { cn: '部分支持控制器', en: 'Partial Controller Support' },
  22: { cn: 'Steam 成就', en: 'Steam Achievements' },
  23: { cn: 'Steam 云', en: 'Steam Cloud' },
  24: { cn: '包含关卡编辑器', en: 'Includes level editor' },
  27: { cn: '跨平台多人', en: 'Cross-Platform Multiplayer' },
  28: { cn: '完全支持控制器', en: 'Full controller support' },
  29: { cn: 'Steam 集换式卡牌', en: 'Steam Trading Cards' },
  30: { cn: 'Steam 创意工坊', en: 'Steam Workshop' },
  35: { cn: '应用内购买', en: 'In-App Purchases' },
  36: { cn: '在线 PvP', en: 'Online PvP' },
  37: { cn: '在线合作', en: 'Online Co-op' },
  38: { cn: '本地合作', en: 'Co-op' },
  39: { cn: '本地合作', en: 'Local Co-op' },
  40: { cn: '共享/分屏', en: 'Shared/Split Screen' },
  41: { cn: '远程畅玩·手机', en: 'Remote Play on Phone' },
  42: { cn: '远程畅玩·平板', en: 'Remote Play on Tablet' },
  43: { cn: '远程畅玩·电视', en: 'Remote Play on TV' },
  44: { cn: '远程同乐', en: 'Remote Play Together' },
  47: { cn: '局域网', en: 'LAN' },
  48: { cn: '玩家对战', en: 'PvP' },
  49: { cn: '排行榜', en: 'Steam Leaderboards' },
  50: { cn: 'Steam 正在了解此游戏', en: 'Steam is learning about this game' },
  62: { cn: 'Steam 创意工坊（付费）', en: 'Steam Workshop (Paid)' },
  63: { cn: 'Steam 时间轴', en: 'Steam Timeline' },
};

/**
 * 获取 Steam 商店分类名称
 * @param id 分类 ID
 * @param lang 'cn' | 'en'，默认 'cn'
 * @returns 多语言名称，未收录时返回 undefined
 */
export function getStoreCategoryName(id: number, lang: 'cn' | 'en' = 'cn'): string | undefined {
  const entry = STEAM_STORE_CATEGORIES[id];
  return entry ? entry[lang] : undefined;
}

// ============================================================
// Steam 创意工坊 URL 工具
// ============================================================

/** Steam 创意工坊浏览基础地址 */
export const STEAM_WORKSHOP_BROWSE_BASE = 'https://steamcommunity.com/workshop/browse';

/**
 * 构造某游戏创意工坊浏览页 URL
 * @param appId Steam App ID
 * @returns 形如 https://steamcommunity.com/workshop/browse/?appid=730
 */
export function getWorkshopBrowseURL(appId: number): string {
  return `${STEAM_WORKSHOP_BROWSE_BASE}/?appid=${appId}`;
}
