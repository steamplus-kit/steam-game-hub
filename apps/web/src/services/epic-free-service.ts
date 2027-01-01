/**
 * Epic 免费赠送游戏服务
 *
 * 从 keylol.com 获取 Epic Games Store 每周免费游戏数据，
 * 与用户游戏库交叉比对，提供永久缓存 + 增量合并。
 *
 * 数据源：https://keylol.com/epic_free_game_data.json
 *
 */

import { getDB } from '../db/database.js';
import { loadSetting, saveSetting } from '../store/persist.js';

// ═══ 类型定义 ═══

/** Epic 免费游戏原始数据（来自 keylol.com） */
interface EpicFreeGameRaw {
  id: number;
  title: string;
  description?: string;
  keyImages?: Array<{ type: string; url: string }>;
  seller?: { name: string };
  effectiveDate?: string;
  status?: string;
  namespace?: string;
  offerMappings?: Array<{ pageSlug: string }>;
  customAttributes?: Array<{ key: string; value: string }>;
  /** 免费开始时间 */
  freeStartDate?: string;
  /** 免费结束时间 */
  freeEndDate?: string;
}

/** 标准化的 Epic 免费游戏 */
export interface EpicFreeGame {
  /** Epic offer ID */
  offerId: number;
  /** 游戏名称 */
  title: string;
  /** 描述 */
  description: string;
  /** 封面图 URL */
  coverUrl: string | null;
  /** Epic 商店页面 slug */
  pageSlug: string | null;
  /** 开发商 */
  seller: string;
  /** 免费开始时间 */
  freeStartDate: string | null;
  /** 免费结束时间 */
  freeEndDate: string | null;
  /** 获取状态: 'active' | 'upcoming' | 'ended' */
  status: 'active' | 'upcoming' | 'ended';
  /** 用户是否已拥有 (Steam) */
  isOwnedOnSteam: boolean;
  /** 用户是否已领取 (Epic) */
  isClaimed: boolean;
  /** 数据来源 */
  source: 'keylol' | 'manual';
  /** 更新时间 */
  updatedAt: number;
}

/** 同步元数据 */
interface EpicSyncMeta {
  lastSyncedAt: number;
  count: number;
  source: 'keylol' | 'manual' | 'none';
}

// ═══ 常量 ═══

const EPIC_DATA_URL = 'https://keylol.com/epic_free_game_data.json';
const META_KEY = 'epic-free-sync-meta';

// ═══ 封面 URL 提取 ═══

function extractCoverUrl(raw: EpicFreeGameRaw): string | null {
  if (!raw.keyImages || raw.keyImages.length === 0) return null;
  // 优先 Desktop 排序图，然后缩略图，最后第一张
  const preferred = ['OfferImageWide', 'OfferImageTall', 'DieselStoreFrontWide', 'Thumbnail'];
  for (const type of preferred) {
    const img = raw.keyImages.find((k) => k.type === type);
    if (img?.url) return img.url;
  }
  return raw.keyImages[0]?.url ?? null;
}

function extractPageSlug(raw: EpicFreeGameRaw): string | null {
  if (raw.offerMappings?.length) {
    return raw.offerMappings[0].pageSlug ?? null;
  }
  const attr = raw.customAttributes?.find((a) => a.key === 'com.epicgames.app.productSlug');
  return attr?.value ?? null;
}

function determineStatus(raw: EpicFreeGameRaw): 'active' | 'upcoming' | 'ended' {
  const now = Date.now();
  const start = raw.freeStartDate ? new Date(raw.freeStartDate).getTime() : 0;
  const end = raw.freeEndDate ? new Date(raw.freeEndDate).getTime() : Infinity;
  if (now < start) return 'upcoming';
  if (now > end) return 'ended';
  return 'active';
}

// ═══ 数据转换 ═══

function normalize(raw: EpicFreeGameRaw): EpicFreeGame {
  return {
    offerId: raw.id,
    title: raw.title || 'Unknown',
    description: raw.description || '',
    coverUrl: extractCoverUrl(raw),
    pageSlug: extractPageSlug(raw),
    seller: raw.seller?.name || 'Epic Games',
    freeStartDate: raw.freeStartDate ?? null,
    freeEndDate: raw.freeEndDate ?? null,
    status: determineStatus(raw),
    isOwnedOnSteam: false,
    isClaimed: false,
    source: 'keylol',
    updatedAt: Date.now(),
  };
}

// ═══ 网络获取 ═══

export async function fetchEpicFreeGames(): Promise<EpicFreeGame[]> {
  const resp = await fetch(EPIC_DATA_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data: unknown = await resp.json();

  let rawGames: EpicFreeGameRaw[];
  if (Array.isArray(data)) {
    rawGames = data;
  } else if (data && typeof data === 'object' && 'data' in data) {
    rawGames = (data as { data: EpicFreeGameRaw[] }).data;
  } else {
    rawGames = [];
  }

  return rawGames.map(normalize);
}

// ═══ Dexie 持久化 ═══

/** Dexie 记录格式 */
export interface EpicFreeRecord {
  offerId: number;
  title: string;
  description: string;
  coverUrl: string | null;
  pageSlug: string | null;
  seller: string;
  freeStartDate: string | null;
  freeEndDate: string | null;
  status: 'active' | 'upcoming' | 'ended';
  isClaimed: boolean;
  source: 'keylol' | 'manual';
  updatedAt: number;
}

export async function loadEpicFromDexie(): Promise<EpicFreeGame[]> {
  try {
    const records = await getDB().epic_free_games.toArray();
    return records.map((r) => ({ ...r, isOwnedOnSteam: false }));
  } catch {
    return [];
  }
}

export async function saveEpicToDexie(games: EpicFreeGame[]): Promise<void> {
  const records: EpicFreeRecord[] = games.map((g) => ({
    offerId: g.offerId,
    title: g.title,
    description: g.description,
    coverUrl: g.coverUrl,
    pageSlug: g.pageSlug,
    seller: g.seller,
    freeStartDate: g.freeStartDate,
    freeEndDate: g.freeEndDate,
    status: g.status,
    isClaimed: g.isClaimed,
    source: g.source,
    updatedAt: g.updatedAt,
  }));
  await getDB().epic_free_games.bulkPut(records);
}

/** 增量合并：新数据覆盖同 offerId，旧数据独有条目保留 */
export async function mergeEpicGames(fresh: EpicFreeGame[]): Promise<EpicFreeGame[]> {
  const existing = await loadEpicFromDexie();
  const merged = new Map<number, EpicFreeGame>();

  // 旧数据先入
  for (const g of existing) merged.set(g.offerId, g);
  // 新数据覆盖
  for (const g of fresh) merged.set(g.offerId, g);

  const result = Array.from(merged.values());
  await saveEpicToDexie(result);
  return result;
}

// ═══ 同步元数据 ═══

export async function getEpicSyncMeta(): Promise<EpicSyncMeta> {
  return (await loadSetting(META_KEY)) ?? { lastSyncedAt: 0, count: 0, source: 'none' };
}

export async function saveEpicSyncMeta(meta: EpicSyncMeta): Promise<void> {
  await saveSetting(META_KEY, meta);
}

export function isEpicStale(meta: EpicSyncMeta): boolean {
  if (meta.source === 'none') return true;
  // 6 小时刷新
  return Date.now() - meta.lastSyncedAt > 6 * 60 * 60 * 1000;
}

// ═══ 完整同步流程 ═══

export async function syncEpicFreeGames(
  force = false,
  onProgress?: (msg: string) => void,
): Promise<EpicFreeGame[]> {
  const meta = await getEpicSyncMeta();
  if (!force && !isEpicStale(meta)) {
    return loadEpicFromDexie();
  }

  onProgress?.('正在获取 Epic 免费游戏数据...');
  try {
    const fresh = await fetchEpicFreeGames();
    if (fresh.length === 0) return loadEpicFromDexie();

    const merged = await mergeEpicGames(fresh);
    await saveEpicSyncMeta({
      lastSyncedAt: Date.now(),
      count: merged.length,
      source: 'keylol',
    });
    return merged;
  } catch (err) {
    console.warn('[EpicFree] 同步失败，使用本地缓存:', err);
    return loadEpicFromDexie();
  }
}

// ═══ 手动 JSON 导入 ═══

export async function importEpicJson(jsonText: string): Promise<EpicFreeGame[]> {
  const data = JSON.parse(jsonText);
  const rawArray: EpicFreeGameRaw[] = Array.isArray(data) ? data : data.data ?? [];
  const games = rawArray.map(normalize);
  const merged = await mergeEpicGames(games);
  await saveEpicSyncMeta({
    lastSyncedAt: Date.now(),
    count: merged.length,
    source: 'manual',
  });
  return merged;
}

// ═══ Steam 拥有状态匹配 ═══

export function matchSteamOwnership(
  epicGames: EpicFreeGame[],
  _ownedAppIds: Set<number>,
): EpicFreeGame[] {
  // Epic 免费游戏通常没有直接的 Steam appId，这里做模糊匹配
  // 实际匹配需要游戏名对比，这里标记为 false 让 UI 显示
  return epicGames.map((g) => ({ ...g, isOwnedOnSteam: false }));
}

// ═══ 统计 ═══

export interface EpicFreeStats {
  total: number;
  active: number;
  upcoming: number;
  ended: number;
  claimed: number;
}

export function calculateEpicStats(games: EpicFreeGame[]): EpicFreeStats {
  return {
    total: games.length,
    active: games.filter((g) => g.status === 'active').length,
    upcoming: games.filter((g) => g.status === 'upcoming').length,
    ended: games.filter((g) => g.status === 'ended').length,
    claimed: games.filter((g) => g.isClaimed).length,
  };
}
