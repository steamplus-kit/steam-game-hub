/**
 * 统一愿望单导入器
 * 支持旧版 wishlist.json 格式与新版 v2.1 smallfork 导出格式
 */

import type {
  UnifiedWishlist,
  WishlistJSONRaw,
  WishlistJSONItem,
  WishlistV21Raw,
  WishlistV21Item,
  WishlistMeta,
  WishlistAnalytics,
  PriceBucket,
  DiscountBucket,
  ReviewDist,
} from '../types/wishlist.js';
import type { ParseResult } from '../types/common.js';
import { safeParseJSON, extractAppIdFromGameId, parsePriceString } from '../parsers/json.js';

/**
 * 判断是否为 v2.1 smallfork 导出格式
 */
export function isWishlistV21(data: unknown): data is WishlistV21Raw {
  return (
    typeof data === 'object' &&
    data !== null &&
    'items' in data &&
    'exportTime' in data &&
    Array.isArray((data as WishlistV21Raw).items)
  );
}

/**
 * 从 v2.1 条目转换为统一愿望单类型
 */
function convertV21Item(item: WishlistV21Item): UnifiedWishlist | null {
  if (!item.appId || !item.name) return null;

  return {
    appId: item.appId,
    name: item.name,
    addedDate: item.addedDate,
    addedTimestamp: item.addedTimestamp ? item.addedTimestamp * 1000 : undefined,
    releaseDate: item.releaseDate || undefined,
    currentPrice: item.finalPrice,
    currentDiscount: item.discountPct || 0,
    originalPrice: item.originalPrice || item.finalPrice,
    reviewsCount: item.reviewCount,
    reviewsPositivePercent: item.reviewPercent,
    reviewScore: item.reviewScore,
    priority: item.priority,
    isInLibrary: false,
    url: item.url || `https://store.steampowered.com/app/${item.appId}`,
    tags: item.tags?.map(t => t.name),
    tagObjects: item.tags,
    type: item.type,
    typeName: item.typeName,
    isFree: item.isFree,
    isEarlyAccess: item.isEarlyAccess,
    isComingSoon: item.isComingSoon,
    onSale: item.onSale,
    formattedPrice: item.formattedPrice,
    formattedOrigPrice: item.formattedOrigPrice,
  };
}

/**
 * 从旧版 JSON 条目转换为统一愿望单类型
 */
function convertWishlistItem(item: WishlistJSONItem): UnifiedWishlist | null {
  // 提取 App ID
  let appId: number | null = null;

  if (item.gameid && Array.isArray(item.gameid)) {
    appId = extractAppIdFromGameId(item.gameid);
  }

  // 如果 gameid 提取失败，尝试从 URL 提取
  if (!appId && item.url) {
    const match = item.url.match(/\/app\/(\d+)/);
    if (match) {
      appId = parseInt(match[1], 10);
    }
  }

  if (!appId) return null;

  // 解析价格
  let currentPrice: number | undefined;
  let originalPrice: number | undefined;

  if (item.price) {
    currentPrice = parsePriceString(item.price) ?? undefined;
  }

  // 计算原价（如果有折扣）
  if (currentPrice !== undefined && item.discount && item.discount > 0) {
    originalPrice = currentPrice / (1 - item.discount / 100);
  }

  // 解析日期格式（/ 替换为 -）
  const formatDate = (dateStr: string): string | undefined => {
    if (!dateStr) return undefined;
    return dateStr.replace(/\//g, '-');
  };

  return {
    appId,
    name: item.title || '',
    addedDate: formatDate(item.added_date),
    releaseDate: formatDate(item.release_date),
    currentPrice,
    currentDiscount: item.discount || 0,
    originalPrice,
    reviewsCount: item.reviews?.total,
    reviewsPositivePercent: item.reviews?.percent_positive,
    reviewScore: item.reviews?.review_score,
    priority: item.priority,
    isInLibrary: item.purchased || false,
    url: item.url,
    note: item.note || undefined,
    tags: item.tags?.map(t => t.name),
    tagObjects: item.tags?.map(t => ({ id: t.id, name: t.name })),
    isFree: item.free,
    isEarlyAccess: item.is_early_access || item.isEA,
    type: 'game',
    typeName: '游戏',
    platforms: { windows: item.windows, mac: item.mac, linux: item.linux },
  };
}

/**
 * 解析愿望单 JSON 数据（自动识别 v2.1 与旧版格式）
 */
export function parseWishlistJSON(content: string): ParseResult<UnifiedWishlist> {
  const result: ParseResult<UnifiedWishlist> = {
    success: false,
    data: [],
    format: 'json',
    type: 'wishlist',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const jsonResult = safeParseJSON<unknown>(content);
  if (!jsonResult.success || !jsonResult.data) {
    result.errors.push(`JSON 解析失败: ${jsonResult.error}`);
    return result;
  }

  const data = jsonResult.data;

  // v2.1 smallfork 格式：{ exportTime, totalCount, items[] }
  if (isWishlistV21(data)) {
    const items = data.items;
    result.stats.total = items.length;
    for (const item of items) {
      try {
        const wishlist = convertV21Item(item);
        if (wishlist) {
          result.data.push(wishlist);
          result.stats.parsed++;
        } else {
          result.warnings.push(`跳过无法提取 AppID 的记录: ${item.name || 'unknown'}`);
          result.stats.skipped++;
        }
      } catch (err) {
        result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
        result.stats.skipped++;
      }
    }
    result.success = result.stats.parsed > 0;
    return result;
  }

  // 旧版格式
  let items: WishlistJSONItem[];

  if (typeof data === 'object' && data !== null && 'version' in data && 'data' in data) {
    // 标准愿望单格式：{ version, data[] }
    const wishlistData = data as WishlistJSONRaw;
    items = wishlistData.data;
  } else if (Array.isArray(data)) {
    // 直接数组格式
    items = data as WishlistJSONItem[];
  } else {
    result.errors.push('JSON 数据不是愿望单格式');
    return result;
  }

  if (!Array.isArray(items)) {
    result.errors.push('愿望单数据不是数组格式');
    return result;
  }

  result.stats.total = items.length;

  for (const item of items) {
    try {
      const wishlist = convertWishlistItem(item);
      if (wishlist) {
        result.data.push(wishlist);
        result.stats.parsed++;
      } else {
        result.warnings.push(`跳过无法提取 AppID 的记录: ${item.title || 'unknown'}`);
        result.stats.skipped++;
      }
    } catch (err) {
      result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
      result.stats.skipped++;
    }
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 从解析结果中提取愿望单元信息
 */
export function extractWishlistMeta(content: string): WishlistMeta | null {
  const jsonResult = safeParseJSON<unknown>(content);
  if (!jsonResult.success || !jsonResult.data) return null;

  const data = jsonResult.data;

  if (isWishlistV21(data)) {
    return {
      exportTime: data.exportTime,
      totalCount: data.totalCount,
      currency: data.currency,
      totalValue: data.totalValue,
      totalOriginalValue: data.totalOriginalValue,
      formatVersion: 'v2.1',
    };
  }

  if (typeof data === 'object' && data !== null && 'version' in data && 'data' in data) {
    const wishlistData = data as WishlistJSONRaw;
    return {
      exportTime: new Date().toISOString(),
      totalCount: wishlistData.data.length,
      formatVersion: 'legacy',
    };
  }

  if (Array.isArray(data)) {
    return {
      exportTime: new Date().toISOString(),
      totalCount: data.length,
      formatVersion: 'legacy',
    };
  }

  return null;
}

/**
 * 自动检测并解析愿望单数据
 */
export function parseWishlistData(content: string, _fileName?: string): ParseResult<UnifiedWishlist> {
  // 目前只支持 JSON 格式
  if (content.trim().startsWith('{') || content.trim().startsWith('[')) {
    return parseWishlistJSON(content);
  }

  return {
    success: false,
    data: [],
    format: 'unknown',
    type: 'wishlist',
    errors: ['无法识别的数据格式，目前只支持 JSON 格式'],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };
}

/**
 * 对愿望单数据进行多维分析，生成仪表盘所需统计
 */
export function analyzeWishlist(items: UnifiedWishlist[]): WishlistAnalytics {
  const totalGames = items.length;
  let totalValue = 0;
  let totalOriginalValue = 0;
  let onSaleCount = 0;
  let freeCount = 0;
  let comingSoonCount = 0;
  let earlyAccessCount = 0;
  let discountSum = 0;
  let discountCount = 0;
  let maxDiscount = 0;
  let reviewedCount = 0;
  let reviewPercentSum = 0;

  const priceBuckets: PriceBucket[] = [
    { label: '免费', count: 0 },
    { label: '¥1-50', count: 0 },
    { label: '¥51-100', count: 0 },
    { label: '¥101-200', count: 0 },
    { label: '¥201-500', count: 0 },
    { label: '¥500+', count: 0 },
  ];

  const discountBuckets: DiscountBucket[] = [
    { label: '无折扣', count: 0 },
    { label: '1-25%', count: 0 },
    { label: '26-50%', count: 0 },
    { label: '51-75%', count: 0 },
    { label: '76-100%', count: 0 },
  ];

  const reviewDist: ReviewDist[] = [
    { label: '好评如潮', count: 0 },
    { label: '特别好评', count: 0 },
    { label: '多半好评', count: 0 },
    { label: '褒贬不一', count: 0 },
    { label: '无评测', count: 0 },
  ];

  const tagMap = new Map<string, number>();
  const typeMap = new Map<string, { typeName: string; count: number }>();
  const yearMap = new Map<string, number>();
  const priorityMap = new Map<number, number>();

  for (const item of items) {
    const price = item.currentPrice ?? 0;
    const orig = item.originalPrice ?? price;
    const discount = item.currentDiscount ?? 0;

    if (item.isFree || price === 0) {
      freeCount++;
      priceBuckets[0].count++;
    } else {
      totalValue += price;
      if (price <= 50) priceBuckets[1].count++;
      else if (price <= 100) priceBuckets[2].count++;
      else if (price <= 200) priceBuckets[3].count++;
      else if (price <= 500) priceBuckets[4].count++;
      else priceBuckets[5].count++;
    }

    totalOriginalValue += orig;

    if (item.onSale || discount > 0) {
      onSaleCount++;
      discountSum += discount;
      discountCount++;
      if (discount > maxDiscount) maxDiscount = discount;
    }

    if (discount === 0) discountBuckets[0].count++;
    else if (discount <= 25) discountBuckets[1].count++;
    else if (discount <= 50) discountBuckets[2].count++;
    else if (discount <= 75) discountBuckets[3].count++;
    else discountBuckets[4].count++;

    if (item.isComingSoon) comingSoonCount++;
    if (item.isEarlyAccess) earlyAccessCount++;

    if (item.reviewsPositivePercent !== undefined && item.reviewsCount !== undefined && item.reviewsCount > 0) {
      reviewedCount++;
      reviewPercentSum += item.reviewsPositivePercent;
      const pct = item.reviewsPositivePercent;
      if (pct >= 95) reviewDist[0].count++;
      else if (pct >= 80) reviewDist[1].count++;
      else if (pct >= 70) reviewDist[2].count++;
      else reviewDist[3].count++;
    } else {
      reviewDist[4].count++;
    }

    // 标签统计
    if (item.tags) {
      for (const tag of item.tags) {
        tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
      }
    }

    // 类型统计
    const typeKey = item.type || 'unknown';
    const typeName = item.typeName || (typeKey === 'game' ? '游戏' : typeKey);
    const existing = typeMap.get(typeKey);
    if (existing) existing.count++;
    else typeMap.set(typeKey, { typeName, count: 1 });

    // 年份统计
    if (item.addedDate) {
      const yearMatch = item.addedDate.match(/(\d{4})/);
      if (yearMatch) {
        const year = yearMatch[1];
        yearMap.set(year, (yearMap.get(year) || 0) + 1);
      }
    } else if (item.addedTimestamp) {
      const year = new Date(item.addedTimestamp).getFullYear().toString();
      yearMap.set(year, (yearMap.get(year) || 0) + 1);
    }

    // 优先级统计
    const pr = item.priority ?? 0;
    priorityMap.set(pr, (priorityMap.get(pr) || 0) + 1);
  }

  // 排序与截取
  const topTags = Array.from(tagMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const typeDist = Array.from(typeMap.entries()).map(([type, val]) => ({
    type,
    typeName: val.typeName,
    count: val.count,
  }));

  const addedByYear = Array.from(yearMap.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year.localeCompare(b.year));

  const priorityDist = Array.from(priorityMap.entries())
    .map(([priority, count]) => ({ priority, count }))
    .sort((a, b) => a.priority - b.priority);

  return {
    totalGames,
    totalValue,
    totalOriginalValue,
    onSaleCount,
    freeCount,
    comingSoonCount,
    earlyAccessCount,
    avgDiscount: discountCount > 0 ? Math.round((discountSum / discountCount) * 10) / 10 : 0,
    avgPrice: totalGames > freeCount ? Math.round((totalValue / (totalGames - freeCount)) * 100) / 100 : 0,
    maxDiscount,
    reviewedCount,
    avgReviewPercent: reviewedCount > 0 ? Math.round((reviewPercentSum / reviewedCount) * 10) / 10 : 0,
    priceBuckets,
    discountBuckets,
    addedByYear,
    topTags,
    typeDist,
    reviewDist,
    priorityDist,
  };
}
