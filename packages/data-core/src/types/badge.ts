/**
 * 统一徽章类型定义
 * 对应 steam-game-data/steam-badges-data/ 导出的 Steam 徽章数据
 */

/** 统一徽章记录 */
export interface UnifiedBadge {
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
  /** 游玩时间（原始字符串，如 "总时数 2.6 小时"） */
  playtime: string;
  /** 解锁时间（原始字符串） */
  unlockTime: string;
  /** Steam 徽章页 URL */
  url: string;
  /** 是否已完成（满级） */
  isCompleted: boolean;
  /** 从 URL 提取的 App ID（可能为 null） */
  appId: number | null;
}

/** 徽章 JSON 原始格式 */
export interface BadgeJSONRaw {
  exportTime: string;
  totalBadges: number;
  badges: BadgeJSONItem[];
}

/** 徽章 JSON 单条记录 */
export interface BadgeJSONItem {
  gameName: string;
  badgeName: string;
  level: number;
  xp: number;
  progress: number;
  collected: number;
  total: number;
  drops: number;
  playtime: string;
  unlockTime: string;
  url: string;
  isCompleted: boolean;
}

/** 徽章 CSV 行（键值对） */
export interface BadgeCSVRow {
  [key: string]: string;
}
