/**
 * Steam 官方新闻 / 动态服务
 *
 * 数据源:
 *   - ISteamNews/GetNewsForApp/v0002 (appid=593050 Steam Client)
 *   - 商店首页 HTML 抓取当前促销标识
 *
 * 分类:
 *   sale (促销) / update (更新) / event (活动) / news (新闻)
 */

export type NewsType = 'sale' | 'update' | 'event' | 'news';

export interface SteamNewsItem {
  title: string;
  url: string;
  date: number; // unix seconds
  contents: string;
  feedname: string;
  author: string;
  type: NewsType;
}

const NEWS_APPID = 593050; // Steam Client
const CACHE_KEY = 'steamOfficialNews';
const CACHE_TTL = 30 * 60 * 1000; // 30min

interface CacheEntry {
  data: SteamNewsItem[];
  ts: number;
}

function cacheGet(): SteamNewsItem[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry: CacheEntry = JSON.parse(raw);
    if (Date.now() - entry.ts > CACHE_TTL) return null;
    return entry.data;
  } catch {
    return null;
  }
}

function cacheSet(data: SteamNewsItem[]) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ data, ts: Date.now() }));
  } catch {
    /* ignore quota */
  }
}

/** 获取 Steam 官方动态(促销 / 更新 / 活动) */
export async function fetchSteamOfficialNews(force = false): Promise<SteamNewsItem[]> {
  if (!force) {
    const cached = cacheGet();
    if (cached) return cached;
  }

  const allNews: SteamNewsItem[] = [];

  // 1. Steam Client News (appid 593050)
  try {
    const url = `https://api.steampowered.com/ISteamNews/GetNewsForApp/v0002/?appid=${NEWS_APPID}&count=20&feeds=steam_community_announcements&maxlength=500&format=json`;
    const response = await fetch(url);
    if (response.ok) {
      const data = await response.json();
      const items = data?.appnews?.newsitems || [];
      for (const n of items) {
        allNews.push({
          title: n.title || '',
          url: n.url || '',
          date: n.date || 0,
          contents: (n.contents || '').slice(0, 300),
          feedname: n.feedname || 'steam',
          author: n.author || '',
          type: classifyNews(n.feedname, n.title),
        });
      }
    }
  } catch {
    /* ignore */
  }

  // 2. 商店首页促销信息
  try {
    const response = await fetch('https://store.steampowered.com/');
    if (response.ok) {
      const html = await response.text();
      const discountMatches = html.match(/class="discount_pct"[^>]*>(-\d+%)/g) || [];
      if (discountMatches.length > 0) {
        allNews.push({
          title: 'Steam 商店正在进行促销活动',
          url: 'https://store.steampowered.com/search/?specials=1',
          date: Math.floor(Date.now() / 1000),
          contents: `当前商店有 ${discountMatches.length} 个折扣商品正在进行中。`,
          feedname: 'store_sale',
          author: 'Steam Store',
          type: 'sale',
        });
      }
    }
  } catch {
    /* ignore */
  }

  // 3. 排序
  allNews.sort((a, b) => b.date - a.date);
  const result = allNews.slice(0, 30);
  cacheSet(result);
  return result;
}

/** 分类新闻类型 */
export function classifyNews(feedname: string, title: string): NewsType {
  const t = (title || '').toLowerCase();
  if (feedname === 'store_sale' || t.includes('sale') || t.includes('促销') || t.includes('折扣')) {
    return 'sale';
  }
  if (t.includes('update') || t.includes('patch') || t.includes('更新') || t.includes('补丁')) {
    return 'update';
  }
  if (t.includes('event') || t.includes('活动') || t.includes('festival') || t.includes('节')) {
    return 'event';
  }
  return 'news';
}

/** 类型配置(颜色 / 标签) */
export const NEWS_TYPE_CONFIG: Record<NewsType, { label: string; color: string; bg: string }> = {
  sale: { label: '促销', color: 'text-emerald-400', bg: 'bg-emerald-500/15' },
  update: { label: '更新', color: 'text-blue-400', bg: 'bg-blue-500/15' },
  event: { label: '活动', color: 'text-orange-400', bg: 'bg-orange-500/15' },
  news: { label: '新闻', color: 'text-purple-400', bg: 'bg-purple-500/15' },
};
