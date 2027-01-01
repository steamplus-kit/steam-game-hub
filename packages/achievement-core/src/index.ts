/**
 * @steam/achievement-core
 *
 * Steam 成就同步核心逻辑 — 同步策略、候选列表构建、并发控制。
 * 纯逻辑层，不引入任何 db 或 store 依赖。
 */

// 类型导出
export type {
  SteamClientLike,
  AchievementEntryLike,
  AchievementRecordLike,
  AchievementSyncProgress,
  AchievementSyncCandidate,
  PlayerAchievementItem,
  PlayerAchievementsResponse,
  SchemaAchievementItem,
  GameSchemaResponse,
  GlobalAchievementPercent,
  RecentlyPlayedGamesResponse,
} from './types.js';

// 同步逻辑导出
export {
  syncGameAchievements,
  batchSyncAchievements,
  buildIncrementalCandidates,
  buildSyncCandidates,
} from './sync.js';

export type {
  AchievementSyncOptions,
  GameAchievementResult,
} from './sync.js';
