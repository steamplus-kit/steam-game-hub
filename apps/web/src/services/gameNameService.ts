/**
 * Steam 游戏中文名称获取服务
 *
 * 参考 steam-family-game-analysis-v1.58.js 的 faFetchGameZhName 实现：
 * 通过 store.steampowered.com/api/appdetails?l=schinese 获取简体中文名称，
 * 带跨会话持久缓存（30天 TTL）和内存级防重复请求（pending Map）。
 *
 * 特性：
 * - 30 天 TTL localStorage 缓存，跨会话复用，减少重复请求
 * - 内存级 pending Map，同一 appId 并发请求自动去重
 * - 走 vite 开发代理 /api/steamstore（生产环境无代理时快速失败）
 * - 批量预取（并发数受限），供游戏库首屏批量补全
 * - 失败空值缓存（短期），避免连续重试
 */

// ═══════════════════════════════════════════════════════
// 类型与常量
// ═══════════════════════════════════════════════════════

interface NameCacheEntry {
  /** 中文名称，空字符串表示已请求但无中文名 */
  name: string;
  /** 缓存写入时间戳 */
  ts: number;
}

type NameCache = Record<string, NameCacheEntry>;

/** localStorage 缓存键 */
const CACHE_KEY = 'steam-game-zh-name-cache-v1';

/** 缓存有效期：30 天（毫秒） */
const CACHE_TTL = 30 * 24 * 60 * 60 * 1000;

/** 失败空值的短期缓存：5 分钟（避免连续重试失败的 appId） */
const FAIL_CACHE_TTL = 5 * 60 * 1000;

/** 单次请求超时 */
const REQUEST_TIMEOUT = 10000;

/** 批量预取并发数 */
const BATCH_CONCURRENCY = 6;

// ═══════════════════════════════════════════════════════
// 内存缓存与并发去重
// ═══════════════════════════════════════════════════════

/** 懒加载的 localStorage 缓存镜像 */
let _cache: NameCache | null = null;

/** 进行中的请求：appId → Promise（并发去重） */
const _pending = new Map<number, Promise<string>>();

/** 本会话已请求过的 appId 集合（避免重复发起无效请求） */
const _sessionFetched = new Set<number>();

// ═══════════════════════════════════════════════════════
// 缓存读写
// ═══════════════════════════════════════════════════════

/** 懒加载读取 localStorage 缓存 */
function loadCache(): NameCache {
  if (_cache !== null) return _cache;
  _cache = {};
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') _cache = parsed as NameCache;
    }
  } catch {
    // 解析失败 → 使用空缓存
  }
  return _cache;
}

/** 将内存缓存写回 localStorage（带过期清理） */
function saveCache(): void {
  if (!_cache) return;
  try {
    const now = Date.now();
    const pruned: NameCache = {};
    let changed = false;
    for (const [id, entry] of Object.entries(_cache)) {
      // 清理超过 2 倍 TTL 的条目
      if (entry && entry.ts && now - entry.ts < CACHE_TTL * 2) {
        pruned[id] = entry;
      } else {
        changed = true;
      }
    }
    if (changed) _cache = pruned;
    localStorage.setItem(CACHE_KEY, JSON.stringify(pruned));
  } catch {
    // localStorage 满 or 不可用 → 静默跳过
  }
}

/** 同步读取缓存的中文名（不含过期检查的快速路径） */
export function getCachedZhName(appId: number): string | null {
  const cache = loadCache();
  const entry = cache[String(appId)];
  if (!entry || !entry.ts) return null;
  // 空值缓存检查短期 TTL
  if (entry.name === '' && Date.now() - entry.ts > FAIL_CACHE_TTL) return null;
  // 正常缓存检查长期 TTL
  if (entry.name && Date.now() - entry.ts > CACHE_TTL) return null;
  return entry.name || null;
}

// ═══════════════════════════════════════════════════════
// 核心：获取中文名称
// ═══════════════════════════════════════════════════════

/**
 * 获取游戏的简体中文名称（异步）
 *
 * 优先返回缓存；缓存未命中时通过 Steam Store API 获取。
 * 同一 appId 的并发请求自动去重（共享同一个 Promise）。
 *
 * @param appId Steam App ID
 * @returns 中文名称，空字符串表示获取失败或无中文名
 */
export function fetchGameZhName(appId: number): Promise<string> {
  // 1. 缓存命中
  const cached = getCachedZhName(appId);
  if (cached !== null) return Promise.resolve(cached);

  // 2. 并发去重
  const pending = _pending.get(appId);
  if (pending) return pending;

  // 3. 本会话已请求过且无结果 → 直接返回空（避免重复请求）
  if (_sessionFetched.has(appId)) {
    const entry = loadCache()[String(appId)];
    return Promise.resolve(entry?.name ?? '');
  }

  const promise = (async (): Promise<string> => {
    try {
      // 走 vite proxy /api/steamstore → https://store.steampowered.com
      const url = `/api/steamstore/api/appdetails?appids=${appId}&l=schinese`;
      const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const json = (await res.json()) as Record<
        string,
        { success?: boolean; data?: { name?: string } }
      >;

      const data = json[String(appId)];
      const name = data?.success && data.data?.name ? data.data.name : '';

      // 写入缓存
      const cache = loadCache();
      cache[String(appId)] = { name, ts: Date.now() };
      saveCache();

      _sessionFetched.add(appId);
      return name;
    } catch {
      // 网络错误 / 无代理 / 超时 → 缓存空值（短期），避免连续重试
      const cache = loadCache();
      if (!cache[String(appId)] || cache[String(appId)].name) {
        cache[String(appId)] = { name: '', ts: Date.now() };
        saveCache();
      }
      _sessionFetched.add(appId);
      return '';
    } finally {
      _pending.delete(appId);
    }
  })();

  _pending.set(appId, promise);
  return promise;
}

// ═══════════════════════════════════════════════════════
// 批量预取
// ═══════════════════════════════════════════════════════

/**
 * 批量预取游戏中文名称（并发数受限）
 *
 * 供游戏库首屏加载时批量补全缺失的中文名。
 * 仅请求缓存中不存在的 appId，已缓存的自动跳过。
 *
 * @param appIds 需要预取的 appId 列表
 * @returns Map<appId, zhName>（仅包含成功获取到非空名称的条目）
 */
export async function prefetchGameZhNames(
  appIds: number[],
): Promise<Map<number, string>> {
  const result = new Map<number, string>();

  // 过滤出需要请求的 appId（缓存未命中且未在本会话请求过）
  const needFetch = appIds.filter((id) => {
    const cached = getCachedZhName(id);
    if (cached !== null) {
      if (cached) result.set(id, cached);
      return false;
    }
    return !_sessionFetched.has(id);
  });

  if (needFetch.length === 0) return result;

  // 并发数受限的批量请求
  for (let i = 0; i < needFetch.length; i += BATCH_CONCURRENCY) {
    const batch = needFetch.slice(i, i + BATCH_CONCURRENCY);
    await Promise.all(
      batch.map(async (id) => {
        const name = await fetchGameZhName(id);
        if (name) result.set(id, name);
      }),
    );
  }

  return result;
}

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

/**
 * 判断名称是否为占位符（需要异步补全）
 *
 * 参考 v1.58.js 的逻辑：'App xxxxxx' 或空字符串视为占位符
 */
export function isPlaceholderName(name: string | undefined | null, appId: number): boolean {
  if (!name) return true;
  return name === `App ${appId}` || name === `Game ${appId}`;
}

/**
 * 获取最佳显示名称
 *
 * 优先级：缓存的中文名 > 传入的 cn > 传入的 en > 占位符
 */
export function getDisplayName(
  appId: number,
  cn?: string,
  en?: string,
): string {
  const cached = getCachedZhName(appId);
  if (cached) return cached;
  if (cn) return cn;
  if (en) return en;
  return appId > 0 ? `App ${appId}` : '未知游戏';
}

/** 清除名称缓存（调试用） */
export function clearNameCache(): void {
  _cache = {};
  _sessionFetched.clear();
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore
  }
}
