/**
 * Zustand <-> Dexie 持久化工具
 *
 * 策略：
 * - Zustand store 内存状态为权威源（UI 读写直接走内存，零延迟）
 * - debounce 异步写入 Dexie（避免高频 IO）
 * - 启动时从 Dexie 批量加载到内存
 * - 每个 store 显式调用 persist/hydrate 方法
 */

import { getDB } from '../db/database';
import { debounce } from '@steam/shared';
import type { PlatformType } from '../db/types';

const PERSIST_DEBOUNCE_MS = 300;

export function createPersistWriter<T>(
  tableName: string,
  extract: (state: T) => unknown[],
): (state: T) => void {
  const doWrite = async (data: unknown[]) => {
    const db = getDB();
    const table = db.table(tableName);
    await table.bulkPut(data);
  };

  return debounce((state: T) => {
    const data = extract(state);
    void doWrite(data);
  }, PERSIST_DEBOUNCE_MS);
}

export async function loadFromDexie<T>(tableName: string): Promise<T[]> {
  const db = getDB();
  const table = db.table(tableName);
  return (await table.toArray()) as T[];
}

/**
 * 按平台+用户复合索引加载数据
 * 仅返回指定平台指定用户的数据，实现多用户数据隔离
 */
export async function loadFromDexieByPlatform<T>(
  tableName: string,
  platform: PlatformType,
  userId: string,
): Promise<T[]> {
  const db = getDB();
  const table = db.table(tableName);
  // 使用 v10 新增的 [platform+userId] 复合索引
  return (await table.where('[platform+userId]').equals([platform, userId]).toArray()) as T[];
}

/**
 * 按平台+用户条件批量写入，自动附加 platform/userId 标签
 */
export async function bulkPutWithPlatform<T extends object>(
  tableName: string,
  items: T[],
  platform: PlatformType,
  userId: string,
): Promise<void> {
  const tagged = items.map((item) => ({ ...item, platform, userId }) as Record<string, unknown>);
  const db = getDB();
  const table = db.table(tableName);
  await table.bulkPut(tagged);
}

export async function loadSetting<T = unknown>(key: string): Promise<T | null> {
  const db = getDB();
  const table = db.table('settings');
  const record = await table.get(key);
  const value = (record as { value?: unknown } | undefined)?.value;
  return value === undefined ? null : (value as T);
}

export async function saveSetting<T = unknown>(key: string, value: T): Promise<void> {
  const db = getDB();
  const table = db.table('settings');
  await table.put({ key, value, updatedAt: Date.now() });
}

export async function bulkPutToDexie<T>(tableName: string, items: T[]): Promise<void> {
  const db = getDB();
  const table = db.table(tableName);
  await table.bulkPut(items);
}

export async function clearDexieTable(tableName: string): Promise<void> {
  const db = getDB();
  const table = db.table(tableName);
  await table.clear();
}

export async function deleteFromDexie(tableName: string, key: string | number): Promise<void> {
  const db = getDB();
  const table = db.table(tableName);
  await table.delete(key);
}

// ─── 多租户辅助函数 ───

/**
 * 同步获取当前活跃平台上下文
 * 供 Store 内部使用（非 React 组件），避免循环依赖
 *
 * 实现：使用延迟单例引用 + 同步 getter，规避 ESM 环境无 `require` 的限制
 */
let _platformStoreRef: {
  usePlatformStore: { getState: () => { activeContext: { platform: PlatformType; userId: string } | null } };
} | null = null;

/**
 * 注入 platformStore 引用（在 platformStore 模块加载时调用一次）
 */
export function setPlatformStoreRef(ref: typeof _platformStoreRef): void {
  _platformStoreRef = ref;
}

/**
 * 同步获取当前活跃平台上下文
 */
export function getActivePlatformContext(): { platform: PlatformType; userId: string } | null {
  if (!_platformStoreRef) {
    return null;
  }
  try {
    const ctx = _platformStoreRef.usePlatformStore.getState().activeContext;
    if (ctx?.platform && ctx?.userId) {
      return { platform: ctx.platform, userId: ctx.userId };
    }
  } catch {
    // 静默降级
  }
  return null;
}

/**
 * 获取当前平台上下文，无上下文时抛出错误
 */
export function requirePlatformContext(): { platform: PlatformType; userId: string } {
  const ctx = getActivePlatformContext();
  if (!ctx) {
    throw new Error('[persist] 无活跃平台上下文，请先登录');
  }
  return ctx;
}

/**
 * 按平台+用户条件清除数据（仅清除当前用户的数据，不影响其他用户）
 */
export async function clearDexieByPlatform(
  tableName: string,
  platform: PlatformType,
  userId: string,
): Promise<void> {
  const db = getDB();
  const table = db.table(tableName);
  const keys = await table.where('[platform+userId]').equals([platform, userId]).primaryKeys();
  if (keys.length > 0) {
    await table.bulkDelete(keys);
  }
}

/**
 * 按主键删除指定用户的单条记录
 */
export async function deleteFromDexieByPlatform(
  tableName: string,
  key: string | number,
  platform: PlatformType,
  userId: string,
): Promise<void> {
  const db = getDB();
  const table = db.table(tableName);
  // 先验证记录属于当前用户
  const record = await table.get(key);
  if (record && (record as Record<string, unknown>).platform === platform && (record as Record<string, unknown>).userId === userId) {
    await table.delete(key);
  }
}

/**
 * 平台感知的 setting key 辅助
 * 将 key 带上平台+用户前缀，实现设置隔离
 */
export function platformSettingKey(baseKey: string, platform: PlatformType, userId: string): string {
  return `${baseKey}:${platform}:${userId}`;
}
