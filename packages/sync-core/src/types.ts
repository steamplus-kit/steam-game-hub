/**
 * 同步核心类型定义
 *
 * 从 SyncEngine.ts 提取的纯类型，不引入 store/db/shared 依赖。
 */

// ═══ 同步模式与策略 ═══

/** 同步模式 */
export type SyncMode = 'quick' | 'full' | 'incremental';

/** 同步来源 */
export type SyncSource = 'steam-api' | 'json' | 'csv' | 'tampermonkey' | 'steam-price-helper';

/** 合并策略 */
export type MergeStrategy = 'max' | 'sum' | 'replace' | 'keep-old';

// ═══ 同步配置 ═══

/** 同步配置 */
export interface SyncConfig {
  steamId: string;
  apiKey: string;
  mode: SyncMode;
  source: SyncSource;
  mergeStrategy: MergeStrategy;
  /** 上次同步时间戳 */
  lastSyncTime?: number;
  /** 最大重试次数 */
  maxRetries: number;
  /** 请求超时（毫秒） */
  timeout: number;
}

// ═══ 同步进度与统计 ═══

/** 同步进度回调 */
export interface SyncProgress {
  stage: string;
  message: string;
  percent: number;
  current: number;
  total: number;
}

/** 同步统计 */
export interface SyncStats {
  totalGames: number;
  newGames: number;
  updatedGames: number;
  unchangedGames: number;
  totalPlaytime: number;
  duration: number;
}

/** 同步结果 */
export interface SyncResult {
  success: boolean;
  stats: SyncStats;
  errors: SyncError[];
  completedAt: number;
  priceSynced?: number;
  reviewSynced?: number;
}

/** 同步错误 */
export interface SyncError {
  stage: string;
  message: string;
  code?: string;
  retriable: boolean;
}

/** 同步日志条目 */
export interface SyncLogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  message: string;
}

/** 同步状态 */
export interface SyncStatus {
  isSyncing: boolean;
  currentMode: SyncMode | null;
  lastSyncTime: number;
  lastSyncSuccess: boolean;
  consecutiveFailures: number;
}

// ═══ 外部数据类型 ═══

/** 油猴脚本数据 */
export interface TampermonkeyData {
  account?: {
    nickname?: string;
    steamid?: string;
    [key: string]: unknown;
  };
  history?: Array<{
    date?: string;
    item?: string;
    [key: string]: unknown;
  }>;
  licenses?: Array<{
    date?: string;
    name?: string;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

/** 进度回调类型 */
export type ProgressCallback = (progress: SyncProgress) => void;

// ═══ 内部类型 ═══

/** Steam API 返回的游戏数据结构 */
export interface SteamApiGame {
  appid: number;
  name: string;
  playtime_forever: number;
  playtime_2weeks?: number;
  rtime_last_played: number;
  img_icon_url?: string;
}
