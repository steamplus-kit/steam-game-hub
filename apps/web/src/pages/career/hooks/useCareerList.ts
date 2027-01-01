/**
 * 生涯报告列表 Hook
 *
 * 本地优先加载策略：
 * 1. 直接从 Dexie career_cache 读取已缓存事件 → 立即渲染（不等待 store 水合）
 * 2. 后台等待 store 水合完成后触发 rebuild（不阻塞 UI）
 * 3. rebuild 完成后刷新缓存数据
 * 4. 监听 store 变化自动触发增量刷新（3s 防抖）
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { careerService, CareerStats } from '@/services/career-service';
import type { CareerEvent } from '@/db/types';
import { useTransactionStore } from '@/store/transactionStore';
import { useFriendsStore } from '@/store/friendsStore';
import { usePlaytimeStore } from '@/store/playtimeStore';
import { useLocalGameStore } from '@/store/localGameStore';
import { usePlayerStore } from '@/store/playerStore';

export type InitPhase = 'loading-cache' | 'rebuilding' | 'ready' | 'error';

export function useCareerList() {
  const [events, setEvents] = useState<CareerEvent[]>([]);
  const [stats, setStats] = useState<CareerStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [initPhase, setInitPhase] = useState<InitPhase>('loading-cache');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 防止重复初始化
  const initRef = useRef(false);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    try {
      const newEvents = await careerService.listEvents({
        limit: 100,
        offset: events.length
      });
      if (newEvents.length < 100) {
        setHasMore(false);
      }
      setEvents(prev => [...prev, ...newEvents]);
    } catch (err) {
      console.error('[useCareerList] Failed to load more events:', err);
    } finally {
      setLoading(false);
    }
  }, [events.length, loading, hasMore]);

  /** 从本地缓存加载数据（快速路径，不依赖 store 水合） */
  const loadFromCache = useCallback(async () => {
    try {
      const [cachedEvents, cachedStats] = await Promise.all([
        careerService.listEvents({ limit: 100, offset: 0 }),
        careerService.getStats()
      ]);
      setEvents(cachedEvents);
      setStats(cachedStats);
      setHasMore(cachedEvents.length === 100);
      return cachedEvents.length;
    } catch (err) {
      console.warn('[useCareerList] Cache load failed:', err);
      return 0;
    }
  }, []);

  /** 异步重建生涯数据（后台路径，不阻塞 UI） */
  const rebuildInBackground = useCallback(async () => {
    setRebuilding(true);
    try {
      // 等待 store 水合完成（最多 5 秒）
      await careerService.ensureStoresReady();

      const steamId = usePlayerStore.getState().player?.steamid || '';
      const snap = await careerService.getSnapshot(steamId);

      // 检查快照是否有有效数据
      const hasData = snap.transactions.length > 0
        || snap.licenses.length > 0
        || snap.friends.length > 0
        || snap.playtime_summary.length > 0
        || snap.steam_apps.length > 0;

      if (!hasData) {
        console.warn('[useCareerList] Snapshot is empty, skipping rebuild');
        setRebuilding(false);
        return;
      }

      const result = await careerService.rebuild(snap);
      console.log(`[useCareerList] 后台重建完成: 新增 ${result.added}, 更新 ${result.updated}, 耗时 ${result.durationMs}ms`);

      // 重建完成后从缓存刷新数据
      await loadFromCache();
    } catch (err) {
      console.error('[useCareerList] Background rebuild failed:', err);
      setErrorMsg('后台数据同步失败，显示的是本地缓存数据');
    } finally {
      setRebuilding(false);
    }
  }, [loadFromCache]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const count = await loadFromCache();

      // 如果缓存为空，触发后台重建
      if (count === 0) {
        setInitPhase('rebuilding');
        await rebuildInBackground();
      }
      setInitPhase('ready');
    } catch (err) {
      console.error('[useCareerList] Failed to refresh:', err);
      setInitPhase('error');
      setErrorMsg('加载生涯数据失败');
    } finally {
      setLoading(false);
    }
  }, [loadFromCache, rebuildInBackground]);

  const rebuild = useCallback(async () => {
    setRebuilding(true);
    setErrorMsg(null);
    try {
      await careerService.ensureStoresReady();
      const steamId = usePlayerStore.getState().player?.steamid || '';
      const snap = await careerService.getSnapshot(steamId);
      const result = await careerService.rebuild(snap);
      console.log(`生涯报告重建完成: 新增 ${result.added}, 更新 ${result.updated}`);
      await loadFromCache();
    } catch (err) {
      console.error('[useCareerList] Failed to rebuild:', err);
      setErrorMsg('重建生涯数据失败');
    } finally {
      setRebuilding(false);
    }
  }, [loadFromCache]);

  // 监听 store 变化，触发 rebuild（带防抖）
  const rebuildTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerRebuild = useCallback(() => {
    if (rebuildTimer.current) clearTimeout(rebuildTimer.current);
    rebuildTimer.current = setTimeout(() => {
      rebuildInBackground();
    }, 3000); // 3s 防抖，避免频繁重建
  }, [rebuildInBackground]);

  useEffect(() => {
    const unsubTx = useTransactionStore.subscribe((state, prev) => {
      if (state.transactions.length !== prev.transactions.length) triggerRebuild();
    });
    const unsubF = useFriendsStore.subscribe((state, prev) => {
      if (state.friends.length !== prev.friends.length) triggerRebuild();
    });
    const unsubP = usePlaytimeStore.subscribe((state, prev) => {
      if (state.summaryRecords?.length !== prev.summaryRecords?.length) triggerRebuild();
    });
    const unsubL = useLocalGameStore.subscribe((state, prev) => {
      if (state.games.length !== prev.games.length) triggerRebuild();
    });

    return () => {
      unsubTx();
      unsubF();
      unsubP();
      unsubL();
      if (rebuildTimer.current) clearTimeout(rebuildTimer.current);
    };
  }, [triggerRebuild]);

  /**
   * 初次加载：本地优先策略
   *
   * 关键改进：不再等待 store 水合完成才加载缓存。
   * 直接从 Dexie career_cache 读取已缓存的生涯事件（毫秒级），
   * 有数据就立即渲染，然后在后台静默 rebuild。
   * 该加载策略与桌面端保持一致。
   */
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    let cancelled = false;

    (async () => {
      setInitPhase('loading-cache');
      setLoading(true);

      try {
        // 第一步：直接从 Dexie 缓存读取（不等待 store 水合，毫秒级）
        const count = await loadFromCache();

        if (cancelled) return;

        if (count > 0) {
          // 缓存有数据 → 立即渲染，不阻塞 UI
          setInitPhase('ready');
          setLoading(false);
          // 后台静默重建（不阻塞 UI）
          rebuildInBackground();
        } else {
          // 缓存为空 → 等待 store 水合后完整重建
          setInitPhase('rebuilding');
          setLoading(false);
          await rebuildInBackground();
          if (!cancelled) {
            setInitPhase('ready');
          }
        }
      } catch (err) {
        console.error('[useCareerList] Init failed:', err);
        if (!cancelled) {
          setInitPhase('error');
          setErrorMsg('初始化生涯数据失败');
          setLoading(false);
        }
      }
    })();

    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    events,
    stats,
    loading,
    rebuilding,
    hasMore,
    initPhase,
    errorMsg,
    loadMore,
    refresh,
    rebuild
  };
}
