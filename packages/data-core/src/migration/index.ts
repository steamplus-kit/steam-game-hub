/**
 * 旧版数据迁移模块
 *
 * 提供 steam-analytics / steam-game-library 两个旧版项目的
 * 数据导出格式定义、适配器转换、以及一键迁移导入服务。
 */

// 类型定义
export type {
  LegacyAnalyticsPayload,
  LegacyAnalyticsGame,
  LegacyAnalyticsTransaction,
  LegacyAnalyticsPlaytime,
  LegacyAnalyticsWishlist,
  LegacyAnalyticsLicense,
  LegacyAnalyticsCollection,
  LegacyAnalyticsGameCollection,
  LegacyAnalyticsGameStatus,
  LegacyLibraryPayload,
  LegacyLibraryGame,
  LegacyLibraryTransaction,
  LegacyLibraryWishlist,
  LegacyLibraryLicense,
  MigrationTableStats,
  MigrationResult,
  DetectedSource,
} from './types.js';

// analytics 适配器
export {
  convertAnalyticsGame,
  convertAnalyticsTransaction,
  convertAnalyticsPlaytime,
  convertAnalyticsWishlist,
  convertAnalyticsLicense,
  convertAllAnalyticsData,
} from './adapter-analytics.js';
export type { AnalyticsConvertResult } from './adapter-analytics.js';

// library 适配器
export {
  convertLibraryGame,
  convertLibraryTransaction,
  convertLibraryWishlist,
  convertLibraryLicense,
  convertAllLibraryData,
} from './adapter-library.js';
export type { LibraryConvertResult } from './adapter-library.js';

// 迁移服务
export {
  detectSource,
  parseMigrationFile,
} from './service.js';
export type {
  MigrationPreview,
  MigrationData,
} from './service.js';
