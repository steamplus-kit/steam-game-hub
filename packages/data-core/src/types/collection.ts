/**
 * Steam 云存档收藏分组类型定义
 * 对应 cloud-storage-namespace-1.json 数据结构
 */

/**
 * Steam 云存档命名空间条目
 * 原始 JSON 格式为 [key, entry] 的元组数组
 */
export interface CloudStorageNamespaceEntry {
  key: string;
  timestamp: number;
  value: string; // JSON 字符串，需要二次解析
  version: string;
  /** 冲突解决方式（可选） */
  conflictResolutionMethod?: string;
  /** 方法 ID（可选） */
  strMethodId?: string;
}

/**
 * Steam 云存档原始元组格式：[key, entry]
 */
export type CloudStorageTuple = [string, CloudStorageNamespaceEntry];

/**
 * 收藏分组原始数据（value JSON 解析后的结构）
 */
export interface RawCollectionData {
  id: string;
  name: string;
  added: number[];
  removed: number[];
  filterSpec?: CollectionFilterSpec;
}

/**
 * 收藏分组过滤器规格
 */
export interface CollectionFilterSpec {
  nFormatVersion: number;
  strSearchText: string;
  filterGroups: CollectionFilterGroup[];
  setSuggestions?: Record<string, unknown>;
}

/**
 * 收藏分组过滤器组
 */
export interface CollectionFilterGroup {
  rgOptions: number[];
  bAcceptUnion: boolean;
}

/**
 * 收藏分组来源类型
 */
export type CollectionSource = 'favorite' | 'hidden' | 'tag' | 'manual';

/**
 * 统一解析后的收藏分组
 */
export interface UnifiedCollection {
  /** 分组 ID（原始 ID，如 favorite / from-tag-Valve / uc-xxx） */
  id: string;
  /** 分组名称 */
  name: string;
  /** 分组内包含的 App ID 列表 */
  added: number[];
  /** 分组内移除的 App ID 列表 */
  removed: number[];
  /** 游戏数量（added 的有效数量） */
  gameCount: number;
  /** 来源类型 */
  source: CollectionSource;
  /** 时间戳（Unix 秒） */
  timestamp: number;
  /** 过滤器规格（可选，动态分组才有） */
  filterSpec?: CollectionFilterSpec;
}

/**
 * 收藏分组解析结果
 */
export interface CollectionParseResult {
  success: boolean;
  collections: UnifiedCollection[];
  errors: CollectionParseError[];
  stats: {
    total: number;
    parsed: number;
    skipped: number;
  };
}

/**
 * 解析错误详情
 */
export interface CollectionParseError {
  /** 出错条目的 key */
  key: string;
  /** 错误消息 */
  message: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// 序列化（回写）相关类型
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 收藏分组序列化选项
 */
export interface CollectionSerializeOptions {
  /**
   * 原始云存档文件内容（可选）。
   * 如果提供，序列化时会保留原始文件中非 user-collections.* 的条目，
   * 并以原始条目的 version/timestamp 为基础进行更新。
   * 如果不提供，则仅生成收藏分组条目。
   */
  originalContent?: string;
  /**
   * 云存档版本号（默认 "2"）
   */
  version?: string;
  /**
   * 时间戳覆盖（可选）。如果不提供，使用每个分组的 timestamp 或当前时间
   */
  timestamp?: number;
}

/**
 * 收藏分组序列化结果
 */
export interface CollectionSerializeResult {
  /** 是否成功 */
  success: boolean;
  /** 序列化后的 JSON 字符串 */
  content: string;
  /** 统计信息 */
  stats: {
    /** 序列化的收藏分组数 */
    serialized: number;
    /** 保留的非收藏条目数 */
    preserved: number;
    /** 总条目数 */
    total: number;
  };
  /** 错误信息（如果有） */
  error?: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// 差异对比（四维 diff）相关类型
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 单个收藏分组的差异项（用于 added/removed/unchanged 列表）
 */
export interface CollectionDiffItem {
  /** 分组 ID */
  id: string;
  /** 分组名称 */
  name: string;
  /** 游戏数量 */
  gameCount: number;
  /** 来源类型 */
  source: CollectionSource;
}

/**
 * 修改的收藏分组的差异详情（含游戏级 diff）
 */
export interface CollectionDiffModified {
  /** 分组 ID */
  id: string;
  /** 分组名称 */
  name: string;
  /** 旧版本游戏数量 */
  oldGameCount: number;
  /** 新版本游戏数量 */
  newGameCount: number;
  /** 新增的游戏 App ID 列表 */
  addedGames: number[];
  /** 删除的游戏 App ID 列表 */
  removedGames: number[];
  /** 来源类型 */
  source: CollectionSource;
}

/**
 * 四维差异对比结果
 */
export interface CollectionDiffResult {
  /** 新增的收藏分组（旧数据中不存在） */
  addedCollections: CollectionDiffItem[];
  /** 删除的收藏分组（新数据中不存在） */
  removedCollections: CollectionDiffItem[];
  /** 修改的收藏分组（游戏列表有变化） */
  modifiedCollections: CollectionDiffModified[];
  /** 未变化的收藏分组 */
  unchangedCollections: CollectionDiffItem[];
  /** 汇总统计 */
  summary: {
    totalAdded: number;
    totalRemoved: number;
    totalModified: number;
    totalUnchanged: number;
    /** 所有新增的游戏总数（跨所有修改的分组） */
    totalAddedGames: number;
    /** 所有删除的游戏总数（跨所有修改的分组） */
    totalRemovedGames: number;
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 增量更新相关类型
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 增量更新结果
 */
export interface IncrementalUpdateResult {
  /** 新增的游戏数量 */
  addedCount: number;
  /** 删除的游戏数量 */
  removedCount: number;
  /** 更新后的总游戏数量 */
  totalCount: number;
  /** 是否有变化 */
  isUpdated: boolean;
  /** 更新后的分组数据 */
  updatedCollection: UnifiedCollection;
  /** 生成的差异收藏夹（"比旧版多的"和"比旧版少的"） */
  diffCollections: UnifiedCollection[];
}

/**
 * 增量更新选项
 */
export interface IncrementalUpdateOptions {
  /**
   * 差异收藏夹的名称后缀。
   * 默认生成 "{name} - 比旧版多的" 和 "{name} - 比旧版少的"
   */
  suffixMore?: string;
  /** 差异收藏夹的名称后缀（少的） */
  suffixLess?: string;
  /** 是否生成差异收藏夹（默认 true） */
  generateDiffCollections?: boolean;
}
