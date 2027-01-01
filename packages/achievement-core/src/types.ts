/**
 * @steam/achievement-core 类型定义
 *
 * 定义成就同步所需的最小接口，不引入 db 或 store 依赖。
 * 所有接口使用 *Like 后缀，表示"结构兼容即可"。
 */

// ═══ Steam API 响应子类型 ═══

/** Steam 玩家成就 API 响应中的单条成就 */
export interface PlayerAchievementItem {
  apiname: string;
  name?: string;
  achieved: number;
  unlocktime: number;
  description?: string;
}

/** getPlayerAchievements 返回值 */
export interface PlayerAchievementsResponse {
  success: boolean;
  achievements?: PlayerAchievementItem[];
  gameName?: string;
}

/** Schema API 中的成就定义条目 */
export interface SchemaAchievementItem {
  name: string;
  displayName?: string;
  description?: string;
  hidden?: number;
  icon?: string;
  icongray?: string;
}

/** getSchemaForGame 返回值 */
export interface GameSchemaResponse {
  gameName?: string;
  availableGameStats?: {
    achievements?: SchemaAchievementItem[];
  };
}

/** getGlobalAchievementPercentages 返回的单条全球完成率 */
export interface GlobalAchievementPercent {
  name: string;
  percent: number;
}

/** getRecentlyPlayedGames 返回值 */
export interface RecentlyPlayedGamesResponse {
  games?: Array<{ appid: number; name: string; playtime_forever: number }>;
}

// ═══ SteamClient 最小接口 ═══

/**
 * SteamClient 最小接口（*Like）
 *
 * 仅包含成就同步所需的方法签名，不依赖具体的 SteamClient 实现。
 */
export interface SteamClientLike {
  getPlayerAchievements(appId: number, language?: string): Promise<PlayerAchievementsResponse>;
  getGlobalAchievementPercentages(appId: number): Promise<GlobalAchievementPercent[]>;
  getSchemaForGame(appId: number, language?: string): Promise<GameSchemaResponse>;
  getRecentlyPlayedGames(count?: number): Promise<RecentlyPlayedGamesResponse>;
}

// ═══ 成就数据接口 ═══

/** 单个成就条目（结构兼容 AchievementEntry） */
export interface AchievementEntryLike {
  apiname: string;
  displayName: string;
  description: string;
  hidden: boolean;
  icon: string;
  icongray: string;
  achieved: boolean;
  unlocktime: number;
  globalPercent?: number;
}

/** 游戏成就记录（结构兼容 AchievementRecord） */
export interface AchievementRecordLike {
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 已解锁数 */
  unlocked: number;
  /** 最近解锁时间（Unix 秒，0=无解锁） */
  unlocktime: number;
  /** 完成率（0-100） */
  globalPercent: number;
  /** 总成就数 */
  total: number;
  /** 稀有度（保留字段，暂未使用） */
  rarity: number;
  /** Schema 返回的游戏名 */
  schemaName: string;
  /** Schema 是否隐藏 */
  schemaHidden: boolean;
  /** Schema 图标 URL */
  schemaIcon: string;
  /** Schema 灰色图标 URL */
  schemaIconGray: string;
  /** 同步时间戳（ms） */
  syncedAt: number;
  /** 成就条目列表（合并 schema + player 数据） */
  achievements: AchievementEntryLike[];
}

// ═══ 同步进度与候选 ═══

/** 同步进度回调参数 */
export interface AchievementSyncProgress {
  appId: number;
  gameName: string;
  current: number;
  total: number;
  stage: 'schema' | 'achievements' | 'merge' | 'done' | 'error';
  error?: string;
}

/** 同步候选游戏 */
export interface AchievementSyncCandidate {
  appId: number;
  name: string;
  priority: number;
  reason: string;
}
