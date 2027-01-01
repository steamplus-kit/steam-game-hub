/**
 * PS Plus 会免游戏数据服务
 *
 * 从远程 JSON 获取 PS Plus 会免游戏数据并缓存到 localStorage。
 * 数据源：https://fastly.jsdelivr.net/gh/oXnMe/psplus-steam-overlay@main/data/psplus-games.json
 *
 * 特性：
 * - 24 小时 TTL 本地缓存，减少重复请求
 * - 并发去重：同一时刻只发起一个请求
 * - 游戏名提取（从 PS Store URL slug 解析）
 * - 日期解析（中文日期 → 时间戳）
 * - Steam 封面 URL 生成（多 CDN 降级）
 */

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** PS Plus 会免游戏记录（与远程 JSON 字段一致） */
export interface PsPlusGame {
  /** 记录唯一 ID */
  recordId: string;
  /** Steam App ID（可能为 null） */
  steamAppId: string | null;
  /** 会员档位：1=基础档 Essential, 2=升级档 Extra, 3=高级档 Premium */
  tier: 1 | 2 | 3;
  /** 月份显示名，如 "2026年7月" */
  month: string;
  /** 月份排序键，如 "2026-07" */
  monthSort: string;
  /** 状态名：在库 / 领取中 / 截止领取 / 已出库 / 即将出库 */
  statusName: string;
  /** 状态显示文案 */
  statusDisplay: string;
  /** 状态日期，如 "2026年7月21日" */
  statusDate: string;
  /** 支持平台版本，如 ["PS4", "PS5"] */
  versions: string[];
  /** PlayStation Store URL */
  psstore: string;
  /** 颜色码：7=在库, 5=过期, 3=即将出库 */
  color: number;
}

/** 远程 JSON 响应结构 */
export interface PsPlusDataResponse {
  updatedAt: string;
  count: number;
  games: PsPlusGame[];
}

/** localStorage 缓存条目 */
interface CacheEntry {
  fetchedAt: number;
  data: PsPlusDataResponse;
}

// ═══════════════════════════════════════════════════════
// 常量
// ═══════════════════════════════════════════════════════

/** 远程数据 URL */
export const PSPLUS_DATA_URL =
  'https://fastly.jsdelivr.net/gh/oXnMe/psplus-steam-overlay@main/data/psplus-games.json';

/** localStorage 缓存键 */
const CACHE_KEY = 'psplus-games-cache-v1';

/** 缓存有效期：24 小时（毫秒） */
const CACHE_TTL = 24 * 60 * 60 * 1000;

/** Steam 封面 CDN 候选链（header.jpg 格式） */
const STEAM_HEADER_CDNS: Array<(appId: string) => string> = [
  (id) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
  (id) => `https://cdn.akamai.steamstatic.com/steam/apps/${id}/header.jpg`,
  (id) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`,
];

// ═══════════════════════════════════════════════════════
// 数据获取与缓存
// ═══════════════════════════════════════════════════════

/** 进行中的请求（并发去重） */
let _pendingFetch: Promise<PsPlusDataResponse> | null = null;

/** 从 localStorage 读取缓存 */
function readCache(): CacheEntry | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    if (!entry?.data?.games?.length) return null;
    return entry;
  } catch {
    return null;
  }
}

/** 写入 localStorage 缓存 */
function writeCache(data: PsPlusDataResponse): void {
  try {
    const entry: CacheEntry = { fetchedAt: Date.now(), data };
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // localStorage 满或不可用 → 静默跳过
  }
}

/** 判断缓存是否过期 */
function isCacheExpired(entry: CacheEntry): boolean {
  return Date.now() - entry.fetchedAt > CACHE_TTL;
}

/**
 * 从远程获取 PS Plus 会免游戏数据（带缓存）
 *
 * @param forceRefresh 是否强制刷新（忽略缓存）
 * @returns PS Plus 数据响应
 */
export async function fetchPsPlusGames(forceRefresh = false): Promise<PsPlusDataResponse> {
  // 非强制刷新时先尝试缓存
  if (!forceRefresh) {
    const cached = readCache();
    if (cached && !isCacheExpired(cached)) {
      return cached.data;
    }
  }

  // 并发去重
  if (_pendingFetch) return _pendingFetch;

  _pendingFetch = (async (): Promise<PsPlusDataResponse> => {
    try {
      const res = await fetch(PSPLUS_DATA_URL, {
        signal: AbortSignal.timeout(30000),
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);

      const data = (await res.json()) as PsPlusDataResponse;
      if (!data?.games || !Array.isArray(data.games)) {
        throw new Error('Invalid data format: missing games array');
      }

      writeCache(data);
      return data;
    } finally {
      _pendingFetch = null;
    }
  })();

  return _pendingFetch;
}

/**
 * 仅读取缓存数据（同步，不发起网络请求）
 * 用于页面快速首屏渲染
 */
export function getCachedPsPlusGames(): PsPlusDataResponse | null {
  const cached = readCache();
  return cached?.data ?? null;
}

/** 获取缓存时间戳（用于显示"最后更新"） */
export function getCacheTimestamp(): number | null {
  const cached = readCache();
  return cached?.fetchedAt ?? null;
}

/** 清除缓存 */
export function clearPsPlusCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore
  }
}

// ═══════════════════════════════════════════════════════
// 辅助函数
// ═══════════════════════════════════════════════════════

/**
 * 从 PS Store URL 或 Steam App ID 提取游戏名
 *
 * 优先从 psstore URL 的 /games/slug-name/ 路径提取并格式化；
 * 其次使用 Steam App ID 作为回退名称
 */
export function extractGameName(psstore: string, steamAppId: string | null): string {
  if (psstore) {
    // 匹配 /games/game-slug/ 路径
    const match = psstore.match(/\/games\/([^/?#]+)/);
    if (match) {
      const slug = match[1];
      // 将 slug 转为可读名称：连字符→空格，首字母大写
      return slug
        .split('-')
        .map((word) => {
          // 全大写缩写（如 dlc, vr）保持大写
          if (word.length <= 3) return word.toUpperCase();
          return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' ');
    }
  }
  return steamAppId ? `Steam App ${steamAppId}` : 'PS 游戏';
}

/**
 * 将中文状态日期解析为时间戳
 * 如 "2026年7月21日" → 时间戳
 */
export function parseStatusDate(dateStr: string): number {
  if (!dateStr) return 0;
  const match = dateStr.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (match) {
    const [, y, m, d] = match;
    return new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10)).getTime();
  }
  return 0;
}

/** 格式化状态日期为简洁显示 */
export function formatStatusDate(dateStr: string): string {
  const ts = parseStatusDate(dateStr);
  if (!ts) return dateStr;
  return new Date(ts).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

/** 获取 Steam 商店 URL */
export function getSteamStoreUrl(steamAppId: string | null): string | null {
  if (!steamAppId) return null;
  return `https://store.steampowered.com/app/${steamAppId}/`;
}

/**
 * 获取 Steam 封面 URL（按 CDN 索引）
 * @param appId Steam App ID
 * @param cdnIndex CDN 索引（0=akamai shared, 1=akamai cdn, 2=cloudflare）
 */
export function getSteamCoverUrl(appId: string, cdnIndex = 0): string {
  const builder = STEAM_HEADER_CDNS[cdnIndex] ?? STEAM_HEADER_CDNS[0];
  return builder(appId);
}

/** Steam 封面 CDN 数量（用于降级链遍历） */
export const STEAM_CDN_COUNT = STEAM_HEADER_CDNS.length;

// ═══════════════════════════════════════════════════════
// 档位与状态辅助
// ═══════════════════════════════════════════════════════

/** PS Plus 会员档位配置 */
export const PS_PLUS_TIERS: Record<
  1 | 2 | 3,
  { name: string; cn: string; short: string; color: string; gradient: string }
> = {
  1: {
    name: 'Essential',
    cn: '基础档',
    short: '基础',
    color: '#FFD700',
    gradient: 'linear-gradient(135deg, #FFD700, #FFA000)',
  },
  2: {
    name: 'Extra',
    cn: '升级档',
    short: '升级',
    color: '#0070D1',
    gradient: 'linear-gradient(135deg, #0070D1, #003087)',
  },
  3: {
    name: 'Premium',
    cn: '高级档',
    short: '高级',
    color: '#9333EA',
    gradient: 'linear-gradient(135deg, #9333EA, #6B21A8)',
  },
};

/** PS Plus 状态配置 */
export const PS_PLUS_STATUS: Record<
  string,
  { label: string; color: string; bgColor: string }
> = {
  在库: { label: '在库', color: '#10B981', bgColor: 'rgba(16, 185, 129, 0.15)' },
  领取中: { label: '领取中', color: '#FFD700', bgColor: 'rgba(255, 215, 0, 0.15)' },
  截止领取: { label: '已过期', color: '#9CA3AF', bgColor: 'rgba(156, 163, 175, 0.15)' },
  已出库: { label: '已出库', color: '#EF4444', bgColor: 'rgba(239, 68, 68, 0.15)' },
  即将出库: { label: '即将出库', color: '#F97316', bgColor: 'rgba(249, 115, 22, 0.15)' },
};

/** 获取状态配置（带默认值） */
export function getStatusConfig(statusName: string) {
  return (
    PS_PLUS_STATUS[statusName] ?? {
      label: statusName,
      color: '#9CA3AF',
      bgColor: 'rgba(156, 163, 175, 0.15)',
    }
  );
}

/** 获取档位配置 */
export function getTierConfig(tier: 1 | 2 | 3) {
  return PS_PLUS_TIERS[tier] ?? PS_PLUS_TIERS[1];
}

/** 获取所有月份列表（按降序） */
export function getMonthList(games: PsPlusGame[]): Array<{ value: string; label: string }> {
  const map = new Map<string, string>();
  for (const g of games) {
    if (!map.has(g.monthSort)) {
      map.set(g.monthSort, g.month);
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([value, label]) => ({ value, label }));
}
