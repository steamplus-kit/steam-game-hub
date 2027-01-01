/**
 * Steam Internal Web API 客户端
 *
 * 用于调用 store.steampowered.com / steamcommunity.com 的非官方公开端点。
 * 设计原则：
 * - 与 WebAPIClient 完全独立，独立域、独立限速、独立缓存
 * - 只读、非鉴权优先；P1 预留鉴权注入点
 * - 内置熔断：连续 3 次同端点失败 -> 5 分钟内静默降级
 * - 内置 TTL 缓存：商店详情 / 评测 / 类型字典 等可缓存 1h+
 * - 默认限速：100 req / 5min（store 域全局 300 req / 5min 的 1/3）
 *
 * 注意：这些端点非官方，可能随时变更。API 失败时返回 mock 数据或缓存数据，不阻塞业务。
 */

import {
  fetchWithRetry,
  fetchWithTimeout,
  sleep,
  DEFAULT_TIMEOUT,
  DEFAULT_MAX_RETRIES,
} from '../retry.js';
import type { InternalAuthProvider } from '../../types/internal-api.js';

/** Internal API 客户端配置 */
export interface InternalWebAPIClientConfig {
  /**
   * 基础 URL
   * - 直连: 'https://store.steampowered.com'
   * - Vite 代理: '/api/steamstore'（需自行配置代理到 store.steampowered.com）
   */
  baseUrl?: string;
  /** 请求超时时间（毫秒） */
  timeout?: number;
  /** 最大重试次数 */
  maxRetries?: number;
  /** 是否启用请求间隔限流 */
  enableThrottle?: boolean;
  /** 请求间隔（毫秒）。默认 3000ms ≈ 100 req / 5min */
  requestDelay?: number;
  /** 是否启用内存缓存 */
  enableCache?: boolean;
  /** 鉴权提供者（P1 预留，P0 传 undefined） */
  authProvider?: InternalAuthProvider;
  /** 失败时使用的 fallback 数据工厂 */
  fallbackFactory?: InternalFallbackFactory;
}

/** fallback 数据工厂：端点路径 -> 降级数据 */
export interface InternalFallbackFactory {
  get<T>(endpointPath: string, defaultValue: T): T;
}

/** 默认 store 域基础 URL */
export const DEFAULT_INTERNAL_STORE_BASE = 'https://store.steampowered.com';

/** 默认请求间隔：3000ms -> 100 req / 5min */
const DEFAULT_INTERNAL_REQUEST_DELAY = 3000;

/** 默认缓存 TTL（1 小时） */
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;

/** 熔断触发阈值：连续失败次数 */
const CIRCUIT_BREAKER_FAILURE_THRESHOLD = 3;

/** 熔断开启持续时间（5 分钟） */
const CIRCUIT_BREAKER_COOLDOWN_MS = 5 * 60 * 1000;

/** 端点级熔断状态 */
interface CircuitState {
  consecutiveFailures: number;
  lastFailureAt: number;
  isOpen: boolean;
}

/** 缓存条目 */
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

/**
 * 创建端点级熔断键（取路径前半段，如 /api/appdetails）
 */
function getCircuitKey(endpointPath: string): string {
  const parts = endpointPath.split('/').filter(Boolean);
  return parts.slice(0, 2).join('/');
}

/**
 * Steam Internal Web API 客户端
 */
export class InternalWebAPIClient {
  private config: Required<Omit<InternalWebAPIClientConfig, 'authProvider' | 'fallbackFactory'>> & {
    authProvider?: InternalAuthProvider;
    fallbackFactory?: InternalFallbackFactory;
  };
  private lastRequestTime = 0;
  private cache = new Map<string, CacheEntry<unknown>>();
  private circuits = new Map<string, CircuitState>();
  private pendingRequests = new Map<string, Promise<unknown>>();

  constructor(config: InternalWebAPIClientConfig = {}) {
    this.config = {
      baseUrl: config.baseUrl || DEFAULT_INTERNAL_STORE_BASE,
      timeout: config.timeout || DEFAULT_TIMEOUT,
      maxRetries: config.maxRetries ?? DEFAULT_MAX_RETRIES,
      enableThrottle: config.enableThrottle ?? true,
      requestDelay: config.requestDelay || DEFAULT_INTERNAL_REQUEST_DELAY,
      enableCache: config.enableCache ?? true,
      authProvider: config.authProvider,
      fallbackFactory: config.fallbackFactory,
    };
  }

  /** 获取基础 URL */
  get baseUrl(): string {
    return this.config.baseUrl;
  }

  // ============================================================
  // 底层请求
  // ============================================================

  /**
   * 限流等待（预约槽位模式）
   *
   * 在 sleep 之前更新 lastRequestTime，防止并发 worker 计算出相同的等待时间
   * 从而同时触发请求。例如 3 个 worker 同时进入 throttle()：
   *   - W1: now >= earliest → lastRequestTime = now，立即请求
   *   - W2: now < earliest → lastRequestTime = earliest（预约下一个槽），sleep
   *   - W3: now < earliest+delay → lastRequestTime = earliest+delay（预约下下个槽），sleep
   * 这样每个请求之间严格间隔 requestDelay。
   */
  private async throttle(): Promise<void> {
    if (!this.config.enableThrottle) return;
    const now = Date.now();
    const earliest = this.lastRequestTime + this.config.requestDelay;
    if (now < earliest) {
      this.lastRequestTime = earliest;
      await sleep(earliest - now);
    } else {
      this.lastRequestTime = now;
    }
  }

  /**
   * 检查并更新熔断状态
   */
  private checkCircuit(endpointPath: string): boolean {
    const key = getCircuitKey(endpointPath);
    const state = this.circuits.get(key);
    if (!state) return false;

    if (state.isOpen) {
      if (Date.now() - state.lastFailureAt >= CIRCUIT_BREAKER_COOLDOWN_MS) {
        // 半开：重置计数，允许一次探测
        state.isOpen = false;
        state.consecutiveFailures = 0;
        return false;
      }
      return true;
    }
    return false;
  }

  private recordFailure(endpointPath: string): void {
    const key = getCircuitKey(endpointPath);
    const state = this.circuits.get(key) || {
      consecutiveFailures: 0,
      lastFailureAt: 0,
      isOpen: false,
    };
    state.consecutiveFailures += 1;
    state.lastFailureAt = Date.now();
    if (state.consecutiveFailures >= CIRCUIT_BREAKER_FAILURE_THRESHOLD) {
      state.isOpen = true;
      console.warn(
        `[SteamKit Internal] 熔断开启：${key} 连续失败 ${state.consecutiveFailures} 次，${CIRCUIT_BREAKER_COOLDOWN_MS / 1000}s 内静默降级。`
      );
    }
    this.circuits.set(key, state);
  }

  private recordSuccess(endpointPath: string): void {
    const key = getCircuitKey(endpointPath);
    const state = this.circuits.get(key);
    if (state) {
      state.consecutiveFailures = 0;
      state.isOpen = false;
    }
  }

  /**
   * 缓存键
   */
  private cacheKey(url: string): string {
    return url;
  }

  private getCached<T>(url: string): T | undefined {
    if (!this.config.enableCache) return undefined;
    const entry = this.cache.get(this.cacheKey(url));
    if (entry && entry.expiresAt > Date.now()) {
      return entry.data as T;
    }
    if (entry) this.cache.delete(this.cacheKey(url));
    return undefined;
  }

  private setCached<T>(url: string, data: T, ttlMs: number = DEFAULT_CACHE_TTL_MS): void {
    if (!this.config.enableCache) return;
    this.cache.set(this.cacheKey(url), { data, expiresAt: Date.now() + ttlMs });
  }

  /**
   * 构建完整 URL
   */
  private buildUrl(endpointPath: string, searchParams?: URLSearchParams): URL {
    const base = this.config.baseUrl;
    const url = base.startsWith('/')
      ? new URL(`${base}${endpointPath}`, typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
      : new URL(endpointPath, base);
    if (searchParams) {
      searchParams.forEach((value, key) => {
        url.searchParams.set(key, value);
      });
    }
    return url;
  }

  /**
   * 执行 GET 请求（带缓存、熔断、降级）
   */
  async get<T>(
    endpointPath: string,
    searchParams?: URLSearchParams,
    options: {
      ttlMs?: number;
      skipCache?: boolean;
      fallback?: T;
      headers?: Record<string, string>;
    } = {}
  ): Promise<T> {
    const url = this.buildUrl(endpointPath, searchParams);
    const urlString = url.toString();

    // 1. 缓存命中
    if (!options.skipCache) {
      const cached = this.getCached<T>(urlString);
      if (cached !== undefined) {
        return cached;
      }
    }

    // 1.5 请求去重：相同 URL 的进行中请求直接复用
    const pending = this.pendingRequests.get(urlString);
    if (pending) {
      return pending as Promise<T>;
    }

    // 2. 熔断检查 — 优先返回过期缓存
    if (this.checkCircuit(endpointPath)) {
      console.warn(`[SteamKit Internal] 熔断中：${endpointPath}`);
      // 尝试返回过期缓存（即使已过期也比空数据好）
      const staleEntry = this.cache.get(this.cacheKey(urlString));
      if (staleEntry) {
        console.warn(`[SteamKit Internal] 使用过期缓存数据：${endpointPath}`);
        return staleEntry.data as T;
      }
      return this.fallbackOrDefault(endpointPath, options.fallback);
    }

    // 3-4. 鉴权头 + 限流 + 请求（去重包装）
    const requestPromise = (async (): Promise<T> => {
      // 3. 鉴权头（P1 预留）
      const authHeaders = this.config.authProvider
        ? await this.config.authProvider.getAuthHeaders().catch(() => ({}))
        : {};

      // 4. 限流 + 请求
      await this.throttle();

      try {
        const data = await fetchWithRetry(
          urlString,
          {
            method: 'GET',
            headers: { Accept: 'application/json', ...authHeaders, ...options.headers },
          },
          this.config.maxRetries,
          this.config.timeout,
        );
        this.recordSuccess(endpointPath);
        const typed = data as T;
        this.setCached(urlString, typed, options.ttlMs ?? DEFAULT_CACHE_TTL_MS);
        return typed;
      } catch (err) {
        this.recordFailure(endpointPath);
        console.warn(`[SteamKit Internal] 请求失败：${endpointPath}`, err);
        return this.fallbackOrDefault(endpointPath, options.fallback);
      }
    })();

    this.pendingRequests.set(urlString, requestPromise);
    try {
      return await requestPromise;
    } finally {
      this.pendingRequests.delete(urlString);
    }
  }

  /**
   * 原始 fetch（不缓存、不熔断）
   */
  async fetchRaw(url: string, options: RequestInit = {}): Promise<Response> {
    return fetchWithTimeout(url, options, this.config.timeout);
  }

  /**
   * 返回 fallback 数据或默认值
   */
  private fallbackOrDefault<T>(endpointPath: string, fallback?: T): T {
    if (this.config.fallbackFactory) {
      return this.config.fallbackFactory.get(endpointPath, fallback as T) as T;
    }
    return fallback as T;
  }

  // ============================================================
  // P0 端点：商店应用详情
  // ============================================================

  /**
   * 批量获取应用详情
   *
   * Steam appdetails 端点不支持逗号分隔的批量请求（`?appids=1,2,3` 仅返回第一个 appId 的数据）。
   * 因此当传入多个 appId 时，使用 3 个并发 worker 逐个请求，批量期间临时缩短限流间隔到 1s
   * （默认 3s 对批量场景太慢）。每个 worker 复用 `this.get()` 以保留缓存命中、请求去重与熔断能力。
   *
   * @param appIds 单个 App ID 或 App ID 数组
   * @param filters 字段过滤器（如 'price_overview,basic'）
   * @param cc 国家/地区代码
   * @param l 语言代码
   */
  async getAppDetails(
    appIds: number | number[],
    filters?: string,
    cc?: string,
    l?: string,
  ): Promise<import('../../types/internal-api.js').SteamStoreAppDetailsBatch> {
    const ids = Array.isArray(appIds) ? appIds : [appIds];
    if (ids.length === 0) return {};

    // 单个 appId：单次 HTTP 请求（Steam appdetails 原生支持）
    if (ids.length <= 1) {
      const params = new URLSearchParams();
      params.set('appids', String(ids[0]));
      if (filters) params.set('filters', filters);
      if (cc) params.set('cc', cc);
      if (l) params.set('l', l);
      return this.get<import('../../types/internal-api.js').SteamStoreAppDetailsBatch>('/api/appdetails', params, {
        ttlMs: 15 * 60 * 1000, // 15min
        fallback: {},
      });
    }

    // 多个 appId：并发批量请求（3 workers，限流间隔缩短到 1s）
    const BATCH_CONCURRENCY = 3;
    const BATCH_REQUEST_DELAY = 1000;

    const originalDelay = this.config.requestDelay;
    this.config.requestDelay = Math.min(originalDelay, BATCH_REQUEST_DELAY);

    try {
      const merged: import('../../types/internal-api.js').SteamStoreAppDetailsBatch = {};
      await this.mapLimit(ids, BATCH_CONCURRENCY, async (appId) => {
        const params = new URLSearchParams();
        params.set('appids', String(appId));
        if (filters) params.set('filters', filters);
        if (cc) params.set('cc', cc);
        if (l) params.set('l', l);
        const batch = await this.get<import('../../types/internal-api.js').SteamStoreAppDetailsBatch>(
          '/api/appdetails',
          params,
          { ttlMs: 15 * 60 * 1000, fallback: {} },
        );
        const entry = batch[appId] || batch[String(appId)];
        if (entry) {
          merged[String(appId)] = entry;
        }
      });
      return merged;
    } finally {
      this.config.requestDelay = originalDelay;
    }
  }

  /**
   * 简单并发限流：limit 个 worker 同时消费 items
   *
   * 与第三方 `mapLimit` 语义一致，但不返回结果数组（调用方通过闭包收集）。
   * 用于批量请求场景，配合 throttle() 的预约槽位模式实现严格间隔的并发请求。
   */
  private async mapLimit<T>(
    items: readonly T[],
    limit: number,
    mapper: (item: T, idx: number) => Promise<void>,
  ): Promise<void> {
    let cursor = 0;
    const workerCount = Math.min(limit, items.length);
    const worker = async (): Promise<void> => {
      while (cursor < items.length) {
        const idx = cursor++;
        await mapper(items[idx], idx);
      }
    };
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  /**
   * 获取单个应用详情
   */
  async getAppDetailsSingle(
    appId: number,
    filters?: string,
    cc?: string,
    l?: string,
  ): Promise<import('../../types/internal-api.js').SteamStoreAppDetails | undefined> {
    const batch = await this.getAppDetails([appId], filters, cc, l);
    const result = batch[appId] || batch[String(appId)];
    return result && result.success ? result : undefined;
  }

  // ============================================================
  // P0 端点：DLC 列表
  // ============================================================

  /**
   * 获取某应用的 DLC ID 列表
   */
  async getDLCs(appId: number): Promise<number[]> {
    const data = await this.get<import('../../types/internal-api.js').SteamStoreDLCResponse>(
      `/api/dlcforapp`,
      new URLSearchParams({ appid: String(appId) }),
      { ttlMs: 60 * 60 * 1000, fallback: { status: 1, dlcids: [] } },
    );
    return data.dlcids || [];

  }

  // ============================================================
  // P0 端点：评测
  // ============================================================

  /**
   * 获取应用评测 query_summary
   *
   * @param appId App ID
   * @param language 语言，默认 'all'
   * @param numPerPage 每页条数，默认 1（仅取 summary）
   * @param filter 过滤条件：all/recent/update/positive/negative（默认 all）
   */
  async getAppReviews(
    appId: number,
    language: string = 'all',
    numPerPage: number = 1,
    filter: 'all' | 'recent' | 'update' | 'positive' | 'negative' = 'all',
  ): Promise<import('../../types/internal-api.js').SteamStoreReviewsResponse> {
    const params = new URLSearchParams({
      json: '1',
      language,
      num_per_page: String(numPerPage),
      filter,
    });
    return this.get<import('../../types/internal-api.js').SteamStoreReviewsResponse>(
      `/appreviews/${appId}`,
      params,
      { ttlMs: 30 * 60 * 1000, fallback: { success: 1, query_summary: this.emptyReviewSummary() } },
    );
  }

  /**
   * 获取处理后的评测数据（仅 query_summary）
   */
  async getAppReviewSummary(appId: number): Promise<import('../../types/internal-api.js').SteamStoreGameReviewData | null> {
    const data = await this.getAppReviews(appId, 'all', 1, 'all');
    const qs = data?.query_summary;
    if (!qs) return null;

    const totalPositive = qs.total_positive || 0;
    const totalNegative = qs.total_negative || 0;
    const totalReviews = qs.total_reviews || totalPositive + totalNegative;
    const positiveRate = totalReviews > 0 ? Math.round((totalPositive / totalReviews) * 10000) / 100 : 0;

    const desc = qs.review_score_desc || 'No user reviews';
    const score = qs.review_score ?? 0;

    return {
      appId,
      totalPositive,
      totalNegative,
      totalReviews,
      positiveRate,
      reviewScore: score,
      reviewScoreDesc: desc,
      reviewScoreDescCn: this.reviewDescCn(desc, score),
      fetchedAt: Date.now(),
    };
  }

  private emptyReviewSummary(): import('../../types/internal-api.js').SteamStoreReviewSummary {
    return {
      num_reviews: 0,
      review_score: 0,
      review_score_desc: 'No user reviews',
      total_positive: 0,
      total_negative: 0,
      total_reviews: 0,
    };
  }

  private reviewDescCn(desc: string, score: number): string {
    const map: Record<string, string> = {
      'Overwhelmingly Positive': '好评如潮',
      'Very Positive': '特别好评',
      'Mostly Positive': '多半好评',
      'Positive': '好评',
      'Mixed': '褒贬不一',
      'Mostly Negative': '多半差评',
      'Negative': '差评',
      'Very Negative': '差评如潮',
      'Overwhelmingly Negative': '差评如潮',
      'No user reviews': '暂无评测',
    };
    const scoreMap: Record<number, string> = {
      0: '暂无评测', 1: '差评如潮', 2: '多半差评', 3: '褒贬不一', 4: '褒贬不一',
      5: '多半好评', 6: '好评如潮', 7: '特别好评', 8: '特别好评', 9: '好评如潮',
    };
    return map[desc] || scoreMap[score] || '未知';
  }


  // ============================================================
  // P0 端点：评测直方图
  // ============================================================

  async getAppReviewHistogram(
    appId: number,
  ): Promise<import('../../types/internal-api.js').SteamStoreReviewHistogram> {
    return this.get<import('../../types/internal-api.js').SteamStoreReviewHistogram>(
      `/appreviewhistogram/${appId}`,
      undefined,
      { ttlMs: 30 * 60 * 1000, fallback: { success: false } },
    );
  }

  // ============================================================
  // P0 端点：愿望单
  // ============================================================

  /**
   * 获取 Steam 用户的公开愿望单数据（支持分页）
   *
   * 循环请求所有分页直到返回空数据或达到安全上限。
   * 失败时降级为空数组。
   */
  async getWishlistData(
    steamId: string,
  ): Promise<import('../../types/internal-api.js').SteamStoreWishlistItem[]> {
    const allItems: import('../../types/internal-api.js').SteamStoreWishlistItem[] = [];
    let page = 0;
    const MAX_PAGES = 20; // 安全上限，防止无限循环

    while (page < MAX_PAGES) {
      const data = await this.get<import('../../types/internal-api.js').SteamStoreWishlistDataResponse>(
        `/wishlist/profiles/${steamId}/wishlistdata/${page}`,
        undefined,
        { ttlMs: 15 * 60 * 1000, fallback: { response: {} } },
      );

      // 每页的 items（Steam API 每页返回一个对象，包含该页的 items 数组）
      const items = data?.response?.items || [];
      if (items.length === 0) break;

      allItems.push(...items);
      page++;
    }

    return allItems;
  }

  // ============================================================
  // P0 端点：商店搜索 / 应用搜索
  // ============================================================

  async searchStore(
    term: string,
    cc?: string,
    l?: string,
    count: number = 10,
  ): Promise<import('../../types/internal-api.js').SteamStoreSearchResponse> {
    const params = new URLSearchParams({
      term,
      cc: cc || 'cn',
      l: l || 'schinese',
      count: String(count),
    });
    return this.get<import('../../types/internal-api.js').SteamStoreSearchResponse>(
      '/api/storesearch',
      params,
      { ttlMs: 5 * 60 * 1000, fallback: { items: [] } },
    );
  }

  async searchApps(
    query: string,
  ): Promise<import('../../types/internal-api.js').SteamStoreAppSearchResponse> {
    return this.get<import('../../types/internal-api.js').SteamStoreAppSearchResponse>(
      `/actions/SearchApps/${encodeURIComponent(query)}`,
      undefined,
      { ttlMs: 5 * 60 * 1000, fallback: { results: [] } },
    );
  }

  // ============================================================
  // P0 端点：主页推荐 / 类型字典
  // ============================================================

  async getFeatured(): Promise<import('../../types/internal-api.js').SteamStoreFeaturedResponse> {
    return this.get<import('../../types/internal-api.js').SteamStoreFeaturedResponse>(
      '/api/featured',
      undefined,
      { ttlMs: 30 * 60 * 1000, fallback: {} },
    );
  }

  async getFeaturedCategories(): Promise<import('../../types/internal-api.js').SteamStoreFeaturedCategoriesResponse> {
    return this.get<import('../../types/internal-api.js').SteamStoreFeaturedCategoriesResponse>(
      '/api/featuredcategories',
      undefined,
      { ttlMs: 30 * 60 * 1000, fallback: {} },
    );
  }

  async getGenreList(): Promise<import('../../types/internal-api.js').SteamStoreGenre[]> {
    const data = await this.get<import('../../types/internal-api.js').SteamStoreGenreListResponse>(
      '/api/getgenrelist',
      undefined,
      { ttlMs: 24 * 60 * 60 * 1000, fallback: { genres: [] } },
    );
    return data.genres || [];
  }

  // ============================================================
  // 工具方法
  // ============================================================

  /**
   * 清除所有内存缓存
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * 重置熔断状态
   */
  resetCircuits(): void {
    this.circuits.clear();
  }

  /**
   * 获取当前熔断状态（用于调试）
   */
  getCircuitStatus(): Record<string, { isOpen: boolean; consecutiveFailures: number }> {
    const result: Record<string, { isOpen: boolean; consecutiveFailures: number }> = {};
    this.circuits.forEach((state, key) => {
      result[key] = { isOpen: state.isOpen, consecutiveFailures: state.consecutiveFailures };
    });
    return result;
  }
}

/**
 * 创建默认 Internal Web API 客户端实例
 */
export function createInternalWebAPIClient(
  options?: Omit<InternalWebAPIClientConfig, 'baseUrl'> & { baseUrl?: string },
): InternalWebAPIClient {
  return new InternalWebAPIClient(options);
}

export default InternalWebAPIClient;
