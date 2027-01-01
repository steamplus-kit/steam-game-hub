/**
 * 成就同步服务
 *
 * ⚠️ 此文件现在是从 @steam/achievement-core 的 re-export 层。
 * 所有纯逻辑已迁移到 packages/achievement-core/src/。
 * 此文件保留是为了向后兼容——所有现有的 import 路径无需修改。
 *
 * 新代码应直接从 @steam/achievement-core 导入：
 *   import { syncGameAchievements, buildIncrementalCandidates } from '@steam/achievement-core';
 */

// ── 从 achievement-core re-export 所有公开 API ──

export {
  syncGameAchievements,
  batchSyncAchievements,
  buildIncrementalCandidates,
  buildSyncCandidates,
} from '@steam/achievement-core';

export type {
  AchievementSyncOptions,
  GameAchievementResult,
} from '@steam/achievement-core';

export type {
  SteamClientLike,
  AchievementEntryLike,
  AchievementRecordLike,
  AchievementSyncProgress,
  AchievementSyncCandidate,
} from '@steam/achievement-core';

// ── 本地类型兼容 ──
// SteamClient 满足 achievement-core 的 SteamClientLike 接口，
// AchievementRecord/AchievementEntry 满足 AchievementRecordLike 接口，
// 所以函数签名兼容，无需额外适配代码。
