/**
 * 绝版游戏数据同步服务
 *
 * 职责：
 * 1. 从 steam-tracker.com 异步抓取绝版游戏数据（后台同步）
 * 2. 将数据持久化到 Dexie (IndexedDB) delisted_games 表
 * 3. 提供 Dexie 读取接口，前端不再每次从网络获取
 * 4. 管理 TTL 过期策略（24 小时自动后台刷新）
 *
 * 数据流：
 *   网络抓取 → Dexie 持久化 → Store 从 Dexie 加载 → UI 渲染
 *
 * 取代旧的 localStorage 缓存方案（steam-kit/delisted-tracker.ts），
 * 避免大体积 JSON 占用 localStorage 配额（~10K 条记录）。
 */

import type { DelistedGameData, DelistType } from '@steam/data-core';
import {
  fetchDelistedGames,
  loadDefaultDelistedData,
} from '@steam/steamkit';
import { getDB } from '../db/database';
import type { DelistedGameRecord } from '../db/types';
import { loadSetting, saveSetting } from '../store/persist';

// ═══════════════════════════════════════════════════════
// 常量配置
// ═══════════════════════════════════════════════════════

/** 默认绝版游戏数据 JSON 文件路径（bundled fallback） */
const DEFAULT_DELISTED_DATA_URL = '/data/delisted-default.json';

/** 缓存 TTL: 24 小时（ms） */
const DELISTED_TTL_MS = 24 * 60 * 60 * 1000;

/** settings 表中存储同步元数据的 key */
const DELISTED_META_KEY = 'delisted-sync-meta';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** 绝版游戏同步元数据（存储在 settings 表） */
export interface DelistedSyncMeta {
  /** 上次成功同步时间戳（ms） */
  lastSyncedAt: number;
  /** 数据条数 */
  count: number;
  /** 数据来源 */
  source: 'steam-tracker' | 'default-bundle' | 'none';
}

// ═══════════════════════════════════════════════════════
// 数据转换
// ═══════════════════════════════════════════════════════

/**
 * 将 DelistedGameData（来自 steam-kit）转换为 DelistedGameRecord（Dexie 持久化格式）
 */
function toRecord(game: DelistedGameData, source: DelistedGameRecord['source']): DelistedGameRecord {
  return {
    appId: game.appId,
    name: game.name,
    delistType: game.delistType,
    delistedAt: game.delistedAt,
    ownerPercentage: game.ownerPercentage,
    achievementCount: game.achievementCount ?? -1,
    keyshopPrice: game.keyshopPrice ?? null,
    source,
    fetchedAt: new Date().toISOString(),
    updatedAt: Date.now(),
  };
}

/**
 * 将 DelistedGameRecord 转换回 DelistedGameData（供 UI / data-core 匹配引擎使用）
 */
export function toGameData(record: DelistedGameRecord): DelistedGameData {
  return {
    appId: record.appId,
    name: record.name,
    delistType: record.delistType,
    delistedAt: record.delistedAt,
    ownerPercentage: record.ownerPercentage,
    achievementCount: record.achievementCount >= 0 ? record.achievementCount : undefined,
    keyshopPrice: record.keyshopPrice ?? undefined,
  };
}

// ═══════════════════════════════════════════════════════
// Dexie 读写
// ═══════════════════════════════════════════════════════

/**
 * 从 Dexie 加载全部绝版游戏数据
 *
 * 前端读取的唯一入口：直接从 IndexedDB 读取，无网络请求，毫秒级响应。
 *
 * @returns DelistedGameData[]（已转换为 data-core 格式）
 */
export async function loadDelistedFromDexie(): Promise<DelistedGameData[]> {
  const db = getDB();
  const records = await db.delisted_games.toArray();
  return records.map(toGameData);
}

/**
 * 从 Dexie 按 appId 批量查询绝版状态（用于游戏库标记）
 */
export async function loadDelistedByAppIds(appIds: number[]): Promise<Map<number, DelistedGameData>> {
  if (appIds.length === 0) return new Map();
  const db = getDB();
  const records = await db.delisted_games.bulkGet(appIds);
  const result = new Map<number, DelistedGameData>();
  for (const record of records) {
    if (record) {
      result.set(record.appId, toGameData(record));
    }
  }
  return result;
}

/**
 * 获取同步元数据
 */
export async function getDelistedMeta(): Promise<DelistedSyncMeta | null> {
  return loadSetting<DelistedSyncMeta>(DELISTED_META_KEY);
}

/**
 * 检查数据是否过期（需要后台同步）
 */
export async function isDelistedStale(): Promise<boolean> {
  const meta = await getDelistedMeta();
  if (!meta || meta.source === 'none') return true;
  return Date.now() - meta.lastSyncedAt >= DELISTED_TTL_MS;
}

/**
 * 清除 Dexie 中的绝版游戏数据
 */
export async function clearDelistedDexie(): Promise<void> {
  const db = getDB();
  await db.delisted_games.clear();
  await saveSetting(DELISTED_META_KEY, {
    lastSyncedAt: 0,
    count: 0,
    source: 'none',
  } satisfies DelistedSyncMeta);
}

// ═══════════════════════════════════════════════════════
// 网络同步（后台异步）
// ═══════════════════════════════════════════════════════

/**
 * 后台同步：从网络抓取最新绝版游戏数据并持久化到 Dexie
 *
 * 同步策略（与 steam-kit fetchDelistedGames 一致）：
 * 1. 从 steam-tracker.com 抓取 HTML 并解析
 * 2. 网络失败时加载 bundled default JSON
 * 3. 成功后批量写入 Dexie，更新元数据
 *
 * 此函数应在后台调用（不阻塞 UI），仅在手动刷新或 TTL 过期时触发。
 *
 * @returns 同步结果
 */
export async function syncDelistedFromNetwork(): Promise<{
  success: boolean;
  count: number;
  source: DelistedSyncMeta['source'];
  error?: string;
}> {
  try {
    const result = await fetchDelistedGames({
      forceRefresh: true,
      defaultDataUrl: DEFAULT_DELISTED_DATA_URL,
    });

    const source: DelistedGameRecord['source'] = result.fromCache ? 'default-bundle' : 'steam-tracker';
    await persistDelistedToDexie(result.data, source);

    return {
      success: true,
      count: result.data.length,
      source: result.fromCache ? 'default-bundle' : 'steam-tracker',
    };
  } catch (error) {
    return {
      success: false,
      count: 0,
      source: 'none',
      error: error instanceof Error ? error.message : '同步失败',
    };
  }
}

/**
 * 加载 bundled default 数据到 Dexie（首次使用初始化）
 *
 * 当 Dexie 为空且网络不可用时，加载内置的默认数据作为兜底。
 */
export async function loadDefaultToDexie(): Promise<{
  success: boolean;
  count: number;
  error?: string;
}> {
  try {
    const defaultData = await loadDefaultDelistedData(DEFAULT_DELISTED_DATA_URL);
    if (defaultData.length === 0) {
      return { success: false, count: 0, error: '默认数据为空' };
    }
    await persistDelistedToDexie(defaultData, 'default-bundle');
    return { success: true, count: defaultData.length };
  } catch (error) {
    return {
      success: false,
      count: 0,
      error: error instanceof Error ? error.message : '加载默认数据失败',
    };
  }
}

/**
 * 批量持久化绝版游戏数据到 Dexie
 *
 * 使用 bulkPut 实现增量更新（相同 appId 覆盖）。
 */
async function persistDelistedToDexie(
  data: DelistedGameData[],
  source: DelistedGameRecord['source'],
): Promise<void> {
  const db = getDB();
  const records: DelistedGameRecord[] = data.map((g) => toRecord(g, source));

  // 批量写入（bulkPut 支持覆盖同主键记录）
  await db.delisted_games.bulkPut(records);

  // 更新元数据
  await saveSetting(DELISTED_META_KEY, {
    lastSyncedAt: Date.now(),
    count: records.length,
    source,
  } satisfies DelistedSyncMeta);
}

// ═══════════════════════════════════════════════════════
// 统计计算（从 Dexie 读取，避免在 Store 中持有大数组）
// ═══════════════════════════════════════════════════════

/** 绝版游戏统计结果 */
export interface DelistedStats {
  totalCount: number;
  byType: Record<DelistType, number>;
  byYear: Record<string, number>;
  ownerPercentageDistribution: {
    high: number;
    medium: number;
    low: number;
  };
}

/**
 * 从 Dexie 直接计算统计数据（不加载全部数据到内存）
 *
 * 利用 Dexie 的索引查询能力，按 delistType 索引分组统计。
 */
export async function calculateDelistedStatsFromDexie(): Promise<DelistedStats> {
  const db = getDB();
  const totalCount = await db.delisted_games.count();

  const byType: Record<DelistType, number> = {
    delisted: 0,
    purchase_disabled: 0,
    retail_only: 0,
    f2p_unavailable: 0,
    test_app: 0,
  };

  const byYear: Record<string, number> = {};
  let high = 0;
  let medium = 0;
  let low = 0;

  // 使用 each 遍历，避免一次性 toArray 大数组
  await db.delisted_games.each((record) => {
    byType[record.delistType] = (byType[record.delistType] || 0) + 1;

    const year = record.delistedAt.split('-')[0];
    if (year) byYear[year] = (byYear[year] || 0) + 1;

    if (record.ownerPercentage > 30) high++;
    else if (record.ownerPercentage > 10) medium++;
    else low++;
  });

  return {
    totalCount,
    byType,
    byYear,
    ownerPercentageDistribution: { high, medium, low },
  };
}
