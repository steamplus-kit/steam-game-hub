/**
 * PlayStation 平台 UI 常量
 * 设计语言：深蓝主色调 + 金色奖杯 + PS 按钮符号
 */

/** PlayStation 品牌色 */
export const PS_COLORS = {
  /** 主色 - PlayStation 蓝 */
  primary: '#003087',
  /** 次要色 - 浅蓝 */
  secondary: '#0070D1',
  /** 强调色 - 金色（白金奖杯） */
  accent: '#FFD700',
  /** 成功色 */
  success: '#00C853',
  /** 警告色 */
  warning: '#FF9800',
  /** 错误色 */
  error: '#FF3D71',
} as const;

/** 奖杯等级配置 */
export const TROPHY_TIERS = {
  platinum: { label: '白金', color: '#E5E4E2', icon: 'platinum', points: 300 },
  gold: { label: '金', color: '#FFD700', icon: 'gold', points: 90 },
  silver: { label: '银', color: '#C0C0C0', icon: 'silver', points: 30 },
  bronze: { label: '铜', color: '#CD7F32', icon: 'bronze', points: 15 },
} as const;

/** PS 平台类型 */
export const PS_PLATFORMS = {
  ps5: { label: 'PS5', color: '#003087' },
  ps4: { label: 'PS4', color: '#2E6DB4' },
  ps3: { label: 'PS3', color: '#4A90D9' },
  vita: { label: 'PS Vita', color: '#6BAED6' },
} as const;

/** PS 按钮符号 */
export const PS_BUTTONS = {
  triangle: '△',
  circle: '○',
  cross: '✕',
  square: '□',
} as const;

/** 奖杯等级阈值 */
export const TROPHY_LEVEL_THRESHOLDS = [
  { level: 1, minPoints: 0 },
  { level: 2, minPoints: 200 },
  { level: 3, minPoints: 600 },
  { level: 4, minPoints: 1200 },
  { level: 5, minPoints: 2400 },
  { level: 6, minPoints: 4000 },
  { level: 7, minPoints: 6400 },
  { level: 8, minPoints: 9600 },
  { level: 9, minPoints: 13600 },
  { level: 10, minPoints: 19200 },
] as const;

/** 计算奖杯等级 */
export function calculateTrophyLevel(points: number): number {
  for (let i = TROPHY_LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (points >= TROPHY_LEVEL_THRESHOLDS[i].minPoints) {
      return TROPHY_LEVEL_THRESHOLDS[i].level;
    }
  }
  return 1;
}

/** 获取下一个等级所需积分 */
export function getNextLevelPoints(currentPoints: number): number {
  for (const threshold of TROPHY_LEVEL_THRESHOLDS) {
    if (currentPoints < threshold.minPoints) {
      return threshold.minPoints;
    }
  }
  return TROPHY_LEVEL_THRESHOLDS[TROPHY_LEVEL_THRESHOLDS.length - 1].minPoints;
}
