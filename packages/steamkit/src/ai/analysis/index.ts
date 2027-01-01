/**
 * Steam Kit - Analysis Module
 *
 * 游戏库分析引擎入口
 * 导出所有类型定义、分析函数和雷达图工具
 */

// ============================================================
// 类型导出
// ============================================================

export type {
  // 输入数据类型
  LibraryGameEntry,
  TransactionEntry,
  // 分析结果类型
  BasicStats,
  PlayHabits,
  TagAnalysis,
  ValueAnalysis,
  GenrePreference,
  AchievementAnalysis,
  LibraryAnalysisReport,
  LibraryAnalysisData,
  // AI 分析结果类型
  SimpleAnalysisResult,
  ReportSection,
  LibraryAnalysisResult,
  GameDetailResult,
  RadarDimension,
  RadarAnalysisResult,
  ComparisonResult,
  RecommendationResult,
  // 旧版兼容类型
  AIAnalysisResult,
} from './types.js';

// ============================================================
// 分析引擎导出
// ============================================================

export {
  analyzeLibrary,
  buildLibraryAnalysisData,
  generatePlayerPersona,
  parseSimpleAnalysis,
  parseLibraryReport,
  parseRadarData,
  parseComparisonData,
  parseRecommendationData,
  stripMarkdown,
  formatHours,
  formatCurrency,
} from './analyzer.js';

export type {
  PersonaTier,
  PersonaDimension,
  PlayerPersona,
} from './analyzer.js';

// ============================================================
// 雷达图工具导出
// ============================================================

export type {
  RadarChartDataset,
  RadarChartData,
} from './radar.js';

export {
  generatePreferenceRadar,
  generateHabitsRadar,
  generateValueRadar,
  generateRadarFromAI,
} from './radar.js';
