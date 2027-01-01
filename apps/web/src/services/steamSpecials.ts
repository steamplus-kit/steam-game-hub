/**
 * Steam 全站折扣发现服务
 *
 * 借鉴自 AetherSwap 项目的 steam_deals.py，通过 Steam Store 搜索接口
 * 获取全站折扣游戏列表，支持分页拉取最多 ~20000 款。
 *
 * 接口: https://store.steampowered.com/search/results/?specials=1&json=1
 *
 * 速率限制: 1 req/s + 429 指数退避重试
 */

// ---------------------------------------------------------------------------
// 类型定义
// ---------------------------------------------------------------------------

export interface SteamSpecialGame {
  appId: number;
  name: string;
  /** 折后价 (元, 已按区域转换) */
  price: number;
  /** 原价 (元) */
  originalPrice: number;
  /** 折扣百分比 (0-100) */
  discount: number;
  /** 折扣金额 (元) */
  discountAmount: number;
  /** 发行日期 */
  releaseDate: string;
  /** 封面图 URL */
  capsuleImage: string;
  /** 头图 URL */
  headerImage: string;
  /** 是否有评测 */
  reviewCount: number;
  /** 评测分数 (0-100, Steam 好评率) */
  reviewScore: number;
  /** 评测描述 */
  reviewDesc: string;
}

export interface SteamSpecialsResult {
  games: SteamSpecialGame[];
  totalCount: number;
  page: number;
  hasMore: boolean;
}

// ---------------------------------------------------------------------------
// 常量与缓存
// ---------------------------------------------------------------------------

const STEAM_SEARCH_URL = 'https://store.steampowered.com/search/results/';
const PAGE_SIZE = 100;
const CACHE_PREFIX = 'steam-specials-v1-';
const CACHE_TTL = 15 * 60 * 1000; // 15 分钟

// ---------------------------------------------------------------------------
// 核心实现
// ---------------------------------------------------------------------------

/**
 * 获取一页 Steam 折扣游戏
 *
 * @param page 页码 (从 0 开始)
 * @param count 每页数量 (默认 100, 最大 100)
 * @param cc 国家代码 (默认 CN)
 */
export async function fetchSteamSpecialsPage(
  page: number = 0,
  count: number = PAGE_SIZE,
  cc: string = 'CN',
  signal?: AbortSignal,
): Promise<SteamSpecialsResult> {
  const start = page * count;

  const params = new URLSearchParams({
    query: '',
    start: String(start),
    count: String(count),
    dynamic_data: '1',
    special_categories: '1',
    specialcc: cc,
    cc: cc,
    l: 'schinese',
    json: '1',
  });

  const url = `${STEAM_SEARCH_URL}?${params.toString()}`;

  // 请求重试
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal,
      });

      if (resp.status === 429) {
        await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
        continue;
      }

      if (!resp.ok) {
        throw new Error(`Steam search HTTP ${resp.status}`);
      }

      const data = await resp.json();
      return parseSteamSearchResponse(data, page, count);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (signal?.aborted) throw lastError;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }

  throw lastError || new Error('Steam specials fetch failed');
}

/**
 * 批量获取多页 Steam 折扣游戏
 *
 * @param maxPages 最大页数 (每页 100 款)
 * @param onProgress 进度回调
 */
export async function fetchSteamSpecials(
  maxPages: number = 5,
  cc: string = 'CN',
  options?: {
    onProgress?: (done: number, total: number) => void;
    signal?: AbortSignal;
  },
): Promise<SteamSpecialGame[]> {
  // 检查缓存
  const cacheKey = `${CACHE_PREFIX}${cc}-${maxPages}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const { data, ts } = JSON.parse(cached) as { data: SteamSpecialGame[]; ts: number };
      if (Date.now() - ts < CACHE_TTL) return data;
    }
  } catch { /* ignore */ }

  const allGames: SteamSpecialGame[] = [];

  for (let page = 0; page < maxPages; page++) {
    if (options?.signal?.aborted) break;

    try {
      const result = await fetchSteamSpecialsPage(page, PAGE_SIZE, cc, options?.signal);
      allGames.push(...result.games);
      options?.onProgress?.(page + 1, maxPages);

      if (!result.hasMore) break;

      // 限速 1 req/s
      if (page < maxPages - 1) {
        await new Promise((r) => setTimeout(r, 1000));
      }
    } catch (err) {
      console.warn(`[SteamSpecials] page ${page} failed:`, err);
      break;
    }
  }

  // 缓存
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ data: allGames, ts: Date.now() }));
  } catch { /* ignore */ }

  return allGames;
}

/**
 * 获取特定折扣范围的游戏
 */
export async function fetchSteamSpecialsByDiscountRange(
  minDiscount: number = 0,
  maxDiscount: number = 100,
  maxPages: number = 5,
  cc: string = 'CN',
  signal?: AbortSignal,
): Promise<SteamSpecialGame[]> {
  const all = await fetchSteamSpecials(maxPages, cc, { signal });
  return all.filter((g) => g.discount >= minDiscount && g.discount <= maxDiscount);
}

/**
 * 搜索特定关键词的折扣游戏
 */
export async function searchSteamSpecials(
  query: string,
  maxPages: number = 3,
  cc: string = 'CN',
  signal?: AbortSignal,
): Promise<SteamSpecialGame[]> {
  const start = 0;
  const count = maxPages * PAGE_SIZE;

  const params = new URLSearchParams({
    term: query,
    start: String(start),
    count: String(count),
    special_categories: '1',
    cc: cc,
    l: 'schinese',
    json: '1',
  });

  const url = `${STEAM_SEARCH_URL}?${params.toString()}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const resp = await fetch(url, { headers: { Accept: 'application/json' }, signal });
      if (resp.status === 429) {
        await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
        continue;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const result = parseSteamSearchResponse(data, 0, count);
      return result.games;
    } catch (err) {
      if (signal?.aborted) throw err;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }

  return [];
}

// ---------------------------------------------------------------------------
// 响应解析
// ---------------------------------------------------------------------------

function parseSteamSearchResponse(
  data: any,
  page: number,
  count: number,
): SteamSpecialsResult {
  const totalCount: number = data?.total_count ?? 0;
  const resultsHtml: string = data?.results_html ?? '';
  const games = parseResultsHtml(resultsHtml);

  return {
    games,
    totalCount,
    page,
    hasMore: (page + 1) * count < totalCount,
  };
}

/**
 * 解析 Steam 搜索结果的 HTML
 * 提取 ds_appid, ds_name, ds_price, discount 等数据属性
 */
function parseResultsHtml(html: string): SteamSpecialGame[] {
  const games: SteamSpecialGame[] = [];
  if (!html) return games;

  // 使用 DOMParser 解析 HTML
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const links = doc.querySelectorAll('a.search_result_row');

    links.forEach((link) => {
      const appId = parseInt(link.getAttribute('data-ds-appid') || '0', 10);
      if (!appId) return;

      const name = link.querySelector('.title')?.textContent?.trim() || '';

      // 价格解析
      const priceEl = link.querySelector('.discount_final_price');
      const originalEl = link.querySelector('.discount_original_price');
      const discountPctEl = link.querySelector('.discount_pct');

      const price = parsePriceText(priceEl?.textContent || '');
      const originalPrice = parsePriceText(originalEl?.textContent || '');
      const discountPct = parseInt(
        (discountPctEl?.textContent || '').replace('-', '').replace('%', '').trim(),
        10,
      ) || 0;
      const discountAmount = originalPrice > 0 ? originalPrice - price : 0;

      // 发行日期
      const releaseEl = link.querySelector('.search_released');
      const releaseDate = releaseEl?.textContent?.trim() || '';

      // 封面图
      const capsuleImg = link.querySelector('img.capsuleimg')?.getAttribute('src') || '';
      const headerImg = capsuleImg; // 同一张

      // 评测
      const reviewEl = link.querySelector('.search_review_summary');
      const reviewDesc =
        reviewEl?.getAttribute('data-store-tooltip')?.trim() || '';
      const reviewScore = parseReviewScore(reviewDesc);
      const reviewCount = parseReviewCount(reviewDesc);

      games.push({
        appId,
        name,
        price,
        originalPrice,
        discount: discountPct,
        discountAmount,
        releaseDate,
        capsuleImage: capsuleImg,
        headerImage: headerImg,
        reviewCount,
        reviewScore,
        reviewDesc,
      });
    });
  } catch (err) {
    console.warn('[SteamSpecials] HTML parse error:', err);
  }

  return games;
}

/** 解析 Steam 价格文本 (如 "¥29.50", "Free", "Free to Play") */
function parsePriceText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed || trimmed === 'Free' || trimmed === 'Free to Play') return 0;

  // 提取数字部分 (支持 ¥, $, €, £, ₽ 等符号)
  const match = trimmed.match(/[\d,]+\.?\d*/);
  if (!match) return 0;

  const numStr = match[0].replace(/,/g, '');
  const num = parseFloat(numStr);
  return isNaN(num) ? 0 : num;
}

/** 从评测描述中提取好评率 */
function parseReviewScore(desc: string): number {
  if (!desc) return 0;
  const match = desc.match(/(\d+)%/);
  return match ? parseInt(match[1], 10) : 0;
}

/** 从评测描述中提取评测数量 */
function parseReviewCount(desc: string): number {
  if (!desc) return 0;
  const match = desc.match(/([\d,]+)\s*(?:篇评测|reviews?)/i);
  if (!match) return 0;
  return parseInt(match[1].replace(/,/g, ''), 10) || 0;
}

/** 清除缓存 */
export function clearSteamSpecialsCache(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}
