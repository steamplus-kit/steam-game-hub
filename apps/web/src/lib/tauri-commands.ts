/**
 * Tauri Commands 调用封装
 * 用于替代 Dexie IndexedDB 操作,统一使用后端 SQLite 数据源
 */

import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './tauri';

// ─────────────────────────────────────────────────────────────────────────────
// 类型定义 (与后端 Rust Schema 一致)
// ─────────────────────────────────────────────────────────────────────────────

export interface TenantContext {
  platform: string;
  userId: string;
}

/** 游戏记录 */
export interface Game {
  app_id: number;
  platform: string;
  user_id: string;
  name_cn?: string;
  name_en?: string;
  app_type?: string;
  genres?: string;
  publisher?: string;
  developer?: string;
  release_date?: number;
  playtime_forever: number;
  playtime_two_weeks: number;
  rating?: number;
  is_favorite: boolean;
  is_delisted: boolean;
  source: string;
  tags?: string;
  created_at: string;
  updated_at: string;
}

/** 交易记录 */
export interface Transaction {
  id: number;
  platform: string;
  user_id: string;
  uid?: string;
  date?: string;
  date_pkg?: string;
  wallet?: string;
  type: string;
  category?: string;
  item?: string;
  name?: string;
  app_id?: number;
  app_name?: string;
  transaction_id?: string;
  amount?: number;
  change?: string;
  rate?: number;
  rate_pkg?: number;
  source: string;
  created_at: string;
  updated_at: string;
}

/** 游戏时长记录 */
export interface PlaytimeRecord {
  id: number;
  platform: string;
  user_id: string;
  app_id: number;
  playtime: number;
  recorded_date: string;
  created_at: string;
}

/** 成就记录 */
export interface Achievement {
  id: number;
  platform: string;
  user_id: string;
  app_id: number;
  achievement_id: string;
  name?: string;
  description?: string;
  unlocked: boolean;
  unlocked_at?: string;
  icon?: string;
  rarity?: number;
  created_at: string;
  updated_at: string;
}

/** 好友记录 */
export interface Friend {
  id: number;
  platform: string;
  user_id: string;
  friend_id: string;
  friend_name?: string;
  friend_avatar?: string;
  relationship?: string;
  friend_since?: number;
  created_at: string;
  updated_at: string;
}

/** 导入结果 */
export interface ImportResult {
  added: number;
  updated: number;
  total: number;
}

/** 游戏统计 */
export interface GameStats {
  total: number;
  favorites: number;
  total_playtime: number;
}

/** 交易统计 */
export interface TransactionStats {
  total_count: number;
  purchase_count: number;
  refund_count: number;
  total_spent: number;
  total_refunded: number;
}

/** 迁移结果 */
export interface MigrationResult {
  success: boolean;
  games_migrated: number;
  transactions_migrated: number;
  playtime_records_migrated: number;
  achievements_migrated: number;
  friends_migrated: number;
  errors: string[];
  migrated_at: string;
}

/** 迁移验证 */
export interface MigrationVerification {
  games_count: number;
  transactions_count: number;
  playtime_count: number;
  achievements_count: number;
  friends_count: number;
  verified_at: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// 游戏管理命令
// ─────────────────────────────────────────────────────────────────────────────

/** 获取游戏列表 */
export async function getGames(
  tenant: TenantContext,
  filters?: {
    is_favorite?: boolean;
    is_delisted?: boolean;
    app_type?: string;
    limit?: number;
  }
): Promise<Game[]> {
  return invoke('get_games', {
    platform: tenant.platform,
    user_id: tenant.userId,
    filters,
  });
}

/** 导入游戏 */
export async function importGames(
  tenant: TenantContext,
  games: Record<string, unknown>[],
  source: string
): Promise<ImportResult> {
  return invoke('import_games', {
    platform: tenant.platform,
    user_id: tenant.userId,
    games,
    source,
  });
}

/** 更新游戏 */
export async function updateGame(
  tenant: TenantContext,
  appId: number,
  updates: Record<string, unknown>
): Promise<void> {
  return invoke('update_game', {
    platform: tenant.platform,
    user_id: tenant.userId,
    app_id: appId,
    updates,
  });
}

/** 切换收藏状态 */
export async function toggleFavorite(
  tenant: TenantContext,
  appId: number
): Promise<boolean> {
  return invoke('toggle_favorite', {
    platform: tenant.platform,
    user_id: tenant.userId,
    app_id: appId,
  });
}

/** 删除游戏 */
export async function deleteGame(
  tenant: TenantContext,
  appId: number
): Promise<void> {
  return invoke('delete_game', {
    platform: tenant.platform,
    user_id: tenant.userId,
    app_id: appId,
  });
}

/** 获取游戏统计 */
export async function getGameStats(tenant: TenantContext): Promise<GameStats> {
  return invoke('get_game_stats', {
    platform: tenant.platform,
    user_id: tenant.userId,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 交易管理命令
// ─────────────────────────────────────────────────────────────────────────────

/** 获取交易记录 */
export async function getTransactions(
  tenant: TenantContext,
  filters?: {
    app_id?: number;
    type?: string;
    limit?: number;
  }
): Promise<Transaction[]> {
  return invoke('get_transactions', {
    platform: tenant.platform,
    user_id: tenant.userId,
    filters,
  });
}

/** 导入交易记录 */
export async function importTransactions(
  tenant: TenantContext,
  transactions: Record<string, unknown>[]
): Promise<ImportResult> {
  return invoke('import_transactions', {
    platform: tenant.platform,
    user_id: tenant.userId,
    transactions,
  });
}

/** 获取交易统计 */
export async function getTransactionStats(
  tenant: TenantContext,
  year?: number
): Promise<TransactionStats> {
  return invoke('get_transaction_stats', {
    platform: tenant.platform,
    user_id: tenant.userId,
    year,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 缓存管理命令
// ─────────────────────────────────────────────────────────────────────────────

/** 获取游戏详情缓存 */
export async function getCachedGameDetails(
  appId: number,
  forceRefresh = false
): Promise<Record<string, unknown> | null> {
  return invoke('get_cached_game_details', {
    app_id: appId,
    force_refresh: forceRefresh,
  });
}

/** 更新游戏详情缓存 */
export async function updateGameDetailsCache(
  appId: number,
  details: Record<string, unknown>
): Promise<void> {
  return invoke('update_game_details_cache', {
    app_id: appId,
    details,
  });
}

/** 清理过期缓存 */
export async function clearExpiredCache(): Promise<{
  cleared_count: number;
  cleared_at: string;
}> {
  return invoke('clear_expired_cache');
}

/** 获取缓存统计 */
export async function getCacheStats(): Promise<{
  game_cache_count: number;
  ai_cache_count: number;
  expired_count: number;
}> {
  return invoke('get_cache_stats');
}

// ─────────────────────────────────────────────────────────────────────────────
// 历史记录命令
// ─────────────────────────────────────────────────────────────────────────────

/** 获取同步历史 */
export async function getSyncHistory(
  tenant: TenantContext,
  days: number
): Promise<Record<string, unknown>[]> {
  return invoke('get_sync_history', {
    platform: tenant.platform,
    user_id: tenant.userId,
    days,
  });
}

/** 获取游戏操作历史 */
export async function getGameOperationHistory(
  tenant: TenantContext,
  appId?: number,
  limit = 100
): Promise<Record<string, unknown>[]> {
  return invoke('get_game_operation_history', {
    platform: tenant.platform,
    user_id: tenant.userId,
    app_id: appId,
    limit,
  });
}

/** 清理旧历史记录 */
export async function clearOldHistory(
  tenant: TenantContext,
  days: number
): Promise<{
  game_ops_deleted: number;
  sync_history_deleted: number;
  cleared_at: string;
}> {
  return invoke('clear_old_history', {
    platform: tenant.platform,
    user_id: tenant.userId,
    days,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 设置管理命令
// ─────────────────────────────────────────────────────────────────────────────

/** 获取设置 */
export async function getSetting(
  tenant: TenantContext,
  key: string
): Promise<string | null> {
  return invoke('get_setting', {
    platform: tenant.platform,
    user_id: tenant.userId,
    key,
  });
}

/** 设置值 */
export async function setSetting(
  tenant: TenantContext,
  key: string,
  value: string,
  isEncrypted = false
): Promise<void> {
  return invoke('set_setting', {
    platform: tenant.platform,
    user_id: tenant.userId,
    key,
    value,
    is_encrypted: isEncrypted,
  });
}

/** 获取所有设置 */
export async function getAllSettings(
  tenant: TenantContext
): Promise<Record<string, string>> {
  return invoke('get_all_settings', {
    platform: tenant.platform,
    user_id: tenant.userId,
  });
}

/** 删除设置 */
export async function deleteSetting(
  tenant: TenantContext,
  key: string
): Promise<void> {
  return invoke('delete_setting', {
    platform: tenant.platform,
    user_id: tenant.userId,
    key,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 数据同步命令
// ─────────────────────────────────────────────────────────────────────────────

/** 同步游戏数据 */
export async function syncGames(
  tenant: TenantContext,
  games: Record<string, unknown>[],
  source: string
): Promise<{
  success: boolean;
  sync_id: number;
  import_result: ImportResult;
  message: string;
}> {
  return invoke('sync_games', {
    platform: tenant.platform,
    user_id: tenant.userId,
    games,
    source,
  });
}

/** 同步交易数据 */
export async function syncTransactions(
  tenant: TenantContext,
  transactions: Record<string, unknown>[]
): Promise<{
  success: boolean;
  sync_id: number;
  import_result: ImportResult;
  message: string;
}> {
  return invoke('sync_transactions', {
    platform: tenant.platform,
    user_id: tenant.userId,
    transactions,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 数据迁移命令
// ─────────────────────────────────────────────────────────────────────────────

/** 从 IndexedDB 迁移数据 */
export async function migrateFromIndexedDB(
  exportFile: string,
  platform: string,
  userId: string
): Promise<MigrationResult> {
  return invoke('migrate_from_indexeddb_command', {
    export_file: exportFile,
    platform,
    user_id: userId,
  });
}

/** 验证迁移结果 */
export async function verifyMigration(
  platform: string,
  userId: string
): Promise<MigrationVerification> {
  return invoke('verify_migration_command', {
    platform,
    user_id: userId,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 辅助函数 - 租户上下文管理
// ─────────────────────────────────────────────────────────────────────────────

/** 允许的平台标识白名单 */
const ALLOWED_PLATFORMS = ['steam', 'playstation', 'nintendo', 'xbox', 'epic'] as const;

/**
 * 校验租户上下文字段，防止注入和伪造。
 * - platform 必须在白名单中
 * - userId 必须为非空且仅含字母数字/下划线/短横线（最长 64 字符）
 */
function validateTenant(tenant: unknown): TenantContext | null {
  if (typeof tenant !== 'object' || tenant === null) return null;
  const t = tenant as Record<string, unknown>;
  const platform = typeof t.platform === 'string' ? t.platform : '';
  const userId = typeof t.userId === 'string' ? t.userId : '';

  if (!(ALLOWED_PLATFORMS as readonly string[]).includes(platform)) return null;
  if (userId.length === 0 || userId.length > 64) return null;
  // 仅允许字母数字、下划线、短横线
  if (!/^[a-zA-Z0-9_-]+$/.test(userId)) return null;

  return { platform, userId };
}

/** Tauri 环境 plugin-store 实例缓存（避免重复创建） */
let tauriStorePromise: Promise<unknown> | null = null;

/** 获取 Tauri plugin-store 实例 */
async function getTauriStore(): Promise<unknown> {
  if (!tauriStorePromise) {
    tauriStorePromise = import('@tauri-apps/plugin-store').then((mod) => {
      // plugin-store v2: create Store via load()
      return mod.load('.tenant-context.dat', { autoSave: false });
    });
  }
  return tauriStorePromise;
}

/** Tauri 环境下的异步租户上下文获取 */
async function getTenantFromTauriStore(): Promise<TenantContext | null> {
  try {
    const store = (await getTauriStore()) as {
      get: (key: string) => Promise<unknown>;
    };
    const raw = await store.get('active_platform_context');
    return validateTenant(raw);
  } catch {
    return null;
  }
}

/** Tauri 环境下的异步租户上下文设置 */
async function setTenantToTauriStore(tenant: TenantContext): Promise<boolean> {
  const validated = validateTenant(tenant);
  if (!validated) return false;
  try {
    const store = (await getTauriStore()) as {
      set: (key: string, value: unknown) => void;
      save: () => Promise<void>;
    };
    store.set('active_platform_context', validated);
    await store.save();
    return true;
  } catch {
    return false;
  }
}

/**
 * 获取当前租户上下文。
 *
 * - **Tauri 环境**：优先从 localStorage 缓存读取（带校验），应用启动时
 *   应先调用 `getCurrentTenantAsync()` 从 plugin-store 同步到 localStorage。
 * - **Web 环境**：从 localStorage 读取（带校验）。
 * - 所有来源均经过 `validateTenant` 校验，拒绝非法 platform/userId。
 */
export function getCurrentTenant(): TenantContext {
  const raw = localStorage.getItem('active_platform_context');
  if (raw) {
    try {
      const validated = validateTenant(JSON.parse(raw));
      if (validated) return validated;
    } catch {
      // 校验失败或 JSON 解析失败，返回默认值
    }
  }

  // 默认返回 steam 平台（未登录状态）
  return {
    platform: 'steam',
    userId: '',
  };
}

/**
 * 异步获取当前租户上下文（Tauri 环境推荐使用）。
 *
 * Tauri 环境下从 plugin-store 读取并同步到 localStorage 缓存；
 * Web 环境下等价于 `getCurrentTenant()`。
 */
export async function getCurrentTenantAsync(): Promise<TenantContext> {
  if (isTauri()) {
    const fromStore = await getTenantFromTauriStore();
    if (fromStore) {
      // 同步到 localStorage 缓存，供同步读取使用
      localStorage.setItem('active_platform_context', JSON.stringify(fromStore));
      return fromStore;
    }
  }
  return getCurrentTenant();
}

/**
 * 设置当前租户上下文。
 *
 * - **Tauri 环境**：写入 plugin-store（安全存储）+ localStorage（缓存）。
 * - **Web 环境**：仅写入 localStorage。
 * - 所有值经 `validateTenant` 校验后才存储。
 */
export function setCurrentTenant(tenant: TenantContext): void {
  const validated = validateTenant(tenant);
  if (!validated) {
    console.warn('setCurrentTenant: 校验失败，拒绝写入', tenant);
    return;
  }
  // 写入 localStorage（同步，作为缓存/降级）
  localStorage.setItem('active_platform_context', JSON.stringify(validated));
  // Tauri 环境下异步写入 plugin-store（不阻塞）
  if (isTauri()) {
    void setTenantToTauriStore(validated);
  }
}

/** 检查是否已登录 */
export function isLoggedIn(): boolean {
  const tenant = getCurrentTenant();
  return tenant.userId !== '';
}

// ─────────────────────────────────────────────────────────────────────────────
// 时长记录
// ─────────────────────────────────────────────────────────────────────────────

export async function getPlaytimeRecords(
  tenant: TenantContext,
  appId?: number,
  limit?: number
): Promise<PlaytimeRecord[]> {
  return invoke('get_playtime_records', {
    platform: tenant.platform,
    user_id: tenant.userId,
    app_id: appId ?? null,
    limit: limit ?? null,
  });
}

export async function importPlaytimeRecords(
  tenant: TenantContext,
  records: unknown[]
): Promise<ImportResult> {
  return invoke('import_playtime_records', {
    platform: tenant.platform,
    user_id: tenant.userId,
    records,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 成就
// ─────────────────────────────────────────────────────────────────────────────

export async function getAchievements(
  tenant: TenantContext,
  appId: number
): Promise<Achievement[]> {
  return invoke('get_achievements', {
    platform: tenant.platform,
    user_id: tenant.userId,
    app_id: appId,
  });
}

export async function importAchievements(
  tenant: TenantContext,
  appId: number,
  achievements: unknown[]
): Promise<ImportResult> {
  return invoke('import_achievements', {
    platform: tenant.platform,
    user_id: tenant.userId,
    app_id: appId,
    achievements,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 好友
// ─────────────────────────────────────────────────────────────────────────────

export async function getFriends(
  tenant: TenantContext,
  limit?: number
): Promise<Friend[]> {
  return invoke('get_friends', {
    platform: tenant.platform,
    user_id: tenant.userId,
    limit: limit ?? null,
  });
}

export async function importFriends(
  tenant: TenantContext,
  friends: unknown[]
): Promise<ImportResult> {
  return invoke('import_friends', {
    platform: tenant.platform,
    user_id: tenant.userId,
    friends,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 收藏分组
// ─────────────────────────────────────────────────────────────────────────────

export interface Collection {
  id: string;
  platform: string;
  user_id: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export async function getCollections(tenant: TenantContext): Promise<Collection[]> {
  return invoke('get_collections', {
    platform: tenant.platform,
    user_id: tenant.userId,
  });
}

export async function upsertCollection(
  tenant: TenantContext,
  id: string,
  name: string,
  description?: string,
  icon?: string,
  color?: string
): Promise<void> {
  return invoke('upsert_collection', {
    platform: tenant.platform,
    user_id: tenant.userId,
    id,
    name,
    description: description ?? null,
    icon: icon ?? null,
    color: color ?? null,
  });
}

export async function deleteCollection(
  tenant: TenantContext,
  id: string
): Promise<void> {
  return invoke('delete_collection', {
    platform: tenant.platform,
    user_id: tenant.userId,
    id,
  });
}

export async function addGameToCollection(
  collectionId: string,
  appId: number
): Promise<void> {
  return invoke('add_game_to_collection', {
    collectionId,
    app_id: appId,
  });
}

export async function removeGameFromCollection(
  collectionId: string,
  appId: number
): Promise<void> {
  return invoke('remove_game_from_collection', {
    collectionId,
    app_id: appId,
  });
}

export async function getCollectionGames(collectionId: string): Promise<number[]> {
  return invoke('get_collection_games', {
    collectionId,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Steam 云存档回写命令
// ─────────────────────────────────────────────────────────────────────────────

/** Steam 云存档文件信息 */
export interface SteamCloudCollectionsInfo {
  /** 文件是否存在 */
  exists: boolean;
  /** 文件路径 */
  file_path: string;
  /** 文件大小（字节） */
  file_size: number;
  /** 最后修改时间（Unix 秒） */
  modified_at: number;
  /** Steam 客户端是否正在运行 */
  steam_running: boolean;
}

/** 回写结果 */
export interface SteamCloudWriteResult {
  /** 是否成功 */
  success: boolean;
  /** 备份文件路径（如果已创建备份） */
  backup_path: string | null;
  /** 写入的字节数 */
  bytes_written: number;
  /** 消息 */
  message: string;
}

/** 获取 Steam 云存档收藏分组文件信息 */
export async function getSteamCloudCollectionsInfo(): Promise<SteamCloudCollectionsInfo> {
  return invoke('get_steam_cloud_collections_info');
}

/** 将收藏分组数据回写到 Steam 云存档文件 */
export async function writeSteamCloudCollections(content: string): Promise<SteamCloudWriteResult> {
  return invoke('write_steam_cloud_collections', { content });
}

/** 检查 Steam 客户端是否正在运行 */
export async function checkSteamRunning(): Promise<boolean> {
  return invoke('check_steam_running');
}

/** 备份文件信息 */
export interface CollectionBackupInfo {
  /** 备份文件名 */
  filename: string;
  /** 备份文件完整路径 */
  file_path: string;
  /** 文件大小（字节） */
  file_size: number;
  /** 修改时间（Unix 秒） */
  modified_at: number;
}

/** 列出所有可用的收藏分组备份文件 */
export async function listCollectionBackups(): Promise<CollectionBackupInfo[]> {
  return invoke('list_collection_backups');
}

/** 读取指定备份文件的内容 */
export async function readCollectionBackup(filename: string): Promise<string> {
  return invoke('read_collection_backup', { filename });
}