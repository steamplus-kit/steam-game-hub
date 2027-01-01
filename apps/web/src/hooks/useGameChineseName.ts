/**
 * 游戏中文名称异步补全 Hook
 *
 * 参考 steam-family-game-analysis-v1.58.js 的 faLoadGameZhName 逻辑：
 * 当游戏缺少中文名（name.cn 为空或为占位符）时，异步从 Steam Store API
 * 获取简体中文名并回写到 zustand store + Dexie DB，实现持久化。
 *
 * 用法：
 *   const displayName = useGameChineseName(game.appId, game.name.cn, game.name.en);
 *
 * 特性：
 * - 同步首屏：优先返回缓存的中文名或英文名，不阻塞渲染
 * - 异步补全：后台获取中文名，成功后自动触发组件重渲染
 * - 批量回写：收集同一渲染批次的所有更新，合并为一次 store/DB 写入
 * - 会话去重：同一 appId 在同一会话内只请求一次
 */

import { useState, useEffect, useRef } from 'react';
import {
  fetchGameZhName,
  getCachedZhName,
  isPlaceholderName,
} from '../services/gameNameService';

// ═══════════════════════════════════════════════════════
// 批量回写队列（合并同一 tick 内的所有名称更新）
// ═══════════════════════════════════════════════════════

interface NameUpdate {
  appId: number;
  cnName: string;
}

let _batchQueue: NameUpdate[] = [];
let _batchTimer: ReturnType<typeof setTimeout> | null = null;
const _batchResolved = new Set<number>(); // 本批次已 resolve 的 appId

/** 将名称更新加入批量队列，延迟合并写入 */
function enqueueNameUpdate(appId: number, cnName: string): void {
  if (_batchResolved.has(appId)) return;
  _batchResolved.add(appId);
  _batchQueue.push({ appId, cnName });

  if (_batchTimer) return;
  _batchTimer = setTimeout(async () => {
    const batch = _batchQueue;
    _batchQueue = [];
    _batchTimer = null;
    _batchResolved.clear();

    if (batch.length === 0) return;

    // 动态导入避免循环依赖
    const { useGameStore } = await import('../store/gameStore');
    useGameStore.getState().bulkUpdateGameNames(batch);
  }, 500); // 500ms 合并窗口
}

// ═══════════════════════════════════════════════════════
// Hook
// ═══════════════════════════════════════════════════════

/**
 * 获取游戏显示名称，缺失中文名时异步补全
 *
 * @param appId Steam App ID
 * @param cnName 当前中文名（可能为空/占位符）
 * @param enName 当前英文名（作为 fallback）
 * @returns 最佳显示名称（同步返回，异步更新后自动重渲染）
 */
export function useGameChineseName(
  appId: number,
  cnName?: string,
  enName?: string,
): string {
  // 优先级：缓存中文名 > 传入 cn > 传入 en > 占位符
  const initial = getCachedZhName(appId) || cnName || enName || (appId > 0 ? `App ${appId}` : '未知游戏');

  const [displayName, setDisplayName] = useState(initial);
  const fetchedRef = useRef(false);

  useEffect(() => {
    // 已有有效中文名（非占位符）→ 无需异步获取
    if (cnName && !isPlaceholderName(cnName, appId)) {
      setDisplayName(cnName);
      return;
    }

    // 缓存中有 → 直接使用
    const cached = getCachedZhName(appId);
    if (cached) {
      setDisplayName(cached);
      // 同步回写 store（如果 store 中还是占位符）
      if (!cnName || isPlaceholderName(cnName, appId)) {
        enqueueNameUpdate(appId, cached);
      }
      return;
    }

    // 本组件实例已请求过 → 不重复
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    // 异步获取
    let cancelled = false;
    fetchGameZhName(appId).then((zhName) => {
      if (cancelled || !zhName) return;
      setDisplayName(zhName);
      enqueueNameUpdate(appId, zhName);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, cnName]);

  return displayName;
}

/**
 * 批量预取游戏中文名称（供列表页首屏使用）
 *
 * 传入游戏列表，自动过滤出缺少中文名的游戏并批量预取。
 * 获取到的名称会通过批量队列回写到 store + DB。
 */
export function usePrefetchGameNames(
  games: Array<{ appId: number; name?: { cn?: string; en?: string } }>,
): void {
  const prefetchedRef = useRef<string>('');

  useEffect(() => {
    if (games.length === 0) return;

    // 生成本次游戏的指纹，避免重复预取
    const fingerprint = games.map((g) => g.appId).sort((a, b) => a - b).join(',');
    if (prefetchedRef.current === fingerprint) return;
    prefetchedRef.current = fingerprint;

    // 过滤出需要补全中文名的游戏
    const needFetch = games
      .filter((g) => {
        const cn = g.name?.cn;
        return !cn || isPlaceholderName(cn, g.appId);
      })
      .map((g) => g.appId);

    if (needFetch.length === 0) return;

    let cancelled = false;
    (async () => {
      const { prefetchGameZhNames } = await import('../services/gameNameService');
      const result = await prefetchGameZhNames(needFetch);
      if (cancelled || result.size === 0) return;

      // 批量回写
      const updates = Array.from(result.entries()).map(([appId, cnName]) => ({
        appId,
        cnName,
      }));
      const { useGameStore } = await import('../store/gameStore');
      useGameStore.getState().bulkUpdateGameNames(updates);
    })();

    return () => {
      cancelled = true;
    };
  }, [games]);
}
