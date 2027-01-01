/**
 * 共享类型定义
 * 2.0 全局共享的类型，非 data-core 数据类型
 */

/** 旧版数据导出载体（含版本号与数据集合） */
export interface MigrationPayload {
  /** 导出数据的 schema 版本号 */
  schemaVersion: number;
  /** 导出时间 ISO 字符串 */
  exportedAt: string;
  /** 导出来源：steam-analytics | steam-game-library */
  source: 'steam-analytics' | 'steam-game-library';
  /** 游戏库数据 */
  games?: unknown[];
  /** 消费记录 */
  transactions?: unknown[];
  /** 游戏时长 */
  playtime?: unknown[];
  /** 愿望单 */
  wishlist?: unknown[];
  /** 许可证 */
  licenses?: unknown[];
  /** 设置 */
  settings?: Record<string, unknown>;
}

/** 视图模式 */
export type ViewMode = 'card' | 'list';

/** 排序方向 */
export type SortDirection = 'asc' | 'desc';

/** 通用筛选条件 */
export interface FilterState {
  [key: string]: unknown;
}

/** API Key 配置（加密前） - 保留向后兼容 */
export interface ApiKeyConfig {
  steamApiKey?: string;
  openaiApiKey?: string;
  geminiApiKey?: string;
  itadApiKey?: string;
}

// ─── Settings 分组子接口 ────────────────────────────────

/** Steam 平台配置 */
export interface SteamConfig {
  /** Steam Web API 密钥 */
  apiKey: string;
  /** Steam 用户 ID (SteamID64) */
  steamId: string;
}

/** AI 模型供应商类型 */
export type AIProvider = 'openai' | 'gemini';

/** AI 服务配置 */
export interface AIConfig {
  /** OpenAI API 密钥 */
  openaiApiKey: string;
  /** Google Gemini API 密钥 */
  geminiApiKey: string;
  /** AI 服务提供商选择 */
  provider: AIProvider;
  /** API 端点地址（支持 OpenAI 兼容服务） */
  apiEndpoint: string;
  /** 模型名称 */
  modelName: string;
}

/** 外部集成配置 */
export interface IntegrationConfig {
  /** IsThereAnyDeal API 密钥 */
  itadApiKey: string;
  /** 汇率基准货币 (ISO 4217) */
  baseCurrency: string;
  /** ExchangeRate-API 密钥（可选，未配置时使用免密钥公共汇率源） */
  exchangeRateApiKey?: string;
}

/** UI 偏好配置 */
export interface UIConfig {
  /** 默认视图模式 */
  defaultViewMode: ViewMode;
  /** 界面语言 */
  language: 'zh-CN' | 'en-US';
  /** 主题 */
  theme: 'dark' | 'light' | 'system';
  /** 低价提醒开关 */
  lowPriceAlert: boolean;
}

/** 应用设置（分组式） */
export interface GroupedSettings {
  steam: SteamConfig;
  ai: AIConfig;
  integration: IntegrationConfig;
  ui: UIConfig;
}

/** 离线状态 */
export type OnlineStatus = 'online' | 'offline';

// ─── 功能开关系统 ────────────────────────────────────────

/** 功能模块标识符 */
export type FeatureId =
  | 'achievement-analytics'    // 成就统计分析
  | 'achievement-compare'      // 成就对比
  | 'player-statistics'        // 玩家统计
  | 'player-history'           // 玩家历史追踪
  | 'market-trading'           // 市场交易
  | 'card-farm'                // 挂卡系统
  | 'workshop'                 // 工坊
  | 'social'                   // 社交功能
  | 'ai-analysis'              // AI 分析
  | 'ps-platform'              // PlayStation 平台
  | 'ns-platform';             // Nintendo Switch 平台

/** 功能开关配置 */
export interface FeatureFlags {
  /** 已启用的功能模块列表 */
  enabled: FeatureId[];
  /** 实验性功能（默认关闭，用户可手动开启） */
  experimental: FeatureId[];
}

/** 功能开关默认值 */
export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  enabled: [
    'achievement-analytics',
    'achievement-compare',
    'player-statistics',
    'player-history',
    'card-farm',
    'workshop',
    'social',
    'ai-analysis',
  ],
  experimental: [
    'market-trading',
    'ps-platform',
    'ns-platform',
  ],
};

/** 数据导入来源类型 */
export type ImportSource =
  | 'migration' // 旧版迁移导入
  | 'csv' // CSV 文件
  | 'json' // JSON 文件
  | 'html' // HTML 页面
  | 'tampermonkey' // 油猴脚本
  | 'steam-api'; // Steam API 同步
