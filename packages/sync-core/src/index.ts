/**
 * @steam/sync-core — Steam 同步核心逻辑
 *
 * 提供游戏合并策略、数据转换、重试机制等纯函数，
 * 不引入任何 store/db/tauri 依赖。
 */

// 类型
export type {
  SyncMode,
  SyncSource,
  MergeStrategy,
  SyncConfig,
  SyncProgress,
  SyncStats,
  SyncResult,
  SyncError,
  SyncLogEntry,
  SyncStatus,
  TampermonkeyData,
  ProgressCallback,
  SteamApiGame,
} from './types.js';

// 合并与转换
export { steamGameToUnified, mergeFieldStrategy, mergeGames } from './merge.js';
export type { MergeResult } from './merge.js';

// 重试与网络工具
export { withRetry, fetchWithTimeout, safeParseJson } from './retry.js';

// 工具函数
export { getSyncHealthStatus, formatSyncTime, formatSyncDuration } from './utils.js';
