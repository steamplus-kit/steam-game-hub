/**
 * Steam 等级 XP 公式
 *
 * 来源:Steam 官方分段算法(社区广泛验证)
 *   1-10 级:每级 100 XP
 *   11-20 级:每级 200 XP
 *   21-30 级:每级 500 XP
 *   31-40 级:每级 1000 XP
 *   41-50 级:每级 1500 XP
 *   51-60 级:每级 2000 XP
 *   61-70 级:每级 2500 XP
 *   71-80 级:每级 3000 XP
 *   81-90 级:每级 3500 XP
 *   91-100 级:每级 4000 XP
 *
 * 注意:旧实现 0.5*L*(L-1)*100 严重偏差(Lv.50 算出 122500,实际只要 33000)
 */

export const MAX_LEVEL = 100;

/** 升级到等级 L 所需累计 XP */
export function xpRequiredToReachLevel(level: number): number {
  if (level <= 1) return 0;
  if (level <= 10) return (level - 1) * 100;
  if (level <= 20) return 1000 + (level - 10) * 200;
  if (level <= 30) return 3000 + (level - 20) * 500;
  if (level <= 40) return 8000 + (level - 30) * 1000;
  if (level <= 50) return 18000 + (level - 40) * 1500;
  if (level <= 60) return 33000 + (level - 50) * 2000;
  if (level <= 70) return 53000 + (level - 60) * 2500;
  if (level <= 80) return 78000 + (level - 70) * 3000;
  if (level <= 90) return 108000 + (level - 80) * 3500;
  return 143000 + (level - 90) * 4000;
}

/** 根据当前累计 XP 反推等级(向下取整) */
export function levelFromTotalXp(totalXp: number): number {
  if (totalXp <= 0) return 0;
  for (let lv = 1; lv <= MAX_LEVEL; lv++) {
    if (totalXp < xpRequiredToReachLevel(lv + 1)) return lv;
  }
  return MAX_LEVEL;
}

export interface XpProgress {
  /** 当前等级 */
  level: number;
  /** 当前等级起点 XP */
  curLevelXp: number;
  /** 下一级起点 XP(满级则 = MAX) */
  nextLevelXp: number;
  /** 进入当前等级后累计的 XP */
  currentIntoLevel: number;
  /** 当前等级所需 XP delta */
  xpDelta: number;
  /** 0-100 进度百分比 */
  xpPercent: number;
  /** 距离下一级还差多少 XP */
  xpToNext: number;
  /** 是否满级 */
  isMaxLevel: boolean;
  /** 有效 XP(若 totalXp=0 但有 level,降级用 curLevelXp 估算) */
  effectiveXp: number;
}

/** 根据累计 XP 计算等级进度信息 */
export function computeXpProgress(totalXp: number, fallbackLevel = 0): XpProgress {
  let level: number;
  if (totalXp > 0) {
    level = levelFromTotalXp(totalXp);
  } else if (fallbackLevel > 0) {
    // Fallback: GetBadges 失败时,用升级到当前等级所需 XP 估算
    level = fallbackLevel;
    totalXp = xpRequiredToReachLevel(level);
  } else {
    return {
      level: 0,
      curLevelXp: 0,
      nextLevelXp: 100,
      currentIntoLevel: 0,
      xpDelta: 100,
      xpPercent: 0,
      xpToNext: 100,
      isMaxLevel: false,
      effectiveXp: 0,
    };
  }

  const isMaxLevel = level >= MAX_LEVEL;
  const curLevelXp = xpRequiredToReachLevel(level);
  const nextLevelXp = isMaxLevel ? curLevelXp : xpRequiredToReachLevel(Math.min(level + 1, MAX_LEVEL));
  const xpDelta = Math.max(1, nextLevelXp - curLevelXp);
  const currentIntoLevel = Math.max(0, totalXp - curLevelXp);
  const xpPercent = Math.max(0, Math.min(100, (currentIntoLevel / xpDelta) * 100));
  const xpToNext = Math.max(0, nextLevelXp - totalXp);

  return {
    level,
    curLevelXp,
    nextLevelXp,
    currentIntoLevel,
    xpDelta,
    xpPercent,
    xpToNext,
    isMaxLevel,
    effectiveXp: totalXp,
  };
}
