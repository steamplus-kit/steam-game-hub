/**
 * 成就统计分析服务
 *
 * 提供成就数据的多维度统计分析功能：
 * - 总览统计（总成就数、已解锁数、完成率、稀有成就数）
 * - 完成度分布（按区间分组）
 * - 稀有成就检测（全球完成率低于阈值）
 * - 成就解锁时间线（按月统计）
 * - 完美游戏列表（100% 完成）
 * - 成就获取速度（日均解锁数）
 *
 * 所有函数均为纯函数，不依赖任何外部状态或副作用。
 */

import type { AchievementRecord, AchievementEntry } from '../db/types';

// ═══ 类型定义 ═══

/** 成就总览统计 */
export interface AchievementStats {
  /** 有成就的游戏数 */
  gamesWithAchievements: number;
  /** 总成就数 */
  totalAchievements: number;
  /** 已解锁总数 */
  totalUnlocked: number;
  /** 总体完成率（0-100） */
  completionRate: number;
  /** 稀有成就数（全球完成率 < threshold） */
  rareCount: number;
  /** 完美游戏数（100% 完成） */
  perfectGames: number;
  /** 进行中的游戏数（部分解锁） */
  inProgressGames: number;
  /** 未开始的游戏数（0 解锁） */
  notStartedGames: number;
  /** 最稀有的成就（全球完成率最低） */
  rarestAchievement: AchievementEntry | null;
  /** 最近解锁的成就列表 */
  recentUnlocks: AchievementEntry[];
}

/** 完成度分布区间 */
export interface CompletionDistribution {
  /** 区间标签 */
  range: string;
  /** 区间最小值（含） */
  min: number;
  /** 区间最大值（含） */
  max: number;
  /** 落在该区间的游戏数 */
  count: number;
  /** 占总游戏数的百分比 */
  percentage: number;
}

/** 时间线数据点 */
export interface TimelinePoint {
  /** 月份标签（如 "2024-01"） */
  month: string;
  /** 该月解锁的成就数 */
  count: number;
}

/** 完美游戏条目 */
export interface PerfectGame {
  /** 游戏 AppId */
  appId: number;
  /** 游戏名称 */
  gameName: string;
  /** 总成就数 */
  total: number;
  /** 完成时间（最后一个成就的解锁时间戳，秒） */
  completedAt: number;
}

/** 成就获取速度 */
export interface AchievementVelocity {
  /** 日均解锁数 */
  perDay: number;
  /** 周均解锁数 */
  perWeek: number;
  /** 月均解锁数 */
  perMonth: number;
  /** 最活跃的日期（星期几，0=周日） */
  mostActiveDay: number;
  /** 最活跃的星期名称 */
  mostActiveDayName: string;
  /** 最活跃的小时（0-23） */
  mostActiveHour: number;
  /** 统计的时间跨度（天） */
  spanDays: number;
  /** 总解锁数 */
  totalUnlocked: number;
}

// ═══ 统计分析函数 ═══

/**
 * 计算成就总览统计
 *
 * @param records 所有游戏的成就记录
 * @param rareThreshold 稀有成就阈值（全球完成率，默认 5%）
 * @returns 成就总览统计数据
 */
export function calculateAchievementStats(
  records: AchievementRecord[],
  rareThreshold = 5,
): AchievementStats {
  // 过滤出有成就的游戏
  const withAchievements = records.filter((r) => r.total > 0);

  // 基础统计
  const totalAchievements = withAchievements.reduce((s, r) => s + r.total, 0);
  const totalUnlocked = withAchievements.reduce((s, r) => s + r.unlocked, 0);
  const completionRate = totalAchievements > 0 ? (totalUnlocked / totalAchievements) * 100 : 0;

  // 完美游戏数
  const perfectGames = withAchievements.filter((r) => r.percentage >= 100).length;

  // 进行中和未开始的游戏
  const inProgressGames = withAchievements.filter(
    (r) => r.unlocked > 0 && r.percentage < 100,
  ).length;
  const notStartedGames = withAchievements.filter((r) => r.unlocked === 0).length;

  // 稀有成就统计（全球完成率 < threshold）
  const allAchievements = withAchievements.flatMap((r) => r.achievements);
  const rareAchievements = allAchievements.filter(
    (a) => a.globalPercent !== undefined && a.globalPercent > 0 && a.globalPercent < rareThreshold,
  );
  const rareCount = rareAchievements.length;

  // 最稀有的成就（全球完成率最低）
  let rarestAchievement: AchievementEntry | null = null;
  for (const ach of allAchievements) {
    if (ach.globalPercent !== undefined && ach.globalPercent > 0) {
      if (!rarestAchievement || ach.globalPercent < rarestAchievement.globalPercent!) {
        rarestAchievement = ach;
      }
    }
  }

  // 最近解锁的成就（按 unlocktime 降序，取前 10）
  const allUnlocked = allAchievements
    .filter((a) => a.achieved && a.unlocktime > 0)
    .sort((a, b) => b.unlocktime - a.unlocktime);
  const recentUnlocks = allUnlocked.slice(0, 10);

  return {
    gamesWithAchievements: withAchievements.length,
    totalAchievements,
    totalUnlocked,
    completionRate,
    rareCount,
    perfectGames,
    inProgressGames,
    notStartedGames,
    rarestAchievement,
    recentUnlocks,
  };
}

/**
 * 计算完成度分布
 *
 * 将所有有成就的游戏按完成百分比分成 5 个区间：
 * 0-25%, 25-50%, 50-75%, 75-99%, 100%
 *
 * @param records 所有游戏的成就记录
 * @returns 各区间的游戏数分布
 */
export function calculateCompletionDistribution(
  records: AchievementRecord[],
): CompletionDistribution[] {
  const withAchievements = records.filter((r) => r.total > 0);
  const total = withAchievements.length;

  // 定义分布区间
  const ranges: { label: string; min: number; max: number; count: number }[] = [
    { label: '0-25%', min: 0, max: 25, count: 0 },
    { label: '25-50%', min: 25.01, max: 50, count: 0 },
    { label: '50-75%', min: 50.01, max: 75, count: 0 },
    { label: '75-99%', min: 75.01, max: 99.99, count: 0 },
    { label: '100%', min: 100, max: 100, count: 0 },
  ];

  // 统计各区间的游戏数
  for (const record of withAchievements) {
    for (const range of ranges) {
      if (record.percentage >= range.min && record.percentage <= range.max) {
        range.count++;
        break;
      }
    }
  }

  // 计算百分比
  return ranges.map((range) => ({
    range: range.label,
    min: range.min,
    max: range.max,
    count: range.count,
    percentage: total > 0 ? (range.count / total) * 100 : 0,
  }));
}

/**
 * 找出稀有成就
 *
 * 稀有成就定义为全球完成率低于指定阈值的成就。
 * 结果按全球完成率升序排列（最稀有的在前面）。
 *
 * @param records 所有游戏的成就记录
 * @param threshold 全球完成率阈值（默认 5%）
 * @returns 稀有成就列表（附加游戏信息）
 */
export function findRareAchievements(
  records: AchievementRecord[],
  threshold = 5,
): Array<AchievementEntry & { gameName: string; appId: number }> {
  const result: Array<AchievementEntry & { gameName: string; appId: number }> = [];

  for (const record of records) {
    for (const ach of record.achievements) {
      // 稀有判定：有全球数据且低于阈值
      if (
        ach.globalPercent !== undefined &&
        ach.globalPercent > 0 &&
        ach.globalPercent < threshold
      ) {
        result.push({
          ...ach,
          gameName: record.gameName,
          appId: record.appId,
        });
      }
    }
  }

  // 按全球完成率升序排列（最稀有的在前面）
  result.sort((a, b) => (a.globalPercent ?? 100) - (b.globalPercent ?? 100));

  return result;
}

/**
 * 计算成就解锁时间线
 *
 * 统计每个月解锁的成就数量，按时间升序排列。
 * 用于展示用户的成就获取趋势。
 *
 * @param records 所有游戏的成就记录
 * @returns 按月统计的时间线数据
 */
export function calculateAchievementTimeline(
  records: AchievementRecord[],
): TimelinePoint[] {
  const monthMap = new Map<string, number>();

  for (const record of records) {
    for (const ach of record.achievements) {
      // 只统计已解锁且有解锁时间的成就
      if (!ach.achieved || ach.unlocktime <= 0) continue;

      // unlocktime 是秒级 Unix 时间戳
      const date = new Date(ach.unlocktime * 1000);
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      monthMap.set(month, (monthMap.get(month) ?? 0) + 1);
    }
  }

  // 按月份升序排列
  const timeline: TimelinePoint[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ month, count }));

  return timeline;
}

/**
 * 计算完美游戏列表
 *
 * 找出完成度达到 100% 的游戏，按最后一个成就解锁时间降序排列。
 *
 * @param records 所有游戏的成就记录
 * @returns 完美游戏列表
 */
export function calculatePerfectGames(records: AchievementRecord[]): PerfectGame[] {
  const perfectGames: PerfectGame[] = [];

  for (const record of records) {
    if (record.total <= 0 || record.percentage < 100) continue;

    // 找到最后一个解锁的成就时间作为完成时间
    let completedAt = 0;
    for (const ach of record.achievements) {
      if (ach.achieved && ach.unlocktime > completedAt) {
        completedAt = ach.unlocktime;
      }
    }

    perfectGames.push({
      appId: record.appId,
      gameName: record.gameName,
      total: record.total,
      completedAt,
    });
  }

  // 按完成时间降序排列（最近完成的在前面）
  perfectGames.sort((a, b) => b.completedAt - a.completedAt);

  return perfectGames;
}

/**
 * 计算成就获取速度
 *
 * 分析用户在指定时间范围内的成就获取频率和模式。
 *
 * @param records 所有游戏的成就记录
 * @param days 统计时间范围（天，默认 30）
 * @returns 成就获取速度统计
 */
export function calculateAchievementVelocity(
  records: AchievementRecord[],
  days = 30,
): AchievementVelocity {
  const now = Date.now() / 1000; // 转为秒
  const cutoff = now - days * 24 * 60 * 60;

  // 统计时间范围内的解锁成就
  let totalUnlocked = 0;
  const dayOfWeekCounts = [0, 0, 0, 0, 0, 0, 0]; // 周日-周六
  const hourCounts = new Array(24).fill(0);

  for (const record of records) {
    for (const ach of record.achievements) {
      if (!ach.achieved || ach.unlocktime <= 0) continue;

      // 只统计指定天数内的成就
      if (ach.unlocktime < cutoff) continue;

      totalUnlocked++;
      const date = new Date(ach.unlocktime * 1000);
      dayOfWeekCounts[date.getDay()]++;
      hourCounts[date.getHours()]++;
    }
  }

  // 计算日均/周均/月均
  const spanDays = days;
  const perDay = spanDays > 0 ? totalUnlocked / spanDays : 0;
  const perWeek = perDay * 7;
  const perMonth = perDay * 30;

  // 找最活跃的星期几
  let maxDayCount = 0;
  let mostActiveDay = 0;
  for (let i = 0; i < dayOfWeekCounts.length; i++) {
    if (dayOfWeekCounts[i] > maxDayCount) {
      maxDayCount = dayOfWeekCounts[i];
      mostActiveDay = i;
    }
  }

  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  // 找最活跃的小时
  let maxHourCount = 0;
  let mostActiveHour = 0;
  for (let i = 0; i < hourCounts.length; i++) {
    if (hourCounts[i] > maxHourCount) {
      maxHourCount = hourCounts[i];
      mostActiveHour = i;
    }
  }

  return {
    perDay: Math.round(perDay * 100) / 100,
    perWeek: Math.round(perWeek * 100) / 100,
    perMonth: Math.round(perMonth * 100) / 100,
    mostActiveDay,
    mostActiveDayName: dayNames[mostActiveDay],
    mostActiveHour,
    spanDays,
    totalUnlocked,
  };
}
