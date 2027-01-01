/**
 * AugmentedSteam DLC 信息模块
 *
 * 调用 `GET dlc/{appid}/v2` 获取游戏的 DLC 列表信息。
 *
 * @module lowprice/dlc-info
 */

import { AUGMENTED_STEAM_BASE, REQUEST_DELAY_MS } from './augmented-steam-client.js';

// ── 类型定义 ──

/** 单个 DLC 信息 */
export interface DlcItem {
  appId: number;        // DLC 的 App ID
  name: string;         // DLC 名称
  description: string;  // DLC 描述
  icon: string;         // 图标 URL
}

/** DLC 信息聚合 */
export interface DlcInfo {
  parentAppId: number;  // 父游戏 App ID
  dlcs: DlcItem[];      // DLC 列表
  fetchedAt: number;    // 获取时间戳
}

// ── 缓存 ──

const dlcCache = new Map<number, { data: DlcInfo; timestamp: number }>();
const DLC_TTL = 6 * 3600_000; // 6 小时

// ── 核心函数 ──

/**
 * 获取游戏的 DLC 列表
 *
 * @param appId 父游戏的 Steam App ID
 * @param options 可选配置
 * @returns DLC 信息，失败返回 null
 */
export async function fetchDlcInfo(
  appId: number,
  options?: {
    forceRefresh?: boolean;
    timeoutMs?: number;
  },
): Promise<DlcInfo | null> {
  const { forceRefresh = false, timeoutMs = 10_000 } = options ?? {};

  // 检查缓存
  if (!forceRefresh) {
    const cached = dlcCache.get(appId);
    if (cached && Date.now() - cached.timestamp < DLC_TTL) {
      return cached.data;
    }
  }

  const url = `${AUGMENTED_STEAM_BASE}/dlc/${appId}/v2`;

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
      if (response.status !== 404) {
        console.warn(`[AugSteam] dlc-info HTTP ${response.status} for app ${appId}`);
      }
      return null;
    }

    const raw = await response.json() as Array<{
      id?: number;
      name?: string;
      description?: string;
      icon?: string;
    }>;

    const info: DlcInfo = {
      parentAppId: appId,
      dlcs: (raw ?? []).map((item) => ({
        appId: item.id ?? 0,
        name: item.name ?? 'Unknown DLC',
        description: item.description ?? '',
        icon: item.icon ?? '',
      })),
      fetchedAt: Date.now(),
    };

    // 写入缓存
    dlcCache.set(appId, { data: info, timestamp: Date.now() });

    return info;
  } catch (err) {
    console.warn(`[AugSteam] dlc-info 请求失败 (app=${appId}):`, err);
    return null;
  }
}

/**
 * 批量获取多个游戏的 DLC 信息
 *
 * @param appIds 父游戏 App ID 列表
 * @param options 可选配置
 * @returns appId → DlcInfo 映射
 */
export async function fetchBatchDlcInfo(
  appIds: number[],
  options?: {
    forceRefresh?: boolean;
    timeoutMs?: number;
    delayMs?: number;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<Map<number, DlcInfo>> {
  const result = new Map<number, DlcInfo>();
  const delay = options?.delayMs ?? REQUEST_DELAY_MS;
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    const info = await fetchDlcInfo(appIds[i], options);
    if (info) {
      result.set(appIds[i], info);
    }

    options?.onProgress?.(i + 1, total);

    if (i < appIds.length - 1 && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return result;
}

/**
 * 清除缓存
 */
export function clearDlcInfoCache(): void {
  dlcCache.clear();
}
