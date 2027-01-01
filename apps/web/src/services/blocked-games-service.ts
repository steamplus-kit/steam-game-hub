/**
 * 锁区游戏服务
 *
 * 从 steam-tracker.com 获取锁区/下架游戏数据，支持手动 JSON 导入。
 */

import { getDB } from '../db/database.js';
import { loadSetting, saveSetting } from '../store/persist.js';

export type BlockType = 'banned' | 'purchase_disabled' | 'regional' | 'manual';

export interface BlockedGame {
  appId: number;
  name: string;
  blockType: BlockType;
  reason: string;
  regions: string[];
  ownerPercentage: number;
  headerImage: string | null;
  isOwned: boolean;
  source: 'steam-tracker' | 'manual';
  updatedAt: number;
}

export interface BlockedGameRecord {
  appId: number;
  name: string;
  blockType: BlockType;
  reason: string;
  regions: string[];
  ownerPercentage: number;
  headerImage: string | null;
  source: 'steam-tracker' | 'manual';
  updatedAt: number;
}

interface BlockedSyncMeta {
  lastSyncedAt: number;
  count: number;
}

const META_KEY = 'blocked-games-sync-meta';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// ═══ 从 steam-tracker.com 获取 ═══

const BLOCKED_CATEGORY_IDS: Record<number, BlockType> = {
  3: 'purchase_disabled',
  20: 'banned',
};

async function fetchBlockedFromTracker(): Promise<BlockedGame[]> {
  try {
    const resp = await fetch('https://steam-tracker.com/apps?type=blocked', {
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) return [];
    const data: unknown = await resp.json();
    const items = Array.isArray(data) ? data : (data as { apps?: unknown[] }).apps ?? [];
    return (items as Array<Record<string, unknown>>).map((item) => ({
      appId: Number(item.appid ?? item.appId ?? 0),
      name: String(item.name ?? 'Unknown'),
      blockType: BLOCKED_CATEGORY_IDS[Number(item.category_id)] ?? 'regional',
      reason: String(item.reason ?? ''),
      regions: Array.isArray(item.regions) ? item.regions : [],
      ownerPercentage: Number(item.owner_percentage ?? 0),
      headerImage: item.header_image ? String(item.header_image) : null,
      isOwned: false,
      source: 'steam-tracker' as const,
      updatedAt: Date.now(),
    })).filter((g) => g.appId > 0);
  } catch {
    return [];
  }
}

// ═══ Dexie 持久化 ═══

export async function loadBlockedFromDexie(): Promise<BlockedGame[]> {
  try {
    const records = await getDB().blocked_games.toArray();
    return records.map((r) => ({ ...r, isOwned: false }));
  } catch {
    return [];
  }
}

export async function saveBlockedToDexie(games: BlockedGame[]): Promise<void> {
  const records: BlockedGameRecord[] = games.map((g) => ({
    appId: g.appId, name: g.name, blockType: g.blockType, reason: g.reason,
    regions: g.regions, ownerPercentage: g.ownerPercentage, headerImage: g.headerImage,
    source: g.source, updatedAt: g.updatedAt,
  }));
  await getDB().blocked_games.bulkPut(records);
}

export async function mergeBlockedGames(fresh: BlockedGame[]): Promise<BlockedGame[]> {
  const existing = await loadBlockedFromDexie();
  const merged = new Map<number, BlockedGame>();
  for (const g of existing) merged.set(g.appId, g);
  for (const g of fresh) {
    const prev = merged.get(g.appId);
    if (!prev || g.source === 'manual') merged.set(g.appId, g);
  }
  const result = Array.from(merged.values());
  await saveBlockedToDexie(result);
  return result;
}

// ═══ 同步元数据 ═══

export async function getBlockedSyncMeta(): Promise<BlockedSyncMeta> {
  return (await loadSetting(META_KEY)) ?? { lastSyncedAt: 0, count: 0 };
}

export async function saveBlockedSyncMeta(meta: BlockedSyncMeta): Promise<void> {
  await saveSetting(META_KEY, meta);
}

export function isBlockedStale(meta: BlockedSyncMeta): boolean {
  if (meta.lastSyncedAt === 0) return true;
  return Date.now() - meta.lastSyncedAt > CACHE_TTL_MS;
}

// ═══ 同步 ═══

export async function syncBlockedGames(force = false): Promise<BlockedGame[]> {
  const meta = await getBlockedSyncMeta();
  if (!force && !isBlockedStale(meta)) return loadBlockedFromDexie();

  const fresh = await fetchBlockedFromTracker();
  if (fresh.length === 0) return loadBlockedFromDexie();

  const merged = await mergeBlockedGames(fresh);
  await saveBlockedSyncMeta({ lastSyncedAt: Date.now(), count: merged.length });
  return merged;
}

// ═══ 手动导入 ═══

export async function importBlockedJson(jsonText: string): Promise<BlockedGame[]> {
  const data = JSON.parse(jsonText);
  const rawArray: Array<Record<string, unknown>> = Array.isArray(data) ? data : [];
  const games: BlockedGame[] = rawArray.map((item) => ({
    appId: Number(item.appid ?? item.appId ?? 0),
    name: String(item.name ?? 'Unknown'),
    blockType: (item.blockType as BlockType) ?? 'manual',
    reason: String(item.reason ?? ''),
    regions: Array.isArray(item.regions) ? item.regions : [],
    ownerPercentage: Number(item.ownerPercentage ?? 0),
    headerImage: item.headerImage ? String(item.headerImage) : null,
    isOwned: false,
    source: 'manual' as const,
    updatedAt: Date.now(),
  })).filter((g) => g.appId > 0);

  const merged = await mergeBlockedGames(games);
  await saveBlockedSyncMeta({ lastSyncedAt: Date.now(), count: merged.length });
  return merged;
}

// ═══ 统计 ═══

export interface BlockedStats {
  total: number;
  byType: Record<BlockType, number>;
  owned: number;
}

export function calculateBlockedStats(games: BlockedGame[]): BlockedStats {
  const byType: Record<BlockType, number> = { banned: 0, purchase_disabled: 0, regional: 0, manual: 0 };
  let owned = 0;
  for (const g of games) {
    byType[g.blockType]++;
    if (g.isOwned) owned++;
  }
  return { total: games.length, byType, owned };
}

const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  banned: '已封禁',
  purchase_disabled: '禁止购买',
  regional: '区域限制',
  manual: '手动添加',
};

export { BLOCK_TYPE_LABELS };
