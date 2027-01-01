/**
 * 硬件分析类型定义
 *
 * 参考 dropreference.com 的硬件分级模型，
 * 结合 Steam appdetails pc_requirements 数据结构。
 */

/** 性能等级（S+ ~ F） */
export type PerformanceTier = 'S+' | 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

/** 分辨率等级 */
export type ResolutionTier = '1080p' | '1440p' | '4k';

/** 游戏画质预设 */
export type QualityPreset = 'ultra' | 'high' | 'medium' | 'low' | 'unplayable';

/** 瓶颈类型 */
export type BottleneckType = 'gpu' | 'cpu' | 'ram' | 'storage' | 'none';

/** 硬件组件类型 */
export type HardwareComponent = 'gpu' | 'cpu' | 'ram' | 'storage' | 'resolution';

/** GPU 厂商 */
export type GPUVendor = 'nvidia' | 'amd' | 'intel';

/** CPU 厂商 */
export type CPUVendor = 'intel' | 'amd';

/** GPU 条目 */
export interface GPUEntry {
  id: string;
  name: string;
  vendor: GPUVendor;
  /** 性能分数 (0-10000, 基于 1080p Ultra 平均 FPS) */
  score: number;
  /** 显存 GB */
  vram: number;
  /** 性能等级 */
  tier: PerformanceTier;
  /** 大致参考价格 (EUR, 来自 dropreference.com) */
  priceEur?: number;
  /** 代次描述 */
  generation: string;
}

/** CPU 条目 */
export interface CPUEntry {
  id: string;
  name: string;
  vendor: CPUVendor;
  /** 性能分数 (0-10000) */
  score: number;
  /** 核心数 */
  cores: number;
  /** 线程数 */
  threads: number;
  /** 性能等级 */
  tier: PerformanceTier;
  /** 代次描述 */
  generation: string;
}

/** RAM 条目 */
export interface RAMEntry {
  id: string;
  /** 容量 GB */
  capacity: number;
  /** 代次 (DDR4/DDR5) */
  generation: string;
  /** 频率 MHz */
  frequency: number;
  /** 性能等级 */
  tier: PerformanceTier;
}

/** 用户 PC 配置 */
export interface PCConfig {
  gpuId: string;
  cpuId: string;
  ramId: string;
  /** 存储类型 */
  storageType: 'ssd' | 'hdd' | 'nvme';
  /** 目标分辨率 */
  resolution: ResolutionTier;
  /** 是否支持光线追踪 */
  hasRayTracing: boolean;
}

/** 从 Steam appdetails 解析出的 PC 需求 */
export interface ParsedRequirements {
  minimum?: GameRequirement;
  recommended?: GameRequirement;
  /** 原始 HTML 文本 */
  rawMinimum?: string;
  rawRecommended?: string;
}

/** 单个需求等级的硬件需求 */
export interface GameRequirement {
  os?: string;
  cpu?: string;
  cpuTier?: PerformanceTier;
  gpu?: string;
  gpuTier?: PerformanceTier;
  ram?: number; // GB
  ramTier?: PerformanceTier;
  storage?: string;
  storageTier?: PerformanceTier;
  network?: string;
  notes?: string;
}

/** 游戏兼容性分析结果 */
export interface GameCompatibility {
  appId: number;
  name: string;
  /** 封面图 URL */
  headerImage?: string;
  /** 最低配置兼容性 */
  minimumStatus: CompatibilityStatus;
  /** 推荐配置兼容性 */
  recommendedStatus: CompatibilityStatus;
  /** 预测画质 */
  predictedQuality: QualityPreset;
  /** 预测 FPS 范围 */
  predictedFPS: { min: number; avg: number; max: number };
  /** 瓶颈组件 */
  bottleneck: BottleneckType;
  /** 兼容性分数 (0-100) */
  score: number;
  /** 解析出的需求 */
  requirements?: ParsedRequirements;
  /** 是否有需求数据 */
  hasRequirements: boolean;
}

/** 兼容性状态 */
export interface CompatibilityStatus {
  /** 是否满足 */
  met: boolean;
  /** 未满足的组件 */
  failedComponents: HardwareComponent[];
  /** 详细信息 */
  details: string;
}

/** AI 硬件分析结果 */
export interface AIHardwareAnalysisResult {
  /** 总体评估 */
  overallAssessment: string;
  /** 性能预测摘要 */
  performanceSummary: string;
  /** 瓶颈分析 */
  bottleneckAnalysis: {
    component: BottleneckType;
    impact: string;
    suggestion: string;
  };
  /** 游戏运行预测列表 */
  gamePredictions: AIGamePrediction[];
  /** 升级建议 */
  upgradeSuggestions: AIUpgradeSuggestion[];
  /** 推荐配置 */
  recommendedBuilds: AIRecommendedBuild[];
}

/** AI 单游戏预测 */
export interface AIGamePrediction {
  gameName: string;
  appId: number;
  /** 预测画质 */
  quality: QualityPreset;
  /** 预测 FPS */
  fps: number;
  /** 分辨率 */
  resolution: ResolutionTier;
  /** 是否支持光追 */
  rayTracing: boolean;
  /** 备注 */
  notes: string;
}

/** AI 升级建议 */
export interface AIUpgradeSuggestion {
  component: HardwareComponent;
  current: string;
  recommended: string;
  reason: string;
  estimatedImprovement: string;
  priority: 'high' | 'medium' | 'low';
}

/** AI 推荐配置 */
export interface AIRecommendedBuild {
  name: string;
  budget: string;
  gpu: string;
  cpu: string;
  ram: string;
  targetResolution: ResolutionTier;
  targetQuality: QualityPreset;
  description: string;
}

/** 硬件分析统计 */
export interface HardwareStats {
  totalGames: number;
  gamesWithRequirements: number;
  ultraCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  unplayableCount: number;
  noDataCount: number;
  /** 平均兼容性分数 */
  avgScore: number;
  /** 最常见瓶颈 */
  topBottleneck: BottleneckType;
}
