/**
 * Steam 云存档收藏分组解析器
 *
 * 解析 Steam 云存档导出的 cloud-storage-namespace-1.json 文件
 * 原始格式为非标准 JSON：[key, entry] 元组数组
 * 其中 entry.value 是嵌套的 JSON 字符串，需要二次解析
 */

import type {
  CloudStorageNamespaceEntry,
  CloudStorageTuple,
  RawCollectionData,
  UnifiedCollection,
  CollectionSource,
  CollectionParseResult,
  CollectionParseError,
  CollectionSerializeOptions,
  CollectionSerializeResult,
} from '../types/collection.js';

/** 收藏分组的 key 前缀 */
const COLLECTION_KEY_PREFIX = 'user-collections.';

/**
 * 根据分组 ID 判断来源类型
 */
function classifyCollectionSource(id: string): CollectionSource {
  if (id === 'favorite') return 'favorite';
  if (id === 'hidden') return 'hidden';
  if (id.startsWith('from-tag-')) return 'tag';
  return 'manual';
}

/**
 * 过滤有效的 App ID（必须是正整数）
 */
function filterValidAppIds(ids: unknown[]): number[] {
  if (!Array.isArray(ids)) return [];
  return ids.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0);
}

/**
 * 验证输入是否为合法的云存档元组数组格式
 */
function isCloudStorageFormat(data: unknown): data is CloudStorageTuple[] {
  if (!Array.isArray(data) || data.length === 0) return false;
  const first = data[0];
  if (!Array.isArray(first) || first.length < 2) return false;
  if (typeof first[0] !== 'string') return false;
  const entry = first[1];
  if (typeof entry !== 'object' || entry === null) return false;
  return 'key' in entry && 'value' in entry;
}

/**
 * 解析单条收藏分组条目
 */
function parseCollectionEntry(
  key: string,
  entry: CloudStorageNamespaceEntry,
  errors: CollectionParseError[],
): UnifiedCollection | null {
  // 只处理 user-collections. 开头的条目
  if (!key.startsWith(COLLECTION_KEY_PREFIX)) return null;

  // 解析嵌套的 JSON value
  let rawData: RawCollectionData;
  try {
    rawData = JSON.parse(entry.value);
  } catch (err) {
    errors.push({
      key,
      message: `value JSON 解析失败: ${err instanceof Error ? err.message : String(err)}`,
    });
    return null;
  }

  // 验证必要字段
  if (!rawData.id || !rawData.name || !Array.isArray(rawData.added)) {
    errors.push({ key, message: '缺少必要字段 (id / name / added)' });
    return null;
  }

  const validAppIds = filterValidAppIds(rawData.added);
  const validRemovedIds = filterValidAppIds(rawData.removed ?? []);

  return {
    id: rawData.id,
    name: rawData.name.trim(),
    added: validAppIds,
    removed: validRemovedIds,
    gameCount: validAppIds.length,
    source: classifyCollectionSource(rawData.id),
    timestamp: typeof entry.timestamp === 'number' ? entry.timestamp : 0,
    filterSpec: rawData.filterSpec,
  };
}

/**
 * 解析 Steam 云存档收藏分组数据
 *
 * @param content - cloud-storage-namespace-1.json 文件内容字符串
 * @returns 解析结果，包含 UnifiedCollection 数组、错误列表和统计信息
 *
 * @example
 * ```ts
 * const content = await fetch('/data/cloud-storage-namespace-1.json').then(r => r.text());
 * const result = parseCloudStorageCollections(content);
 * console.log(result.collections); // UnifiedCollection[]
 * console.log(result.stats);       // { total, parsed, skipped }
 * ```
 */
export function parseCloudStorageCollections(content: string): CollectionParseResult {
  const errors: CollectionParseError[] = [];
  const collections: UnifiedCollection[] = [];
  const stats = { total: 0, parsed: 0, skipped: 0 };

  // 1. 外层 JSON 解析
  let rawData: unknown;
  try {
    rawData = JSON.parse(content);
  } catch (err) {
    return {
      success: false,
      collections: [],
      errors: [{
        key: '__root__',
        message: `外层 JSON 解析失败: ${err instanceof Error ? err.message : String(err)}`,
      }],
      stats,
    };
  }

  // 2. 格式验证
  if (!isCloudStorageFormat(rawData)) {
    return {
      success: false,
      collections: [],
      errors: [{
        key: '__root__',
        message: '数据格式不符合 Steam 云存档 [key, entry] 元组数组格式',
      }],
      stats,
    };
  }

  // 3. 遍历解析
  stats.total = rawData.length;

  for (const [key, entry] of rawData) {
    // 跳过非收藏分组条目
    if (!key.startsWith(COLLECTION_KEY_PREFIX)) {
      stats.skipped++;
      continue;
    }

    const collection = parseCollectionEntry(key, entry, errors);
    if (collection) {
      collections.push(collection);
      stats.parsed++;
    } else {
      stats.skipped++;
    }
  }

  return {
    success: collections.length > 0,
    collections,
    errors,
    stats,
  };
}

/**
 * 检测输入字符串是否为 Steam 云存档收藏分组格式
 *
 * @param content - 待检测的字符串
 * @returns true 表示是云存档格式
 */
export function isCloudStorageCollectionData(content: string): boolean {
  try {
    const data = JSON.parse(content);
    return isCloudStorageFormat(data);
  } catch {
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 逆向序列化：UnifiedCollection → Steam 云存档 JSON
// ═══════════════════════════════════════════════════════════════════════════

/** 默认云存档版本号 */
const DEFAULT_VERSION = '2';

/**
 * 对 App ID 数组去重并排序，确保序列化输出稳定
 */
function normalizeAppIds(ids: number[]): number[] {
  const valid = ids.filter((id) => typeof id === 'number' && Number.isInteger(id) && id > 0);
  return Array.from(new Set(valid)).sort((a, b) => a - b);
}

/**
 * 将单个 UnifiedCollection 序列化为云存档元组
 */
function serializeCollectionToTuple(
  collection: UnifiedCollection,
  version: string,
  fallbackTimestamp: number,
): CloudStorageTuple {
  const key = `${COLLECTION_KEY_PREFIX}${collection.id}`;
  const timestamp = collection.timestamp > 0 ? collection.timestamp : fallbackTimestamp;

  // 构建 value（RawCollectionData 的 JSON 字符串）
  const rawData: RawCollectionData = {
    id: collection.id,
    name: collection.name,
    added: normalizeAppIds(collection.added),
    removed: normalizeAppIds(collection.removed),
  };
  if (collection.filterSpec) {
    rawData.filterSpec = collection.filterSpec;
  }

  const entry: CloudStorageNamespaceEntry = {
    key,
    timestamp,
    value: JSON.stringify(rawData),
    version,
  };

  return [key, entry];
}

/**
 * 从原始云存档内容中提取非收藏分组条目（保留其他条目不变）
 */
function extractNonCollectionEntries(content: string): CloudStorageTuple[] {
  try {
    const data: unknown = JSON.parse(content);
    if (!isCloudStorageFormat(data)) return [];
    return (data as CloudStorageTuple[]).filter(
      ([key]) => !key.startsWith(COLLECTION_KEY_PREFIX),
    );
  } catch {
    return [];
  }
}

/**
 * 将 UnifiedCollection 数组序列化为 Steam 云存档 JSON 格式字符串
 *
 * 这是 `parseCloudStorageCollections` 的逆向函数，用于将编辑后的收藏分组数据
 * 回写到 Steam 云存档文件（cloud-storage-namespace-1.json）。
 *
 * @param collections - 要序列化的收藏分组数组
 * @param options - 序列化选项
 * @returns 序列化结果，包含 JSON 字符串和统计信息
 *
 * @example
 * ```ts
 * const result = serializeCollectionsToCloudStorage(collections, {
 *   originalContent: originalFileContent,
 * });
 * if (result.success) {
 *   await writeFile('cloud-storage-namespace-1.json', result.content);
 * }
 * ```
 */
export function serializeCollectionsToCloudStorage(
  collections: UnifiedCollection[],
  options: CollectionSerializeOptions = {},
): CollectionSerializeResult {
  const version = options.version ?? DEFAULT_VERSION;
  const fallbackTimestamp = options.timestamp ?? Math.floor(Date.now() / 1000);

  // 1. 序列化所有收藏分组
  const collectionTuples: CloudStorageTuple[] = collections.map((c) =>
    serializeCollectionToTuple(c, version, fallbackTimestamp),
  );

  // 2. 如果提供了原始内容，保留非收藏分组条目
  let preserved: CloudStorageTuple[] = [];
  if (options.originalContent) {
    preserved = extractNonCollectionEntries(options.originalContent);
  }

  // 3. 合并：收藏分组在前，非收藏条目在后
  const allTuples = [...collectionTuples, ...preserved];

  // 4. 序列化为 JSON 字符串
  let content: string;
  try {
    content = JSON.stringify(allTuples);
  } catch (err) {
    return {
      success: false,
      content: '',
      stats: { serialized: 0, preserved: 0, total: 0 },
      error: `JSON 序列化失败: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return {
    success: true,
    content,
    stats: {
      serialized: collectionTuples.length,
      preserved: preserved.length,
      total: allTuples.length,
    },
  };
}
