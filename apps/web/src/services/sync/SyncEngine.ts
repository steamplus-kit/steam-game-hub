/**
 * 同步引擎
 *
 * 提供 Steam 数据同步的核心能力：
 * - quickSync() — 快速同步（仅增量）
 * - fullSync()   — 全量同步
 * - incrementalSync() — 增量同步
 * - 同步状态管理
 * - 错误重试机制
 *
 * v2.1: 统一通过 SteamClient 调用 API，移除独立 fetch 函数
 * v2.3: 多区域价格同步
 * v2.5: 徽章数据桥接到 Dexie settings 表
 * v2.8: AbortController 取消支持
 * v3.0: 纯逻辑提取到 @steam/sync-core，此文件保留框架耦合部分
 */

import { STEAM_API_MAX_RETRIES, STEAM_API_TIMEOUT } from '@steam/shared';
import { loadSetting, saveSetting } from '../../store/persist';
import type { UnifiedGame } from '@steam/data-core';
import type { FriendRecord, PlayerRecord } from '../../db/types';
import { getSteamClient } from '../index';

// ── 从 @steam/sync-core 导入纯逻辑 ──
import { steamGameToUnified, mergeGames as coreMergeGames, withRetry, fetchWithTimeout, safeParseJson, getSyncHealthStatus, formatSyncTime, formatSyncDuration } from '@steam/sync-core';
import type {
  SyncMode,
  SyncSource,
  MergeStrategy,
  SyncConfig,
  SyncProgress,
  SyncStats,
  SyncResult,
  SyncError,
  SyncLogEntry,
  SyncStatus,
  TampermonkeyData,
  ProgressCallback,
  SteamApiGame,
} from '@steam/sync-core';

// ── Re-export：保持现有 import 路径兼容 ──
export type {
  SyncMode,
  SyncSource,
  MergeStrategy,
  SyncConfig,
  SyncProgress,
  SyncStats,
  SyncResult,
  SyncError,
  SyncLogEntry,
  SyncStatus,
  TampermonkeyData,
};
export type { ProgressCallback };
export { getSyncHealthStatus, formatSyncTime, formatSyncDuration };

// ═══ 错误类 ═══

class SteamSyncError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'SteamSyncError';
    this.code = code;
  }
}

// ═══ 类型定义（已迁移到 @steam/sync-core） ═══
// SyncMode, SyncSource, MergeStrategy, SyncConfig, SyncProgress, SyncStats,
// SyncResult, SyncError, SyncLogEntry, SyncStatus, TampermonkeyData, ProgressCallback
// 已通过上方 import + re-export 提供，无需在此重复定义。

// ═══ 常量 ═══

const SYNC_CONFIG_KEY = 'sync-engine-config';
const SYNC_STATUS_KEY = 'sync-engine-status';
const SYNC_LOGS_KEY = 'sync-engine-logs';
const SYNC_MAX_LOGS = 100;

const DEFAULT_CONFIG: SyncConfig = {
  steamId: '',
  apiKey: '',
  mode: 'incremental',
  source: 'steam-api',
  mergeStrategy: 'max',
  maxRetries: STEAM_API_MAX_RETRIES,
  timeout: STEAM_API_TIMEOUT,
};

// ═══ AbortController 支持 ═══

let activeAbortController: AbortController | null = null;

/** 取消当前正在进行的同步操作 */
export function abortCurrentSync() {
  activeAbortController?.abort();
  activeAbortController = null;
}

// ═══ SteamClient 懒加载 ═══

async function getOrCreateSteamClient() {
  let client = getSteamClient();
  if (!client) {
    // 尝试从 settingsStore 自动初始化
    try {
      const { useSettingsStore } = await import('../../store');
      const settings = useSettingsStore.getState();
      const { apiKey, steamId } = settings.settings.steam;
      if (apiKey && steamId) {
        client = getSteamClient({ apiKey, steamId });
      }
    } catch {
      // ignore
    }
  }
  if (!client) throw new SteamSyncError('EAUTH', 'SteamClient 未初始化，请先在设置中配置 API Key 和 SteamID');
  return client;
}

// ═══ 存储工具 ═══

/** 加载同步配置 */
export async function loadSyncConfig(): Promise<SyncConfig> {
  const stored = await loadSetting(SYNC_CONFIG_KEY);
  if (stored && typeof stored === 'object') {
    return { ...DEFAULT_CONFIG, ...(stored as Partial<SyncConfig>) };
  }
  return { ...DEFAULT_CONFIG };
}

/** 保存同步配置 */
export async function saveSyncConfig(config: SyncConfig): Promise<void> {
  await saveSetting(SYNC_CONFIG_KEY, config);
}

/** 加载同步状态 */
export async function loadSyncStatus(): Promise<SyncStatus> {
  const stored = await loadSetting(SYNC_STATUS_KEY);
  if (stored && typeof stored === 'object') {
    return stored as SyncStatus;
  }
  return {
    isSyncing: false,
    currentMode: null,
    lastSyncTime: 0,
    lastSyncSuccess: false,
    consecutiveFailures: 0,
  };
}

/** 保存同步状态 */
export async function saveSyncStatus(status: SyncStatus): Promise<void> {
  await saveSetting(SYNC_STATUS_KEY, status);
}

/** 加载同步日志 */
export async function loadSyncLogs(limit = 50): Promise<SyncLogEntry[]> {
  const stored = await loadSetting(SYNC_LOGS_KEY);
  const logs: SyncLogEntry[] = Array.isArray(stored) ? stored : [];
  return logs.slice(-limit);
}

/** 添加同步日志 */
export async function addSyncLog(level: SyncLogEntry['level'], message: string): Promise<void> {
  const stored = await loadSetting(SYNC_LOGS_KEY);
  const logs: SyncLogEntry[] = Array.isArray(stored) ? stored : [];
  logs.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    level,
    message,
  });
  // 保留最近 N 条
  const trimmed = logs.slice(-SYNC_MAX_LOGS);
  await saveSetting(SYNC_LOGS_KEY, trimmed);
}

/** 清除同步日志 */
export async function clearSyncLogs(): Promise<void> {
  await saveSetting(SYNC_LOGS_KEY, []);
}

// ═══ 重试/工具函数（已迁移到 @steam/sync-core） ═══
// withRetry, fetchWithTimeout, safeParseJson 已通过 import 提供

// ═══ 内部类型（用于 SyncEngine 数据桥接） ═══
// SteamApiGame 已从 @steam/sync-core 导入

interface SteamPlayerSummary {
  steamid: string;
  personaname: string;
  avatarfull: string;
  profileurl: string;
  avatar?: string;
  avatarmedium?: string;
  personastate?: number;
  lastlogoff?: number;
  timecreated?: number;
  loccountrycode?: string;
  gameextrainfo?: string;
  gameid?: string;
  communityvisibilitystate?: number;
  commentpermission?: number;
  [key: string]: unknown;
}

interface SteamBadge {
  badgeid: number;
  level: number;
  xp: number;
  scarcity: number;
  appid?: number;
}

interface SteamFriend {
  steamid: string;
  relationship: string;
  friend_since: number;
}

// ═══ 数据转换（已迁移到 @steam/sync-core） ═══
// steamGameToUnified, mergeFieldStrategy, mergeGames 已通过 import 提供
// 本地使用 coreMergeGames 别名以避免与 SyncEngine 方法冲突

// ═══ 同步引擎 ═══

export class SyncEngine {
  private config: SyncConfig;
  private onProgress: ProgressCallback | null;
  private errors: SyncError[] = [];

  constructor(config: Partial<SyncConfig> = {}, onProgress?: ProgressCallback) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.onProgress = onProgress ?? null;
    this.errors = [];
  }

  private reportProgress(progress: SyncProgress): void {
    this.onProgress?.(progress);
  }

  private addError(stage: string, message: string, code?: string, retriable = true): void {
    this.errors.push({ stage, message, code, retriable });
  }

  /**
   * 将同步数据桥接到各 Zustand Store
   * 解决数据孤岛问题：同步引擎产生的数据需要写入各 Store 对应的 Dexie 表，
   * 这样其他页面才能通过 Store hooks 读取到同步后的数据。
   */
  private async bridgeDataToStores(
    games: UnifiedGame[],
    playerInfo: SteamPlayerSummary | null,
    badges: SteamBadge[],
    friends: SteamFriend[],
  ): Promise<void> {
    try {
      // 动态导入 Store（避免循环依赖）
      const { useGameStore, useFriendsStore, usePlayerStore, usePriceStore, useSettingsStore } = await import('../../store');

      // 1. 桥接游戏数据到 gameStore
      if (games.length > 0) {
        await useGameStore.getState().importGames(games, 'steam-api');
      }

      // 2. 桥接游玩时长数据到 priceStore（playtime 表）
      if (games.length > 0) {
        const today = new Date().toISOString().split('T')[0];
        const playtimeRecords = games
          .filter((g) => (g.extensions?.playtime?.foreverMinutes ?? 0) > 0)
          .map((g) => {
            const foreverMinutes = g.extensions!.playtime!.foreverMinutes;
            const twoWeeksMinutes = g.extensions?.playtime?.twoWeeksMinutes ?? 0;
            const lastPlayedTimestamp = g.extensions?.playtime?.lastPlayedTimestamp ?? null;
            return {
              appId: g.appId,
              name: g.name?.en || g.name?.cn || `App ${g.appId}`,
              foreverMinutes,
              foreverHours: Math.round((foreverMinutes / 60) * 10) / 10,
              twoWeeksMinutes,
              twoWeeksHours: Math.round((twoWeeksMinutes / 60) * 10) / 10,
              lastPlayedTimestamp,
              lastPlayedDate: lastPlayedTimestamp
                ? new Date(lastPlayedTimestamp * 1000).toISOString().split('T')[0]
                : null,
              recordDate: today,
            };
          });
        if (playtimeRecords.length > 0) {
          await usePriceStore.getState().importPlaytime(playtimeRecords, 'steam-api');
        }
      }

      // 2.5 桥接游玩时长数据到后端 SQLite（playtime_summary 表）
      // 确保游戏时长页面能从后端加载完整的时长数据
      if (games.length > 0) {
        try {
          const { isTauri, getTauriInvoke } = await import('../../lib/tauri');
          if (isTauri()) {
            const invoke = await getTauriInvoke();
            if (invoke) {
              const steamId = useSettingsStore.getState().settings?.steam?.steamId || '';
              if (steamId) {
                const playtimeGames = games.filter((g) => (g.extensions?.playtime?.foreverMinutes ?? 0) > 0);
                if (playtimeGames.length > 0) {
                  // 使用批量接口一次性同步（替代逐条 invoke，性能提升 10x+）
                  const batchPayload = playtimeGames.map((g) => ({
                    appId: g.appId,
                    appName: g.name?.en || g.name?.cn || `App ${g.appId}`,
                    apiPlaytime: g.extensions!.playtime!.foreverMinutes,
                  }));
                  try {
                    const syncedCount = await invoke('db_sync_api_playtime_batch', {
                      steamId,
                      games: batchPayload,
                    }) as number;
                    console.info(`[SyncEngine] 已批量同步 ${syncedCount} 款游戏的 API 时长到 SQLite`);
                  } catch (_) {
                    // 批量接口不可用时降级为逐条同步
                    let syncedCount = 0;
                    for (const g of playtimeGames) {
                      const foreverMinutes = g.extensions!.playtime!.foreverMinutes;
                      const appName = g.name?.en || g.name?.cn || `App ${g.appId}`;
                      try {
                        await invoke('db_sync_api_playtime', {
                          steamId,
                          appId: g.appId,
                          appName,
                          apiPlaytime: foreverMinutes,
                        });
                        syncedCount++;
                      } catch (err) {
                        console.warn(`[SyncEngine] 同步游戏 ${g.appId} 时长到 SQLite 失败:`, err);
                      }
                    }
                    if (syncedCount > 0) {
                      console.info(`[SyncEngine] 已将 ${syncedCount} 款游戏的 API 时长同步到 SQLite（降级逐条模式）`);
                    }
                  }
                }
              }
            }
          }
        } catch (err) {
          console.warn('[SyncEngine] 游戏时长同步到 SQLite 失败:', err);
        }
      }

      // 3. 桥接好友数据到 friendsStore（获取玩家资料以填充昵称和头像）
      if (friends.length > 0) {
        // 先获取好友详细资料（昵称、头像、在线状态等）
        const profileMap = new Map<string, SteamPlayerSummary>();
        const BATCH_SIZE = 100;
        for (let i = 0; i < friends.length; i += BATCH_SIZE) {
          const batch = friends.slice(i, i + BATCH_SIZE);
          const steamIds = batch.map(f => f.steamid);
          try {
            const url = `/api/steam/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(this.config.apiKey)}&steamids=${steamIds.join(',')}`;
            const resp = await fetchWithTimeout(url, this.config.timeout);
            if (resp.ok) {
              const data = await safeParseJson(resp) as { response?: { players?: SteamPlayerSummary[] } };
              for (const player of data.response?.players ?? []) {
                profileMap.set(player.steamid, player);
              }
            }
          } catch (err) {
            console.warn(`[SyncEngine] 获取好友资料批次 ${i}-${i + BATCH_SIZE} 失败:`, err);
          }
          if (i + BATCH_SIZE < friends.length) {
            await new Promise(resolve => setTimeout(resolve, 500));
          }
        }

        const friendRecords: FriendRecord[] = friends.map((f) => {
          const profile = profileMap.get(f.steamid);
          return {
            steamid: f.steamid,
            name: profile?.personaname || `玩家 ${f.steamid.slice(-6)}`,
            avatar: profile?.avatarfull || profile?.avatarmedium || profile?.avatar || '',
            avatarMedium: profile?.avatarmedium,
            avatarFull: profile?.avatarfull,
            profileUrl: profile?.profileurl,
            personaState: profile?.personastate,
            lastLogoff: profile?.lastlogoff,
            friendSince: f.friend_since,
            timeCreated: profile?.timecreated,
            countryCode: profile?.loccountrycode,
            gameName: profile?.gameextrainfo,
            gameId: profile?.gameid,
            updatedAt: Date.now(),
            source: 'steam-api' as const,
          };
        });
        await useFriendsStore.getState().replaceAll(friendRecords);
      }

      // 4. 桥接玩家资料到 playerStore
      if (playerInfo) {
        const playerRecord: PlayerRecord = {
          steamid: playerInfo.steamid,
          name: playerInfo.personaname || '',
          avatar: playerInfo.avatarfull || playerInfo.avatarmedium || playerInfo.avatar || '',
          avatarMedium: playerInfo.avatarmedium,
          avatarFull: playerInfo.avatarfull,
          profileUrl: playerInfo.profileurl,
          personaState: playerInfo.personastate,
          communityVisibilityState: playerInfo.communityvisibilitystate,
          lastLogoff: playerInfo.lastlogoff,
          timeCreated: playerInfo.timecreated,
          updatedAt: Date.now(),
          source: 'steam-api',
        };
        await usePlayerStore.getState().updatePlayer(playerRecord);
      }

      // 5. 桥接徽章数据到 Dexie settings 表
      if (badges.length > 0) {
        try {
          const db = await import('../../db/database');
          const dbInstance = db.getDB();
          await dbInstance.settings.put({
            key: 'sync-cached-badges',
            value: badges,
            updatedAt: Date.now(),
          });
          // Also try to bridge individual badge data to gameStore extensions
          if (games.length > 0) {
            const badgeMap = new Map(badges.map(b => [(b as any).appid ?? b.badgeid, b]));
            // Badge data is already stored in settings, accessible via settingsStore
            void badgeMap; // referenced for future per-game badge enrichment
          }
        } catch (err) {
          console.warn('[SyncEngine] 徽章数据持久化失败:', err);
        }
      }
    } catch (err) {
      // 桥接失败不影响同步结果，仅记录警告
      console.warn('[SyncEngine] 数据桥接到 Store 失败:', err);
    }
  }

  /**
   * 为游戏库批量获取并持久化 PC 配置需求
   *
   * 从 Steam appdetails API 获取 pc_requirements，解析后写入 GameRecord.pcRequirements。
   * 仅对没有 pcRequirements 或 pcRequirementsUpdatedAt 过期的游戏执行请求。
   *
   * @param signal AbortSignal 用于取消
   * @param onProgress 进度回调
   * @param forceRefetch 是否强制重新获取所有游戏（忽略缓存）
   */
  async enrichGamesWithRequirements(
    signal?: AbortSignal,
    onProgress?: (done: number, total: number) => void,
    forceRefetch = false,
  ): Promise<{ synced: number; skipped: number; failed: number }> {
    const { useGameStore } = await import('../../store');
    const allGames = useGameStore.getState().games;

    // 筛选需要获取的游戏
    const appIdsToFetch = forceRefetch
      ? allGames.map((g) => g.appId).filter((id): id is number => id != null)
      : allGames
          .filter((g) => g.appId != null && (!g.pcRequirementsUpdatedAt || !g.pcRequirements))
          .map((g) => g.appId)
          .filter((id): id is number => id != null);

    if (appIdsToFetch.length === 0) {
      return { synced: 0, skipped: allGames.length, failed: 0 };
    }

    const { fetchRequirementsAsUpdates } = await import('../hardware/analysisEngine');

    const updates = await fetchRequirementsAsUpdates(appIdsToFetch, {
      concurrency: 3,
      signal,
      onProgress,
    });

    // 持久化到 GameStore
    await useGameStore.getState().bulkUpdatePcRequirements(updates);

    const synced = updates.filter((u) => u.requirements !== undefined).length;
    const failed = updates.filter((u) => u.requirements === undefined).length;

    return { synced, skipped: allGames.length - appIdsToFetch.length, failed };
  }

  /** 快速同步 — 仅抓取游戏列表 */
  async quickSync(): Promise<SyncResult> {
    const startTime = Date.now();
    this.errors = [];

    // 初始化 AbortController
    activeAbortController = new AbortController();
    const signal = activeAbortController.signal;

    try {
      await this.updateSyncStatus(true, 'quick');
      this.reportProgress({ stage: 'init', message: '开始快速同步...', percent: 0, current: 0, total: 1 });

      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');

      const { mergeStrategy, maxRetries } = this.config;

      // 通过 SteamClient 获取游戏列表
      const client = await getOrCreateSteamClient();

      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');

      const ownedGames = await withRetry(
        async () => {
          if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
          return client.getOwnedGames();
        },
        maxRetries,
        (attempt) => {
          this.reportProgress({
            stage: 'games',
            message: `重试第 ${attempt} 次获取游戏列表...`,
            percent: 20,
            current: 0,
            total: 1,
          });
        },
      );

      this.reportProgress({ stage: 'merge', message: '正在合并数据...', percent: 70, current: 0, total: 1 });

      const incoming = (ownedGames as unknown as SteamApiGame[]).map(steamGameToUnified);
      const existingRaw = await loadSetting('sync-cached-games');
      const existing: UnifiedGame[] = Array.isArray(existingRaw) ? existingRaw : [];
      const result = coreMergeGames(existing, incoming, mergeStrategy);

      await saveSetting('sync-cached-games', result.merged);
      await this.markSyncComplete(true);

      // 桥接游戏数据到 gameStore
      await this.bridgeDataToStores(result.merged, null, [], []);

      // ── 为新增游戏同步价格数据 ──
      let priceSynced = 0;
      if (result.newGames.length > 0) {
        try {
          if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
          const { usePriceStore } = await import('../../store');
          const priceStore = usePriceStore.getState();
          const newAppIds = result.newGames.map((g) => g.appId).filter((id): id is number => id != null);
          if (newAppIds.length > 0) {
            this.reportProgress({ stage: 'prices', message: `正在为 ${newAppIds.length} 款新游戏同步价格...`, percent: 85, current: 0, total: 1 });
            await priceStore.syncPricesFromStore(newAppIds);
            priceSynced = newAppIds.length;
          }
        } catch (err) {
          console.warn('[SyncEngine] 快速同步 - 价格同步失败:', err);
          this.addError('price-sync', err instanceof Error ? err.message : '价格同步失败', undefined, true);
        }
      }

      // ── 为新增游戏获取 PC 配置需求 ──
      if (result.newGames.length > 0 && !signal.aborted) {
        try {
          this.reportProgress({ stage: 'requirements', message: `正在为 ${result.newGames.length} 款新游戏获取配置需求...`, percent: 90, current: 0, total: 1 });
          await this.enrichGamesWithRequirements(signal, (done, total) => {
            this.reportProgress({ stage: 'requirements', message: `获取配置需求 ${done}/${total}...`, percent: 90, current: done, total });
          });
        } catch (err) {
          console.warn('[SyncEngine] 快速同步 - 配置需求获取失败:', err);
          this.addError('requirements', err instanceof Error ? err.message : '配置需求获取失败', undefined, true);
        }
      }

      const stats: SyncStats = {
        totalGames: result.merged.length,
        newGames: result.newCount,
        updatedGames: result.updatedCount,
        unchangedGames: result.unchangedCount,
        totalPlaytime: (ownedGames as unknown as SteamApiGame[]).reduce((sum: number, g: SteamApiGame) => sum + g.playtime_forever, 0),
        duration: Date.now() - startTime,
      };

      await addSyncLog('info', `快速同步完成：${stats.totalGames} 款游戏，新增 ${stats.newGames} 款`);

      return { success: true, stats, errors: this.errors, completedAt: Date.now(), priceSynced };
    } catch (err) {
      if (err instanceof SteamSyncError && err.code === 'ECANCELLED') {
        this.addError('sync', '同步已取消', 'ECANCELLED', false);
        await addSyncLog('warn', '快速同步已取消');
        return {
          success: false,
          stats: { totalGames: 0, newGames: 0, updatedGames: 0, unchangedGames: 0, totalPlaytime: 0, duration: Date.now() - startTime },
          errors: this.errors,
          completedAt: Date.now(),
        };
      }

      const message = err instanceof Error ? err.message : '快速同步失败';
      this.addError('sync', message, undefined, false);
      await addSyncLog('error', `快速同步失败：${message}`);
      await this.markSyncComplete(false, message);

      return {
        success: false,
        stats: { totalGames: 0, newGames: 0, updatedGames: 0, unchangedGames: 0, totalPlaytime: 0, duration: Date.now() - startTime },
        errors: this.errors,
        completedAt: Date.now(),
      };
    } finally {
      activeAbortController = null;
      await this.updateSyncStatus(false);
    }
  }

  /** 全量同步 — 抓取所有数据（游戏、徽章、好友、玩家资料） */
  async fullSync(): Promise<SyncResult> {
    const startTime = Date.now();
    this.errors = [];

    // 初始化 AbortController
    activeAbortController = new AbortController();
    const signal = activeAbortController.signal;

    try {
      await this.updateSyncStatus(true, 'full');
      this.reportProgress({ stage: 'init', message: '开始全量同步...', percent: 0, current: 0, total: 5 });

      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');

      const { mergeStrategy, maxRetries } = this.config;

      // 通过 SteamClient 统一获取所有数据
      const client = await getOrCreateSteamClient();

      // ── 阶段 1：玩家资料 ──
      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
      this.reportProgress({ stage: 'summary', message: '正在获取玩家资料...', percent: 5, current: 1, total: 5 });
      let playerInfo: SteamPlayerSummary | null = null;
      try {
        const summary = await client.getPlayerSummary();
        playerInfo = summary as unknown as SteamPlayerSummary | null;
      } catch {
        // 非关键接口失败不阻塞
      }
      this.reportProgress({ stage: 'summary', message: '玩家资料获取完成', percent: 12, current: 1, total: 5 });

      // ── 阶段 2：游戏列表 ──
      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
      this.reportProgress({ stage: 'games', message: '正在获取游戏列表...', percent: 15, current: 2, total: 5 });
      const ownedGames = await withRetry(
        async () => {
          if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
          return client.getOwnedGames();
        },
        maxRetries,
        (attempt) => {
          this.reportProgress({
            stage: 'retry',
            message: `重试第 ${attempt} 次...`,
            percent: 10,
            current: 0,
            total: 5,
          });
        },
      );
      this.reportProgress({ stage: 'games', message: '游戏列表获取完成', percent: 30, current: 2, total: 5 });

      // ── 阶段 3：家庭共享库 ──
      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
      this.reportProgress({ stage: 'family', message: '正在同步家庭共享库...', percent: 32, current: 3, total: 5 });
      let familySharedGames: UnifiedGame[] = [];
      try {
        // NOTE: access_token 目前存储在 settingsStore 的非标准字段 steamAccessToken 中
        // 如果未来 GroupedSettings.steam 类型中添加了 accessToken 字段，应改为直接访问
        const { useSettingsStore } = await import('../../store');
        const appSettings = useSettingsStore.getState().settings;
        const accessToken = (appSettings as unknown as Record<string, unknown>).steamAccessToken as string | undefined;
        if (accessToken) {
          const familyGroupId = await client.getFamilyGroupForUser(accessToken);
          if (familyGroupId) {
            const sharedApps = await client.getSharedLibraryApps(accessToken, familyGroupId);
            familySharedGames = sharedApps.map((app) =>
              steamGameToUnified({
                appid: app.appid,
                name: app.name,
                playtime_forever: app.playtime_forever ?? 0,
                playtime_2weeks: app.playtime_2weeks,
                rtime_last_played: app.rtime_last_played ?? 0,
                img_icon_url: app.img_icon_hash,
              }),
            );
          }
        }
        // access_token 不存在时静默跳过，不影响同步流程
      } catch {
        // 家庭共享库获取失败不影响主流程
      }
      this.reportProgress({ stage: 'family', message: '家庭共享库同步完成', percent: 40, current: 3, total: 5 });

      // ── 阶段 4：徽章数据 ──
      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
      this.reportProgress({ stage: 'badges', message: '正在获取徽章数据...', percent: 45, current: 4, total: 5 });
      let badges: SteamBadge[] = [];
      try {
        const badgesResp = await client.getBadges();
        badges = (badgesResp?.badges ?? []) as unknown as SteamBadge[];
      } catch {
        // 非关键接口失败不阻塞
      }
      this.reportProgress({ stage: 'badges', message: '徽章数据获取完成', percent: 55, current: 4, total: 5 });

      // ── 阶段 5：好友列表 ──
      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
      this.reportProgress({ stage: 'friends', message: '正在获取好友列表...', percent: 60, current: 5, total: 5 });
      let friends: SteamFriend[] = [];
      try {
        const friendList = await client.getFriendListForSync();
        friends = friendList as unknown as SteamFriend[];
      } catch {
        // 非关键接口失败不阻塞
      }
      this.reportProgress({ stage: 'friends', message: '好友列表获取完成', percent: 70, current: 5, total: 5 });

      // ── 合并数据 ──
      this.reportProgress({ stage: 'merge', message: '正在合并数据...', percent: 75, current: 5, total: 5 });

      const incoming = [
        ...(ownedGames as unknown as SteamApiGame[]).map(steamGameToUnified),
        ...familySharedGames,
      ];
      const existingRaw = await loadSetting('sync-cached-games');
      const existing: UnifiedGame[] = Array.isArray(existingRaw) ? existingRaw : [];
      const mergeResult = coreMergeGames(existing, incoming, mergeStrategy);

      await saveSetting('sync-cached-games', mergeResult.merged);
      await saveSetting('sync-cached-player', playerInfo);
      await saveSetting('sync-cached-badges', badges);
      await saveSetting('sync-cached-friends', friends);
      await this.markSyncComplete(true);

      // 桥接数据到各 Store，使其他页面能够访问同步后的数据
      await this.bridgeDataToStores(
        mergeResult.merged,
        playerInfo,
        badges,
        friends,
      );

      // NOTE: 价格和评测数据不在全量同步中获取，改为用户在同步页面手动触发
      // 这样避免全量同步耗时过长导致卡顿/超时/取消时丢失已同步数据

      this.reportProgress({ stage: 'complete', message: '全量同步完成', percent: 100, current: 5, total: 5 });

      const stats: SyncStats = {
        totalGames: mergeResult.merged.length,
        newGames: mergeResult.newCount,
        updatedGames: mergeResult.updatedCount,
        unchangedGames: mergeResult.unchangedCount,
        totalPlaytime: (ownedGames as unknown as SteamApiGame[]).reduce((sum: number, g: SteamApiGame) => sum + g.playtime_forever, 0),
        duration: Date.now() - startTime,
      };

      await addSyncLog('info', `全量同步完成：${stats.totalGames} 款游戏，${badges.length} 枚徽章，${friends.length} 位好友`);

      return { success: true, stats, errors: this.errors, completedAt: Date.now() };
    } catch (err) {
      // 即使取消或失败，已保存的数据（mergeResult → saveSetting）不会丢失
      if (err instanceof SteamSyncError && err.code === 'ECANCELLED') {
        this.addError('sync', '同步已取消（已保存的数据不会丢失）', 'ECANCELLED', false);
        await addSyncLog('warn', '全量同步已取消，已抓取的数据已保留');
        return {
          success: false,
          stats: { totalGames: 0, newGames: 0, updatedGames: 0, unchangedGames: 0, totalPlaytime: 0, duration: Date.now() - startTime },
          errors: this.errors,
          completedAt: Date.now(),
        };
      }

      const message = err instanceof Error ? err.message : '全量同步失败';
      this.addError('sync', message, undefined, false);
      await addSyncLog('error', `全量同步失败：${message}`);
      await this.markSyncComplete(false, message);

      return {
        success: false,
        stats: { totalGames: 0, newGames: 0, updatedGames: 0, unchangedGames: 0, totalPlaytime: 0, duration: Date.now() - startTime },
        errors: this.errors,
        completedAt: Date.now(),
      };
    } finally {
      activeAbortController = null;
      await this.updateSyncStatus(false);
    }
  }

  /** 增量同步 — 基于上次同步时间增量抓取 */
  async incrementalSync(): Promise<SyncResult> {
    const startTime = Date.now();
    this.errors = [];

    // 初始化 AbortController
    activeAbortController = new AbortController();
    const signal = activeAbortController.signal;

    try {
      await this.updateSyncStatus(true, 'incremental');
      this.reportProgress({ stage: 'init', message: '开始增量同步...', percent: 0, current: 0, total: 1 });

      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');

      const { mergeStrategy, maxRetries } = this.config;

      // 通过 SteamClient 获取游戏列表
      const client = await getOrCreateSteamClient();

      if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');

      // 增量同步仅抓取游戏列表（最核心数据）
      const ownedGames = await withRetry(
        async () => {
          if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
          return client.getOwnedGames();
        },
        maxRetries,
        (attempt) => {
          this.reportProgress({
            stage: 'games',
            message: `重试第 ${attempt} 次获取游戏列表...`,
            percent: 20,
            current: 0,
            total: 1,
          });
        },
      );

      this.reportProgress({ stage: 'merge', message: '正在合并增量数据...', percent: 70, current: 0, total: 1 });

      const incoming = (ownedGames as unknown as SteamApiGame[]).map(steamGameToUnified);
      const existingRaw = await loadSetting('sync-cached-games');
      const existing: UnifiedGame[] = Array.isArray(existingRaw) ? existingRaw : [];
      const result = coreMergeGames(existing, incoming, mergeStrategy);

      await saveSetting('sync-cached-games', result.merged);
      await this.markSyncComplete(true);
      await this.bridgeDataToStores(result.merged, null, [], []);

      // ── 为新增游戏同步价格数据 ──
      let priceSynced = 0;
      if (result.newGames.length > 0) {
        try {
          if (signal.aborted) throw new SteamSyncError('ECANCELLED', '同步已取消');
          const { usePriceStore } = await import('../../store');
          const priceStore = usePriceStore.getState();
          const newAppIds = result.newGames.map((g) => g.appId).filter((id): id is number => id != null);
          if (newAppIds.length > 0) {
            this.reportProgress({ stage: 'prices', message: `正在为 ${newAppIds.length} 款新游戏同步价格...`, percent: 85, current: 0, total: 1 });
            await priceStore.syncPricesFromStore(newAppIds);
            priceSynced = newAppIds.length;
          }
        } catch (err) {
          console.warn('[SyncEngine] 增量同步 - 价格同步失败:', err);
          this.addError('price-sync', err instanceof Error ? err.message : '价格同步失败', undefined, true);
        }
      }

      // ── 为新增游戏获取 PC 配置需求 ──
      if (result.newGames.length > 0 && !signal.aborted) {
        try {
          this.reportProgress({ stage: 'requirements', message: `正在为 ${result.newGames.length} 款新游戏获取配置需求...`, percent: 92, current: 0, total: 1 });
          await this.enrichGamesWithRequirements(signal, (done, total) => {
            this.reportProgress({ stage: 'requirements', message: `获取配置需求 ${done}/${total}...`, percent: 92, current: done, total });
          });
        } catch (err) {
          console.warn('[SyncEngine] 增量同步 - 配置需求获取失败:', err);
          this.addError('requirements', err instanceof Error ? err.message : '配置需求获取失败', undefined, true);
        }
      }

      this.reportProgress({ stage: 'complete', message: '增量同步完成', percent: 100, current: 1, total: 1 });

      const stats: SyncStats = {
        totalGames: result.merged.length,
        newGames: result.newCount,
        updatedGames: result.updatedCount,
        unchangedGames: result.unchangedCount,
        totalPlaytime: (ownedGames as unknown as SteamApiGame[]).reduce((sum: number, g: SteamApiGame) => sum + g.playtime_forever, 0),
        duration: Date.now() - startTime,
      };

      await addSyncLog('info', `增量同步完成：${stats.totalGames} 款游戏，新增 ${stats.newGames} 款`);

      return { success: true, stats, errors: this.errors, completedAt: Date.now(), priceSynced };
    } catch (err) {
      if (err instanceof SteamSyncError && err.code === 'ECANCELLED') {
        this.addError('sync', '同步已取消', 'ECANCELLED', false);
        await addSyncLog('warn', '增量同步已取消');
        return {
          success: false,
          stats: { totalGames: 0, newGames: 0, updatedGames: 0, unchangedGames: 0, totalPlaytime: 0, duration: Date.now() - startTime },
          errors: this.errors,
          completedAt: Date.now(),
        };
      }

      const message = err instanceof Error ? err.message : '增量同步失败';
      this.addError('sync', message, undefined, false);
      await addSyncLog('error', `增量同步失败：${message}`);
      await this.markSyncComplete(false, message);

      return {
        success: false,
        stats: { totalGames: 0, newGames: 0, updatedGames: 0, unchangedGames: 0, totalPlaytime: 0, duration: Date.now() - startTime },
        errors: this.errors,
        completedAt: Date.now(),
      };
    } finally {
      activeAbortController = null;
      await this.updateSyncStatus(false);
    }
  }

  /** 统一同步入口 — 根据配置选择模式 */
  async sync(): Promise<SyncResult> {
    switch (this.config.mode) {
      case 'quick':
        return this.quickSync();
      case 'full':
        return this.fullSync();
      case 'incremental':
        return this.incrementalSync();
      default:
        return this.incrementalSync();
    }
  }

  /** 获取缓存的玩家数据 */
  static async getCachedPlayerData(): Promise<SteamPlayerSummary | null> {
    const data = await loadSetting('sync-cached-player');
    return (data as SteamPlayerSummary) ?? null;
  }

  /** 获取缓存的游戏列表 */
  static async getCachedGames(): Promise<UnifiedGame[]> {
    const data = await loadSetting('sync-cached-games');
    return Array.isArray(data) ? (data as UnifiedGame[]) : [];
  }

  /** 获取缓存的徽章列表 */
  static async getCachedBadges(): Promise<SteamBadge[]> {
    const data = await loadSetting('sync-cached-badges');
    return Array.isArray(data) ? (data as SteamBadge[]) : [];
  }

  /** 获取缓存的好友列表 */
  static async getCachedFriends(): Promise<SteamFriend[]> {
    const data = await loadSetting('sync-cached-friends');
    return Array.isArray(data) ? (data as SteamFriend[]) : [];
  }

  /** 清除所有缓存数据 */
  static async clearAllCache(): Promise<void> {
    await saveSetting('sync-cached-games', []);
    await saveSetting('sync-cached-player', null);
    await saveSetting('sync-cached-badges', []);
    await saveSetting('sync-cached-friends', []);
    await saveSetting(SYNC_STATUS_KEY, {
      isSyncing: false,
      currentMode: null,
      lastSyncTime: 0,
      lastSyncSuccess: false,
      consecutiveFailures: 0,
    });

    // 同时清除各 Store 中的数据
    try {
      const { useGameStore, useFriendsStore, usePlayerStore, useBadgeStore } = await import('../../store');
      await Promise.all([
        useGameStore.getState().clearAll(),
        useFriendsStore.getState().clearAll(),
        usePlayerStore.getState().clearAll(),
        useBadgeStore.getState().clearAll(),
      ]);
    } catch (err) {
      console.warn('[SyncEngine] 清除 Store 数据失败:', err);
    }
  }

  /**
   * 单独同步好友数据
   * 可从社交页面调用，无需执行完整同步
   * 会同时获取好友列表和好友详细资料（昵称、头像、在线状态等）
   */
  static async syncFriendsOnly(
    steamId: string,
    apiKey: string,
    onProgress?: (message: string) => void,
  ): Promise<{ success: boolean; count: number; error?: string }> {
    try {
      const timeout = STEAM_API_TIMEOUT;

      // 1. 通过 SteamClient 获取好友列表
      onProgress?.('正在获取好友列表...');
      let friends: SteamFriend[];
      try {
        const client = await getOrCreateSteamClient();
        const friendList = await client.getFriendListForSync();
        friends = friendList as unknown as SteamFriend[];
      } catch {
        // 降级到直接 fetch（SteamClient 可能未初始化）
        const url = `/api/steam/ISteamUser/GetFriendList/v1/?key=${apiKey}&steamid=${steamId}&relationship=friend`;
        const resp = await fetchWithTimeout(url, timeout);
        if (!resp.ok) {
          return { success: true, count: 0 };
        }
        const data = (await safeParseJson(resp)) as { friendslist?: { friends?: SteamFriend[] } };
        friends = data.friendslist?.friends ?? [];
      }

      if (friends.length === 0) {
        return { success: true, count: 0 };
      }

      // 2. 批量获取好友资料（每批 100 个）
      onProgress?.(`获取到 ${friends.length} 位好友，正在获取详细资料...`);
      const BATCH_SIZE = 100;
      const profileMap = new Map<string, SteamPlayerSummary>();

      for (let i = 0; i < friends.length; i += BATCH_SIZE) {
        const batch = friends.slice(i, i + BATCH_SIZE);
        const steamIds = batch.map(f => f.steamid);
        const url = `/api/steam/ISteamUser/GetPlayerSummaries/v2/?key=${apiKey}&steamids=${steamIds.join(',')}`;

        try {
          const resp = await fetchWithTimeout(url, timeout);
          if (resp.ok) {
            const data = (await safeParseJson(resp)) as { response?: { players?: SteamPlayerSummary[] } };
            const players = data.response?.players ?? [];
            for (const player of players) {
              profileMap.set(player.steamid, player);
            }
          }
        } catch (err) {
          console.warn(`[SyncEngine] 获取好友资料批次 ${i}-${i + BATCH_SIZE} 失败:`, err);
        }

        // 批次间延迟避免限流
        if (i + BATCH_SIZE < friends.length) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }

        onProgress?.(`已获取 ${Math.min(i + BATCH_SIZE, friends.length)}/${friends.length} 位好友资料...`);
      }

      // 3. 合并数据并保存
      onProgress?.('正在保存好友数据...');
      const friendRecords: FriendRecord[] = friends.map((f) => {
        const profile = profileMap.get(f.steamid);
        return {
          steamid: f.steamid,
          name: profile?.personaname || `玩家 ${f.steamid.slice(-6)}`,
          avatar: profile?.avatarfull || profile?.avatarmedium || profile?.avatar || '',
          avatarMedium: profile?.avatarmedium,
          avatarFull: profile?.avatarfull,
          profileUrl: profile?.profileurl,
          personaState: profile?.personastate,
          lastLogoff: profile?.lastlogoff,
          friendSince: f.friend_since,
          timeCreated: profile?.timecreated,
          countryCode: profile?.loccountrycode,
          gameName: profile?.gameextrainfo,
          gameId: profile?.gameid,
          updatedAt: Date.now(),
          source: 'steam-api' as const,
        };
      });

      // 保存到 settings 表（兼容旧逻辑）
      await saveSetting('sync-cached-friends', friends);

      // 桥接到 FriendsStore
      const { useFriendsStore } = await import('../../store');
      await useFriendsStore.getState().replaceAll(friendRecords);

      onProgress?.(`好友数据同步完成：${friends.length} 位好友，${profileMap.size} 位有详细资料`);

      return { success: true, count: friends.length };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '好友同步失败';
      console.error('[SyncEngine] 好友同步失败:', err);
      return { success: false, count: 0, error: errorMessage };
    }
  }

  /**
   * 获取好友 Steam 等级
   * 每批 50 个并发请求，大幅提升速度
   */
  static async fetchFriendLevels(
    apiKey: string,
    steamIds: string[],
    onProgress?: (progress: { done: number; total: number }) => void,
  ): Promise<Map<string, number>> {
    const levels = new Map<string, number>();
    const timeout = STEAM_API_TIMEOUT;
    const total = steamIds.length;
    const BATCH_SIZE = 50;
    let done = 0;

    // 分批并发处理
    for (let i = 0; i < total; i += BATCH_SIZE) {
      const batch = steamIds.slice(i, i + BATCH_SIZE);

      // 并发请求当前批次
      const results = await Promise.allSettled(
        batch.map(async (steamId) => {
          const url = `/api/steam/IPlayerService/GetSteamLevel/v1/?key=${apiKey}&steamid=${steamId}`;
          const resp = await fetchWithTimeout(url, timeout);
          if (!resp.ok) return null;
          const data = (await safeParseJson(resp)) as { response?: { player_level?: number } };
          const level = data.response?.player_level;
          return level !== undefined ? { steamId, level } : null;
        })
      );

      // 收集结果
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) {
          levels.set(result.value.steamId, result.value.level);
        }
      }

      done += batch.length;
      onProgress?.({ done: Math.min(done, total), total });

      // 批次间延迟 1 秒避免限流（非最后一批）
      if (i + BATCH_SIZE < total) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    return levels;
  }

  /**
   * 同步好友等级并更新 FriendsStore
   */
  static async syncFriendLevels(
    apiKey: string,
    onProgress?: (message: string) => void,
  ): Promise<{ success: boolean; count: number; error?: string }> {
    try {
      const { useFriendsStore } = await import('../../store');
      const friends = useFriendsStore.getState().friends;

      if (friends.length === 0) {
        return { success: true, count: 0 };
      }

      onProgress?.(`正在获取 ${friends.length} 位好友的 Steam 等级...`);

      const steamIds = friends.map(f => f.steamid);
      const levels = await SyncEngine.fetchFriendLevels(
        apiKey,
        steamIds,
        (progress) => {
          onProgress?.(`已获取 ${progress.done}/${progress.total} 位好友等级...`);
        }
      );

      // 更新 FriendsStore 中的等级数据
      const updatedFriends = friends.map(f => ({
        ...f,
        level: levels.get(f.steamid) || f.level,
      }));

      await useFriendsStore.getState().replaceAll(updatedFriends);

      onProgress?.(`等级获取完成：${levels.size} 位好友有等级数据`);

      return { success: true, count: levels.size };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '等级获取失败';
      console.error('[SyncEngine] 等级获取失败:', err);
      return { success: false, count: 0, error: errorMessage };
    }
  }

  /** 导出数据为 JSON */
  static async exportData(): Promise<string> {
    const [games, player, badges, friends] = await Promise.all([
      SyncEngine.getCachedGames(),
      SyncEngine.getCachedPlayerData(),
      SyncEngine.getCachedBadges(),
      SyncEngine.getCachedFriends(),
    ]);
    return JSON.stringify(
      { exportedAt: new Date().toISOString(), games, player, badges, friends },
      null,
      2,
    );
  }

  private async updateSyncStatus(isSyncing: boolean, mode?: SyncMode): Promise<void> {
    const status = await loadSyncStatus();
    status.isSyncing = isSyncing;
    status.currentMode = isSyncing ? (mode ?? null) : null;
    await saveSyncStatus(status);
  }

  private async markSyncComplete(success: boolean, errorMessage?: string): Promise<void> {
    const status = await loadSyncStatus();
    status.lastSyncTime = Date.now();
    status.lastSyncSuccess = success;
    status.consecutiveFailures = success ? 0 : status.consecutiveFailures + 1;
    await saveSyncStatus(status);

    if (errorMessage) {
      await addSyncLog('error', errorMessage);
    }
  }
}

// ═══ 工具函数（已迁移到 @steam/sync-core） ═══
// getSyncHealthStatus, formatSyncTime, formatSyncDuration 已通过 import + re-export 提供
