/**
 * steam-game-library 旧版数据 → 2.0 统一类型适配器
 *
 * 将 LegacyLibraryPayload 中的各种记录转换为
 * UnifiedGame、UnifiedTransaction、UnifiedPlaytime、
 * UnifiedWishlist 等 data-core 统一类型。
 */

import type { RegionPrice } from '../types/common.js';
import type { UnifiedGame } from '../types/game.js';
import type { UnifiedTransaction, UnifiedLicense } from '../types/transaction.js';
import type { UnifiedPlaytime } from '../types/playtime.js';
import type { UnifiedWishlist } from '../types/wishlist.js';
import type {
  LegacyLibraryGame,
  LegacyLibraryTransaction,
  LegacyLibraryWishlist,
  LegacyLibraryLicense,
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

export function convertLibraryGame(g: LegacyLibraryGame): UnifiedGame | null {
  const appId = g.appId ?? g.appid;
  if (!appId) return null;

  const nameCn = g.name_cn ?? '';
  const nameEn = g.name_en ?? g.name ?? '';
  const regionPrices = normalizeRegionPrices(g.region_prices);

  // 提取 playtime 内联数据到 extensions
  const playtime = (g.playtime_forever_minutes !== undefined || g.playtime_2weeks_minutes !== undefined)
    ? {
        foreverMinutes: safeNumber(g.playtime_forever_minutes),
        twoWeeksMinutes: safeNumber(g.playtime_2weeks_minutes),
        lastPlayedTimestamp: g.last_played_timestamp ?? null,
      }
    : undefined;

  const achievements = g.achievements_total !== undefined
    ? {
        total: safeNumber(g.achievements_total),
        unlocked: safeNumber(g.achievements_unlocked),
        percentage: safeNumber(g.achievements_percentage),
      }
    : undefined;

  const dlc = g.has_dlc !== undefined
    ? {
        hasDLC: !!g.has_dlc,
        hasWorkshop: !!g.has_workshop,
        hasMarket: !!g.has_market,
        hasLeaderboards: !!g.has_leaderboards,
        dlcCount: g.dlc_count,
      }
    : undefined;

  return {
    appId,
    name: {
      cn: nameCn || undefined,
      en: nameEn || undefined,
    },
    pricing: {
      cnPrice: g.cn_price ?? null,
      lowestPrice: g.lowest_price ?? null,
      lowestRegion: g.lowest_region ?? '',
      priceDiff: g.price_diff ?? 0,
      discount: g.discount ?? '',
      regionPrices,
    },
    metadata: {
      rating: safeNumber(g.rating),
      reviewCount: safeNumber(g.review_count),
      coverUrl: g.cover_image ?? g.header_image_url ?? '',
      storeUrl: g.steam_url ?? `https://store.steampowered.com/app/${appId}`,
      releaseDate: g.release_date,
      type: g.type as UnifiedGame['metadata']['type'],
    },
    extensions: {
      ...(playtime && { playtime }),
      ...(achievements && { achievements }),
      ...(dlc && { dlc }),
    },
  };
}

// ============================================================
// 消费记录转换
// ============================================================

/**
 * steam-game-library 的消费记录有两种可能的字段命名：
 * - 旧版：item, total, wallet_change
 * - analytics 风格：itemName, totalAmount, walletChange
 */
export function convertLibraryTransaction(t: LegacyLibraryTransaction): UnifiedTransaction | null {
  const date = t.date;
  if (!date) return null;

  const item = t.item ?? t.itemName ?? '';
  if (!item) return null;

  const action = t.action ?? 'purchase';
  const total = t.total ?? String(t.totalAmount ?? 0);
  const walletChange = t.wallet_change !== undefined
    ? String(t.wallet_change)
    : (t.walletChange !== undefined ? String(t.walletChange) : '0');

  const payments: UnifiedTransaction['payments'] = t.payments?.length
    ? (t.payments as UnifiedTransaction['payments'])
    : t.paymentMethod
      ? [{ method: t.paymentMethod, amount: total }]
      : t.payment_method
        ? [{ method: t.payment_method, amount: total }]
        : [];

  const relatedAppId = t.related_appid;

  return {
    date,
    item,
    action,
    category: t.category ?? 'store',
    total,
    walletChange,
    payments,
    ...(relatedAppId !== undefined && { relatedAppId }),
  };
}

// ============================================================
// 愿望单转换
// ============================================================

export function convertLibraryWishlist(w: LegacyLibraryWishlist): UnifiedWishlist | null {
  const appId = w.appId ?? w.appid;
  if (!appId) return null;

  return {
    appId,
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

export function convertLibraryLicense(l: LegacyLibraryLicense): UnifiedLicense | null {
  const date = l.date;
  if (!date) return null;

  return {
    date,
    name: l.item ?? l.itemName ?? '',
    category: l.category ?? 'store',
    categoryLabel: l.category ?? '',
    details: l.details ?? '',
    ...(l.related_appid !== undefined && { relatedAppId: l.related_appid }),
    ...(l.relatedAppId !== undefined && { relatedAppId: l.relatedAppId }),
  };
}

// ============================================================
// 批量转换入口
// ============================================================

export interface LibraryConvertResult {
  games: UnifiedGame[];
  transactions: UnifiedTransaction[];
  playtime: UnifiedPlaytime[];
  wishlist: UnifiedWishlist[];
  licenses: UnifiedLicense[];
  settings?: unknown;
}

/**
 * 从 library payload 提取并转换所有数据。
 *
 * 注意：steam-game-library 的游戏记录内嵌了 playtime 数据，
 * 需要拆分出来作为独立的 UnifiedPlaytime 记录。
 */
export function convertAllLibraryData(payload: {
  games?: LegacyLibraryGame[];
  transactions?: LegacyLibraryTransaction[];
  wishlist?: LegacyLibraryWishlist[];
  licenses?: LegacyLibraryLicense[];
  settings?: unknown;
}): LibraryConvertResult {
  const games: UnifiedGame[] = [];
  const playtime: UnifiedPlaytime[] = [];

  // 转换游戏，同时提取内嵌的 playtime
  for (const raw of payload.games ?? []) {
    const game = convertLibraryGame(raw);
    if (game) {
      games.push(game);

      // 提取内嵌 playtime 到独立记录
      const ptRaw = (raw as LegacyLibraryGame).playtime_forever_minutes;
      if (ptRaw != null && game.appId) {
        const foreverMinutes = safeNumber(ptRaw);
        const twoWeeksMinutes = safeNumber((raw as LegacyLibraryGame).playtime_2weeks_minutes);
        playtime.push({
          appId: game.appId,
          name: game.name.cn ?? game.name.en ?? '',
          foreverMinutes,
          foreverHours: Math.round((foreverMinutes / 60) * 100) / 100,
          twoWeeksMinutes,
          twoWeeksHours: Math.round((twoWeeksMinutes / 60) * 100) / 100,
          lastPlayedTimestamp: raw.last_played_timestamp ?? null,
          lastPlayedDate: null,
          recordDate: new Date().toISOString(),
        });
      }
    }
  }

  return {
    games,
    transactions: (payload.transactions ?? []).map(convertLibraryTransaction).filter(Boolean) as UnifiedTransaction[],
    playtime,
    wishlist: (payload.wishlist ?? []).map(convertLibraryWishlist).filter(Boolean) as UnifiedWishlist[],
    licenses: (payload.licenses ?? []).map(convertLibraryLicense).filter(Boolean) as UnifiedLicense[],
    settings: payload.settings,
  };
}
