/**
 * @steam/steamkit · AI 模块
 *
 * 提供统一的 AI 模型调用、游戏库分析、提示词模板、雷达图数据生成等能力
 * 统一的 AI 客户端架构，封装 Steam 游戏库分析相关能力
 */

// ── AI 客户端 ─────────────────────────────────────────────
export { AIClient, createAIClient } from './client/index.js';
export type {
  AIProvider as AIProviderType,
  AIModelConfig,
  AIClientOptions,
  GenerateOptions,
  GenerateStreamOptions,
  ChatMessage,
  AIResponse,
  TokenUsage,
  AIAnalysisType,
  ConnectionTestResult,
} from './client/index.js';

// ── Provider ──────────────────────────────────────────────
export { OpenAIProvider } from './providers/OpenAIProvider.js';
export { GeminiProvider } from './providers/GeminiProvider.js';
export type {
  AIProvider,
  ProviderGenerateParams,
  ProviderGenerateResult,
  ProviderStreamParams,
  ProviderStreamChunk,
} from './providers/index.js';

// ── 提示词模板 ────────────────────────────────────────────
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
} from './prompts/index.js';
export type {
  PromptRole,
  PromptMessage,
  PromptTemplate,
  PromptRegistry,
} from './prompts/index.js';

// ── 分析引擎 ──────────────────────────────────────────────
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
} from './analysis/index.js';
export type {
  LibraryGameEntry,
  TransactionEntry,
  BasicStats,
  PlayHabits,
  TagAnalysis,
  ValueAnalysis,
  GenrePreference,
  AchievementAnalysis,
  LibraryAnalysisReport,
  LibraryAnalysisData,
  SimpleAnalysisResult,
  ReportSection as AnalysisReportSection,
  LibraryAnalysisResult,
  GameDetailResult,
  RadarDimension,
  RadarAnalysisResult,
  ComparisonResult,
  RecommendationResult,
  AIAnalysisResult,
  PersonaTier,
  PersonaDimension,
  PlayerPersona,
} from './analysis/index.js';

// ── 雷达图工具 ────────────────────────────────────────────
export {
  generatePreferenceRadar,
  generateHabitsRadar,
  generateValueRadar,
  generateRadarFromAI,
} from './analysis/radar.js';
export type {
  RadarChartDataset,
  RadarChartData,
} from './analysis/radar.js';

// ── React 绑定 ────────────────────────────────────────────
// React hooks / Provider 属于可选的 peer 依赖（react），
// 仅通过子路径 `@steam/steamkit/ai/react` 暴露，避免根入口在无 react 环境下静态加载失败。

// ── UI 组件 ──────────────────────────────────────────────
// 组件均为 TSX，编译后依赖 react/jsx-runtime，属于可选 peer 依赖，
// 仅通过子路径 `@steam/steamkit/ai/components` 暴露。
