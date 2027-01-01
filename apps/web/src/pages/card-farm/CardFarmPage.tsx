/**
 * 挂卡管理页面
 *
 * 展示可挂卡游戏列表、控制面板和日志面板。
 * 通过 TASK-006 的 IPC Hook 与 Rust 后端交互。
 *
 * 布局优化：
 * - 左侧标签页：挂卡日志 / 挂卡队列 / 挂卡设置
 * - 右侧主区域：游戏列表 + 控制面板
 * - 支持队列管理、并发设置、自动轮换
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CreditCard,
  RefreshCw,
  AlertCircle,
  Monitor,
  Activity,
  List,
  Settings,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Loader2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';

import { isTauri, getTauriInvoke } from '../../lib/tauri';
import { useIdleStore } from '../../store/idleStore';
import { useGameStore, useCardPriceStore } from '../../store';
import { useIdleControl } from '../../hooks/useIdleControl';
import { SteamClient } from '../../services/steam-client';
import { createApiTransport } from '../../lib/api-transport';
import { createConfigStorage } from '../../lib/config-storage';
import { buildBadgeMap, buildFarmableGame } from '@steam/steamkit';
import type { FarmableGame, SteamOwnedGame, SteamBadgesResponse } from '@steam/steamkit';
import type { SteamBadge } from '@steam/steamkit/types';
import type { FarmableGameRecord } from '../../types/farmable-game';

import { FarmableGameCard } from './FarmableGameCard';
import { IdleControlPanel } from './IdleControlPanel';
import { IdleLogPanel } from './IdleLogPanel';
import { IdleQueuePanel } from './IdleQueuePanel';
import { IdleSettingsPanel } from './IdleSettingsPanel';

type SortOption = 'remaining-desc' | 'remaining-asc' | 'playtime-asc' | 'playtime-desc';
type LeftTab = 'logs' | 'queue' | 'settings';

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'remaining-desc', label: '剩余卡牌数（多→少）' },
  { value: 'remaining-asc', label: '剩余卡牌数（少→多）' },
  { value: 'playtime-asc', label: '游玩时长（短→长）' },
  { value: 'playtime-desc', label: '游玩时长（长→短）' },
];

const LEFT_TABS: { value: LeftTab; label: string; icon: typeof Activity }[] = [
  { value: 'logs', label: '挂卡日志', icon: Activity },
  { value: 'queue', label: '挂卡队列', icon: List },
  { value: 'settings', label: '挂卡设置', icon: Settings },
];

// 缓存有效期（1小时）
const CACHE_VALIDITY_SECONDS = 3600;

// 徽章 API 内存缓存 TTL（30 分钟）
const BADGES_CACHE_TTL_MS = 30 * 60 * 1000;

// 模块级内存缓存：避免同一会话内重复调用 getBadges
let _badgesCache: { data: SteamBadgesResponse; timestamp: number } | null = null;

// 分页配置
const PAGE_SIZE = 18; // 每页 18 张卡片（3列 x 6行）

/** 从 SQLite badges_cache 表重建 SteamBadgesResponse（仅含挂卡所需字段） */
async function loadBadgesFromSQLite(steamId: string): Promise<SteamBadgesResponse | null> {
  if (!isTauri()) return null;
  try {
    const invoke = await getTauriInvoke();
    if (!invoke) return null;
    const records = await invoke('db_get_badges', { ownerSteamId: steamId }) as Array<{
      app_id: number; badge_id: number; level: number;
      completion_time?: number; is_completed: boolean;
    }> | null;
    if (!records || records.length === 0) return null;
    // 重建 SteamBadge 数组（xp/scarcity 在挂卡场景不使用，填 0）
    const badges: SteamBadge[] = records.map((r: {
      app_id: number; badge_id: number; level: number; completion_time?: number;
    }) => ({
      badgeid: r.badge_id,
      appid: r.app_id,
      level: r.level,
      completion_time: r.completion_time,
      xp: 0,
      scarcity: 0,
    }));
    console.info(`[CardFarm] 从 SQLite 加载 ${badges.length} 条徽章缓存`);
    return { badges, player_xp: 0, player_level: 0, player_xp_needed_to_level_up: 0, player_xp_needed_current_level: 0 };
  } catch {
    return null;
  }
}

// 将 FarmableGameRecord（snake_case 来自 Rust）转换为 FarmableGame 格式
function recordToFarmableGame(record: FarmableGameRecord): FarmableGame {
  return {
    appid: record.app_id,
    name: record.name,
    playtime_forever: record.playtime_forever,
    card_drop_remaining: record.card_drop_remaining,
    card_drop_total: record.card_drop_total,
    badge_level: record.badge_level,
    is_farmable: record.is_farmable,
    estimated_time_remaining: 0,
    img_icon_url: '',
  };
}

// 将 FarmableGame 转换为 FarmableGameRecord 格式（snake_case 以匹配 Rust 端 serde 反序列化）
function farmableGameToRecord(game: FarmableGame, steamId: string) {
  return {
    id: 0,
    app_id: game.appid,
    name: game.name,
    playtime_forever: game.playtime_forever,
    card_drop_remaining: game.card_drop_remaining,
    card_drop_total: game.card_drop_total,
    badge_level: game.badge_level,
    badge_progress: 0,
    is_farmable: game.is_farmable,
    last_played: 0,
    last_updated: Date.now(),
    steam_id: steamId,
  };
}

export default function CardFarmPage() {
  const [games, setGames] = useState<FarmableGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('remaining-desc');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [activeLeftTab, setActiveLeftTab] = useState<LeftTab>('logs');
  const [cacheStatus, setCacheStatus] = useState<'fresh' | 'stale' | 'empty' | 'loading'>('empty');
  const [, setBackgroundRefreshing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const cacheStatusRef = useRef<'fresh' | 'stale' | 'empty' | 'loading'>('empty');

  // 卡牌价格同步 AbortController 引用
  const cardPriceAbortRef = useRef<AbortController | null>(null);

  const {
    currentAppId,
    idleQueue,
    idleSettings,
    activeAppIds,
    setActiveGames,
    addLog,
  } = useIdleStore();
  const { startIdle, stopIdle, startBatch, loading: controlling } = useIdleControl();

  // 卡牌价格 Store
  const cardPriceSyncing = useCardPriceStore((s) => s.isSyncing);
  const cardPriceProgress = useCardPriceStore((s) => s.syncProgress);
  const syncCardPrices = useCardPriceStore((s) => s.syncBatchGames);
  const syncSingleCardPrice = useCardPriceStore((s) => s.syncSingleGame);

  // 轮换定时器引用
  const rotateTimerRef = useRef<number | null>(null);
  const rotateIndexRef = useRef(0);

  // 同步 cacheStatus ref
  useEffect(() => {
    cacheStatusRef.current = cacheStatus;
  }, [cacheStatus]);

  // 从数据库缓存加载可挂卡游戏
  const loadFromCache = useCallback(async (steamId: string): Promise<FarmableGame[] | null> => {
    if (!isTauri()) return null;
    
    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return null;
      
      // 检查缓存时间
      const cacheTime = (await invoke('db_get_farmable_games_cache_time', { steamId })) as number | null | undefined;
      
      if (cacheTime == null) {
        setCacheStatus('empty');
        return null;
      }
      
      const now = Date.now() / 1000;
      const isStale = (now - cacheTime) > CACHE_VALIDITY_SECONDS;
      
      if (isStale) {
        setCacheStatus('stale');
      } else {
        setCacheStatus('fresh');
      }
      
      // 从数据库获取缓存数据
      const records = (await invoke('db_get_farmable_games', { steamId })) as FarmableGameRecord[];
      
      if (records.length === 0) {
        setCacheStatus('empty');
        return null;
      }
      
      return records.map(recordToFarmableGame);
    } catch (err) {
      console.error('[CardFarm] 加载缓存失败:', err);
      return null;
    }
  }, []);

  // 从 API 加载并保存到数据库
  const loadFromApiAndCache = useCallback(async (apiKey: string, steamId: string): Promise<FarmableGame[]> => {
    const client = new SteamClient({
      apiKey,
      steamId,
      transport: isTauri() ? createApiTransport() : undefined,
    });

    // 优先使用 gameStore 中的缓存游戏数据
    const { games: cachedGames } = useGameStore.getState();

    let ownedGames: SteamOwnedGame[];

    if (cachedGames.length > 0) {
      ownedGames = cachedGames.map((g) => ({
        appid: g.appId,
        name: g.name?.cn || g.name?.en || `App ${g.appId}`,
        playtime_forever: g.playtime || 0,
        img_icon_url: '',
        rtime_last_played: 0,
        has_community_visible_stats: true,
      }));
      console.info(`[CardFarm] 使用 gameStore 缓存数据：${ownedGames.length} 款游戏`);
    } else {
      console.warn('[CardFarm] gameStore 无缓存，降级到 API 直接获取');
      ownedGames = await client.getOwnedGames();
    }

    // 获取徽章数据（三级缓存：内存 → SQLite → API）
    let badgesResp: SteamBadgesResponse;
    const now = Date.now();

    if (_badgesCache && (now - _badgesCache.timestamp) < BADGES_CACHE_TTL_MS) {
      // 1. 内存缓存命中
      badgesResp = _badgesCache.data;
      console.info(`[CardFarm] 使用内存徽章缓存（${Math.round((now - _badgesCache.timestamp) / 1000)}s 前）`);
    } else {
      // 2. 尝试 SQLite 缓存
      const sqliteBadges = await loadBadgesFromSQLite(steamId);
      if (sqliteBadges && sqliteBadges.badges.length > 0) {
        badgesResp = sqliteBadges;
        _badgesCache = { data: sqliteBadges, timestamp: now };
        console.info(`[CardFarm] 使用 SQLite 徽章缓存（${sqliteBadges.badges.length} 条）`);
      } else {
        // 3. 回退到 API 调用
        console.info('[CardFarm] 调用 getBadges API...');
        try {
          badgesResp = await client.getBadges();
          // 更新内存缓存
          _badgesCache = { data: badgesResp, timestamp: now };
          // 保存到 SQLite
          if (isTauri() && badgesResp.badges.length > 0) {
            try {
              const invoke = await getTauriInvoke();
              if (invoke) {
                const badgeRecords = badgesResp.badges
                  .filter((b) => b.appid)
                  .map((b) => ({
                    id: 0,
                    app_id: b.appid!,
                    badge_id: b.badgeid,
                    owner_steam_id: steamId,
                    level: b.level,
                    progress: b.completion_time ? 1.0 : 0.0,
                    completion_time: b.completion_time || null,
                    badge_type: null,
                    is_completed: !!b.completion_time,
                    last_updated: now,
                  }));
                await invoke('db_sync_badges', { ownerSteamId: steamId, badges: badgeRecords });
              }
            } catch (err) {
              console.warn('[CardFarm] 保存徽章 SQLite 缓存失败:', err);
            }
          }
        } catch (err) {
          // API 失败时最终降级：使用空 badge map（仍可展示游戏列表，只是卡牌进度不准）
          console.error('[CardFarm] getBadges API 失败，降级为空徽章数据:', err);
          badgesResp = { badges: [], player_xp: 0, player_level: 0, player_xp_needed_to_level_up: 0, player_xp_needed_current_level: 0 };
        }
      }
    }

    // 组合游戏数据 + 徽章数据
    const badgeMap = buildBadgeMap(badgesResp.badges);
    const farmableGames: FarmableGame[] = [];

    for (const game of ownedGames) {
      const badge = badgeMap.get(game.appid);
      const farmable = buildFarmableGame(game, badge);
      if (farmable.is_farmable) {
        farmableGames.push(farmable);
      }
    }

    farmableGames.sort((a, b) => b.card_drop_remaining - a.card_drop_remaining);

    // 保存到数据库
    if (isTauri() && farmableGames.length > 0) {
      try {
        const invoke = await getTauriInvoke();
        if (invoke) {
          const records = farmableGames.map(g => farmableGameToRecord(g, steamId));
          await invoke('db_sync_farmable_games', { steamId, games: records });
          console.info(`[CardFarm] 已缓存 ${farmableGames.length} 款可挂卡游戏到数据库`);
        }
      } catch (err) {
        console.error('[CardFarm] 保存缓存失败:', err);
      }
    }

    return farmableGames;
  }, []);

  const loadGames = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const storage = createConfigStorage();
      const stored = await storage.get<Record<string, unknown>>('app-settings');

      // 兼容新版分组式和旧版平铺式
      let apiKey: string | undefined;
      let steamId: string | undefined;
      if (stored?.steam && typeof stored.steam === 'object') {
        const steam = stored.steam as Record<string, unknown>;
        apiKey = typeof steam.apiKey === 'string' ? steam.apiKey : undefined;
        steamId = typeof steam.steamId === 'string' ? steam.steamId : undefined;
      } else {
        apiKey = typeof stored?.steamApiKey === 'string' ? stored.steamApiKey : undefined;
        steamId = typeof stored?.steamId === 'string' ? stored.steamId : undefined;
      }

      if (!apiKey || !steamId) {
        setHasApiKey(false);
        setLoading(false);
        return;
      }

      setHasApiKey(true);

      // 1. 先尝试从数据库缓存加载
      const cachedGames = await loadFromCache(steamId);
      
      if (cachedGames && cachedGames.length > 0) {
        // 有缓存，直接使用
        setGames(cachedGames);
        setLoading(false);
        
        // 如果缓存过期，后台静默刷新（使用 ref 避免依赖循环）
        if (cacheStatusRef.current === 'stale') {
          setBackgroundRefreshing(true);
          try {
            const freshGames = await loadFromApiAndCache(apiKey, steamId);
            setGames(freshGames);
            setCacheStatus('fresh');
          } catch (err) {
            console.error('[CardFarm] 后台刷新失败:', err);
          } finally {
            setBackgroundRefreshing(false);
          }
        }
        return;
      }

      // 2. 无缓存或缓存为空，从 API 加载
      setCacheStatus('loading');
      const farmableGames = await loadFromApiAndCache(apiKey, steamId);
      setGames(farmableGames);
      setCacheStatus('fresh');
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载可挂卡游戏失败');
    } finally {
      setLoading(false);
    }
  }, [loadFromCache, loadFromApiAndCache]);

  useEffect(() => {
    void loadGames();
  }, [loadGames]);

  // 队列 AppID 集合（O(1) 查找）
  const queueAppIdSet = useMemo(() => {
    return new Set(idleQueue.map((item) => item.appid));
  }, [idleQueue]);

  const sortedGames = useMemo(() => {
    const sorted = [...games];
    switch (sortBy) {
      case 'remaining-desc':
        sorted.sort((a, b) => b.card_drop_remaining - a.card_drop_remaining);
        break;
      case 'remaining-asc':
        sorted.sort((a, b) => a.card_drop_remaining - b.card_drop_remaining);
        break;
      case 'playtime-asc':
        sorted.sort((a, b) => a.playtime_forever - b.playtime_forever);
        break;
      case 'playtime-desc':
        sorted.sort((a, b) => b.playtime_forever - a.playtime_forever);
        break;
    }
    return sorted;
  }, [games, sortBy]);

  // 分页计算
  const totalPages = Math.max(1, Math.ceil(sortedGames.length / PAGE_SIZE));
  const pagedGames = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return sortedGames.slice(start, start + PAGE_SIZE);
  }, [sortedGames, currentPage]);

  // 排序或数据变化时重置页码
  useEffect(() => {
    setCurrentPage(1);
  }, [sortBy, games.length]);

  // 启动轮换定时器
  const startRotateTimer = useCallback(() => {
    if (rotateTimerRef.current) {
      clearInterval(rotateTimerRef.current);
    }

    rotateTimerRef.current = window.setInterval(() => {
      const { idleQueue: currentQueue, idleSettings: currentSettings } = useIdleStore.getState();

      if (currentQueue.length <= currentSettings.maxConcurrent) {
        // 队列长度不超过并发数，不需要轮换
        return;
      }

      // 计算下一批游戏
      rotateIndexRef.current =
        (rotateIndexRef.current + currentSettings.maxConcurrent) % currentQueue.length;

      const nextBatch: number[] = [];
      for (let i = 0; i < currentSettings.maxConcurrent; i++) {
        const idx = (rotateIndexRef.current + i) % currentQueue.length;
        nextBatch.push(currentQueue[idx].appid);
      }

      setActiveGames(nextBatch);
      addLog({
        type: 'info',
        message: `Rotated to games: ${nextBatch.join(', ')} (interval: ${currentSettings.switchInterval}s)`,
      });

      // 注意：实际的游戏切换需要 Rust 后端支持
      // 这里只是更新前端状态，实际切换逻辑需要调用 IPC 命令
    }, idleSettings.switchInterval * 1000);
  }, [idleSettings.switchInterval, setActiveGames, addLog]);

  // 停止轮换定时器
  const stopRotateTimer = useCallback(() => {
    if (rotateTimerRef.current) {
      clearInterval(rotateTimerRef.current);
      rotateTimerRef.current = null;
    }
  }, []);

  // 开始队列挂卡
  const handleStartQueue = useCallback(async () => {
    if (idleQueue.length === 0) return;

    try {
      const storage = createConfigStorage();
      const stored = await storage.get<Record<string, unknown>>('app-settings');

      // 兼容新版分组式和旧版平铺式
      let apiKey: string | undefined;
      let steamId: string | undefined;
      if (stored?.steam && typeof stored.steam === 'object') {
        const steam = stored.steam as Record<string, unknown>;
        apiKey = typeof steam.apiKey === 'string' ? steam.apiKey : undefined;
        steamId = typeof steam.steamId === 'string' ? steam.steamId : undefined;
      } else {
        apiKey = typeof stored?.steamApiKey === 'string' ? stored.steamApiKey : undefined;
        steamId = typeof stored?.steamId === 'string' ? stored.steamId : undefined;
      }

      // 获取队列中的前 N 个游戏
      const queueSlice = idleQueue.slice(0, idleSettings.maxConcurrent);
      const appids = queueSlice.map((g) => g.appid);

      await startBatch(appids, { steamId, apiKey });

      useIdleStore.getState().markBatchStarted(appids);
      setActiveGames(appids);

      addLog({
        type: 'info',
        message: `Started queue idle for ${appids.length} games (max concurrent: ${idleSettings.maxConcurrent})`,
      });

      // 如果启用自动轮换，启动定时器
      if (idleSettings.autoRotate && idleQueue.length > idleSettings.maxConcurrent) {
        startRotateTimer();
      }
    } catch {
      // Error handled by useIdleControl
    }
  }, [idleQueue, idleSettings, startBatch, setActiveGames, addLog, startRotateTimer]);

  // 组件卸载时清理定时器
  useEffect(() => {
    return () => {
      stopRotateTimer();
    };
  }, [stopRotateTimer]);

  const handleStartSingle = useCallback(
    async (appid: number) => {
      try {
        await startIdle(appid);
        useIdleStore.getState().markSingleStarted(appid);
      } catch {
        // Error handled by useIdleControl
      }
    },
    [startIdle],
  );

  const handleStopSingle = useCallback(
    async (appid: number) => {
      try {
        await stopIdle(appid);
        useIdleStore.getState().markStopped(appid);
      } catch {
        // Error handled by useIdleControl
      }
    },
    [stopIdle],
  );

  const handleStartBatch = useCallback(async () => {
    const appids = sortedGames.map((g) => g.appid);
    if (appids.length === 0) return;

    try {
      const storage = createConfigStorage();
      const stored = await storage.get<Record<string, unknown>>('app-settings');

      // 兼容新版分组式和旧版平铺式
      let apiKey: string | undefined;
      let steamId: string | undefined;
      if (stored?.steam && typeof stored.steam === 'object') {
        const steam = stored.steam as Record<string, unknown>;
        apiKey = typeof steam.apiKey === 'string' ? steam.apiKey : undefined;
        steamId = typeof steam.steamId === 'string' ? steam.steamId : undefined;
      } else {
        apiKey = typeof stored?.steamApiKey === 'string' ? stored.steamApiKey : undefined;
        steamId = typeof stored?.steamId === 'string' ? stored.steamId : undefined;
      }

      await startBatch(appids, { steamId, apiKey });
      useIdleStore.getState().markBatchStarted(appids);
    } catch {
      // Error handled by useIdleControl
    }
  }, [sortedGames, startBatch]);

  // 同步卡牌市场价格（批量）
  const handleSyncCardPrices = useCallback(async () => {
    const appIds = games.map((g) => g.appid);
    if (appIds.length === 0) return;

    // 取消上一次同步
    cardPriceAbortRef.current?.abort();
    const controller = new AbortController();
    cardPriceAbortRef.current = controller;

    addLog({
      type: 'info',
      message: `开始同步 ${appIds.length} 个游戏的卡牌市场价格...`,
    });

    try {
      await syncCardPrices(appIds, {
        signal: controller.signal,
        delayMs: 2000,
      });
      addLog({
        type: 'info',
        message: '卡牌市场价格同步完成',
      });
    } catch (err) {
      if (controller.signal.aborted) {
        addLog({ type: 'info', message: '卡牌市场价格同步已取消' });
      } else {
        addLog({
          type: 'error',
          message: `卡牌市场价格同步失败: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
  }, [games, syncCardPrices, addLog]);

  // 取消卡牌价格同步
  const handleCancelCardPriceSync = useCallback(() => {
    cardPriceAbortRef.current?.abort();
  }, []);

  // 同步单个游戏的卡牌价格
  const handleSyncSingleCardPrice = useCallback(async (appId: number) => {
    try {
      await syncSingleCardPrice(appId, { force: true });
      addLog({ type: 'info', message: `App ${appId} 卡牌价格已更新` });
    } catch (err) {
      addLog({
        type: 'error',
        message: `App ${appId} 卡牌价格同步失败: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }, [syncSingleCardPrice, addLog]);

  // 组件卸载时取消进行中的同步
  useEffect(() => {
    return () => {
      cardPriceAbortRef.current?.abort();
    };
  }, []);

  const isDesktopOnly = !isTauri();

  return (
    <div className="space-y-6">
      {/* 页面标题 */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15">
            <CreditCard size={20} className="text-emerald-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">卡牌挂卡</h1>
            <p className="text-sm text-muted-foreground">
              管理 Steam 游戏卡牌掉落，自动挂卡收集
            </p>
          </div>
        </div>
      </motion.div>

      {/* 桌面应用提示 */}
      {isDesktopOnly && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex items-center gap-3 rounded-lg border border-amber-500/20 bg-amber-500/10 p-4"
        >
          <Monitor size={20} className="flex-shrink-0 text-amber-400" />
          <div>
            <p className="font-medium text-amber-300">桌面应用功能</p>
            <p className="text-sm text-amber-400/80">
              挂卡控制功能仅在 Tauri 桌面应用中可用。游戏列表仍可浏览，但无法启动挂卡。
            </p>
          </div>
        </motion.div>
      )}

      {/* API Key 未配置提示 */}
      {!loading && !hasApiKey && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex items-center gap-3 rounded-lg border border-red-500/20 bg-red-500/10 p-4"
        >
          <AlertCircle size={20} className="flex-shrink-0 text-red-400" />
          <div>
            <p className="font-medium text-red-300">未配置 API Key</p>
            <p className="text-sm text-red-400/80">
              请先在{' '}
              <a href="/settings" className="underline hover:text-red-300">
                设置页面
              </a>{' '}
              配置 Steam API Key 和 Steam ID。
            </p>
          </div>
        </motion.div>
      )}

      {/* 控制面板 */}
      {hasApiKey && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
        >
          <IdleControlPanel
            onStartBatch={handleStartBatch}
            loading={controlling}
            disabled={isDesktopOnly}
          />
        </motion.div>
      )}

      {/* 主内容区域：左右布局 */}
      {hasApiKey && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.2 }}
          className="flex flex-col gap-6 lg:flex-row"
        >
          {/* 左侧：标签页区域 - 固定不动 */}
          <div className="w-full lg:w-96 lg:flex-shrink-0 lg:sticky lg:top-6 lg:self-start">
            {/* 标签页切换 */}
            <div className="mb-3 flex rounded-xl border border-border bg-card p-1">
              {LEFT_TABS.map((tab) => (
                <button
                  key={tab.value}
                  onClick={() => setActiveLeftTab(tab.value)}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    activeLeftTab === tab.value
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <tab.icon size={14} />
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              ))}
            </div>

            {/* 标签页内容 */}
            <div className="min-h-[400px]">
              {activeLeftTab === 'logs' && <IdleLogPanel />}
              {activeLeftTab === 'queue' && (
                <IdleQueuePanel onStartQueue={handleStartQueue} disabled={isDesktopOnly} />
              )}
              {activeLeftTab === 'settings' && <IdleSettingsPanel disabled={isDesktopOnly} />}
            </div>
          </div>

          {/* 右侧：游戏列表 - 单独滚动 */}
          <div className="flex-1 min-w-0 lg:max-h-[calc(100vh-200px)] lg:overflow-y-auto lg:pr-2">
            {/* 排序选择器 - 固定在顶部 */}
            <div className="mb-4 flex items-center gap-3 sticky top-0 bg-background z-10 pb-2">
              <span className="text-sm text-muted-foreground">排序方式：</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button
                onClick={loadGames}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                刷新
              </button>

              {/* 同步卡牌市场价格按钮 */}
              {sortedGames.length > 0 && (
                <button
                  onClick={cardPriceSyncing ? handleCancelCardPriceSync : handleSyncCardPrices}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors',
                    cardPriceSyncing
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                  title={cardPriceSyncing ? '点击取消同步' : '从 Steam 社区市场获取卡牌价格'}
                >
                  {cardPriceSyncing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <TrendingUp size={14} />
                  )}
                  {cardPriceSyncing ? '取消' : '同步卡牌价格'}
                </button>
              )}
            </div>

            {/* 卡牌价格同步进度条 */}
            {cardPriceSyncing && cardPriceProgress && (
              <div className="mb-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-amber-400">{cardPriceProgress.message}</span>
                  <span className="text-muted-foreground">
                    {cardPriceProgress.done}/{cardPriceProgress.total}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all duration-300"
                    style={{
                      width: `${cardPriceProgress.total > 0
                        ? Math.round((cardPriceProgress.done / cardPriceProgress.total) * 100)
                        : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* 游戏列表 */}
            {loading ? (
              <div className="flex h-64 items-center justify-center">
                <div className="flex flex-col items-center gap-3">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-emerald-500" />
                  <p className="text-sm text-muted-foreground">加载可挂卡游戏...</p>
                </div>
              </div>
            ) : error ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-red-500/30">
                <AlertCircle size={40} className="text-red-400/40" />
                <p className="mt-3 text-sm text-red-400">{error}</p>
                <button
                  onClick={loadGames}
                  className="mt-3 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-400 transition-colors hover:bg-red-500/20"
                >
                  重试
                </button>
              </div>
            ) : !hasApiKey ? null : sortedGames.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-border">
                <CreditCard size={40} className="text-muted-foreground/40" />
                <p className="mt-3 text-sm text-muted-foreground">暂无可挂卡游戏</p>
                <p className="mt-1 text-xs text-muted-foreground/60">
                  所有游戏卡牌已收集完成，或未拥有带交易卡牌的游戏
                </p>
              </div>
            ) : (
              <>
                <p className="mb-4 text-sm text-muted-foreground">
                  共 {sortedGames.length} 款可挂卡游戏
                  {idleQueue.length > 0 && (
                    <span className="ml-2 text-emerald-400">
                      · 队列中 {idleQueue.length} 款
                    </span>
                  )}
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {pagedGames.map((game) => (
                    <FarmableGameCard
                      key={game.appid}
                      game={game}
                      isIdling={currentAppId === game.appid || activeAppIds.includes(game.appid)}
                      isInQueue={queueAppIdSet.has(game.appid)}
                      onStart={handleStartSingle}
                      onStop={handleStopSingle}
                      onSyncCardPrice={handleSyncSingleCardPrice}
                      cardPriceSyncing={cardPriceSyncing}
                      disabled={isDesktopOnly || controlling}
                    />
                  ))}
                </div>

                {/* 分页控制 */}
                {totalPages > 1 && (
                  <div className="mt-6 flex items-center justify-center gap-2">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage <= 1}
                      className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft size={14} />
                      上一页
                    </button>
                    <span className="min-w-[100px] text-center text-sm text-muted-foreground">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={currentPage >= totalPages}
                      className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      下一页
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
}
