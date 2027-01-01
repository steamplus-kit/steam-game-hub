import { create } from 'zustand';
import type { UnifiedGame, UnifiedCollection, CollectionDiffResult, IncrementalUpdateResult } from '@steam/data-core';
import { parseCloudStorageCollections, serializeCollectionsToCloudStorage, compareCollections, performIncrementalUpdate } from '@steam/data-core';
import type { GameRecord } from '../db/types';
import { getActivePlatformContext, requirePlatformContext, loadFromDexieByPlatform, bulkPutWithPlatform, clearDexieByPlatform, deleteFromDexieByPlatform } from './persist';
import type { ViewMode } from '@steam/shared';
import { isTauri, getTauriInvoke } from '../lib/tauri';

/** 游戏库视图模式（扩展支持分组） */
export type LibraryViewMode = ViewMode | 'group';

/** 排序字段 */
export type SortField = 'appId' | 'name' | 'playtime' | 'rating' | 'price' | 'reviews' | 'lastPlayed';

/** 价格筛选 */
export type PriceFilter = 'all' | 'free' | 'discounted' | 'under50' | 'under100';

/** 分组来源类型 */
export type CollectionSource = 'tag' | 'manual' | 'favorite' | 'hidden' | 'custom';

/** Steam 云存档中解析出的原始收藏分组 */
export interface SteamCollectionRaw {
  id: string;
  name: string;
  added: number[];
  removed: number[];
}

/** 收藏分组（按 appId 直接关联已拥有游戏） */
export interface CollectionGroup {
  id: string;
  name: string;
  appIds: number[];
  count: number;
  totalValue: number;
  avgRating: number;
  games: GameRecord[];
  source: CollectionSource;
  color?: string;
  icon?: string;
}

export interface GameFilters {
  search: string;
  type: string | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  isFavorite: boolean | null;
  sortBy: SortField;
  sortDir: 'asc' | 'desc';
  priceFilter: PriceFilter;
  minRating: number | null;
  /** 当前选中的分组 ID（null 表示全部） */
  selectedGroupId: string | null;
}

export interface GameStoreState {
  games: GameRecord[];
  viewMode: LibraryViewMode;
  filters: GameFilters;
  hydrated: boolean;

  /** ── 分组数据 ── */
  rawCollections: SteamCollectionRaw[];
  collectionGroups: CollectionGroup[];

  hydrate: () => Promise<void>;
  importGames: (games: UnifiedGame[], source: GameRecord['source']) => Promise<void>;
  upsertGame: (game: GameRecord) => Promise<void>;
  removeGame: (appId: number) => Promise<void>;
  clearAll: () => Promise<void>;
  toggleFavorite: (appId: number) => Promise<void>;
  setViewMode: (mode: LibraryViewMode) => void;
  setFilters: (filters: Partial<GameFilters>) => void;
  persist: () => Promise<void>;

  /** ── 获取游戏列表 ── */
  fetchGames: (platform?: string) => Promise<void>;

  /** ── 分组操作 ── */
  importSteamCollections: (jsonText: string) => { imported: number; total: number };
  clearCollections: () => void;
  setSelectedGroup: (groupId: string | null) => void;

  /** ── 本地同步 ── */
  syncLocalCollections: () => Promise<{ imported: number; total: number }>;

  /** ── 回写到 Steam 云存档 ── */
  writeBackCollections: () => Promise<{
    success: boolean;
    backupPath: string | null;
    bytesWritten: number;
    collectionsCount: number;
    message: string;
  }>;

  /** ── 差异对比 ── */
  /** 对比当前收藏分组与指定备份文件的差异 */
  compareWithBackup: (backupFilename: string) => Promise<CollectionDiffResult>;
  /** 对比两个备份文件的差异 */
  compareBackups: (oldFilename: string, newFilename: string) => Promise<CollectionDiffResult>;

  /** ── 增量更新 ── */
  /** 对指定分组应用增量更新（合并新进入的游戏列表，生成差异收藏夹） */
  applyIncrementalUpdate: (collectionId: string, incomingAppIds: number[]) => IncrementalUpdateResult;
  /** 将差异结果应用到指定分组（批量添加/移除游戏） */
  applyDiffToCollection: (collectionId: string, addedAppIds: number[], removedAppIds: number[]) => { addedCount: number; removedCount: number };

  /** ── 分组编辑 ── */
  /** 添加游戏到指定分组 */
  addGameToCollection: (collectionId: string, appId: number) => void;
  /** 从指定分组移除游戏 */
  removeGameFromCollection: (collectionId: string, appId: number) => void;
  /** 删除指定分组 */
  deleteCollection: (collectionId: string) => void;

  /** ── 硬件需求 ── */
  bulkUpdatePcRequirements: (
    updates: Array<{ appId: number; requirements: import('../types/hardware').ParsedRequirements | undefined }>,
  ) => Promise<void>;

  /** ── 中文名称批量回写 ── */
  bulkUpdateGameNames: (updates: Array<{ appId: number; cnName: string }>) => Promise<void>;
}

const defaultFilters: GameFilters = {
  search: '',
  type: null,
  minPlaytime: null,
  maxPlaytime: null,
  isFavorite: null,
  sortBy: 'appId',
  sortDir: 'asc',
  priceFilter: 'all',
  minRating: null,
  selectedGroupId: null,
};

/** 检测分组来源类型 */
function getCollectionSource(id: string): CollectionSource {
  if (id === 'hidden') return 'hidden';
  if (id === 'favorite') return 'favorite';
  if (id.startsWith('from-tag-')) return 'tag';
  return 'manual';
}

/**
 * 分组来源 → lucide 图标名映射。
 *
 * 存储 icon name 字符串（如 'tag'、'star'），由 UI 层映射到 lucide-react 组件。
 * 这使得 store 层保持纯数据，UI 层负责渲染具体图标。
 *
 * 图标映射（UI 层使用）：
 * - tag → Tag
 * - folder → FolderOpen
 * - star → Star
 * - eye-off → EyeOff
 * - gamepad → Gamepad2
 */
const SOURCE_ICON_NAMES: Record<CollectionSource, string> = {
  tag: 'tag',
  manual: 'folder',
  favorite: 'star',
  hidden: 'eye-off',
  custom: 'gamepad',
};

/** 分组颜色映射 */
const SOURCE_COLORS: Record<CollectionSource, string> = {
  tag: '#8b5cf6',
  manual: '#3b82f6',
  favorite: '#f59e0b',
  hidden: '#6b7280',
  custom: '#10b981',
};

/** 解析 Steam 云存档中的收藏分组，委托 @steam/data-core 处理 */
function parseSteamCollections(jsonText: string): SteamCollectionRaw[] {
  const result = parseCloudStorageCollections(jsonText);
  return result.collections.map(c => ({
    id: c.id,
    name: c.name,
    added: c.added,
    removed: c.removed,
  }));
}

/** 按 appId 直接关联游戏数据，生成分组展示结构 */
function computeCollectionGroups(
  rawCollections: SteamCollectionRaw[],
  gameMap: Map<number, GameRecord>,
): CollectionGroup[] {
  return rawCollections.map((raw) => {
    const appIds = raw.added.filter((id) => !raw.removed.includes(id));
    const games: GameRecord[] = [];

    for (const appId of appIds) {
      const game = gameMap.get(appId);
      if (game) {
        // 已拥有的游戏 - 使用完整数据
        games.push(game);
      } else {
        // 未导入的游戏 - 创建占位记录（标记为已拥有）
        games.push({
          appId,
          name: { en: `App ${appId}` },
          source: 'steam-cloud',
          isFavorite: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as unknown as GameRecord);
      }
    }

    const totalValue = games.reduce((sum, g) => sum + (g.pricing?.cnPrice || 0), 0);
    const ratings = games.filter((g) => g.rating && g.rating > 0);
    const avgRating = ratings.length > 0
      ? ratings.reduce((sum, g) => sum + (g.rating || 0), 0) / ratings.length
      : 0;

    const source = getCollectionSource(raw.id);

    return {
      id: raw.id,
      name: raw.name,
      appIds,
      count: appIds.length,
      totalValue: Math.round(totalValue * 100) / 100,
      avgRating: Math.round(avgRating * 10) / 10,
      games,
      source,
      icon: SOURCE_ICON_NAMES[source],
      color: SOURCE_COLORS[source],
    };
  });
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  games: [],
  viewMode: 'card',
  filters: defaultFilters,
  hydrated: false,
  rawCollections: [],
  collectionGroups: [],

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ hydrated: true });
      return;
    }
    try {
      const games = await loadFromDexieByPlatform<GameRecord>('games', ctx.platform, ctx.userId);
      const rawCollections = await loadFromDexieByPlatform<SteamCollectionRaw & { id: string }>('collections', ctx.platform, ctx.userId);
      const gameMap = new Map(games.map((g) => [g.appId, g]));
      const collectionGroups = computeCollectionGroups(rawCollections, gameMap);
      set({ games, hydrated: true, rawCollections, collectionGroups });
    } catch (err) {
      console.warn('[GameStore] 从 Dexie 加载数据失败:', err);
      set({ hydrated: true });
    }
  },

  importGames: async (unifiedGames, source) => {
    const now = Date.now();
    const existingMap = new Map(get().games.map((g) => [g.appId, g]));
    const newRecords: GameRecord[] = unifiedGames
      .filter((g) => g.appId > 0)
      .map((g) => {
      const existing = existingMap.get(g.appId);
      const playtime = g.extensions?.playtime?.foreverMinutes ?? existing?.playtime ?? undefined;
      const lastPlayed = g.extensions?.playtime?.lastPlayedTimestamp
        ? new Date(g.extensions.playtime.lastPlayedTimestamp * 1000).toISOString()
        : existing?.lastPlayed;
      const rating = g.metadata?.rating ?? existing?.rating ?? undefined;
      const type = g.metadata?.type ?? existing?.type;
      const genres = g.metadata?.genres ?? existing?.genres;
      const publisher = g.metadata?.publishers?.[0] ?? existing?.publisher;

      return {
        ...g,
        appId: g.appId,
        updatedAt: now,
        source,
        isFavorite: existing?.isFavorite,
        collectionIds: existing?.collectionIds,
        playtime,
        rating,
        type,
        genres,
        publisher,
        lastPlayed,
      };
    });
    const merged = [...get().games];
    for (const record of newRecords) {
      const idx = merged.findIndex((g) => g.appId === record.appId);
      if (idx >= 0) merged[idx] = record;
      else merged.push(record);
    }
    set({ games: merged });
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('games', newRecords, ctx.platform, ctx.userId);

    // 同步 API 时长到后端数据库（仅 Steam 平台）
    if (isTauri() && ctx.platform === 'steam') {
      try {
        const invoke = await getTauriInvoke();
        if (invoke) {
          const steamId = ctx.userId;
          if (steamId) {
            const playtimeRecords = newRecords.filter(r => (r.playtime ?? 0) > 0);
            if (playtimeRecords.length > 0) {
              const batchPayload = playtimeRecords.map(r => ({
                appId: r.appId,
                appName: r.name?.cn || r.name?.en || `Game ${r.appId}`,
                apiPlaytime: r.playtime as number,
              }));
              // 优先使用批量接口
              try {
                const syncedCount = await invoke('db_sync_api_playtime_batch', { steamId, games: batchPayload }) as number;
                console.info(`[GameStore] 已批量同步 ${syncedCount} 个游戏的 API 时长到后端`);
              } catch (_) {
                // 降级逐条同步
                let syncedCount = 0;
                for (const { appId, appName, apiPlaytime } of batchPayload) {
                  try {
                    await invoke('db_sync_api_playtime', { steamId, appId, appName, apiPlaytime });
                    syncedCount++;
                  } catch { /* skip */ }
                }
                console.info(`[GameStore] 已同步 ${syncedCount} 个游戏的 API 时长到后端（降级逐条模式）`);
              }
            }
          }
        }
      } catch (err) {
        console.warn('[GameStore] 同步 API 时长到后端失败:', err);
      }
    }

    // 重新计算分组统计
    const gameMap = new Map(merged.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(get().rawCollections, gameMap);
    set({ collectionGroups });
  },

  upsertGame: async (game) => {
    const games = [...get().games];
    const idx = games.findIndex((g) => g.appId === game.appId);
    if (idx >= 0) games[idx] = game;
    else games.push(game);
    set({ games });
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('games', [game], ctx.platform, ctx.userId);
  },

  bulkUpdatePcRequirements: async (updates) => {
    if (updates.length === 0) return;
    const now = Date.now();
    const updateMap = new Map(updates.map((u) => [u.appId, u.requirements]));
    const games = [...get().games];
    const toPersist: GameRecord[] = [];

    for (let i = 0; i < games.length; i++) {
      const req = updateMap.get(games[i].appId);
      if (req !== undefined) {
        games[i] = {
          ...games[i],
          pcRequirements: req,
          pcRequirementsUpdatedAt: now,
          updatedAt: now,
        };
        toPersist.push(games[i]);
      }
    }

    set({ games });
    if (toPersist.length > 0) {
      const ctx = requirePlatformContext();
      await bulkPutWithPlatform('games', toPersist, ctx.platform, ctx.userId);
    }
  },

  bulkUpdateGameNames: async (updates) => {
    if (updates.length === 0) return;
    const now = Date.now();
    const updateMap = new Map(updates.map((u) => [u.appId, u.cnName]));
    const games = [...get().games];
    const toPersist: GameRecord[] = [];

    for (let i = 0; i < games.length; i++) {
      const cnName = updateMap.get(games[i].appId);
      if (cnName !== undefined && cnName && games[i].name.cn !== cnName) {
        games[i] = {
          ...games[i],
          name: { ...games[i].name, cn: cnName },
          updatedAt: now,
        };
        toPersist.push(games[i]);
      }
    }

    set({ games });
    if (toPersist.length > 0) {
      const ctx = requirePlatformContext();
      await bulkPutWithPlatform('games', toPersist, ctx.platform, ctx.userId);
    }
  },

  removeGame: async (appId) => {
    const games = get().games.filter((g) => g.appId !== appId);
    set({ games });
    const ctx = requirePlatformContext();
    await deleteFromDexieByPlatform('games', appId, ctx.platform, ctx.userId);
  },

  clearAll: async () => {
    set({ games: [], rawCollections: [], collectionGroups: [] });
    const ctx = requirePlatformContext();
    await clearDexieByPlatform('games', ctx.platform, ctx.userId);
    await clearDexieByPlatform('collections', ctx.platform, ctx.userId);
  },

  toggleFavorite: async (appId) => {
    const games = get().games.map((g) =>
      g.appId === appId ? { ...g, isFavorite: !g.isFavorite, updatedAt: Date.now() } : g,
    );
    set({ games });
    const updated = games.find((g) => g.appId === appId);
    if (updated) {
      const ctx = requirePlatformContext();
      await bulkPutWithPlatform('games', [updated], ctx.platform, ctx.userId);
    }
  },

  setViewMode: (mode) => set({ viewMode: mode }),
  setFilters: (partial) => set({ filters: { ...get().filters, ...partial } }),
  persist: async () => {
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('games', get().games, ctx.platform, ctx.userId);
  },

  /** ── 获取游戏列表 ── */
  fetchGames: async (_platform = 'steam') => {
    try {
      // 动态导入 SteamClient 避免循环依赖
      const { getSteamClient } = await import('../services');
      const { useSettingsStore } = await import('./settingsStore');

      // 获取或初始化 SteamClient
      let client = getSteamClient();
      if (!client) {
        const settings = useSettingsStore.getState();
        const { apiKey, steamId } = settings.settings.steam;
        if (apiKey && steamId) {
          client = getSteamClient({ apiKey, steamId });
        }
      }

      if (!client) {
        console.warn('[GameStore] SteamClient 未初始化，无法获取游戏列表');
        return;
      }

      // 通过 SteamClient 获取游戏列表
      const ownedGames = await client.getOwnedGames();
      if (!ownedGames || ownedGames.length === 0) {
        console.info('[GameStore] 未获取到游戏数据');
        return;
      }

      // 转换为 UnifiedGame 格式并导入
      const { steamGameToUnified } = await import('@steam/sync-core');
      const unifiedGames = (ownedGames as unknown as import('@steam/sync-core').SteamApiGame[]).map(steamGameToUnified);
      await get().importGames(unifiedGames, 'steam-api');

      console.info(`[GameStore] 已获取并导入 ${unifiedGames.length} 款游戏`);
    } catch (err) {
      console.error('[GameStore] 获取游戏列表失败:', err);
      throw err;
    }
  },

  /** ── 分组操作 ── */

  importSteamCollections: (jsonText: string) => {
    const newCollections = parseSteamCollections(jsonText);
    if (newCollections.length === 0) return { imported: 0, total: 0 };

    // 增量合并：与现有分组数据合并
    const existingMap = new Map(get().rawCollections.map((c) => [c.id, c]));
    const mergedCollections: SteamCollectionRaw[] = [];

    for (const newCol of newCollections) {
      const existing = existingMap.get(newCol.id);
      if (existing) {
        // 已存在的分组 - 合并 added 列表，去重
        const mergedAdded = Array.from(new Set([...existing.added, ...newCol.added]));
        const mergedRemoved = Array.from(new Set([...existing.removed, ...newCol.removed]));
        mergedCollections.push({
          ...existing,
          added: mergedAdded,
          removed: mergedRemoved,
        });
      } else {
        // 新分组 - 直接添加
        mergedCollections.push(newCol);
      }
    }

    // 补充未在新数据中出现的旧分组
    for (const [id, oldCol] of existingMap) {
      if (!newCollections.find((c) => c.id === id)) {
        mergedCollections.push(oldCol);
      }
    }

    const gameMap = new Map(get().games.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(mergedCollections, gameMap);

    // 持久化到 Dexie
    const ctx = requirePlatformContext();
    bulkPutWithPlatform('collections', mergedCollections.map((r) => ({ ...r, updatedAt: Date.now() })), ctx.platform, ctx.userId);

    set({ rawCollections: mergedCollections, collectionGroups });
    return { imported: newCollections.length, total: newCollections.reduce((s, c) => s + c.added.length, 0) };
  },

  clearCollections: () => {
    set({ rawCollections: [], collectionGroups: [], filters: { ...get().filters, selectedGroupId: null } });
    const ctx = requirePlatformContext();
    clearDexieByPlatform('collections', ctx.platform, ctx.userId);
  },

  setSelectedGroup: (groupId) => {
    set({ filters: { ...get().filters, selectedGroupId: groupId } });
  },

  /** 从本地 Steam 云存档同步收藏分组 */
  syncLocalCollections: async () => {
    if (!isTauri()) throw new Error('仅支持 Tauri 桌面环境');
    const invoke = await getTauriInvoke();
    if (!invoke) throw new Error('Tauri 不可用');

    // 1. 从本地读取云存档原始 JSON
    const jsonText = (await invoke('read_steam_cloud_collections')) as string;

    // 2. 解析
    const newCollections = parseSteamCollections(jsonText);
    if (newCollections.length === 0) return { imported: 0, total: 0 };

    // 3. 增量合并（复用 importSteamCollections 的逻辑）
    const existingMap = new Map(get().rawCollections.map((c) => [c.id, c]));
    const mergedCollections: SteamCollectionRaw[] = [];

    for (const newCol of newCollections) {
      const existing = existingMap.get(newCol.id);
      if (existing) {
        const mergedAdded = Array.from(new Set([...existing.added, ...newCol.added]));
        const mergedRemoved = Array.from(new Set([...existing.removed, ...newCol.removed]));
        mergedCollections.push({ ...existing, added: mergedAdded, removed: mergedRemoved });
      } else {
        mergedCollections.push(newCol);
      }
    }
    for (const [id, oldCol] of existingMap) {
      if (!newCollections.find((c) => c.id === id)) {
        mergedCollections.push(oldCol);
      }
    }

    const gameMap = new Map(get().games.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(mergedCollections, gameMap);

    // 4. 持久化到 Dexie
    const ctx = requirePlatformContext();
    await bulkPutWithPlatform('collections', mergedCollections.map((r) => ({ ...r, updatedAt: Date.now() })), ctx.platform, ctx.userId);
    set({ rawCollections: mergedCollections, collectionGroups });

    // 5. 同步到后端 SQLite 缓存
    try {
      const now = Math.floor(Date.now() / 1000);
      const records = mergedCollections.map((c) => {
        const appIds = c.added.filter((id) => !c.removed.includes(id));
        let source: string | null = null;
        if (c.id === 'favorite') source = 'favorite';
        else if (c.id === 'hidden') source = 'hidden';
        else if (c.id.startsWith('from-tag-')) source = 'tag';
        else source = 'manual';

        return {
          id: 0,
          collectionId: c.id,
          name: c.name,
          gameIds: JSON.stringify(appIds),
          source,
          timestamp: 0,
          version: null,
          createdAt: now,
          updatedAt: now,
        };
      });
      await invoke('sync_collections_to_db', { records });
    } catch (err) {
      console.warn('[GameStore] 同步收藏分组到后端 SQLite 失败:', err);
    }

    return {
      imported: newCollections.length,
      total: newCollections.reduce((s, c) => s + c.added.length, 0),
    };
  },

  /** 将当前收藏分组数据回写到 Steam 云存档文件 */
  writeBackCollections: async () => {
    if (!isTauri()) throw new Error('仅支持 Tauri 桌面环境');
    const invoke = await getTauriInvoke();
    if (!invoke) throw new Error('Tauri 不可用');

    const rawCollections = get().rawCollections;
    if (rawCollections.length === 0) {
      throw new Error('没有收藏分组数据可回写');
    }

    // 1. 读取原始云存档文件内容（保留非收藏分组条目）
    let originalContent: string | undefined;
    try {
      originalContent = (await invoke('read_steam_cloud_collections')) as string;
    } catch {
      // 原文件不存在或读取失败，仅写入收藏分组条目
      console.warn('[GameStore] 读取原始云存档失败，将仅写入收藏分组条目');
    }

    // 2. 转换为 UnifiedCollection 格式
    const collections: UnifiedCollection[] = rawCollections.map((raw) => ({
      id: raw.id,
      name: raw.name,
      added: raw.added,
      removed: raw.removed,
      gameCount: raw.added.length,
      source: getCollectionSource(raw.id) as UnifiedCollection['source'],
      timestamp: 0, // 使用序列化函数的 fallbackTimestamp
    }));

    // 3. 序列化为 Steam 云存档 JSON 格式
    const serializeResult = serializeCollectionsToCloudStorage(collections, {
      originalContent,
    });

    if (!serializeResult.success) {
      throw new Error(serializeResult.error ?? '序列化失败');
    }

    // 4. 回写到 Steam 云存档文件
    const writeResult = (await invoke('write_steam_cloud_collections', {
      content: serializeResult.content,
    })) as {
      success: boolean;
      backup_path: string | null;
      bytes_written: number;
      message: string;
    };

    return {
      success: writeResult.success,
      backupPath: writeResult.backup_path,
      bytesWritten: writeResult.bytes_written,
      collectionsCount: serializeResult.stats.serialized,
      message: writeResult.message,
    };
  },

  /** 对比当前收藏分组与指定备份文件的差异 */
  compareWithBackup: async (backupFilename: string) => {
    if (!isTauri()) throw new Error('仅支持 Tauri 桌面环境');
    const invoke = await getTauriInvoke();
    if (!invoke) throw new Error('Tauri 不可用');

    // 读取备份文件内容
    const backupContent = (await invoke('read_collection_backup', {
      filename: backupFilename,
    })) as string;

    // 解析备份文件中的收藏分组
    const backupResult = parseCloudStorageCollections(backupContent);
    if (!backupResult.success) {
      const errMsg = backupResult.errors.map((e) => e.message).join('; ');
      throw new Error(`备份文件解析失败: ${errMsg}`);
    }
    const backupCollections: UnifiedCollection[] = backupResult.collections;

    // 当前内存中的收藏分组转为 UnifiedCollection
    const currentCollections: UnifiedCollection[] = get().rawCollections.map((raw) => ({
      id: raw.id,
      name: raw.name,
      added: raw.added,
      removed: raw.removed,
      gameCount: raw.added.length,
      source: getCollectionSource(raw.id) as UnifiedCollection['source'],
      timestamp: 0,
    }));

    // 执行四维差异对比
    return compareCollections(backupCollections, currentCollections);
  },

  /** 对比两个备份文件的差异 */
  compareBackups: async (oldFilename: string, newFilename: string) => {
    if (!isTauri()) throw new Error('仅支持 Tauri 桌面环境');
    const invoke = await getTauriInvoke();
    if (!invoke) throw new Error('Tauri 不可用');

    // 读取两个备份文件
    const [oldContent, newContent] = await Promise.all([
      invoke('read_collection_backup', { filename: oldFilename }) as Promise<string>,
      invoke('read_collection_backup', { filename: newFilename }) as Promise<string>,
    ]);

    // 解析两个备份的收藏分组
    const oldResult = parseCloudStorageCollections(oldContent);
    if (!oldResult.success) {
      const errMsg = oldResult.errors.map((e) => e.message).join('; ');
      throw new Error(`旧版本备份解析失败: ${errMsg}`);
    }
    const newResult = parseCloudStorageCollections(newContent);
    if (!newResult.success) {
      const errMsg = newResult.errors.map((e) => e.message).join('; ');
      throw new Error(`新版本备份解析失败: ${errMsg}`);
    }

    return compareCollections(oldResult.collections, newResult.collections);
  },

  /** ── 增量更新 ── */

  /** 对指定分组应用增量更新（合并新进入的游戏列表，生成差异收藏夹） */
  applyIncrementalUpdate: (collectionId: string, incomingAppIds: number[]) => {
    const rawCollections = get().rawCollections;
    const target = rawCollections.find((c) => c.id === collectionId);
    if (!target) throw new Error(`分组不存在: ${collectionId}`);

    // 转换为 UnifiedCollection 格式
    const existing: UnifiedCollection = {
      id: target.id,
      name: target.name,
      added: target.added,
      removed: target.removed,
      gameCount: target.added.length,
      source: getCollectionSource(target.id) as UnifiedCollection['source'],
      timestamp: Math.floor(Date.now() / 1000),
    };

    // 执行增量更新
    const result = performIncrementalUpdate(existing, incomingAppIds);
    if (!result.isUpdated) return result;

    // 更新 rawCollections：替换原分组，追加差异收藏夹
    const updatedRaw: SteamCollectionRaw[] = rawCollections.map((c) =>
      c.id === collectionId
        ? {
            id: result.updatedCollection.id,
            name: result.updatedCollection.name,
            added: result.updatedCollection.added,
            removed: result.updatedCollection.removed,
          }
        : c,
    );

    // 追加差异收藏夹（避免 ID 冲突）
    const existingIds = new Set(updatedRaw.map((c) => c.id));
    for (const diffCol of result.diffCollections) {
      if (!existingIds.has(diffCol.id)) {
        updatedRaw.push({
          id: diffCol.id,
          name: diffCol.name,
          added: diffCol.added,
          removed: diffCol.removed,
        });
      }
    }

    const gameMap = new Map(get().games.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(updatedRaw, gameMap);

    // 持久化到 Dexie
    const ctx = requirePlatformContext();
    bulkPutWithPlatform('collections', updatedRaw.map((r) => ({ ...r, updatedAt: Date.now() })), ctx.platform, ctx.userId);

    set({ rawCollections: updatedRaw, collectionGroups });
    return result;
  },

  /** 将差异结果应用到指定分组（批量添加/移除游戏）
   *  与 applyIncrementalUpdate 不同，此方法直接对分组执行 add+remove 操作，
   *  不生成差异收藏夹，适用于"当前 vs 备份"模式下将备份中的变更同步到当前数据。
   */
  applyDiffToCollection: (collectionId: string, addedAppIds: number[], removedAppIds: number[]) => {
    const rawCollections = get().rawCollections;
    const target = rawCollections.find((c) => c.id === collectionId);
    if (!target) throw new Error(`分组不存在: ${collectionId}`);

    const addedSet = new Set(addedAppIds);
    const removedSet = new Set(removedAppIds);
    const targetAddedSet = new Set(target.added);

    // 计算实际变更量（去重已有状态）
    let actualAdded = 0;
    let actualRemoved = 0;
    for (const id of addedAppIds) {
      if (!targetAddedSet.has(id)) actualAdded++;
    }
    for (const id of removedAppIds) {
      if (targetAddedSet.has(id)) actualRemoved++;
    }

    if (actualAdded === 0 && actualRemoved === 0) {
      return { addedCount: 0, removedCount: 0 };
    }

    // 合并操作：添加新游戏 + 移除指定游戏
    const updatedRaw = rawCollections.map((c) => {
      if (c.id !== collectionId) return c;
      // 1. 先合并 added：加入新增的，移除被删除的
      const newAdded = Array.from(new Set([
        ...c.added.filter((id) => !removedSet.has(id)),
        ...addedAppIds,
      ])).sort((a, b) => a - b);
      // 2. 合并 removed：加入被删除的，移除重新添加的
      const newRemoved = Array.from(new Set([
        ...c.removed.filter((id) => !addedSet.has(id)),
        ...removedAppIds,
      ])).sort((a, b) => a - b);
      return { ...c, added: newAdded, removed: newRemoved };
    });

    const gameMap = new Map(get().games.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(updatedRaw, gameMap);

    const ctx = requirePlatformContext();
    const updated = updatedRaw.find((c) => c.id === collectionId);
    if (updated) {
      bulkPutWithPlatform('collections', [{ ...updated, updatedAt: Date.now() }], ctx.platform, ctx.userId);
    }

    set({ rawCollections: updatedRaw, collectionGroups });
    return { addedCount: actualAdded, removedCount: actualRemoved };
  },

  /** ── 分组编辑 ── */

  /** 添加游戏到指定分组 */
  addGameToCollection: (collectionId: string, appId: number) => {
    const rawCollections = get().rawCollections;
    const target = rawCollections.find((c) => c.id === collectionId);
    if (!target) return;

    // 已在 added 列表中则跳过
    if (target.added.includes(appId)) return;

    const updatedRaw = rawCollections.map((c) => {
      if (c.id !== collectionId) return c;
      return {
        ...c,
        added: [...c.added, appId].sort((a, b) => a - b),
        removed: c.removed.filter((id) => id !== appId),
      };
    });

    const gameMap = new Map(get().games.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(updatedRaw, gameMap);

    const ctx = requirePlatformContext();
    const updated = updatedRaw.find((c) => c.id === collectionId);
    if (updated) {
      bulkPutWithPlatform('collections', [{ ...updated, updatedAt: Date.now() }], ctx.platform, ctx.userId);
    }

    set({ rawCollections: updatedRaw, collectionGroups });
  },

  /** 从指定分组移除游戏 */
  removeGameFromCollection: (collectionId: string, appId: number) => {
    const rawCollections = get().rawCollections;
    const target = rawCollections.find((c) => c.id === collectionId);
    if (!target) return;

    // 不在 added 列表中则跳过
    if (!target.added.includes(appId)) return;

    const updatedRaw = rawCollections.map((c) => {
      if (c.id !== collectionId) return c;
      return {
        ...c,
        added: c.added.filter((id) => id !== appId),
        removed: [...c.removed, appId].sort((a, b) => a - b),
      };
    });

    const gameMap = new Map(get().games.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(updatedRaw, gameMap);

    const ctx = requirePlatformContext();
    const updated = updatedRaw.find((c) => c.id === collectionId);
    if (updated) {
      bulkPutWithPlatform('collections', [{ ...updated, updatedAt: Date.now() }], ctx.platform, ctx.userId);
    }

    set({ rawCollections: updatedRaw, collectionGroups });
  },

  /** 删除指定分组 */
  deleteCollection: (collectionId: string) => {
    const rawCollections = get().rawCollections.filter((c) => c.id !== collectionId);
    const gameMap = new Map(get().games.map((g) => [g.appId, g]));
    const collectionGroups = computeCollectionGroups(rawCollections, gameMap);

    const ctx = requirePlatformContext();
    deleteFromDexieByPlatform('collections', collectionId, ctx.platform, ctx.userId);

    // 清除选中的分组如果被删除
    const filters = get().filters;
    if (filters.selectedGroupId === collectionId) {
      set({ rawCollections, collectionGroups, filters: { ...filters, selectedGroupId: null } });
    } else {
      set({ rawCollections, collectionGroups });
    }
  },
}));
