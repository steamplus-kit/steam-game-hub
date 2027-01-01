/**
 * 双形态配置存储
 *
 * 提供统一的配置存储接口，根据运行环境自动切换实现：
 * - Web 形态：使用 IndexedDB（通过现有的 persist.ts）
 * - Tauri 形态：使用 @tauri-apps/plugin-store（安全存储）
 *
 * 支持从 IndexedDB 迁移到 Tauri 安全存储的向后兼容逻辑。
 */

import { isTauri } from './tauri.js';

// ============================================================
// 类型定义
// ============================================================

/** 配置存储接口 */
export interface ConfigStorage {
  /** 读取配置 */
  get<T>(key: string): Promise<T | undefined>;
  /** 写入配置 */
  set<T>(key: string, value: T): Promise<void>;
  /** 删除配置 */
  delete(key: string): Promise<void>;
}

// ============================================================
// IndexedDB 实现（Web 形态）
// ============================================================

/**
 * Web 形态配置存储
 *
 * 复用现有的 IndexedDB 存储，保持与现有代码的兼容性。
 * 内部调用 persist.ts 的 loadSetting/saveSetting。
 */
class IndexedDBConfigStorage implements ConfigStorage {
  async get<T>(key: string): Promise<T | undefined> {
    // 动态导入避免循环依赖
    const { loadSetting } = await import('../store/persist.js');
    const value = await loadSetting(key);
    return value as T | undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    const { saveSetting } = await import('../store/persist.js');
    await saveSetting(key, value);
  }

  async delete(key: string): Promise<void> {
    const { deleteFromDexie } = await import('../store/persist.js');
    await deleteFromDexie('settings', key);
  }
}

// ============================================================
// Tauri 安全存储实现
// ============================================================

/**
 * Tauri 形态配置存储
 *
 * 使用 @tauri-apps/plugin-store 进行安全存储。
 * 首次启动时自动从 IndexedDB 迁移旧配置。
 */
class TauriConfigStorage implements ConfigStorage {
  private store: Awaited<ReturnType<typeof this.initStore>> | null = null;
  private initPromise: Promise<void> | null = null;

  private async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit();
    return this.initPromise;
  }

  private async doInit(): Promise<void> {
    try {
      this.store = await this.initStore();
      await this.migrateFromIndexedDBIfNeeded();
    } catch (err) {
      console.error('[TauriConfigStorage] 初始化失败:', err);
      throw err;
    }
  }

  private async initStore() {
    try {
      const { load } = await import('@tauri-apps/plugin-store');
      return await load('settings.json', { autoSave: true, defaults: {} });
    } catch {
      console.warn('[TauriConfigStorage] @tauri-apps/plugin-store 不可用，降级到 IndexedDB');
      return null;
    }
  }

  /**
   * 首次启动时从 IndexedDB 迁移配置
   *
   * 检查 Tauri 存储中是否有 app-settings，如果没有则从 IndexedDB 读取并迁移。
   * 迁移成功后保留 IndexedDB 数据（不清理），避免回退场景数据丢失。
   */
  private async migrateFromIndexedDBIfNeeded(): Promise<void> {
    if (!this.store) return;

    try {
      const existing = await this.store.get('app-settings');
      if (existing) return; // 已有配置，无需迁移

      // 从 IndexedDB 读取旧配置
      const { loadSetting } = await import('../store/persist.js');
      const oldSettings = await loadSetting('app-settings');

      if (oldSettings && typeof oldSettings === 'object') {
        await this.store.set('app-settings', oldSettings);
        console.info('[TauriConfigStorage] 已从 IndexedDB 迁移配置到 Tauri 安全存储');
      }
    } catch (err) {
      console.warn('[TauriConfigStorage] 配置迁移失败，将使用空配置:', err);
    }
  }

  async get<T>(key: string): Promise<T | undefined> {
    await this.init();
    if (!this.store) {
      // 降级到 IndexedDB
      const { loadSetting } = await import('../store/persist.js');
      return (await loadSetting(key)) as T | undefined;
    }
    const value = await this.store.get<T>(key);
    return value ?? undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    await this.init();
    if (!this.store) {
      const { saveSetting } = await import('../store/persist.js');
      await saveSetting(key, value);
      return;
    }
    await this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    await this.init();
    if (!this.store) {
      const { deleteFromDexie } = await import('../store/persist.js');
      await deleteFromDexie('settings', key);
      return;
    }
    await this.store.delete(key);
  }
}

// ============================================================
// 工厂函数
// ============================================================

/** 存储实例单例 */
let _storage: ConfigStorage | null = null;

/**
 * 创建配置存储实例
 *
 * 根据运行环境自动选择实现：
 * - Tauri 环境：TauriConfigStorage（安全存储）
 * - 浏览器环境：IndexedDBConfigStorage
 *
 * @returns ConfigStorage 实例
 */
export function createConfigStorage(): ConfigStorage {
  if (_storage) {
    return _storage;
  }
  _storage = isTauri() ? new TauriConfigStorage() : new IndexedDBConfigStorage();
  return _storage;
}

/**
 * 重置存储实例（用于测试）
 */
export function resetConfigStorage(): void {
  _storage = null;
}
