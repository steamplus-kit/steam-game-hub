/**
 * 年度大作 (Game of the Year) 服务
 *
 * 从可配置的数据源获取年度大作数据，
 * 支持按年份筛选、永久缓存 + 增量合并。
 *
 * 数据源：通过 VITE_GOTY_DATA_BASE 指定（默认使用站点静态目录 /data/goty/）
 */

import { getDB } from '../db/database.js';
import { loadSetting, saveSetting } from '../store/persist.js';

// ═══ 类型定义 ═══

/** 年度大作原始数据 */
interface GotyGameRaw {
  appid: number;
  name: string;
  date?: string;
  publisher?: string;
  genres?: string[];
  header_image?: string;
}

/** 标准化的年度大作 */
export interface GotyGame {
  appId: number;
  name: string;
  releaseDate: string | null;
  publisher: string;
  genres: string[];
  headerImage: string | null;
  year: number;
  isOwned: boolean;
  updatedAt: number;
}

/** Dexie 记录 */
export interface GotyRecord {
  appId: number;
  name: string;
  releaseDate: string | null;
  publisher: string;
  genres: string[];
  headerImage: string | null;
  year: number;
  updatedAt: number;
}

/** 同步元数据 */
interface GotySyncMeta {
  lastSyncedAt: number;
  count: number;
  years: number[];
}

// ═══ 常量 ═══

function resolveDataBase(): string {
  const raw = import.meta.env.VITE_GOTY_DATA_BASE as string | undefined;
  const base = raw && raw.trim().length > 0 ? raw.trim() : '/data/goty/';
  return base.endsWith('/') ? base : `${base}/`;
}

const CDN_BASE = resolveDataBase();
const META_KEY = 'goty-sync-meta';
const SUPPORTED_YEARS = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h

// ═══ 网络获取 ═══

async function fetchYearData(year: number): Promise<GotyGameRaw[]> {
  const url = `${CDN_BASE}${year}.json`;
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return [];
    const data: unknown = await resp.json();
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object' && 'games' in data) {
      return (data as { games: GotyGameRaw[] }).games;
    }
    return [];
  } catch {
    return [];
  }
}

function normalize(raw: GotyGameRaw, year: number): GotyGame {
  return {
    appId: raw.appid,
    name: raw.name || 'Unknown',
    releaseDate: raw.date ?? null,
    publisher: raw.publisher || '',
    genres: raw.genres ?? [],
    headerImage: raw.header_image ?? null,
    year,
    isOwned: false,
    updatedAt: Date.now(),
  };
}

// ═══ Dexie 持久化 ═══

export async function loadGotyFromDexie(): Promise<GotyGame[]> {
  try {
    const records = await getDB().goty_games.toArray();
    return records.map((r) => ({ ...r, isOwned: false }));
  } catch {
    return [];
  }
}

export async function saveGotyToDexie(games: GotyGame[]): Promise<void> {
  const records: GotyRecord[] = games.map((g) => ({
    appId: g.appId,
    name: g.name,
    releaseDate: g.releaseDate,
    publisher: g.publisher,
    genres: g.genres,
    headerImage: g.headerImage,
    year: g.year,
    updatedAt: g.updatedAt,
  }));
  await getDB().goty_games.bulkPut(records);
}

export async function mergeGotyGames(fresh: GotyGame[]): Promise<GotyGame[]> {
  const existing = await loadGotyFromDexie();
  const merged = new Map<number, GotyGame>();
  for (const g of existing) merged.set(g.appId, g);
  for (const g of fresh) merged.set(g.appId, g);
  const result = Array.from(merged.values());
  await saveGotyToDexie(result);
  return result;
}

// ═══ 同步元数据 ═══

export async function getGotySyncMeta(): Promise<GotySyncMeta> {
  return (await loadSetting(META_KEY)) ?? { lastSyncedAt: 0, count: 0, years: [] };
}

export async function saveGotySyncMeta(meta: GotySyncMeta): Promise<void> {
  await saveSetting(META_KEY, meta);
}

export function isGotyStale(meta: GotySyncMeta): boolean {
  if (meta.lastSyncedAt === 0) return true;
  return Date.now() - meta.lastSyncedAt > CACHE_TTL_MS;
}

// ═══ 完整同步 ═══

export async function syncGotyGames(
  force = false,
  onProgress?: (msg: string) => void,
): Promise<GotyGame[]> {
  const meta = await getGotySyncMeta();
  if (!force && !isGotyStale(meta)) {
    return loadGotyFromDexie();
  }

  onProgress?.('正在获取年度大作数据...');
  const allGames: GotyGame[] = [];

  for (const year of SUPPORTED_YEARS) {
    onProgress?.(`获取 ${year} 年数据...`);
    const rawGames = await fetchYearData(year);
    allGames.push(...rawGames.map((r) => normalize(r, year)));
  }

  if (allGames.length === 0) return loadGotyFromDexie();

  const merged = await mergeGotyGames(allGames);
  await saveGotySyncMeta({
    lastSyncedAt: Date.now(),
    count: merged.length,
    years: SUPPORTED_YEARS,
  });
  return merged;
}

// ═══ 统计 ═══

export interface GotyStats {
  total: number;
  byYear: Record<number, number>;
  owned: number;
  publishers: number;
}

export function calculateGotyStats(games: GotyGame[]): GotyStats {
  const byYear: Record<number, number> = {};
  const publishers = new Set<string>();
  let owned = 0;

  for (const g of games) {
    byYear[g.year] = (byYear[g.year] || 0) + 1;
    if (g.publisher) publishers.add(g.publisher);
    if (g.isOwned) owned++;
  }

  return { total: games.length, byYear, owned, publishers: publishers.size };
}
