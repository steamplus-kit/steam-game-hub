/**
 * Dexie 持久化记录类型
 *
 * 与 data-core 的 Unified* 类型对应，但增加持久化所需的字段：
 * - 主键（id / appId / date 等）
 * - 更新时间戳（updatedAt）
 * - 数据来源标记（source）
 */

import type {
  UnifiedGame,
  UnifiedTransaction,
  UnifiedPlaytime,
  UnifiedWishlist,
  UnifiedLocalGame,
  UnifiedPlaytimeSession,
  DelistedGameData,
  DelistType,
} from '@steam/data-core';

// ========== 平台类型 ==========

/** 支持的平台类型 */
export type PlatformType = 'steam' | 'playstation' | 'nintendo';

/** 用户状态 */
export type UserStatus = 'active' | 'inactive' | 'pending_auth';

/** 认证方式 */
export type AuthMethod = 'api-key' | 'npsso' | 'oauth' | 'cookie' | 'nso';

// ========== platform_users 表 ==========

/** 平台用户持久化记录 */
export interface PlatformUserRecord {
  /** 主键 = `${platform}:${platformUserId}` */
  id: string;
  /** 平台类型 */
  platform: PlatformType;
  /** 平台原始用户 ID（Steam: steamId64, PSN: accountId） */
  platformUserId: string;
  /** 用户显示名 */
  displayName: string;
  /** 头像 URL */
  avatarUrl: string | null;
  /** 全尺寸头像 */
  avatarFullUrl: string | null;
  /** 个人资料 URL */
  profileUrl: string | null;
  /** 用户状态 */
  status: UserStatus;

  // ─── 平台特定元数据 ───

  /** Steam 等级 */
  steamLevel?: number;
  /** Steam 个人资料可见性 (1=私密, 3=公开) */
  steamCommunityVisibility?: number;
  /** PSN 在线 ID */
  psnOnlineId?: string;
  /** PSN PS Plus 状态 */
  psnIsPlus?: boolean;
  /** PSN 奖杯等级 */
  psnTrophyLevel?: number;

  // ─── 元数据 ───

  /** 首次添加时间 */
  createdAt: number;
  /** 最后更新时间 */
  updatedAt: number;
  /** 最后活跃时间 */
  lastActiveAt: number;
  /** 数据来源 */
  source: 'steam-api' | 'psn-api' | 'import' | 'manual';
}

// ========== platform_accounts 表 ==========

/** 平台凭证持久化记录 */
export interface PlatformAccountRecord {
  /** 主键 = `${platform}:${platformUserId}` */
  id: string;
  /** 平台类型 */
  platform: PlatformType;
  /** 平台原始用户 ID */
  platformUserId: string;
  /** 关联的 platform_users ID */
  userId: string;

  // ─── 凭证字段 ───

  /** 认证方式 */
  authMethod: AuthMethod;
  /** API Key（加密存储） */
  apiKey?: string;
  /** NPSSO Token（PSN 专用） */
  npssoToken?: string;
  /** OAuth Refresh Token */
  refreshToken?: string;
  /** Token 过期时间 (ms) */
  tokenExpiresAt?: number;
  /** Access Token */
  accessToken?: string;

  // ─── 平台配置 ───

  /** 默认同步区域 */
  defaultRegion?: string;
  /** 自定义 API 代理 URL */
  proxyUrl?: string;

  // ─── 元数据 ───

  /** 是否为默认账户（同平台可有多账户，但只有一个默认） */
  isDefault: boolean;
  /** 首次添加时间 */
  createdAt: number;
  /** 最后更新时间 */
  updatedAt: number;
  /** 最后同步时间 */
  lastSyncedAt: number;
}

// ========== 平台感知接口 ==========

/** 平台标识字段（混入到所有数据记录类型中） */
export interface PlatformAware {
  /** 平台类型 */
  platform: PlatformType;
  /** 关联用户 ID = platform_users.id */
  userId: string;
}

// ═══ games 表 ═══

/** 游戏库持久化记录 */
export interface GameRecord extends UnifiedGame {
  /** 主键 = appId */
  appId: number;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'steam-api' | 'migration' | 'manual';
  /** 是否收藏 */
  isFavorite?: boolean;
  /** 自定义分组 */
  collectionIds?: string[];

  // ═══ 便捷扁平化字段（从 metadata / extensions 提取，供 UI 直接访问） ═══
  /** 游戏时长（分钟），从 extensions.playtime.foreverMinutes 提取 */
  playtime?: number;
  /** 评分（0-100），从 metadata.rating 提取 */
  rating?: number;
  /** 游戏类型，从 metadata.type 提取 */
  type?: string;
  /** 游戏类型标签，从 metadata.genres 提取 */
  genres?: string[];
  /** 发行商，从 metadata.publishers[0] 提取 */
  publisher?: string;
  /** 最后游玩时间（ISO 日期），从 extensions.playtime.lastPlayedTimestamp 提取 */
  lastPlayed?: string;
  /** 成就数据，从 extensions.achievements 提取 */
  achievements?: { total: number; unlocked: number; percentage: number };
  /** 是否在愿望单中 */
  isWishlist?: boolean;
  /** 愿望单优先级（1-5） */
  wishlistPriority?: number;
  /** 是否为家庭组共享游戏 */
  isFamilyShared?: boolean;

  // ═══ 硬件配置需求字段 ═══
  /** PC 配置需求（从 Steam appdetails pc_requirements 解析并持久化） */
  pcRequirements?: import('../types/hardware').ParsedRequirements;
  /** 配置需求最后同步时间戳（ms） */
  pcRequirementsUpdatedAt?: number;

  // ═══ 绝版游戏字段 ═══
  /** 是否为绝版游戏 */
  isDelisted?: boolean;
  /** 下架类型 */
  delistType?: DelistType;
  /** 下架时间 (YYYY-MM 格式) */
  delistedAt?: string;
  /** 拥有者占比 (%) */
  delistedOwnerPercentage?: number;
  /** 绝版游戏完整数据 */
  delistedData?: DelistedGameData;
}

// ═══ transactions 表 ═══

/** 消费记录持久化记录 */
export interface TransactionRecord extends UnifiedTransaction {
  /** 自增主键 */
  id?: number;
  /** 唯一标识（date + item + total 的 hash） */
  uid: string;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'steam-report' | 'migration' | 'manual' | 'history';
}

// ═══ playtime 表 ═══

/** 游玩时长持久化记录 */
export interface PlaytimeRecord extends UnifiedPlaytime {
  /** 主键 = appId */
  appId: number;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'steam-api' | 'migration';
}

// ═══ wishlist 表 ═══

/** 愿望单持久化记录 */
export interface WishlistRecord extends UnifiedWishlist {
  /** 主键 = appId */
  appId: number;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'steam-api' | 'migration';
}

// ═══ prices 表 ═══

/** 价格追踪持久化记录 */
export interface PriceRecord {
  /** 主键 = appId */
  appId: number;
  /** 当前价格（CNY） */
  currentPrice: number | null;
  /** 史低价（CNY） */
  historicalLow: number | null;
  /** 史低区域 */
  historicalLowRegion: string;
  /** 史低日期 */
  historicalLowDate?: string;
  /** 当前折扣 */
  currentDiscount: number;
  /** 区域价格快照 */
  regionPrices: Record<string, { code: string; price_cny: number | null; original: string }>;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'itad' | 'steam-api' | 'migration' | 'augmented-steam';
}

// ═══ settings 表 ═══

/** 设置项持久化记录（key-value 结构） */
export interface SettingRecord {
  /** 主键 = 设置键名 */
  key: string;
  /** 设置值（JSON 序列化） */
  value: unknown;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
}

// ═══ 许可证表 ═══

/** 许可证持久化记录 */
export interface LicenseRecord {
  /** 自增主键 */
  id?: number;
  /** 唯一标识 */
  uid: string;
  /** 日期 */
  date: string;
  /** 物品名称 */
  name: string;
  /** 分类 */
  category: string;
  /** 分类标签 */
  categoryLabel: string;
  /** 详情 */
  details: string;
  /** 关联 AppID */
  relatedAppId?: number;
  /** 匹配类型 */
  matchType?: 'exact' | 'fuzzy' | 'none';
  /** 最后更新时间戳 */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'steam-report' | 'migration' | 'history';
}

// ═══ 收藏分组表 ═══

/** 收藏分组持久化记录 */
export interface CollectionRecord {
  /** 主键 = 分组 ID */
  id: string;
  /** 分组名称 */
  name: string;
  /** 分组描述 */
  description?: string;
  /** 创建时间 */
  createdAt: number;
  /** 最后更新时间 */
  updatedAt: number;
  /** 包含的游戏 appId 列表 */
  gameIds: number[];
}

// ═══ friends 表 ═══

/** 好友持久化记录 */
export interface FriendRecord {
  /** 主键 = steamid */
  steamid: string;
  /** 好友昵称 */
  name: string;
  /** 头像 URL */
  avatar: string;
  /** 小尺寸头像 URL */
  avatarSmall?: string;
  /** 中等尺寸头像 URL */
  avatarMedium?: string;
  /** 全尺寸头像 URL */
  avatarFull?: string;
  /** 个人资料 URL */
  profileUrl?: string;
  /** 在线状态：0=离线, 1=在线, 2=忙碌, 3=离开, 4=隐身, 5=想交易, 6=想游戏 */
  personaState?: number;
  /** 最后上线时间（Unix 时间戳，秒） */
  lastLogoff?: number;
  /** 好友关系建立时间（Unix 时间戳，秒） */
  friendSince?: number;
  /** 账号创建时间（Unix 时间戳，秒） */
  timeCreated?: number;
  /** 国家/地区代码（如 CN, US, JP） */
  countryCode?: string;
  /** 正在游玩的游戏名称 */
  gameName?: string;
  /** 正在游玩的游戏 AppID */
  gameId?: string;
  /** Steam 等级 */
  level?: number;
  /** VAC 封禁状态 */
  vacBanned?: boolean;
  /** VAC 封禁次数 */
  vacCount?: number;
  /** 游戏封禁次数 */
  gameBanCount?: number;
  /** 账号封禁状态 */
  communityBanned?: boolean;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'steam-api' | 'import';
}

// ═══ 后端缓存类型（与 Rust 模型对应） ═══

/** 后端好友缓存记录 */
export interface FriendCacheRecord {
  id: number;
  steam_id: string;
  owner_steam_id: string;
  name: string;
  avatar_full?: string;
  avatar_medium?: string;
  avatar_small?: string;
  level?: number;
  level_class?: string;
  country?: string;
  persona_state: number;
  last_logoff?: number;
  profile_url?: string;
  time_created?: number;
  is_online: boolean;
  last_updated: number;
  static_updated: number;
}

/** 好友在线状态更新 */
export interface FriendOnlineStatusUpdate {
  steam_id: string;
  persona_state: number;
  last_logoff?: number;
}

// ═══ 好友状态监控 & 游玩动态 ═══

/** 好友游玩动态事件类型 */
export type FriendActivityEventType = 'start_game' | 'end_game' | 'change_game' | 'online' | 'offline';

/** 好友游玩动态记录 */
export interface FriendActivityRecord {
  /** 唯一 ID */
  id: string;
  /** 好友 Steam ID */
  steamId: string;
  /** 好友昵称（快照，防止改名丢失） */
  friendName: string;
  /** 好友头像（快照） */
  friendAvatar: string;
  /** 事件类型 */
  eventType: FriendActivityEventType;
  /** 游戏 AppID（开始/结束/切换游戏时） */
  gameId?: string;
  /** 游戏名称（快照） */
  gameName?: string;
  /** 游玩时长（分钟，仅 end_game 事件） */
  playDuration?: number;
  /** 事件发生时间戳（ms） */
  timestamp: number;
  /** 上一款游戏 AppID（仅 change_game 事件） */
  prevGameId?: string;
  /** 上一款游戏名称 */
  prevGameName?: string;
}

/** 轮询间隔策略 */
export type PollIntervalStrategy = 'conservative' | 'balanced' | 'aggressive';

/** 轮询间隔配置 */
export interface PollIntervalConfig {
  /** 游戏中的轮询间隔（秒） */
  inGameSeconds: number;
  /** 12分钟内在线的轮询间隔（秒） */
  recentOnlineSeconds: number;
  /** 3小时内离线的轮询间隔（秒） */
  recentOfflineSeconds: number;
  /** 3-24小时离线的轮询间隔（秒） */
  mediumOfflineSeconds: number;
  /** 24小时以上离线的轮询间隔（秒） */
  longOfflineSeconds: number;
}

/** 预设轮询间隔 */
export const POLL_INTERVAL_PRESETS: Record<PollIntervalStrategy, PollIntervalConfig> = {
  conservative: { inGameSeconds: 120, recentOnlineSeconds: 300, recentOfflineSeconds: 600, mediumOfflineSeconds: 900, longOfflineSeconds: 1800 },
  balanced: { inGameSeconds: 60, recentOnlineSeconds: 180, recentOfflineSeconds: 300, mediumOfflineSeconds: 600, longOfflineSeconds: 1200 },
  aggressive: { inGameSeconds: 30, recentOnlineSeconds: 120, recentOfflineSeconds: 180, mediumOfflineSeconds: 300, longOfflineSeconds: 600 },
};

/** 好友状态快照（轮询对比用） */
export interface FriendStatusSnapshot {
  steamId: string;
  personaState: number;
  gameId: string | null;
  gameName: string | null;
  lastLogoff: number | null;
  /** 该好友下次应轮询的时间（ms） */
  nextPollTime: number;
}

/** 游玩时段统计 */
export interface PlaySession {
  steamId: string;
  friendName: string;
  gameId: string;
  gameName: string;
  /** 开始时间（ms） */
  startTime: number;
  /** 结束时间（ms），null 表示进行中 */
  endTime: number | null;
  /** 游玩时长（分钟） */
  durationMinutes: number;
}

/** 好友游玩统计数据 */
export interface FriendPlayStats {
  steamId: string;
  friendName: string;
  friendAvatar: string;
  /** 总游玩时长（分钟） */
  totalPlayMinutes: number;
  /** 游戏天数 */
  activeDays: number;
  /** 游玩过的不同游戏数 */
  uniqueGames: number;
  /** 最近游玩时间 */
  lastPlayTime: number | null;
  /** 最常玩的游戏 */
  topGames: Array<{ gameId: string; gameName: string; minutes: number }>;
  /** 每日游玩时段分布（0-23 小时，单位：分钟） */
  hourlyDistribution: number[];
}

/** 好友对比统计数据 */
export interface FriendComparisonStats {
  myStats: FriendPlayStats | null;
  friendStats: FriendPlayStats | null;
  /** 共同游戏列表 */
  commonGames: Array<{ gameId: string; gameName: string; myMinutes: number; friendMinutes: number }>;
}

/** 后端勋章缓存记录 */
export interface BadgeCacheRecord {
  id: number;
  app_id: number;
  badge_id: number;
  owner_steam_id: string;
  level: number;
  progress: number;
  completion_time?: number;
  badge_type?: string;
  is_completed: boolean;
  last_updated: number;
}

/** 后端成就缓存记录 */
export interface AchievementCacheRecord {
  id: number;
  app_id: number;
  owner_steam_id: string;
  name: string;
  description?: string;
  icon?: string;
  icon_gray?: string;
  hidden: boolean;
  achieved: boolean;
  unlock_time?: number;
  progress: number;
  progress_name?: string;
  is_schema_cached: boolean;
  last_updated: number;
}

/** 后端游戏详情缓存记录 */
export interface GameDetailsCacheRecord {
  id: number;
  app_id: number;
  game_type?: string;
  genres?: string;
  developers?: string;
  publishers?: string;
  release_date?: number;
  short_description?: string;
  header_image?: string;
  capsule_image?: string;
  review_score?: number;
  review_count?: number;
  recommendations?: number;
  price_current?: string;
  price_free: boolean;
  platforms?: string;
  metacritic_score?: number;
  last_updated: number;
}

// ═══ player 表（存储在 settings 表中） ═══

/** 玩家资料持久化记录 */
export interface PlayerRecord {
  /** Steam ID */
  steamid: string;
  /** 玩家昵称 */
  name: string;
  /** 头像 URL */
  avatar: string;
  /** 中等尺寸头像 URL */
  avatarMedium?: string;
  /** 全尺寸头像 URL */
  avatarFull?: string;
  /** 个人资料 URL */
  profileUrl?: string;
  /** 在线状态 */
  personaState?: number;
  /** 个人资料是否公开 */
  communityVisibilityState?: number;
  /** 个人状态 */
  commentPermission?: number;
  /** Steam 等级 */
  level?: number;
  /** 最后上线时间（Unix 时间戳，秒） */
  lastLogoff?: number;
  /** 创建时间（Unix 时间戳，秒） */
  timeCreated?: number;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'steam-api' | 'import';
}

// ═══ achievements 表 ═══

/** 单个成就条目（对应 Steam API GetSchemaForGame + GetPlayerAchievements 合并数据） */
export interface AchievementEntry {
  /** 成就内部标识符（如 "ACH_WIN_ONE_GAME"） */
  apiname: string;
  /** 显示名称（已本地化） */
  displayName: string;
  /** 描述文本（已本地化，可能为空） */
  description: string;
  /** 是否隐藏成就（0=可见, 1=隐藏） */
  hidden: boolean;
  /** 已解锁图标 URL */
  icon: string;
  /** 未解锁（灰色）图标 URL */
  icongray: string;
  /** 当前是否已解锁 */
  achieved: boolean;
  /** 解锁时间（Unix 时间戳，秒，0=未解锁） */
  unlocktime: number;
  /** 全球完成百分比（0-100，可选） */
  globalPercent?: number;
}

/** 游戏成就持久化记录（每个游戏一条记录，包含该游戏的所有成就） */
export interface AchievementRecord {
  /** 主键 = appId */
  appId: number;
  /** 游戏名称 */
  gameName: string;
  /** 成就列表 */
  achievements: AchievementEntry[];
  /** 总成就数 */
  total: number;
  /** 已解锁数 */
  unlocked: number;
  /** 完成百分比（0-100） */
  percentage: number;
  /** 最后同步时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'steam-api' | 'import';
  /** 同步时使用的语言代码 */
  language: string;
}

// ═══ badges 表 ═══

/** 徽章持久化记录（对应 steam-badges-data 导入的 Steam 徽章） */
export interface BadgeRecord {
  /** 自增主键 */
  id?: number;
  /** 唯一标识（gameName + badgeName + level） */
  uid: string;
  /** 游戏名称 */
  gameName: string;
  /** 徽章名称 */
  badgeName: string;
  /** 徽章等级 */
  level: number;
  /** 经验值 */
  xp: number;
  /** 收集进度百分比（0-100） */
  progress: number;
  /** 已收集卡牌数 */
  collected: number;
  /** 总卡牌数 */
  total: number;
  /** 剩余掉落数 */
  drops: number;
  /** 游玩时间（原始字符串） */
  playtime: string;
  /** 解锁时间（原始字符串） */
  unlockTime: string;
  /** Steam 徽章页 URL */
  url: string;
  /** 是否已完成（满级） */
  isCompleted: boolean;
  /** 从 URL 提取的 App ID */
  appId: number | null;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'migration';
}

// ═══ local_games 表 ═══

/** 本地游戏持久化记录（ACF 扫描结果） */
export interface LocalGameRecord extends UnifiedLocalGame {
  /** 主键 = appId */
  appId: number;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'local-scan';
}

// ═══ playtime_sessions 表 ═══

/** 游戏会话持久化记录 */
export interface PlaytimeSessionRecord extends UnifiedPlaytimeSession {
  /** 自增主键 */
  id?: number;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
}

// ═══ reviews 表 ═══

/** 游戏评测持久化记录 */
export interface ReviewRecord {
  /** 主键 = appId */
  appId: number;
  /** 好评数 */
  totalPositive: number;
  /** 差评数 */
  totalNegative: number;
  /** 总评测数 */
  totalReviews: number;
  /** 好评率 (0-100) */
  positiveRate: number;
  /** Steam 评分等级 (0-9) */
  reviewScore: number;
  /** 英文评分描述 */
  reviewScoreDesc: string;
  /** 中文评分描述 */
  reviewScoreDescCn: string;
  /** 最后同步时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'internal-api' | 'import';
}

// ═══ dlcs 表 ═══

/** DLC / 音乐库持久化记录 */
export interface DLCRecord {
  /** 主键 = appId */
  appId: number;
  /** 主游戏 App ID */
  baseGameAppId: number;
  /** 名称 */
  name: string;
  /**
   * DLC 语义类型（与 @steam/data-core DLCType 对齐）
   *
   * 由 `detectDLCType(name, type)` 推断：
   * - dlc: 常规 DLC
   * - expansion: 资料片（向后兼容，新数据归入 'dlc'，保留此值供历史数据）
   * - season_pass: 季票
   * - soundtrack: 原声带（含 type=music）
   * - artbook: 艺术设定集
   * - cosmetic: 外观/皮肤
   * - character: 角色/英雄包
   * - map: 地图/关卡
   * - bundle: 捆绑包
   * - demo: 试玩版
   */
  type: DLCRecordType;
  /** 当前价格（CNY） */
  currentPrice: number | null;
  /** 原始价格（CNY） */
  originalPrice: number | null;
  /** 折扣百分比 */
  discountPercent: number;
  /** 货币 */
  currency: string;
  /** 是否已拥有 */
  isOwned: boolean;
  /** 是否已安装 */
  isInstalled: boolean;
  /** 收藏 */
  isFavorite?: boolean;
  /** 发布日期 */
  releaseDate?: string;
  /** 头图 */
  headerImage?: string;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'internal-api' | 'import' | 'local-scan' | 'augmented-steam';

  // ── 商店元数据增强字段（来自 appdetails，由 @steam/data-core 标准化） ──
  /** 年龄限制（0=无限制，18=成人） */
  requiredAge?: number;
  /** 应用原始类型（dlc / music / demo / game 等） */
  appType?: string;
  /** 开发商 */
  developers?: string[];
  /** 发行商 */
  publishers?: string[];
  /** 类型标签（genres） */
  genres?: string[];
  /** 简短描述 */
  shortDescription?: string;
  /** 官方网站 */
  website?: string;
  /** 胶囊图 v5 */
  capsuleImageV5?: string;
  /** 商店页背景图 */
  background?: string;
  /** 内容描述符（暴力、血腥等警示）ids */
  contentDescriptorIds?: number[];
  /** 内容描述符备注 */
  contentDescriptorNotes?: string | null;
  /** 各地区年龄评级（如 ESRB/PEGI/USK） */
  ageRatings?: Array<{ agency: string; rating: string; descriptors?: string }>;
  /** 系统配置要求（PC/Mac/Linux 最低配置 HTML） */
  systemRequirements?: { pc?: string; mac?: string; linux?: string };
  /** 父游戏信息（仅 DLC/music） */
  fullgame?: { appid: number; name: string };
  /** 控制器支持等级 */
  controllerSupport?: 'full' | 'partial' | null;
  /** 支持平台 */
  platforms?: { windows: boolean; mac: boolean; linux: boolean };
}

/** DLCRecord.type 的取值类型 */
export type DLCRecordType =
  | 'dlc'
  | 'expansion'
  | 'season_pass'
  | 'soundtrack'
  | 'artbook'
  | 'cosmetic'
  | 'character'
  | 'map'
  | 'bundle'
  | 'demo';

// ═══ family 表 ═══

/** 家庭组持久化记录 */
export interface FamilyRecord {
  /** 主键 = familyGroupId */
  familyGroupId: string;
  /** 家庭组名称 */
  familyName: string;
  /** 成员列表 */
  members: Array<{
    steamid: string;
    name: string;
    role: 'Owner' | 'Adult' | 'Child';
  }>;
  /** 共享游戏列表 */
  games: Array<{
    appid: number;
    name: string;
    owners: string[];
    acquiredAt: number;
    iconHash: string;
  }>;
  /** 成员资料 */
  memberProfiles: Record<string, { name: string; avatar: string }>;
  /** 最后更新时间戳 (ms) */
  updatedAt: number;
  /** 数据来源 */
  source: 'steam-api' | 'import';
}

// ═══ career_cache 表 ═══

/** 生涯事件记录 */
/** 生涯事件类型 */
export type CareerEventType = 'license' | 'purchase' | 'refund' | 'topup' | 'playtime' | 'friend' | 'local_install';

export interface CareerEvent {
  uid: string;
  eventType: CareerEventType | string;
  eventDate: string;
  eventTimestamp: number;
  yearMonth: string;
  gameName?: string;
  appId?: number;
  source: string;
  payload: string; // JSON string
  computedAt: number;
  lastSeenAt: number;
}

/** 生涯缓存记录 */
export interface CareerCacheRecord extends CareerEvent {
  /** 最后同步时间戳 (ms) */
  lastSyncedAt: number;
}

// NOTE: PlatformType, PlatformUserRecord, PlatformAccountRecord are defined at the top of this file.
// Duplicate definitions removed to avoid type conflicts.

// ═══ game_aliases 表 ═══
/** 游戏中文名/别名/拼音索引 */
export interface GameAliasRecord {
  /** 主键 = appId */
  appId: number;
  /** 中文名（如果有） */
  cnName: string | null;
  /** 全拼（小写，无空格） */
  pinyin: string | null;
  /** 拼音首字母（如 "sgwkd2077"） */
  pinyinInitials: string | null;
  /** 用户自定义别名列表 */
  aliases: string[];
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'import' | 'manual' | 'steam-api';
}

// ═══ review_filters 表 ═══
/** 评论过滤配置 */
export interface ReviewFilterRecord {
  /** 主键 = 自增 id */
  id?: number;
  /** 过滤配置名称 */
  name: string;
  /** 关键词列表 */
  keywords: string[];
  /** 正则表达式列表 */
  regexPatterns: string[];
  /** 最小游戏时长（小时） */
  minPlaytimeHours: number | null;
  /** 最大游戏时长（小时） */
  maxPlaytimeHours: number | null;
  /** 是否隐藏私密资料 */
  hidePrivateProfiles: boolean;
  /** 最小评测数 */
  minReviewCount: number | null;
  /** 最大评测数 */
  maxReviewCount: number | null;
  /** 好评率范围（最低） */
  minPositiveRate: number | null;
  /** 好评率范围（最高） */
  maxPositiveRate: number | null;
  /** 是否启用 */
  enabled: boolean;
  /** 创建时间 */
  createdAt: number;
  /** 最后更新时间 */
  updatedAt: number;
}

// ═══ ai_translation_cache 表 ═══
/** AI 翻译缓存 */
export interface AITranslationCacheRecord {
  /** 主键 = SHA256(sourceText + targetLang) */
  id: string;
  /** 原文 */
  sourceText: string;
  /** 译文 */
  translatedText: string;
  /** 目标语言 */
  targetLang: string;
  /** 模型名称 */
  modelName: string;
  /** 创建时间戳（ms） */
  createdAt: number;
  /** 过期时间戳（ms） */
  expiresAt: number;
}

// ═══ price_alerts 表 ═══
/** 价格提醒 */
export interface PriceAlertRecord {
  /** 主键 = 自增 id */
  id?: number;
  /** 游戏 AppID */
  appId: number;
  /** 目标价格（CNY） */
  targetPrice: number;
  /** 提醒类型 */
  alertType: 'below_target' | 'historical_low' | 'any_discount';
  /** 是否启用 */
  enabled: boolean;
  /** 是否已触发 */
  triggered: boolean;
  /** 触发时间 */
  triggeredAt: number | null;
  /** 创建时间 */
  createdAt: number;
  /** 最后更新时间 */
  updatedAt: number;
}

// ═══ card_prices 表 ═══

/** 单张卡牌市场价格快照（对应卡牌市场中一张卡牌的实时价格） */
export interface CardPriceItem {
  /** 是否闪卡 */
  foil: boolean;
  /** 卡牌显示名称 */
  name: string;
  /** 市场 hash 名称（唯一标识） */
  hashName: string;
  /** 出售挂单数 */
  listings: number;
  /** 出售价（分） */
  sellPrice: number | null;
  /** 出售价文本 */
  sellPriceText: string;
  /** 到手价（分，扣除费用后） */
  netPrice: number | null;
  /** 求购价（分） */
  buyPrice: number | null;
  /** 求购单数 */
  buyOrderCount: number;
  /** 求购价查询是否失败 */
  buyPriceError: boolean;
  /** 市场详情页 URL */
  marketUrl: string;
}

/** 卡牌组价格快照（普通卡或闪卡） */
export interface CardPriceGroup {
  /** 是否已查询 */
  queried: boolean;
  /** 是否已查询求购价 */
  buyQueried: boolean;
  /** 卡牌列表 */
  cards: CardPriceItem[];
}

/** 卡牌市场价格持久化记录（每个游戏一条记录） */
export interface CardPriceRecord {
  /** 主键 = appId */
  appId: number;
  /** 普通卡组 */
  regular: CardPriceGroup;
  /** 闪卡组 */
  foil: CardPriceGroup;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
  /** 数据来源 */
  source: 'steam-market';
}

// ═══ delisted_games 表 ═══

/**
 * 绝版游戏持久化记录
 *
 * 数据来源: steam-tracker.com，由后台异步同步抓取并持久化到 IndexedDB，
 * 避免前端每次从网络获取和 localStorage 配额限制。
 */
export interface DelistedGameRecord {
  /** 主键 = appId */
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 下架类型 */
  delistType: DelistType;
  /** 下架时间（YYYY-MM 格式） */
  delistedAt: string;
  /** 拥有者占比（0-100） */
  ownerPercentage: number;
  /** 成就数量（-1 表示未知） */
  achievementCount: number;
  /** Keyshop 价格（可选，USD） */
  keyshopPrice: number | null;
  /** 数据来源 */
  source: 'steam-tracker' | 'default-bundle';
  /** 数据抓取时间（ISO 字符串） */
  fetchedAt: string;
  /** 最后更新时间戳（ms） */
  updatedAt: number;
}

// ═══ user_settings 表 ═══

import type { EncryptedField } from '../lib/user-settings-crypto';
export type { EncryptedField };

/**
 * 用户配置持久化记录（按 platform+userId 一对一）
 *
 * 与 settingsStore 内存中的 GroupedSettings 等价，但：
 * - 敏感字段（api key、token）单独加密存储
 * - 主键 = `${platform}:${platformUserId}`，与 platform_users.id 对齐
 * - 切换用户时按主键精准加载，避免跨用户数据污染
 */
export interface UserSettingsRecord {
  /** 主键 = `${platform}:${platformUserId}` */
  id: string;
  /** 平台类型 */
  platform: PlatformType;
  /** 关联的 platform_users.id */
  userId: string;

  // ─── 凭证字段（加密） ───

  /** Steam Web API Key */
  steamApiKeyEnc?: EncryptedField;
  /** OpenAI API Key */
  openaiApiKeyEnc?: EncryptedField;
  /** Gemini API Key */
  geminiApiKeyEnc?: EncryptedField;
  /** IsThereAnyDeal API Key */
  itadApiKeyEnc?: EncryptedField;
  /** PSN NPSSO Token */
  psnNpssoTokenEnc?: EncryptedField;
  /** PSN Refresh Token */
  psnRefreshTokenEnc?: EncryptedField;
  /** PSN Access Token */
  psnAccessTokenEnc?: EncryptedField;
  /** PSN Access Token 过期时间（ms） */
  psnTokenExpiresAt?: number;

  // ─── 非敏感配置字段 ───

  /** 主货币代码 (ISO 4217) */
  primaryCurrency: string;
  /** 默认视图模式 */
  defaultViewMode: 'card' | 'list';
  /** 界面语言 */
  language: 'zh-CN' | 'en-US';
  /** 主题 */
  theme: 'dark' | 'light' | 'system';
  /** 低价提醒开关 */
  lowPriceAlert: boolean;
  /** AI 提供商 */
  aiProvider: 'openai' | 'gemini';
  /** AI API 端点 */
  aiEndpoint: string;
  /** AI 模型名称 */
  aiModel: string;
  /** 默认同步区域 */
  defaultRegion: string;
  /** 自定义 API 代理 URL */
  proxyUrl: string;

  // ─── 合并策略 ───

  /** 同步合并策略 */
  mergeStrategy: 'max' | 'sum' | 'replace' | 'keep-old';
  /** 默认同步区域列表（JSON 字符串） */
  defaultSyncRegions: string;
  /** 主货币自动检测策略 */
  currencyStrategy: 'latest_record' | 'most_frequent' | 'highest_amount';
  /** 是否合并家庭组共享游戏 */
  mergeFamilyGames: boolean;
  /** 游戏封面 CDN 来源 */
  imageCdnSource: 'akamai' | 'fastly';

  // ─── 数据库维护 ───

  /** 是否启用自动维护 */
  dbMaintenanceEnabled: boolean;
  /** 维护执行时间（小时，0-23） */
  dbMaintenanceHour: number;
  /** 是否执行 VACUUM（每月） */
  dbMaintenanceVacuum: boolean;
  /** 是否执行 ANALYZE（每周） */
  dbMaintenanceAnalyze: boolean;
  /** 是否执行完整性检查（每周） */
  dbMaintenanceIntegrity: boolean;

  // ─── 缓存版本（用于报表缓存失效） ───

  /** 报表缓存版本号 */
  reportCacheVersion: string;

  // ─── 元数据 ───

  /** 首次创建时间 */
  createdAt: number;
  /** 最后更新时间 */
  updatedAt: number;
  /** 最后加载时间（用户切换时刷新） */
  lastActiveAt: number;
}

