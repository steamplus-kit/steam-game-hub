/**
 * AugmentedSteam 游戏元数据服务
 *
 * 集成 AugmentedSteam 的多个数据端点，为 steam-game-hub 提供：
 * - 商店页面聚合数据 (HLTB / Metacritic / OpenCritic / 在线玩家 / 家庭共享)
 * - 相似游戏推荐 (SteamPeek)
 * - DLC 信息
 * - 卡牌市场价格
 *
 * 所有请求均带静默降级，失败返回空/null，不会中断主流程。
 *
 * @module services/augmented-steam-metadata
 */

const AUG_API_BASE = 'https://api.augmentedsteam.com';

// ── 内存缓存 ──

const metadataCache = new Map<string, { data: unknown; timestamp: number }>();

function getCached<T>(key: string, ttlMs: number): T | null {
  const entry = metadataCache.get(key);
  if (entry && Date.now() - entry.timestamp < ttlMs) {
    return entry.data as T;
  }
  return null;
}

function setCache(key: string, data: unknown): void {
  metadataCache.set(key, { data, timestamp: Date.now() });
}

// ── 类型定义 ──

/** HLTB 游玩时长 */
export interface HLTBInfo {
  story: number;
  extras: number;
  complete: number;
  url: string;
}

/** 评测分数 */
export interface ReviewInfo {
  score: number;
  verdict: string;
  url: string;
}

/** 商店页面聚合数据 */
export interface StorePageMetadata {
  appId: number;
  familySharing: boolean;
  players: { recent: number; peakToday: number; peakAll: number } | null;
  hltb: HLTBInfo | null;
  metacritic: ReviewInfo | null;
  opencritic: ReviewInfo | null;
  wsgf: { url: string; wide: string; ultrawide: string; multiMonitor: string; '4k': string } | null;
}

/** 相似游戏 */
export interface SimilarGame {
  title: string;
  appId: number;
  spRating: number;
  score: number;
}

/** DLC 信息 */
export interface DlcItem {
  appId: number;
  name: string;
  description: string;
  icon: string;
}

/** 卡牌价格 */
export interface CardPriceInfo {
  cardName: string;
  averagePrice: number;
  currency: string;
}

// ── API 调用 ──

/**
 * 获取商店页面聚合数据
 */
export async function fetchStoreMetadata(appId: number): Promise<StorePageMetadata | null> {
  const cacheKey = `store:${appId}`;
  const cached = getCached<StorePageMetadata>(cacheKey, 3600_000);
  if (cached) return cached;

  try {
    const response = await fetch(`${AUG_API_BASE}/app/${appId}/v2`);
    if (!response.ok) return null;

    const raw = await response.json() as Record<string, unknown>;
    const data: StorePageMetadata = {
      appId,
      familySharing: (raw.family_sharing as boolean) ?? false,
      players: raw.players
        ? {
            recent: (raw.players as Record<string, number>).recent ?? 0,
            peakToday: (raw.players as Record<string, number>).peak_today ?? 0,
            peakAll: (raw.players as Record<string, number>).peak_all ?? 0,
          }
        : null,
      hltb: raw.hltb
        ? {
            story: (raw.hltb as Record<string, number>).story ?? 0,
            extras: (raw.hltb as Record<string, number>).extras ?? 0,
            complete: (raw.hltb as Record<string, number>).complete ?? 0,
            url: (raw.hltb as Record<string, string>).url ?? '',
          }
        : null,
      metacritic: (raw.reviews as Record<string, unknown>)?.metacritic
        ? {
            score: ((raw.reviews as Record<string, Record<string, number>>).metacritic).score ?? 0,
            verdict: ((raw.reviews as Record<string, Record<string, string>>).metacritic).verdict ?? '',
            url: ((raw.reviews as Record<string, Record<string, string>>).metacritic).url ?? '',
          }
        : null,
      opencritic: (raw.reviews as Record<string, unknown>)?.opencritic
        ? {
            score: ((raw.reviews as Record<string, Record<string, number>>).opencritic).score ?? 0,
            verdict: ((raw.reviews as Record<string, Record<string, string>>).opencritic).verdict ?? '',
            url: ((raw.reviews as Record<string, Record<string, string>>).opencritic).url ?? '',
          }
        : null,
      wsgf: raw.wsgf
        ? {
            url: (raw.wsgf as Record<string, string>).url ?? '',
            wide: (raw.wsgf as Record<string, string>).wide ?? '',
            ultrawide: (raw.wsgf as Record<string, string>).ultrawide ?? '',
            multiMonitor: (raw.wsgf as Record<string, string>).multi_monitor ?? '',
            '4k': (raw.wsgf as Record<string, string>)['4k'] ?? '',
          }
        : null,
    };

    setCache(cacheKey, data);
    return data;
  } catch (err) {
    console.warn(`[AugSteam] fetchStoreMetadata 失败 (app=${appId}):`, err);
    return null;
  }
}

/**
 * 获取相似游戏推荐
 */
export async function fetchSimilarGames(appId: number, count: number = 10): Promise<SimilarGame[]> {
  const cacheKey = `similar:${appId}:${count}`;
  const cached = getCached<SimilarGame[]>(cacheKey, 24 * 3600_000);
  if (cached) return cached;

  try {
    const response = await fetch(`${AUG_API_BASE}/similar/${appId}/v2?count=${count}`);
    if (!response.ok) return [];

    const raw = await response.json() as Array<Record<string, unknown>>;
    const games: SimilarGame[] = (raw ?? []).map((item) => ({
      title: (item.title as string) ?? 'Unknown',
      appId: (item.appid as number) ?? 0,
      spRating: (item.sprating as number) ?? 0,
      score: (item.score as number) ?? 0,
    }));

    setCache(cacheKey, games);
    return games;
  } catch (err) {
    console.warn(`[AugSteam] fetchSimilarGames 失败 (app=${appId}):`, err);
    return [];
  }
}

/**
 * 获取 DLC 信息
 */
export async function fetchDlcInfo(appId: number): Promise<DlcItem[]> {
  const cacheKey = `dlc:${appId}`;
  const cached = getCached<DlcItem[]>(cacheKey, 6 * 3600_000);
  if (cached) return cached;

  try {
    const response = await fetch(`${AUG_API_BASE}/dlc/${appId}/v2`);
    if (!response.ok) return [];

    const raw = await response.json() as Array<Record<string, unknown>>;
    const dlcs: DlcItem[] = (raw ?? []).map((item) => ({
      appId: (item.id as number) ?? 0,
      name: (item.name as string) ?? 'Unknown DLC',
      description: (item.description as string) ?? '',
      icon: (item.icon as string) ?? '',
    }));

    setCache(cacheKey, dlcs);
    return dlcs;
  } catch (err) {
    console.warn(`[AugSteam] fetchDlcInfo 失败 (app=${appId}):`, err);
    return [];
  }
}

/**
 * 获取卡牌市场价格
 */
export async function fetchCardPrices(
  appId: number,
  currency: string = 'CNY',
): Promise<CardPriceInfo[]> {
  const cacheKey = `cards:${appId}:${currency}`;
  const cached = getCached<CardPriceInfo[]>(cacheKey, 6 * 3600_000);
  if (cached) return cached;

  try {
    const response = await fetch(
      `${AUG_API_BASE}/market/cards/average-prices/v2?currency=${currency}&appids=${appId}`,
    );
    if (!response.ok) return [];

    const raw = await response.json() as Record<string, Array<Record<string, unknown>>>;
    const cards: CardPriceInfo[] = (raw[String(appId)] ?? []).map((item) => ({
      cardName: (item.name as string) ?? 'Unknown Card',
      averagePrice: (item.average_price as number) ?? 0,
      currency,
    }));

    setCache(cacheKey, cards);
    return cards;
  } catch (err) {
    console.warn(`[AugSteam] fetchCardPrices 失败 (app=${appId}):`, err);
    return [];
  }
}

/**
 * 计算挂卡收益
 */
export function calculateCardProfit(
  cards: CardPriceInfo[],
  totalDrops: number,
  gamePriceCNY: number,
): { totalCardValue: number; netProfit: number; profitRate: number; isProfitable: boolean } {
  const avgPrice = cards.length > 0
    ? cards.reduce((sum, c) => sum + c.averagePrice, 0) / cards.length
    : 0;
  const totalCardValue = avgPrice * totalDrops;
  const netProfit = totalCardValue - gamePriceCNY;
  const profitRate = gamePriceCNY > 0 ? (netProfit / gamePriceCNY) * 100 : 0;

  return {
    totalCardValue: Math.round(totalCardValue * 100) / 100,
    netProfit: Math.round(netProfit * 100) / 100,
    profitRate: Math.round(profitRate * 100) / 100,
    isProfitable: netProfit > 0,
  };
}

/**
 * 获取最佳评测分数
 */
export function getBestReview(metadata: StorePageMetadata): { score: number; source: string; url: string } | null {
  if (metadata.metacritic?.score) {
    return { score: metadata.metacritic.score, source: 'Metacritic', url: metadata.metacritic.url };
  }
  if (metadata.opencritic?.score) {
    return { score: metadata.opencritic.score, source: 'OpenCritic', url: metadata.opencritic.url };
  }
  return null;
}

/**
 * 清除所有缓存
 */
export function clearMetadataCache(): void {
  metadataCache.clear();
}
