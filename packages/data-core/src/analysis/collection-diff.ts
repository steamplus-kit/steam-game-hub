/**
 * 收藏分组差异对比与增量更新
 *
 * 移植自 Steam-Library-Manager 的 `_compare_collections()` 和
 * `perform_incremental_update()` 核心逻辑，使用纯 TypeScript 集合运算实现。
 */

import type {
  UnifiedCollection,
  CollectionSource,
  CollectionDiffResult,
  CollectionDiffItem,
  CollectionDiffModified,
  IncrementalUpdateResult,
  IncrementalUpdateOptions,
} from '../types/collection.js';

/**
 * 根据 ID 判断来源类型（复用 collection.ts 中的分类逻辑）
 */
function classifySource(id: string): CollectionSource {
  if (id === 'favorite') return 'favorite';
  if (id === 'hidden') return 'hidden';
  if (id.startsWith('from-tag-')) return 'tag';
  return 'manual';
}

/**
 * 构建分组 ID → 分组数据的 Map
 */
function buildCollectionMap(collections: UnifiedCollection[]): Map<string, UnifiedCollection> {
  const map = new Map<string, UnifiedCollection>();
  for (const c of collections) {
    map.set(c.id, c);
  }
  return map;
}

/**
 * 将 UnifiedCollection 转换为差异项
 */
function toDiffItem(c: UnifiedCollection): CollectionDiffItem {
  return {
    id: c.id,
    name: c.name,
    gameCount: c.added.length,
    source: c.source,
  };
}

/**
 * 计算两个 App ID 数组的差异
 *
 * @returns { added, removed } - added 是 newData 有但 oldData 没有的，
 *                               removed 是 oldData 有但 newData 没有的
 */
function diffAppIds(oldIds: number[], newIds: number[]): { added: number[]; removed: number[] } {
  const oldSet = new Set(oldIds);
  const newSet = new Set(newIds);

  const added: number[] = [];
  const removed: number[] = [];

  for (const id of newSet) {
    if (!oldSet.has(id)) added.push(id);
  }
  for (const id of oldSet) {
    if (!newSet.has(id)) removed.push(id);
  }

  // 排序以确保输出稳定
  added.sort((a, b) => a - b);
  removed.sort((a, b) => a - b);

  return { added, removed };
}

/**
 * 四维差异对比算法
 *
 * 对比两组收藏分组数据，输出 added/removed/modified/unchanged 四类差异。
 * modified 中包含游戏级的 addedGames/removedGames 明细。
 *
 * @param oldData - 旧版本收藏分组数组
 * @param newData - 新版本收藏分组数组
 * @returns 四维差异结果
 *
 * @example
 * ```ts
 * const diff = compareCollections(oldCollections, newCollections);
 * console.log(diff.summary);
 * // { totalAdded: 1, totalRemoved: 0, totalModified: 2, totalUnchanged: 3,
 * //   totalAddedGames: 7, totalRemovedGames: 2 }
 * ```
 */
export function compareCollections(
  oldData: UnifiedCollection[],
  newData: UnifiedCollection[],
): CollectionDiffResult {
  const oldMap = buildCollectionMap(oldData);
  const newMap = buildCollectionMap(newData);

  const oldIds = new Set(oldMap.keys());
  const newIds = new Set(newMap.keys());

  const addedCollections: CollectionDiffItem[] = [];
  const removedCollections: CollectionDiffItem[] = [];
  const modifiedCollections: CollectionDiffModified[] = [];
  const unchangedCollections: CollectionDiffItem[] = [];

  let totalAddedGames = 0;
  let totalRemovedGames = 0;

  // 1. 新增的分组（新数据中有，旧数据中没有）
  for (const [id, newCol] of newMap) {
    if (!oldIds.has(id)) {
      addedCollections.push(toDiffItem(newCol));
    }
  }

  // 2. 删除的分组（旧数据中有，新数据中没有）
  for (const [id, oldCol] of oldMap) {
    if (!newIds.has(id)) {
      removedCollections.push(toDiffItem(oldCol));
    }
  }

  // 3. 共有的分组 - 做游戏级 diff
  for (const [id, oldCol] of oldMap) {
    const newCol = newMap.get(id);
    if (!newCol) continue;

    // 比较 added 列表（收藏分组内的游戏）
    const { added, removed } = diffAppIds(oldCol.added, newCol.added);
    // 比较 removed 列表（显式排除的游戏）
    const removedDiff = diffAppIds(oldCol.removed, newCol.removed);

    const hasAddedChange = added.length > 0 || removed.length > 0;
    const hasRemovedChange = removedDiff.added.length > 0 || removedDiff.removed.length > 0;

    if (!hasAddedChange && !hasRemovedChange) {
      // 未变化
      unchangedCollections.push(toDiffItem(newCol));
    } else {
      // 有修改
      modifiedCollections.push({
        id,
        name: newCol.name,
        oldGameCount: oldCol.added.length,
        newGameCount: newCol.added.length,
        addedGames: added,
        removedGames: removed,
        source: newCol.source,
      });
      totalAddedGames += added.length;
      totalRemovedGames += removed.length;
    }
  }

  return {
    addedCollections,
    removedCollections,
    modifiedCollections,
    unchangedCollections,
    summary: {
      totalAdded: addedCollections.length,
      totalRemoved: removedCollections.length,
      totalModified: modifiedCollections.length,
      totalUnchanged: unchangedCollections.length,
      totalAddedGames,
      totalRemovedGames,
    },
  };
}

/**
 * 增量更新单个收藏分组
 *
 * 将新进入的游戏 App ID 列表合并到现有分组中，并可选生成两个差异收藏夹：
 * - "{name} - 比旧版多的"：新增的游戏
 * - "{name} - 比旧版少的"：删除的游戏
 *
 * @param existing - 现有分组数据
 * @param incoming - 新进入的 App ID 列表
 * @param options - 更新选项
 * @returns 增量更新结果，包含更新后的分组和差异收藏夹
 *
 * @example
 * ```ts
 * const result = performIncrementalUpdate(
 *   existingCollection,
 *   [730, 440, 570, 999],  // 新进入的游戏
 *   { generateDiffCollections: true }
 * );
 * // result.updatedCollection.added → 合并后的完整列表
 * // result.diffCollections[0] → "比旧版多的" 差异收藏夹
 * // result.diffCollections[1] → "比旧版少的" 差异收藏夹
 * ```
 */
export function performIncrementalUpdate(
  existing: UnifiedCollection,
  incoming: number[],
  options: IncrementalUpdateOptions = {},
): IncrementalUpdateResult {
  const {
    suffixMore = ' - 比旧版多的',
    suffixLess = ' - 比旧版少的',
    generateDiffCollections = true,
  } = options;

  const existingSet = new Set(existing.added);
  const incomingSet = new Set(incoming);

  // 计算差异
  const addedGames: number[] = [];
  const removedGames: number[] = [];

  for (const id of incomingSet) {
    if (!existingSet.has(id)) addedGames.push(id);
  }
  for (const id of existingSet) {
    if (!incomingSet.has(id)) removedGames.push(id);
  }

  addedGames.sort((a, b) => a - b);
  removedGames.sort((a, b) => a - b);

  // 合并后的完整列表（取并集，保留原有 + 新增）
  const mergedAdded = Array.from(new Set([...existing.added, ...incoming])).sort((a, b) => a - b);

  const isUpdated = addedGames.length > 0 || removedGames.length > 0;

  // 更新后的分组
  const updatedCollection: UnifiedCollection = {
    ...existing,
    added: mergedAdded,
    gameCount: mergedAdded.length,
    timestamp: Math.floor(Date.now() / 1000),
  };

  // 生成差异收藏夹
  const diffCollections: UnifiedCollection[] = [];
  if (generateDiffCollections && isUpdated) {
    const now = Math.floor(Date.now() / 1000);

    if (addedGames.length > 0) {
      diffCollections.push({
        id: `${existing.id}__diff_more`,
        name: `${existing.name}${suffixMore}`,
        added: addedGames,
        removed: [],
        gameCount: addedGames.length,
        source: classifySource(existing.id),
        timestamp: now,
      });
    }

    if (removedGames.length > 0) {
      diffCollections.push({
        id: `${existing.id}__diff_less`,
        name: `${existing.name}${suffixLess}`,
        added: removedGames,
        removed: [],
        gameCount: removedGames.length,
        source: classifySource(existing.id),
        timestamp: now,
      });
    }
  }

  return {
    addedCount: addedGames.length,
    removedCount: removedGames.length,
    totalCount: mergedAdded.length,
    isUpdated,
    updatedCollection,
    diffCollections,
  };
}
