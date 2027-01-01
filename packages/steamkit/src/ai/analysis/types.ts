/**
 * Steam 游戏库分析 - 类型定义
 *
 * 统一 steam-analytics 和 steam-game-hub 的分析类型
 */

// ============================================================
// 输入数据类型
// ============================================================

/** 游戏库条目 */
export interface LibraryGameEntry {
  /** Steam App ID */
  appId: number;
  /** 游戏名称（英文） */
  name: string;
  /** 游戏名称（中文） */
  nameCn?: string;
  /** 总游玩时长（小时） */
  hours: number;
  /** 最近两周游玩时长（小时） */
  hours2Weeks?: number;
  /** 最后游玩时间戳 */
  lastPlayed?: number;
  /** 好评率 (0-100) */
  rating?: number;
  /** 国区价格（元） */
  cnPrice?: number;
  /** 游戏类型 */
  type?: string;
  /** 头图 URL */
  headerImageUrl?: string;
  /** 游戏标签 */
  tags?: string[];
  /** 成就总数 */
  totalAchievements?: number;
  /** 已完成成就数 */
  completedAchievements?: number;
}

/** 交易记录 */
export interface TransactionEntry {
  appId: number;
  amount: number;
  type: 'purchase' | 'refund' | 'gift';
  timestamp?: number;
}

// ============================================================
// 分析结果类型
// ============================================================

/** 基础统计 */
export interface BasicStats {
  totalGames: number;
  totalHours: number;
  avgHours: number;
  playedGames: number;
  unplayedGames: number;
  unplayedRate: number;
  over100hCount: number;
  over50hCount: number;
  medianHours: number;
}

/** 游玩习惯 */
export interface PlayHabits {
  topGames: { name: string; hours: number; appId: number }[];
  dustCollectors: { name: string; hours: number; appId: number }[];
  dustRate: number;
  recentGames: { name: string; hours2Weeks: number; appId: number }[];
  neverPlayed: { name: string; appId: number }[];
  whaleGames: { name: string; hours: number; appId: number }[];
}

/** 标签分析 */
export interface TagAnalysis {
  tag: string;
  count: number;
  percentage: number;
}

/** 性价比分析 */
export interface ValueAnalysis {
  totalEstimatedSpend: number;
  avgPricePerGame: number;
  avgPricePerHour: number;
  bestValueGames: { name: string; costPerHour: number; appId: number }[];
  worstValueGames: { name: string; costPerHour: number; appId: number }[];
  unplayedInvestment: number;
}

/** 游戏类型偏好 */
export interface GenrePreference {
  genre: string;
  count: number;
  totalHours: number;
  percentage: number;
}

/** 成就分析 */
export interface AchievementAnalysis {
  totalAchievements: number;
  completedAchievements: number;
  completionRate: number;
  perfectGames: { name: string; appId: number }[];
  nearPerfectGames: { name: string; completionRate: number; appId: number }[];
}

/** 综合分析报告 */
export interface LibraryAnalysisReport {
  basic: BasicStats;
  habits: PlayHabits;
  tags: TagAnalysis[];
  value: ValueAnalysis;
  genres?: GenrePreference[];
  achievements?: AchievementAnalysis;
  summaryText: string;
}

/** 库分析数据（用于 AI 提示词） */
export interface LibraryAnalysisData {
  basic: {
    totalGames: number;
    totalHours: number;
    avgHours: number;
    playedGames: number;
    unplayedRate: number;
    over100hCount: number;
  };
  habits: {
    topGames: { name: string; hours: number }[];
    dustCollectorsCount: number;
    dustRate: number;
    recentGames: { name: string; hours2Weeks: number }[];
  };
  tags: { tag: string; count: number }[];
  value: {
    totalSpent: number;
    totalPlayedHours: number;
    costPerHour: number;
  };
}

// ============================================================
// AI 分析结果类型
// ============================================================

/** 简单分析结果（JSON 格式） */
export interface SimpleAnalysisResult {
  summary: string;
  insights: string[];
  recommendations: string[];
}

/** 分析段落 */
export interface ReportSection {
  title: string;
  content: string;
}

/** 深度分析结果（五维度报告） */
export interface LibraryAnalysisResult {
  fullReport: string;
  sections: ReportSection[];
  oneLiner: string;
}

/** 游戏详情分析结果 */
export interface GameDetailResult {
  score: number;
  comment: string;
  highlights: string[];
  suggestions: string[];
}

/** 雷达图数据 */
export interface RadarDimension {
  dimension: string;
  score: number;
  description: string;
  label?: string;
}

/** 雷达图分析结果 */
export interface RadarAnalysisResult {
  title: string;
  dimensions: RadarDimension[];
  summary: string;
}

/** 对比分析结果 */
export interface ComparisonResult {
  games: string[];
  comparison: { dimension: string; scores: number[] }[];
  winner: string;
  summary: string;
}

/** 推荐结果 */
export interface RecommendationResult {
  recommendations: {
    name: string;
    reason: string;
    matchScore: number;
    tags: string[];
  }[];
  summary: string;
}

// ============================================================
// 旧版兼容类型
// ============================================================

/** AI 分析结果（兼容旧版 steam-analytics） */
export interface AIAnalysisResult {
  summary: string;
  insights: string[];
  recommendations: string[];
}
