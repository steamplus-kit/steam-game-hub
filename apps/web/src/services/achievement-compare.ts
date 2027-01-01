/**
 * 成就对比服务
 *
 * 提供两个用户之间的成就数据对比分析功能：
 * - 成就对比（并排比较两个用户的解锁状态）
 * - 独有成就检测（各自拥有但对方没有的成就）
 * - 共同成就检测（双方都拥有的成就）
 * - 对比统计（谁完成率更高、谁有更多稀有成就等）
 *
 * 所有函数均为纯函数，不依赖任何外部状态或副作用。
 */

import type { AchievementRecord, AchievementEntry } from '../db/types';

// ═══ 类型定义 ═══

/** 单个成就的对比结果 */
export interface AchievementComparison {
  /** 成就内部标识符 */
  apiname: string;
  /** 显示名称 */
  displayName: string;
  /** 描述文本 */
  description: string;
  /** 是否隐藏成就 */
  hidden: boolean;
  /** 成就图标 */
  icon: string;
  /** 全球完成百分比 */
  globalPercent?: number;
  /** 游戏 AppId */
  appId: number;
  /** 游戏名称 */
  gameName: string;
  /** 用户 A 是否已解锁 */
  userAUnlocked: boolean;
  /** 用户 A 的解锁时间 */
  userAUnlockTime: number;
  /** 用户 B 是否已解锁 */
  userBUnlocked: boolean;
  /** 用户 B 的解锁时间 */
  userBUnlockTime: number;
}

/** 单个用户的对比摘要 */
export interface UserCompareSummary {
  /** 总成就数 */
  totalAchievements: number;
  /** 已解锁数 */
  totalUnlocked: number;
  /** 完成率（0-100） */
  completionRate: number;
  /** 完美游戏数 */
  perfectGames: number;
  /** 稀有成就数（全球完成率 < 5%） */
  rareCount: number;
}

/** 对比统计结果 */
export interface ComparisonStats {
  /** 用户 A 的摘要 */
  userA: UserCompareSummary;
  /** 用户 B 的摘要 */
  userB: UserCompareSummary;
  /** 共同游戏数 */
  sharedGamesCount: number;
  /** 用户 A 独有游戏数 */
  userAOnlyGamesCount: number;
  /** 用户 B 独有游戏数 */
  userBOnlyGamesCount: number;
  /** 共同解锁的成就数 */
  bothUnlockedCount: number;
  /** 仅用户 A 解锁的成就数 */
  onlyUserAUnlockedCount: number;
  /** 仅用户 B 解锁的成就数 */
  onlyUserBUnlockedCount: number;
  /** 双方都未解锁的成就数 */
  neitherUnlockedCount: number;
  /** 谁的完成率更高: 'A' | 'B' | 'tie' */
  higherCompletion: 'A' | 'B' | 'tie';
  /** 谁有更多稀有成就: 'A' | 'B' | 'tie' */
  moreRareAchievements: 'A' | 'B' | 'tie';
  /** 谁有更多完美游戏: 'A' | 'B' | 'tie' */
  morePerfectGames: 'A' | 'B' | 'tie';
  /** 成就重叠率（双方都解锁的 / 双方至少一人解锁的） */
  overlapRate: number;
}

/** 完整的对比结果 */
export interface CompareResult {
  /** 共同游戏的成就对比列表 */
  comparisons: AchievementComparison[];
  /** 仅用户 A 拥有的成就 */
  userAOnly: AchievementComparison[];
  /** 仅用户 B 拥有的成就 */
  userBOnly: AchievementComparison[];
  /** 对比统计 */
  stats: ComparisonStats;
}

// ═══ 对比分析函数 ═══

/**
 * 对比两个用户的成就数据
 *
 * 对两个用户共同拥有游戏的成就进行逐条对比，
 * 分类为：双方都解锁、仅 A 解锁、仅 B 解锁、双方都未解锁。
 *
 * @param userA 用户 A 的成就记录列表
 * @param userB 用户 B 的成就记录列表
 * @returns 完整的对比结果
 */
export function compareAchievements(
  userA: AchievementRecord[],
  userB: AchievementRecord[],
): CompareResult {
  // 构建双方的游戏 Map（appId -> record）
  const mapA = new Map<number, AchievementRecord>();
  const mapB = new Map<number, AchievementRecord>();
  for (const r of userA) mapA.set(r.appId, r);
  for (const r of userB) mapB.set(r.appId, r);

  // 找出共同拥有的游戏
  const sharedAppIds = new Set<number>();
  for (const appId of mapA.keys()) {
    if (mapB.has(appId)) sharedAppIds.add(appId);
  }

  // 对比共同游戏的成就
  const allComparisons: AchievementComparison[] = [];
  const userAOnly: AchievementComparison[] = [];
  const userBOnly: AchievementComparison[] = [];

  for (const appId of sharedAppIds) {
    const recordA = mapA.get(appId)!;
    const recordB = mapB.get(appId)!;

    // 构建双方的成就 Map
    const achMapA = new Map<string, AchievementEntry>();
    const achMapB = new Map<string, AchievementEntry>();
    for (const a of recordA.achievements) achMapA.set(a.apiname, a);
    for (const a of recordB.achievements) achMapB.set(a.apiname, a);

    // 收集所有成就 ID
    const allApinames = new Set<string>([...achMapA.keys(), ...achMapB.keys()]);

    for (const apiname of allApinames) {
      const achA = achMapA.get(apiname);
      const achB = achMapB.get(apiname);

      const comparison: AchievementComparison = {
        apiname,
        displayName: achA?.displayName ?? achB?.displayName ?? apiname,
        description: achA?.description ?? achB?.description ?? '',
        hidden: achA?.hidden ?? achB?.hidden ?? false,
        icon: achA?.icon ?? achB?.icon ?? '',
        globalPercent: achA?.globalPercent ?? achB?.globalPercent,
        appId,
        gameName: recordA.gameName,
        userAUnlocked: achA?.achieved ?? false,
        userAUnlockTime: achA?.unlocktime ?? 0,
        userBUnlocked: achB?.achieved ?? false,
        userBUnlockTime: achB?.unlocktime ?? 0,
      };

      // 分类：如果一方没有此成就，则属于该方独有的成就
      if (!achA && achB) {
        userAOnly.push(comparison);
      } else if (achA && !achB) {
        userBOnly.push(comparison);
      } else {
        allComparisons.push(comparison);
      }
    }
  }

  // 统计计算
  const stats = calculateComparisonStatsInternal(
    userA, userB, allComparisons, userAOnly, userBOnly, sharedAppIds.size,
    mapA.size - sharedAppIds.size,
    mapB.size - sharedAppIds.size,
  );

  return {
    comparisons: allComparisons,
    userAOnly,
    userBOnly,
    stats,
  };
}

/**
 * 找出用户各自的独有成就
 *
 * 「独有成就」定义为：该用户已解锁，但对方在同一个游戏中没有解锁的成就。
 * 要求双方都有该游戏的成就数据。
 *
 * @param userA 用户 A 的成就记录列表
 * @param userB 用户 B 的成就记录列表
 * @returns 包含双方独有成就的对象
 */
export function findUniqueAchievements(
  userA: AchievementRecord[],
  userB: AchievementRecord[],
): {
  userAUnique: AchievementComparison[];
  userBUnique: AchievementComparison[];
} {
  // 构建双方的游戏 Map
  const mapA = new Map<number, AchievementRecord>();
  const mapB = new Map<number, AchievementRecord>();
  for (const r of userA) mapA.set(r.appId, r);
  for (const r of userB) mapB.set(r.appId, r);

  const userAUnique: AchievementComparison[] = [];
  const userBUnique: AchievementComparison[] = [];

  // 只对比共同游戏
  for (const [appId, recordA] of mapA) {
    const recordB = mapB.get(appId);
    if (!recordB) continue;

    const achMapB = new Map<string, AchievementEntry>();
    for (const a of recordB.achievements) achMapB.set(a.apiname, a);

    for (const achA of recordA.achievements) {
      if (!achA.achieved) continue; // 只关心已解锁的
      const achB = achMapB.get(achA.apiname);

      // A 已解锁但 B 未解锁（或 B 没有此成就）
      if (!achB?.achieved) {
        userAUnique.push({
          apiname: achA.apiname,
          displayName: achA.displayName,
          description: achA.description,
          hidden: achA.hidden,
          icon: achA.icon,
          globalPercent: achA.globalPercent,
          appId,
          gameName: recordA.gameName,
          userAUnlocked: true,
          userAUnlockTime: achA.unlocktime,
          userBUnlocked: achB?.achieved ?? false,
          userBUnlockTime: achB?.unlocktime ?? 0,
        });
      }
    }

    // 反向检查 B 独有的
    const achMapA = new Map<string, AchievementEntry>();
    for (const a of recordA.achievements) achMapA.set(a.apiname, a);

    for (const achB of recordB.achievements) {
      if (!achB.achieved) continue;
      const achA = achMapA.get(achB.apiname);

      if (!achA?.achieved) {
        userBUnique.push({
          apiname: achB.apiname,
          displayName: achB.displayName,
          description: achB.description,
          hidden: achB.hidden,
          icon: achB.icon,
          globalPercent: achB.globalPercent,
          appId,
          gameName: recordA.gameName,
          userAUnlocked: achA?.achieved ?? false,
          userAUnlockTime: achA?.unlocktime ?? 0,
          userBUnlocked: true,
          userBUnlockTime: achB.unlocktime,
        });
      }
    }
  }

  // 按全球完成率升序排列（稀有成就排前面）
  const sortFn = (a: AchievementComparison, b: AchievementComparison) =>
    (a.globalPercent ?? 100) - (b.globalPercent ?? 100);

  userAUnique.sort(sortFn);
  userBUnique.sort(sortFn);

  return { userAUnique, userBUnique };
}

/**
 * 找出共同拥有的成就
 *
 * 「共同成就」定义为：双方在同一个游戏中都已解锁的成就。
 *
 * @param userA 用户 A 的成就记录列表
 * @param userB 用户 B 的成就记录列表
 * @returns 双方都已解锁的成就列表
 */
export function findCommonAchievements(
  userA: AchievementRecord[],
  userB: AchievementRecord[],
): AchievementComparison[] {
  // 构建双方的游戏 Map
  const mapA = new Map<number, AchievementRecord>();
  const mapB = new Map<number, AchievementRecord>();
  for (const r of userA) mapA.set(r.appId, r);
  for (const r of userB) mapB.set(r.appId, r);

  const common: AchievementComparison[] = [];

  // 只对比共同游戏
  for (const [appId, recordA] of mapA) {
    const recordB = mapB.get(appId);
    if (!recordB) continue;

    const achMapB = new Map<string, AchievementEntry>();
    for (const a of recordB.achievements) achMapB.set(a.apiname, a);

    for (const achA of recordA.achievements) {
      if (!achA.achieved) continue;
      const achB = achMapB.get(achA.apiname);
      if (!achB?.achieved) continue;

      // 双方都已解锁
      common.push({
        apiname: achA.apiname,
        displayName: achA.displayName,
        description: achA.description,
        hidden: achA.hidden,
        icon: achA.icon,
        globalPercent: achA.globalPercent,
        appId,
        gameName: recordA.gameName,
        userAUnlocked: true,
        userAUnlockTime: achA.unlocktime,
        userBUnlocked: true,
        userBUnlockTime: achB.unlocktime,
      });
    }
  }

  // 按解锁时间之和降序排列
  common.sort(
    (a, b) => (b.userAUnlockTime + b.userBUnlockTime) - (a.userAUnlockTime + a.userBUnlockTime),
  );

  return common;
}

/**
 * 计算两个用户的对比统计
 *
 * 综合比较双方的成就完成率、稀有成就数、完美游戏数等指标。
 *
 * @param userA 用户 A 的成就记录列表
 * @param userB 用户 B 的成就记录列表
 * @returns 对比统计数据
 */
export function calculateComparisonStats(
  userA: AchievementRecord[],
  userB: AchievementRecord[],
): ComparisonStats {
  const result = compareAchievements(userA, userB);
  return result.stats;
}

// ═══ 内部工具函数 ═══

/**
 * 计算对比统计（内部实现）
 */
function calculateComparisonStatsInternal(
  userA: AchievementRecord[],
  userB: AchievementRecord[],
  allComparisons: AchievementComparison[],
  _userAOnly: AchievementComparison[],
  _userBOnly: AchievementComparison[],
  sharedGamesCount: number,
  userAOnlyGamesCount: number,
  userBOnlyGamesCount: number,
): ComparisonStats {
  // 用户 A 统计
  const summaryA = computeUserSummary(userA);
  const summaryB = computeUserSummary(userB);

  // 共同游戏的成就对比统计
  let bothUnlockedCount = 0;
  let onlyUserAUnlockedCount = 0;
  let onlyUserBUnlockedCount = 0;
  let neitherUnlockedCount = 0;

  for (const c of allComparisons) {
    if (c.userAUnlocked && c.userBUnlocked) {
      bothUnlockedCount++;
    } else if (c.userAUnlocked && !c.userBUnlocked) {
      onlyUserAUnlockedCount++;
    } else if (!c.userAUnlocked && c.userBUnlocked) {
      onlyUserBUnlockedCount++;
    } else {
      neitherUnlockedCount++;
    }
  }

  // 重叠率：双方都解锁的 / 双方至少一人解锁的
  const atLeastOneUnlocked = bothUnlockedCount + onlyUserAUnlockedCount + onlyUserBUnlockedCount;
  const overlapRate = atLeastOneUnlocked > 0 ? bothUnlockedCount / atLeastOneUnlocked : 0;

  // 比较判定
  const higherCompletion: 'A' | 'B' | 'tie' =
    Math.abs(summaryA.completionRate - summaryB.completionRate) < 0.01
      ? 'tie'
      : summaryA.completionRate > summaryB.completionRate
        ? 'A'
        : 'B';

  const moreRareAchievements: 'A' | 'B' | 'tie' =
    summaryA.rareCount === summaryB.rareCount
      ? 'tie'
      : summaryA.rareCount > summaryB.rareCount
        ? 'A'
        : 'B';

  const morePerfectGames: 'A' | 'B' | 'tie' =
    summaryA.perfectGames === summaryB.perfectGames
      ? 'tie'
      : summaryA.perfectGames > summaryB.perfectGames
        ? 'A'
        : 'B';

  return {
    userA: summaryA,
    userB: summaryB,
    sharedGamesCount,
    userAOnlyGamesCount,
    userBOnlyGamesCount,
    bothUnlockedCount,
    onlyUserAUnlockedCount,
    onlyUserBUnlockedCount,
    neitherUnlockedCount,
    higherCompletion,
    moreRareAchievements,
    morePerfectGames,
    overlapRate,
  };
}

/**
 * 计算单个用户的成就摘要
 */
function computeUserSummary(records: AchievementRecord[]): UserCompareSummary {
  const withAchievements = records.filter((r) => r.total > 0);
  const totalAchievements = withAchievements.reduce((s, r) => s + r.total, 0);
  const totalUnlocked = withAchievements.reduce((s, r) => s + r.unlocked, 0);
  const completionRate = totalAchievements > 0 ? (totalUnlocked / totalAchievements) * 100 : 0;
  const perfectGames = withAchievements.filter((r) => r.percentage >= 100).length;

  // 稀有成就数（全球完成率 < 5%）
  let rareCount = 0;
  for (const record of withAchievements) {
    for (const ach of record.achievements) {
      if (
        ach.achieved &&
        ach.globalPercent !== undefined &&
        ach.globalPercent > 0 &&
        ach.globalPercent < 5
      ) {
        rareCount++;
      }
    }
  }

  return {
    totalAchievements,
    totalUnlocked,
    completionRate,
    perfectGames,
    rareCount,
  };
}
