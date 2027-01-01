/**
 * 持久化计算缓存 (Persistent Compute Cache)
 *
 * IDB + 内存双层缓存，支持输入签名 + schema 版本号自动失效。
 * 启动时 hydrate 从 IDB 加载到内存，后续 0ms 同步命中。
 *
 * 基于 IndexedDB (Dexie) 实现。
 */

import { getDB } from '../db/database.js';

// ═══ 类型定义 ═══

interface PCCEntry<V> {
  key: string;
  value: V;
  inputSig: string;
  schemaVer: number;
  updatedAt: number;
}

export interface PCCOptions {
  /** 默认 TTL 毫秒 (0 = 永不过期, 默认 0) */
  defaultTtlMs?: number;
}

// ═══ 全局内存缓存 ═══

const _memCache = new Map<string, PCCEntry<unknown>>();
let _hydrated = false;

// ═══ PCC 工厂 ═══

/**
 * 创建 PCC 实例
 *
 * @param namespace - 命名空间（区分不同业务模块，如 'goty', 'epic', 'blocked'）
 * @param schemaVer - 当前 schema 版本号
 * @param options - 可选配置
 *
 * @example
 * ```ts
 * const pcc = createPCC<EpicFreeGame[]>('epic', 1);
 * await pcc.hydrate();
 * const games = await pcc.getOrCompute('all', dataHash, () => fetchEpicGames());
 * ```
 */
export function createPCC<V>(
  namespace: string,
  schemaVer: number,
  options: PCCOptions = {},
) {
  const { defaultTtlMs = 0 } = options;
  const fullPrefix = `pcc_${namespace}:`;
  const makeKey = (key: string) => `${fullPrefix}${key}`;

  /**
   * 从 IDB hydrate 到内存（启动时调用一次）
   */
  async function hydrate(): Promise<void> {
    if (_hydrated) return;
    try {
      const all = await getDB().settings.toArray();
      for (const row of all) {
        if (typeof row.key === 'string' && row.key.startsWith(fullPrefix)) {
          try {
            const entry = typeof row.value === 'string' ? JSON.parse(row.value as string) : row.value;
            if (entry && typeof entry === 'object' && 'key' in entry) {
              const casted = entry as PCCEntry<unknown>;
              if (casted.schemaVer === schemaVer) {
                _memCache.set(casted.key, casted);
              }
            }
          } catch {
            // 跳过损坏的条目
          }
        }
      }
      _hydrated = true;
    } catch {
      _hydrated = true;
    }
  }

  /**
   * 同步获取（从内存，0ms）
   */
  function getSync(key: string): V | null {
    const entry = _memCache.get(makeKey(key));
    if (!entry) return null;
    if (entry.schemaVer !== schemaVer) return null;
    if (defaultTtlMs > 0 && Date.now() - entry.updatedAt > defaultTtlMs) return null;
    return entry.value as V;
  }

  /**
   * 检查是否有有效缓存
   */
  function has(key: string, inputSig?: string): boolean {
    const entry = _memCache.get(makeKey(key));
    if (!entry) return false;
    if (entry.schemaVer !== schemaVer) return false;
    if (defaultTtlMs > 0 && Date.now() - entry.updatedAt > defaultTtlMs) return false;
    if (inputSig !== undefined && entry.inputSig !== inputSig) return false;
    return true;
  }

  /**
   * 获取或计算（核心 API）
   *
   * 1. 内存命中且签名/schema 匹配 → 直接返回
   * 2. 不匹配或无缓存 → 计算并持久化
   */
  async function getOrCompute(
    key: string,
    inputSig: string,
    computeFn: () => Promise<V> | V,
  ): Promise<V> {
    const fullKey = makeKey(key);
    const cached = _memCache.get(fullKey);

    if (
      cached &&
      cached.schemaVer === schemaVer &&
      cached.inputSig === inputSig &&
      (defaultTtlMs === 0 || Date.now() - cached.updatedAt <= defaultTtlMs)
    ) {
      return cached.value as V;
    }

    const value = await computeFn();

    const entry: PCCEntry<V> = {
      key: fullKey,
      value,
      inputSig,
      schemaVer,
      updatedAt: Date.now(),
    };
    _memCache.set(fullKey, entry);
    persistDebounced(fullKey, entry);

    return value;
  }

  /**
   * 手动写入
   */
  async function set(key: string, value: V, inputSig: string): Promise<void> {
    const fullKey = makeKey(key);
    const entry: PCCEntry<V> = {
      key: fullKey,
      value,
      inputSig,
      schemaVer,
      updatedAt: Date.now(),
    };
    _memCache.set(fullKey, entry);
    await persistToIDB(fullKey, entry);
  }

  /**
   * 按输入签名失效
   */
  function invalidateByInput(inputSig: string): number {
    let count = 0;
    for (const [k, v] of _memCache) {
      if (k.startsWith(fullPrefix) && v.inputSig === inputSig) {
        _memCache.delete(k);
        removeFromIDB(k).catch(() => {});
        count++;
      }
    }
    return count;
  }

  /**
   * 失效单个 key
   */
  function invalidate(key: string): void {
    const fullKey = makeKey(key);
    _memCache.delete(fullKey);
    removeFromIDB(fullKey).catch(() => {});
  }

  /**
   * 清空整个命名空间
   */
  function clear(): void {
    for (const [k] of _memCache) {
      if (k.startsWith(fullPrefix)) {
        _memCache.delete(k);
        removeFromIDB(k).catch(() => {});
      }
    }
  }

  return {
    hydrate,
    getSync,
    has,
    getOrCompute,
    set,
    invalidate,
    invalidateByInput,
    clear,
  };
}

// ═══ IDB 持久化（debounced 100ms） ═══

const _pendingWrites = new Map<string, ReturnType<typeof setTimeout>>();

function persistDebounced(key: string, entry: PCCEntry<unknown>): void {
  if (_pendingWrites.has(key)) {
    clearTimeout(_pendingWrites.get(key)!);
  }
  _pendingWrites.set(
    key,
    setTimeout(() => {
      _pendingWrites.delete(key);
      persistToIDB(key, entry).catch(() => {});
    }, 100),
  );
}

async function persistToIDB(key: string, entry: PCCEntry<unknown>): Promise<void> {
  try {
    await getDB().settings.put({ key, value: JSON.stringify(entry), updatedAt: Date.now() });
  } catch {
    // 静默失败
  }
}

async function removeFromIDB(key: string): Promise<void> {
  try {
    await getDB().settings.delete(key);
  } catch {
    // 静默失败
  }
}
