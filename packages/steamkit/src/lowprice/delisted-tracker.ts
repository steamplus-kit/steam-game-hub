/**
 * Steam 绝版游戏数据抓取模块
 *
 * 数据来源: https://steam-tracker.com/apps/delisted
 * 提供 HTML 页面解析、本地缓存、增量更新等能力
 */

import type { DelistedGameData, DelistType } from './delisted-types.js';

// ═══════════════════════════════════════════════════════
// 配置常量
// ═══════════════════════════════════════════════════════

/** 数据源 URL */
const STEAM_TRACKER_URL = 'https://steam-tracker.com/apps/delisted';

/** 缓存 key */
const CACHE_KEY = 'steam-tracker-delisted-data';

/** 缓存元数据 key */
const CACHE_META_KEY = 'steam-tracker-delisted-meta';

/** 缓存 TTL: 24 小时 */
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// ═══════════════════════════════════════════════════════
// 缓存类型
// ═══════════════════════════════════════════════════════

interface CacheMeta {
  /** 上次抓取时间 ISO */
  lastFetchedAt: string;
  /** 数据条数 */
  count: number;
  /** 数据版本 hash（用于增量更新检测） */
  versionHash: string;
}

// ═══════════════════════════════════════════════════════
// 类型映射工具
// ═══════════════════════════════════════════════════════

/** 下架类型文本 → 枚举映射 */
const DELIST_TYPE_MAP: Record<string, DelistType> = {
  'delisted': 'delisted',
  'purchase disabled': 'purchase_disabled',
  'retail only': 'retail_only',
  'f2p (unavailable)': 'f2p_unavailable',
  'test app': 'test_app',
};

function mapDelistType(typeText: string): DelistType {
  const normalized = typeText.toLowerCase().trim();
  for (const [key, value] of Object.entries(DELIST_TYPE_MAP)) {
    if (normalized.includes(key)) return value;
  }
  return 'purchase_disabled';
}

/** MM/YYYY → YYYY-MM */
function convertDate(dateStr: string): string {
  const trimmed = dateStr.trim();
  const match = trimmed.match(/^(\d{1,2})\/(\d{4})$/);
  if (match) {
    const month = match[1].padStart(2, '0');
    return `${match[2]}-${month}`;
  }
  return trimmed;
}

// ═══════════════════════════════════════════════════════
// HTML 解析
// ═══════════════════════════════════════════════════════

/**
 * 解析 steam-tracker.com 的 HTML 页面，提取绝版游戏数据
 *
 * 表格结构: Owners | AppID | Name | Type | Changed | Keyshops | Achievements
 */
export function parseDelistedHTML(html: string): DelistedGameData[] {
  const games: DelistedGameData[] = [];
  const fetchedAt = new Date().toISOString();

  // 使用正则匹配表格行，避免依赖 DOMParser（Node.js 环境）
  // 匹配 <tr> 内容
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(html)) !== null) {
    const rowContent = rowMatch[1];

    // 匹配所有 <td> 内容
    const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    const cells: string[] = [];
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      // 提取纯文本，去除 HTML 标签
      const text = cellMatch[1]
        .replace(/<[^>]*>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&#x27;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();
      cells.push(text);
    }

    // 需要至少 7 列数据
    if (cells.length < 7) continue;

    // 跳过表头行
    if (cells[0] === 'Owners' || cells[1] === 'AppID') continue;

    const ownerPctText = cells[0].replace('%', '').trim();
    const ownerPct = parseFloat(ownerPctText);
    if (isNaN(ownerPct)) continue;

    const appId = parseInt(cells[1].trim(), 10);
    if (isNaN(appId) || appId <= 0) continue;

    const name = cells[2].trim();
    if (!name) continue;

    const delistType = mapDelistType(cells[3]);
    const delistedAt = convertDate(cells[4]);

    // Keyshop 价格（可选）
    let keyshopPrice: number | undefined;
    const keyshopText = cells[5].replace('$', '').trim();
    if (keyshopText && keyshopText !== '') {
      const parsed = parseFloat(keyshopText);
      if (!isNaN(parsed)) keyshopPrice = parsed;
    }

    // 成就数量
    let achievementCount = -1;
    const achievementText = cells[6].replace('?', '').trim();
    if (achievementText) {
      const parsed = parseInt(achievementText, 10);
      if (!isNaN(parsed)) achievementCount = parsed;
    }

    games.push({
      appId,
      name,
      delistType,
      delistedAt,
      ownerPercentage: ownerPct,
      achievementCount,
      keyshopPrice,
      source: 'steam-tracker',
      fetchedAt,
    });
  }

  return games;
}

/**
 * 计算数据版本 hash（简单的基于内容的 hash）
 */
function calculateVersionHash(data: DelistedGameData[]): string {
  const key = data
    .map(g => `${g.appId}:${g.delistType}:${g.delistedAt}`)
    .sort()
    .join('|');
  // 简单 hash
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    const char = key.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return hash.toString(36);
}

// ═══════════════════════════════════════════════════════
// 缓存管理
// ═══════════════════════════════════════════════════════

/**
 * 从缓存加载数据
 */
export function loadCachedDelistedData(): DelistedGameData[] | null {
  try {
    const metaStr = localStorage.getItem(CACHE_META_KEY);
    if (!metaStr) return null;

    const meta: CacheMeta = JSON.parse(metaStr);
    const age = Date.now() - new Date(meta.lastFetchedAt).getTime();

    // 缓存未过期
    if (age < CACHE_TTL_MS) {
      const dataStr = localStorage.getItem(CACHE_KEY);
      if (dataStr) {
        return JSON.parse(dataStr);
      }
    }

    // 缓存已过期但数据仍可用（作为 fallback）
    const dataStr = localStorage.getItem(CACHE_KEY);
    if (dataStr) {
      return JSON.parse(dataStr);
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * 保存数据到缓存
 */
export function saveCachedDelistedData(data: DelistedGameData[]): void {
  try {
    const meta: CacheMeta = {
      lastFetchedAt: new Date().toISOString(),
      count: data.length,
      versionHash: calculateVersionHash(data),
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    localStorage.setItem(CACHE_META_KEY, JSON.stringify(meta));
  } catch {
    // localStorage 可能已满或不可用
    console.warn('[DelistedTracker] Failed to save cache');
  }
}

/**
 * 获取缓存元数据
 */
export function getCacheMeta(): CacheMeta | null {
  try {
    const metaStr = localStorage.getItem(CACHE_META_KEY);
    if (!metaStr) return null;
    return JSON.parse(metaStr);
  } catch {
    return null;
  }
}

/**
 * 清除缓存
 */
export function clearDelistedCache(): void {
  localStorage.removeItem(CACHE_KEY);
  localStorage.removeItem(CACHE_META_KEY);
}

/**
 * 检查缓存是否过期
 */
export function isCacheStale(): boolean {
  const meta = getCacheMeta();
  if (!meta) return true;
  const age = Date.now() - new Date(meta.lastFetchedAt).getTime();
  return age >= CACHE_TTL_MS;
}

// ═══════════════════════════════════════════════════════
// 默认初始化数据（Bundled Default Data）
// ═══════════════════════════════════════════════════════

/** 默认数据 JSON 文件的结构 */
export interface DefaultDelistedDataBundle {
  /** 数据版本号 */
  version: string;
  /** 数据来源标识 */
  source: string;
  /** 数据抓取时间 ISO 字符串 */
  fetchedAt: string;
  /** 数据总条数 */
  totalCount: number;
  /** 绝版游戏数据列表 */
  data: DelistedGameData[];
}

/**
 * 从 JSON 文件加载默认的绝版游戏初始化数据
 *
 * 该数据来源于 steam-tracker.com，由构建脚本预处理后打包为静态 JSON 文件。
 * 当 localStorage 缓存为空且网络抓取失败时，作为最后的兜底数据源。
 *
 * @param url - 默认数据 JSON 文件的 URL（通常为 /data/delisted-default.json）
 * @returns 绝版游戏数据列表
 */
export async function loadDefaultDelistedData(
  url: string
): Promise<DelistedGameData[]> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load default delisted data: HTTP ${response.status}`);
  }

  const bundle: DefaultDelistedDataBundle = await response.json();

  if (!bundle.data || !Array.isArray(bundle.data) || bundle.data.length === 0) {
    throw new Error('Default delisted data bundle is empty or invalid');
  }

  console.info(
    `[DelistedTracker] Loaded ${bundle.data.length} default delisted records ` +
    `(version: ${bundle.version}, fetched: ${bundle.fetchedAt})`
  );

  return bundle.data;
}

/**
 * 将原始抓取格式的绝版游戏数据转换为 DelistedGameData 格式
 *
 * 原始格式（来自 parseDelistedHTML 或外部 JSON）：
 * ```json
 * { "owners": "61.84%", "appid": "34270", "name": "...", "type": "Purchase disabled",
 *   "changed": "12/2024", "keyshops": "109.95", "achievements": "25", "category": "Delisted" }
 * ```
 *
 * @param rawRecords - 原始记录列表
 * @param fetchedAt - 数据抓取时间 ISO 字符串
 * @returns DelistedGameData 格式的数据列表
 */
export function transformRawToDelistedGameData(
  rawRecords: Array<Record<string, string>>,
  fetchedAt: string = new Date().toISOString()
): DelistedGameData[] {
  return rawRecords
    .map((raw): DelistedGameData | null => {
      const appId = parseInt(raw.appid || '0', 10);
      if (isNaN(appId) || appId <= 0) return null;

      const name = (raw.name || '').trim();
      if (!name) return null;

      return {
        appId,
        name,
        delistType: mapDelistType(raw.type || ''),
        delistedAt: convertDate(raw.changed || ''),
        ownerPercentage: parseFloat((raw.owners || '0').replace('%', '').trim()) || 0,
        achievementCount: (() => {
          const text = (raw.achievements || '').replace('?', '').trim();
          const parsed = parseInt(text, 10);
          return isNaN(parsed) ? -1 : parsed;
        })(),
        keyshopPrice: (() => {
          const text = (raw.keyshops || '').replace('$', '').trim();
          if (!text) return undefined;
          const parsed = parseFloat(text);
          return isNaN(parsed) || parsed <= 0 ? undefined : parsed;
        })(),
        source: 'steam-tracker' as const,
        fetchedAt,
      };
    })
    .filter((item): item is DelistedGameData => item !== null);
}

// ═══════════════════════════════════════════════════════
// 数据抓取
// ═══════════════════════════════════════════════════════

export interface FetchDelistedOptions {
  /** 强制刷新，忽略缓存 */
  forceRefresh?: boolean;
  /** 自定义 URL（可选） */
  url?: string;
  /** 默认数据 URL（可选，当网络抓取和缓存均失败时使用） */
  defaultDataUrl?: string;
}

/**
 * 从 steam-tracker.com 抓取绝版游戏数据
 *
 * 策略：
 * 1. 优先返回缓存数据（未过期时）
 * 2. 缓存过期或 forceRefresh 时从网络抓取
 * 3. 网络失败时返回过期缓存数据（如有）
 * 4. 无缓存时尝试加载默认初始化数据（bundled default data）
 * 5. 首次抓取成功后立即缓存
 */
export async function fetchDelistedGames(
  options: FetchDelistedOptions = {}
): Promise<{ data: DelistedGameData[]; fromCache: boolean; isStale: boolean }> {
  const { forceRefresh = false, url = STEAM_TRACKER_URL, defaultDataUrl } = options;

  // 1. 检查缓存
  if (!forceRefresh) {
    const cached = loadCachedDelistedData();
    if (cached && !isCacheStale()) {
      return { data: cached, fromCache: true, isStale: false };
    }
  }

  // 2. 从网络抓取
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const html = await response.text();
    const data = parseDelistedHTML(html);

    if (data.length === 0) {
      throw new Error('解析结果为空，可能是页面结构变化');
    }

    // 3. 缓存数据
    saveCachedDelistedData(data);

    return { data, fromCache: false, isStale: false };
  } catch (error) {
    console.error('[DelistedTracker] Fetch failed:', error);

    // 4. 网络失败时返回过期缓存
    const staleCache = loadCachedDelistedData();
    if (staleCache) {
      console.warn('[DelistedTracker] Using stale cache as fallback');
      return { data: staleCache, fromCache: true, isStale: true };
    }

    // 5. 无缓存时尝试加载默认初始化数据
    if (defaultDataUrl) {
      try {
        console.warn('[DelistedTracker] No cache available, loading default bundled data');
        const defaultData = await loadDefaultDelistedData(defaultDataUrl);
        if (defaultData.length > 0) {
          // 将默认数据写入缓存，避免下次重复加载
          saveCachedDelistedData(defaultData);
          return { data: defaultData, fromCache: true, isStale: true };
        }
      } catch (defaultError) {
        console.error('[DelistedTracker] Failed to load default data:', defaultError);
      }
    }

    throw error;
  }
}

/**
 * 构建 AppID → DelistedGameData 的索引 Map
 */
export function buildDelistedIndex(
  data: DelistedGameData[]
): Map<number, DelistedGameData> {
  const index = new Map<number, DelistedGameData>();
  for (const game of data) {
    // 如果有重复 AppID，保留稀缺度更高的
    const existing = index.get(game.appId);
    if (!existing) {
      index.set(game.appId, game);
    } else {
      // 稀缺度比较（delisted > purchase_disabled > ...）
      const scarcityOrder: Record<DelistType, number> = {
        delisted: 5,
        test_app: 4,
        purchase_disabled: 3,
        retail_only: 2,
        f2p_unavailable: 1,
      };
      if (scarcityOrder[game.delistType] > scarcityOrder[existing.delistType]) {
        index.set(game.appId, game);
      }
    }
  }
  return index;
}

/**
 * 获取绝版游戏统计
 */
export function calculateDelistedStats(data: DelistedGameData[]) {
  const byType: Record<string, number> = {};
  const byYear: Record<string, number> = {};
  let highOwner = 0;
  let mediumOwner = 0;
  let lowOwner = 0;

  for (const game of data) {
    // 按类型
    byType[game.delistType] = (byType[game.delistType] || 0) + 1;

    // 按年份
    const year = game.delistedAt.split('-')[0];
    if (year) byYear[year] = (byYear[year] || 0) + 1;

    // 按拥有率
    if (game.ownerPercentage > 30) highOwner++;
    else if (game.ownerPercentage > 10) mediumOwner++;
    else lowOwner++;
  }

  return {
    totalCount: data.length,
    byType: byType as Record<DelistType, number>,
    byYear,
    ownerPercentageDistribution: {
      high: highOwner,
      medium: mediumOwner,
      low: lowOwner,
    },
  };
}
