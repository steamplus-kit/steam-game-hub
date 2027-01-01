/**
 * 卡牌数据库服务
 *
 * 提供游戏卡牌数量数据库。
 *
 * 双数据源合并策略：
 * - SteamCardExchange（主）：通过代理 API 获取游戏名 + 卡牌数
 * - nolddor/steam-badges-db（补充）：GitHub Raw JSON，~15000+ 游戏
 *
 * 用途：
 * - 徽章页面显示"该游戏有 N 张卡牌"
 * - 挂卡页面预估卡牌掉落数量
 * - 市场页面计算成套成本
 */

import { isTauri } from '../lib/tauri';

// ── 类型 ──

/** 卡牌数据库条目 */
export interface CardDbEntry {
  /** 游戏名称 */
  name: string;
  /** 合成一级徽章所需卡牌数 */
  cardCount: number;
}

/** 卡牌数据库缓存 */
interface CardDbCache {
  data: Record<string, CardDbEntry>;
  updatedAt: number;
  source: string;
}

// ── 常量 ──

const SCE_CACHE_KEY = 'steam-card-db-sce';
const SCE_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 小时
const BADGES_DB_CACHE_KEY = 'steam-card-db-badges';
const BADGES_DB_CACHE_TTL = 6 * 60 * 60 * 1000; // 6 小时

const BADGES_DB_URL =
  'https://raw.githubusercontent.com/nolddor/steam-badges-db/main/data/badges.json';

// ── 内存缓存 ──

let memoryCache: Map<number, CardDbEntry> | null = null;
let loadPromise: Promise<Map<number, CardDbEntry>> | null = null;

// ── 本地缓存读写 ──

function readLocalCache(key: string, ttl: number): Record<string, CardDbEntry> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const cache: CardDbCache = JSON.parse(raw);
    if (Date.now() - cache.updatedAt > ttl) return null;
    return cache.data;
  } catch {
    return null;
  }
}

function writeLocalCache(key: string, data: Record<string, CardDbEntry>, source: string): void {
  try {
    const cache: CardDbCache = { data, updatedAt: Date.now(), source };
    localStorage.setItem(key, JSON.stringify(cache));
  } catch {
    // localStorage 写入失败（容量满等），忽略
  }
}

// ── 数据源 1: SteamCardExchange ──

/**
 * 从 SteamCardExchange 获取卡牌数据库
 *
 * 通过 Vite 代理 /api/carddb 访问，或 Tauri 直连
 */
async function fetchFromSCE(): Promise<Record<string, CardDbEntry> | null> {
  try {
    // 先查缓存
    const cached = readLocalCache(SCE_CACHE_KEY, SCE_CACHE_TTL);
    if (cached) return cached;

    const baseUrl = isTauri()
      ? 'https://www.steamcardexchange.net/api/request.php'
      : '/api/carddb';

    const url = `${baseUrl}?GetGamePrices`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) return null;

    const data: Array<[string, string, number, number]> = await res.json();
    if (!Array.isArray(data)) return null;

    const result: Record<string, CardDbEntry> = {};
    for (const item of data) {
      // 格式: [appId, gameName, cardCount, ?]
      if (!Array.isArray(item) || item.length < 3) continue;
      const [appIdStr, name, cardCount] = item;
      if (appIdStr && name && typeof cardCount === 'number' && cardCount > 0) {
        result[appIdStr] = { name, cardCount };
      }
    }

    if (Object.keys(result).length > 0) {
      writeLocalCache(SCE_CACHE_KEY, result, 'sce');
    }

    return result;
  } catch (err) {
    console.warn('[CardDB] SteamCardExchange 获取失败:', err);
    return null;
  }
}

// ── 数据源 2: nolddor/steam-badges-db ──

/**
 * 从 GitHub 获取 steam-badges-db
 *
 * 包含 ~15000+ 游戏的卡牌数量信息
 */
async function fetchFromBadgesDb(): Promise<Record<string, CardDbEntry> | null> {
  try {
    // 先查缓存
    const cached = readLocalCache(BADGES_DB_CACHE_KEY, BADGES_DB_CACHE_TTL);
    if (cached) return cached;

    const res = await fetch(BADGES_DB_URL, {
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) return null;

    const data: Record<string, { name?: string; appid?: number; cards?: number }> =
      await res.json();

    if (typeof data !== 'object' || data === null) return null;

    const result: Record<string, CardDbEntry> = {};
    for (const [appIdStr, entry] of Object.entries(data)) {
      if (entry?.name && typeof entry?.cards === 'number' && entry.cards > 0) {
        result[appIdStr] = { name: entry.name, cardCount: entry.cards };
      }
    }

    if (Object.keys(result).length > 0) {
      writeLocalCache(BADGES_DB_CACHE_KEY, result, 'badges-db');
    }

    return result;
  } catch (err) {
    console.warn('[CardDB] steam-badges-db 获取失败:', err);
    return null;
  }
}

// ── 合并加载 ──

/**
 * 加载卡牌数据库（双数据源合并）
 *
 * 优先使用 SteamCardExchange 数据，用 steam-badges-db 补充缺失条目。
 * 结果缓存在内存中，单例模式。
 */
export async function loadCardDb(): Promise<Map<number, CardDbEntry>> {
  // 已有内存缓存
  if (memoryCache) return memoryCache;

  // 防止并发重复加载
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const map = new Map<number, CardDbEntry>();

    // 并发获取两个数据源
    const [sceData, badgesData] = await Promise.all([
      fetchFromSCE(),
      fetchFromBadgesDb(),
    ]);

    // 先加载补充源（优先级低）
    if (badgesData) {
      for (const [appIdStr, entry] of Object.entries(badgesData)) {
        const appId = parseInt(appIdStr, 10);
        if (Number.isFinite(appId)) {
          map.set(appId, entry);
        }
      }
    }

    // 再加载主源（覆盖补充源）
    if (sceData) {
      for (const [appIdStr, entry] of Object.entries(sceData)) {
        const appId = parseInt(appIdStr, 10);
        if (Number.isFinite(appId)) {
          map.set(appId, entry);
        }
      }
    }

    memoryCache = map;
    return map;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

// ── 查询接口 ──

/**
 * 查询单个游戏的卡牌信息
 *
 * @param appId Steam App ID
 * @returns 卡牌数据库条目，不存在返回 null
 */
export async function getCardDbEntry(appId: number): Promise<CardDbEntry | null> {
  const db = await loadCardDb();
  return db.get(appId) ?? null;
}

/**
 * 批量查询卡牌信息
 *
 * @param appIds Steam App ID 数组
 * @returns appId → CardDbEntry 映射
 */
export async function getCardDbEntries(
  appIds: number[],
): Promise<Map<number, CardDbEntry>> {
  const db = await loadCardDb();
  const result = new Map<number, CardDbEntry>();
  for (const appId of appIds) {
    const entry = db.get(appId);
    if (entry) result.set(appId, entry);
  }
  return result;
}

/**
 * 搜索游戏名称
 *
 * @param query 搜索关键词
 * @param limit 返回数量上限
 * @returns 匹配的卡牌数据库条目列表
 */
export async function searchCardDb(
  query: string,
  limit: number = 20,
): Promise<Array<{ appId: number } & CardDbEntry>> {
  const db = await loadCardDb();
  const q = query.toLowerCase();
  const results: Array<{ appId: number } & CardDbEntry> = [];

  for (const [appId, entry] of db) {
    if (entry.name.toLowerCase().includes(q)) {
      results.push({ appId, ...entry });
      if (results.length >= limit) break;
    }
  }

  return results;
}

/**
 * 获取数据库统计信息
 */
export async function getCardDbStats(): Promise<{
  totalEntries: number;
  loadedAt: number | null;
}> {
  const db = await loadCardDb();
  return {
    totalEntries: db.size,
    loadedAt: memoryCache ? Date.now() : null,
  };
}

/**
 * 强制刷新缓存
 */
export async function refreshCardDb(): Promise<void> {
  memoryCache = null;
  localStorage.removeItem(SCE_CACHE_KEY);
  localStorage.removeItem(BADGES_DB_CACHE_KEY);
  await loadCardDb();
}
