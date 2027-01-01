/**
 * steam-analytics 旧版数据 → 2.0 统一类型适配器
 *
 * 将 LegacyAnalyticsPayload 中的各种记录转换为
 * UnifiedGame、UnifiedTransaction、UnifiedPlaytime、
 * UnifiedWishlist 等 data-core 统一类型。
 */

import type { RegionPrice } from '../types/common.js';
import type { UnifiedGame } from '../types/game.js';
import type { UnifiedTransaction, UnifiedLicense } from '../types/transaction.js';
import type { UnifiedPlaytime } from '../types/playtime.js';
import type { UnifiedWishlist } from '../types/wishlist.js';
import type {
  LegacyAnalyticsGame,
  LegacyAnalyticsTransaction,
  LegacyAnalyticsPlaytime,
  LegacyAnalyticsWishlist,
  LegacyAnalyticsLicense,
  LegacyAnalyticsCollection,
  LegacyAnalyticsGameCollection,
  LegacyAnalyticsGameStatus,
} from './types.js';

// ============================================================
// 辅助函数
// ============================================================

function normalizeRegionPrices(
  rp?: Record<string, { code?: string; price_cny?: number | null; original?: string }>
): Record<string, RegionPrice> {
  if (!rp) return {};
  const out: Record<string, RegionPrice> = {};
  for (const [region, val] of Object.entries(rp)) {
    out[region] = {
      code: val.code ?? region,
      price_cny: val.price_cny ?? null,
      original: val.original ?? '',
    };
  }
  return out;
}

function safeNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && !isNaN(v)) return v;
  if (typeof v === 'string') {
    const n = parseFloat(v);
    if (!isNaN(n)) return n;
  }
  return fallback;
}

// ============================================================
// 游戏转换
// ============================================================

export function convertAnalyticsGame(g: LegacyAnalyticsGame): UnifiedGame {
  const nameEn = g.nameEn ?? g.name ?? '';
  const nameCn = g.nameCn ?? '';
  const regionPrices = normalizeRegionPrices(g.regionPrices);

  return {
    appId: g.appId,
    name: {
      cn: nameCn || undefined,
      en: nameEn || undefined,
    },
    pricing: {
      cnPrice: g.cnPrice ?? null,
      lowestPrice: g.lowestPrice ?? null,
      lowestRegion: g.lowestRegion ?? '',
      priceDiff: g.priceDiff ?? 0,
      discount: '',
      regionPrices,
    },
    metadata: {
      rating: safeNumber(g.rating),
      reviewCount: safeNumber(g.reviewCount),
      coverUrl: g.coverUrl ?? g.headerImageUrl ?? '',
      storeUrl: g.storeUrl ?? `https://store.steampowered.com/app/${g.appId}`,
      releaseDate: g.releaseDate,
      type: g.type as UnifiedGame['metadata']['type'],
    },
  };
}

// ============================================================
// 消费记录转换
// ============================================================

export function convertAnalyticsTransaction(t: LegacyAnalyticsTransaction): UnifiedTransaction | null {
  const date = t.date;
  const item = t.itemName ?? '';
  if (!date || !item) return null;

  const action = t.action ?? 'purchase';
  const total = t.total ?? String(t.totalAmount ?? 0);
  const walletChange = t.walletChange !== undefined
    ? String(t.walletChange)
    : (t.wallet_change ?? '0');

  const payments: UnifiedTransaction['payments'] = t.payments?.length
    ? t.payments
    : t.paymentMethod
      ? [{ method: t.paymentMethod, amount: total }]
      : [];

  return {
    date,
    item,
    action,
    category: t.category ?? 'store',
    total,
    walletChange,
    payments,
    relatedAppId: t.relatedAppId,
  };
}

// ============================================================
// 游玩时长转换
// ============================================================

export function convertAnalyticsPlaytime(p: LegacyAnalyticsPlaytime): UnifiedPlaytime | null {
  if (p.appId == null) return null;

  const foreverMinutes = safeNumber(p.playtimeForeverMinutes);
  const twoWeeksMinutes = safeNumber(p.playtime2WeeksMinutes);

  return {
    appId: p.appId,
    name: p.name ?? '',
    foreverMinutes,
    foreverHours: Math.round((foreverMinutes / 60) * 100) / 100,
    twoWeeksMinutes,
    twoWeeksHours: Math.round((twoWeeksMinutes / 60) * 100) / 100,
    lastPlayedTimestamp: p.lastPlayedTimestamp ?? null,
    lastPlayedDate: p.lastPlayedDate ?? null,
    recordDate: p.recordDate ?? new Date().toISOString(),
  };
}

// ============================================================
// 愿望单转换
// ============================================================

export function convertAnalyticsWishlist(w: LegacyAnalyticsWishlist): UnifiedWishlist | null {
  if (!w.appId) return null;

  return {
    appId: w.appId,
    name: w.name ?? '',
    addedDate: w.addedDate,
    releaseDate: w.releaseDate,
    currentPrice: w.currentPrice,
    currentDiscount: w.currentDiscount,
    originalPrice: w.originalPrice,
    reviewsCount: w.reviewsCount,
    reviewsPositivePercent: w.reviewsPositivePercent,
    isInLibrary: w.isInLibrary ?? false,
  };
}

// ============================================================
// 许可证转换
// ============================================================

export function convertAnalyticsLicense(l: LegacyAnalyticsLicense): UnifiedLicense | null {
  if (!l.date) return null;

  return {
    date: l.date,
    name: l.itemName ?? '',
    category: l.category ?? 'store',
    categoryLabel: l.category ?? '',
    details: l.details ?? '',
    relatedAppId: l.relatedAppId,
  };
}

// ============================================================
// 批量转换入口
// ============================================================

export interface AnalyticsConvertResult {
  games: UnifiedGame[];
  transactions: UnifiedTransaction[];
  playtime: UnifiedPlaytime[];
  wishlist: UnifiedWishlist[];
  licenses: UnifiedLicense[];
  collections: LegacyAnalyticsCollection[];
  gameCollections: LegacyAnalyticsGameCollection[];
  gameStatus: LegacyAnalyticsGameStatus[];
  settings?: Record<string, unknown>;
}

export function convertAllAnalyticsData(payload: {
  games?: LegacyAnalyticsGame[];
  transactions?: LegacyAnalyticsTransaction[];
  playtime?: LegacyAnalyticsPlaytime[];
  wishlist?: LegacyAnalyticsWishlist[];
  licenses?: LegacyAnalyticsLicense[];
  collections?: LegacyAnalyticsCollection[];
  gameCollections?: LegacyAnalyticsGameCollection[];
  gameStatus?: LegacyAnalyticsGameStatus[];
  settings?: Record<string, unknown>;
}): AnalyticsConvertResult {
  return {
    games: (payload.games ?? []).map(convertAnalyticsGame).filter(Boolean),
    transactions: (payload.transactions ?? []).map(convertAnalyticsTransaction).filter(Boolean) as UnifiedTransaction[],
    playtime: (payload.playtime ?? []).map(convertAnalyticsPlaytime).filter(Boolean) as UnifiedPlaytime[],
    wishlist: (payload.wishlist ?? []).map(convertAnalyticsWishlist).filter(Boolean) as UnifiedWishlist[],
    licenses: (payload.licenses ?? []).map(convertAnalyticsLicense).filter(Boolean) as UnifiedLicense[],
    collections: payload.collections ?? [],
    gameCollections: payload.gameCollections ?? [],
    gameStatus: payload.gameStatus ?? [],
    settings: payload.settings,
  };
}
