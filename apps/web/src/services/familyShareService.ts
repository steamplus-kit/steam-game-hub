/**
 * 家庭共享支持检测
 *
 * 数据源:
 *   1. DOM 抓取 .family_sharing_notice / .game_area_purchase_family_share
 *   2. appdetails API:categories 中 id=41 = Family Sharing
 */

export type FamilyShareSource = 'dom' | 'dom-text' | 'api' | 'unknown';

export interface FamilyShareResult {
  supported: boolean | null;
  source: FamilyShareSource;
}

const CACHE_PREFIX = 'familyShare_';
const CACHE_TTL = 24 * 60 * 60 * 1000;

interface CacheEntry {
  result: FamilyShareResult;
  ts: number;
}

function cacheGet(appId: string | number): FamilyShareResult | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + appId);
    if (!raw) return null;
    const entry: CacheEntry = JSON.parse(raw);
    if (Date.now() - entry.ts > CACHE_TTL) return null;
    return entry.result;
  } catch {
    return null;
  }
}

function cacheSet(appId: string | number, result: FamilyShareResult) {
  try {
    sessionStorage.setItem(
      CACHE_PREFIX + appId,
      JSON.stringify({ result, ts: Date.now() }),
    );
  } catch {
    /* ignore */
  }
}

/** 从 DOM 检测(浏览器扩展 / 油猴场景) */
export function detectFamilyShareFromDom(): FamilyShareResult | null {
  if (typeof document === 'undefined') return null;
  // 1) 显式元素
  const shareEl = document.querySelector(
    '.game_area_purchase_game .game_area_purchase_family_share, .family_sharing_notice',
  );
  if (shareEl) return { supported: true, source: 'dom' };
  // 2) 文本匹配
  const purchaseSection = document.querySelector('.game_area_purchase_game, #purchaseOptions');
  if (purchaseSection) {
    const text = purchaseSection.textContent || '';
    if (/family sharing|家庭共享|steam family/i.test(text)) {
      return { supported: true, source: 'dom-text' };
    }
    if (/not eligible for family sharing|不支持家庭共享/i.test(text)) {
      return { supported: false, source: 'dom-text' };
    }
  }
  return null;
}

/** 通过 appdetails API 检测 */
export async function fetchFamilyShareSupport(appId: string | number): Promise<FamilyShareResult> {
  const cached = cacheGet(appId);
  if (cached) return cached;

  // 优先 DOM
  const domResult = typeof document !== 'undefined' ? detectFamilyShareFromDom() : null;
  if (domResult) {
    cacheSet(appId, domResult);
    return domResult;
  }

  // API
  try {
    const response = await fetch(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&_=${Date.now()}`,
    );
    if (response.ok) {
      const data = await response.json();
      const g = data?.[appId]?.data;
      if (g?.categories && Array.isArray(g.categories)) {
        const hasFamilyShare = g.categories.some(
          (c: { id: number; description?: string }) =>
            c.id === 41 || /family sharing/i.test(c.description || ''),
        );
        const result: FamilyShareResult = { supported: !!hasFamilyShare, source: 'api' };
        cacheSet(appId, result);
        return result;
      }
    }
  } catch {
    /* ignore */
  }

  const fallback: FamilyShareResult = { supported: null, source: 'unknown' };
  return fallback;
}
