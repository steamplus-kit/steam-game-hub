/**
 * Steam Kit - AI Prompts Module
 *
 * 提示词模板系统入口
 * 导出所有类型定义和模板
 */

// 类型导出
export type {
  PromptRole,
  PromptMessage,
  PromptTemplate,
  PromptRegistry,
} from './types.js';

// 模板导出
export {
  LIBRARY_ANALYSIS_PROMPT,
  SIMPLE_ANALYSIS_PROMPT,
  GAME_DETAIL_PROMPT,
  GAME_COMPARISON_PROMPT,
  GENRE_ANALYSIS_PROMPT,
  TREND_ANALYSIS_PROMPT,
  RECOMMENDATION_PROMPT,
  RADAR_DATA_PROMPT,
  PROMPT_REGISTRY,
  getPromptTemplate,
  getAvailablePromptIds,
} from './templates.js';

// 数据类型导出
export type {
  LibraryAnalysisData,
  SimpleAnalysisData,
  GameDetailData,
  GameComparisonItem,
  GameComparisonData,
  GenreAnalysisData,
  TrendAnalysisData,
  RecommendationData,
  RadarDataInput,
} from './templates.js';
