/**
 * AugmentedSteam 商店页面聚合数据模块
 *
 * 调用 `GET app/{appid}/v2` 获取丰富的游戏元数据：
 * - HLTB (HowLongToBeat) 游玩时长
 * - Metacritic / OpenCritic 评测分数
 * - WSGF 宽屏兼容性评级
 * - 在线玩家数据
 * - 家庭共享状态
 *
 * @module lowprice/store-page-data
 */

import { AUGMENTED_STEAM_BASE, REQUEST_DELAY_MS } from './augmented-steam-client.js';

// ── 类型定义 ──

/** HLTB (HowLongToBeat) 游玩时长数据（小时） */
export interface HLTBData {
  story: number;       // 主线时长
  extras: number;      // 主线+支线时长
  complete: number;    // 完美通关时长
  url: string;         // HLTB 页面链接
}

/** 评测分数数据 */
export interface ReviewScore {
  score: number;       // 评分 (0-100)
  verdict: string;     // 评语摘要
  url: string;         // 评测页面链接
}

/** 评测聚合数据 */
export interface ReviewsData {
  metacritic: ReviewScore | null;
  opencritic: ReviewScore | null;
}

/** WSGF 宽屏兼容性评级 */
export interface WSGFData {
  url: string;                // WSGF 页面链接
  wide: string;               // 宽屏评级
  ultrawide: string;          // 超宽屏评级
  multi_monitor: string;      // 多显示器评级
  '4k': string;               // 4K 评级
}

/** 在线玩家数据 */
export interface PlayersData {
  recent: number;       // 近期在线人数
  peak_today: number;   // 今日峰值
  peak_all: number;     // 历史峰值
}

/** 商店页面聚合数据（标准化） */
export interface StorePageData {
  appId: number;
  familySharing: boolean;           // 是否支持家庭共享
  players: PlayersData | null;      // 在线玩家数据
  hltb: HLTBData | null;           // HLTB 游玩时长
  reviews: ReviewsData;             // 评测聚合数据
  wsgf: WSGFData | null;           // 宽屏兼容性
  fetchedAt: number;                // 获取时间戳
}

// ── API 响应原始类型 ──

interface RawHLTB {
  story: number;
  extras: number;
  complete: number;
  url: string;
}

interface RawReviewScore {
  score: number;
  verdict: string;
  url: string;
}

interface RawStorePageData {
  family_sharing?: boolean;
  players?: {
    recent?: number;
    peak_today?: number;
    peak_all?: number;
  };
  hltb?: RawHLTB | null;
  reviews?: {
    metacritic?: RawReviewScore | null;
    opencritic?: RawReviewScore | null;
  };
  wsgf?: {
    url?: string;
    wide?: string;
    ultrawide?: string;
    multi_monitor?: string;
    '4k'?: string;
  } | null;
}

// ── 缓存 ──

const storePageCache = new Map<number, { data: StorePageData; timestamp: number }>();
const STORE_PAGE_TTL = 3600_000; // 1 小时

// ── 核心函数 ──

/**
 * 获取单个游戏的商店页面聚合数据
 *
 * @param appId Steam 应用 ID
 * @param options 可选配置
 * @returns 商店页面数据，失败返回 null
 */
export async function fetchStorePageData(
  appId: number,
  options?: {
    /** 跳过缓存，强制刷新 */
    forceRefresh?: boolean;
    /** 请求超时 (ms) */
    timeoutMs?: number;
  },
): Promise<StorePageData | null> {
  const { forceRefresh = false, timeoutMs = 10_000 } = options ?? {};

  // 检查缓存
  if (!forceRefresh) {
    const cached = storePageCache.get(appId);
    if (cached && Date.now() - cached.timestamp < STORE_PAGE_TTL) {
      return cached.data;
    }
  }

  const url = `${AUGMENTED_STEAM_BASE}/app/${appId}/v2`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      console.warn(`[AugSteam] store-page-data HTTP ${response.status} for app ${appId}`);
      return null;
    }

    const raw: RawStorePageData = await response.json();
    const data = normalizeStorePageData(appId, raw);

    // 写入缓存
    storePageCache.set(appId, { data, timestamp: Date.now() });

    return data;
  } catch (err) {
    console.warn(`[AugSteam] store-page-data 请求失败 (app=${appId}):`, err);
    return null;
  }
}

/**
 * 批量获取多个游戏的商店页面数据
 *
 * @param appIds Steam 应用 ID 列表
 * @param options 可选配置
 * @returns appId → StorePageData 映射
 */
export async function fetchBatchStorePageData(
  appIds: number[],
  options?: {
    forceRefresh?: boolean;
    timeoutMs?: number;
    /** 请求间隔 (ms)，默认使用全局 REQUEST_DELAY_MS */
    delayMs?: number;
    /** 进度回调 */
    onProgress?: (current: number, total: number) => void;
  },
): Promise<Map<number, StorePageData>> {
  const result = new Map<number, StorePageData>();
  const delay = options?.delayMs ?? REQUEST_DELAY_MS;
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    const data = await fetchStorePageData(appIds[i], options);
    if (data) {
      result.set(appIds[i], data);
    }

    options?.onProgress?.(i + 1, total);

    // 限流：批次间延迟
    if (i < appIds.length - 1 && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return result;
}

// ── 辅助函数 ──

/**
 * 判断游戏是否支持家庭共享
 */
export function supportsFamilySharing(data: StorePageData): boolean {
  return data.familySharing;
}

/**
 * 获取 HLTB 主线时长（小时）
 */
export function getMainStoryHours(data: StorePageData): number | null {
  return data.hltb?.story ?? null;
}

/**
 * 获取 HLTB 完美通关时长（小时）
 */
export function getCompletionistHours(data: StorePageData): number | null {
  return data.hltb?.complete ?? null;
}

/**
 * 获取 Metacritic 分数
 */
export function getMetacriticScore(data: StorePageData): number | null {
  return data.reviews?.metacritic?.score ?? null;
}

/**
 * 获取 OpenCritic 分数
 */
export function getOpenCriticScore(data: StorePageData): number | null {
  return data.reviews?.opencritic?.score ?? null;
}

/**
 * 获取最佳可用评测分数（优先 Metacritic，其次 OpenCritic）
 */
export function getBestReviewScore(data: StorePageData): { score: number; source: string; url: string } | null {
  if (data.reviews?.metacritic?.score) {
    return {
      score: data.reviews.metacritic.score,
      source: 'Metacritic',
      url: data.reviews.metacritic.url,
    };
  }
  if (data.reviews?.opencritic?.score) {
    return {
      score: data.reviews.opencritic.score,
      source: 'OpenCritic',
      url: data.reviews.opencritic.url,
    };
  }
  return null;
}

/**
 * 获取当前在线玩家数
 */
export function getCurrentPlayers(data: StorePageData): number | null {
  return data.players?.recent ?? null;
}

/**
 * 清除缓存
 */
export function clearStorePageCache(): void {
  storePageCache.clear();
}

// ── 内部函数 ──

function normalizeStorePageData(appId: number, raw: RawStorePageData): StorePageData {
  return {
    appId,
    familySharing: raw.family_sharing ?? false,
    players: raw.players
      ? {
          recent: raw.players.recent ?? 0,
          peak_today: raw.players.peak_today ?? 0,
          peak_all: raw.players.peak_all ?? 0,
        }
      : null,
    hltb: raw.hltb
      ? {
          story: raw.hltb.story ?? 0,
          extras: raw.hltb.extras ?? 0,
          complete: raw.hltb.complete ?? 0,
          url: raw.hltb.url ?? '',
        }
      : null,
    reviews: {
      metacritic: raw.reviews?.metacritic
        ? {
            score: raw.reviews.metacritic.score ?? 0,
            verdict: raw.reviews.metacritic.verdict ?? '',
            url: raw.reviews.metacritic.url ?? '',
          }
        : null,
      opencritic: raw.reviews?.opencritic
        ? {
            score: raw.reviews.opencritic.score ?? 0,
            verdict: raw.reviews.opencritic.verdict ?? '',
            url: raw.reviews.opencritic.url ?? '',
          }
        : null,
    },
    wsgf: raw.wsgf
      ? {
          url: raw.wsgf.url ?? '',
          wide: raw.wsgf.wide ?? '',
          ultrawide: raw.wsgf.ultrawide ?? '',
          multi_monitor: raw.wsgf.multi_monitor ?? '',
          '4k': raw.wsgf['4k'] ?? '',
        }
      : null,
    fetchedAt: Date.now(),
  };
}
