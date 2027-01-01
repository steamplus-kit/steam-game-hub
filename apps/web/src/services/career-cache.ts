import { getDB } from '@/db/database';
import type { CareerCacheRecord, CareerEvent } from '@/db/types';
import type { CareerQuery } from './career-service';

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 分钟

/**
 * 生涯事件缓存服务（Dexie 镜像）
 * 仅用于浏览器环境调试或作为桌面端备用
 */
export const careerCache = {
  /** 批量写入生涯事件 */
  async putAll(events: CareerEvent[]): Promise<void> {
    const db = getDB();
    const now = Date.now();
    const records: CareerCacheRecord[] = events.map(e => ({
      ...e,
      lastSyncedAt: now
    }));
    
    await db.career_cache.bulkPut(records);
  },

  /** 获取生涯事件（使用索引查询优化） */
  async getAll(limit: number, offset: number, q?: CareerQuery): Promise<CareerEvent[]> {
    const db = getDB();
    let collection: import('dexie').Collection<CareerCacheRecord, string>;
    
    // 优先使用索引字段进行查询，避免全表扫描
    if (q?.eventType && q.eventType !== 'all') {
      // eventType 是索引字段，使用 .where() 优化
      collection = db.career_cache.where('eventType').equals(q.eventType);
      // yearMonth 也是索引字段，但作为次要条件时使用 .filter()
      if (q.yearMonth) {
        collection = collection.filter(e => e.yearMonth === q.yearMonth);
      }
    } else if (q?.yearMonth) {
      // yearMonth 是索引字段
      collection = db.career_cache.where('yearMonth').equals(q.yearMonth);
    } else {
      // 无索引条件，使用全表
      collection = db.career_cache.toCollection();
    }
    
    // appId 不是索引字段，使用 .filter()
    if (q?.appId) {
      collection = collection.filter(e => e.appId === q.appId);
    }
    
    // search 不是索引字段，使用 .filter()
    if (q?.search) {
      const searchLower = q.search.toLowerCase();
      collection = collection.filter(e => 
        (e.gameName?.toLowerCase().includes(searchLower) ?? false) || 
        e.payload.toLowerCase().includes(searchLower)
      );
    }
    
    // 使用索引查询后需要在内存中排序和分页
    const results = await collection.toArray();
    results.sort((a, b) => b.eventTimestamp - a.eventTimestamp);
    return results.slice(offset, offset + limit);
  },

  /** 获取缓存统计信息 */
  async getStats(): Promise<{ total: number; lastSyncedAt: number }> {
    const db = getDB();
    const total = await db.career_cache.count();
    const lastRecord = await db.career_cache.orderBy('lastSyncedAt').last();
    
    return {
      total,
      lastSyncedAt: lastRecord?.lastSyncedAt ?? 0
    };
  },

  /** 清空缓存 */
  async clear(): Promise<void> {
    const db = getDB();
    await db.career_cache.clear();
  },

  /** 检查缓存是否新鲜 */
  async isFresh(ttlMs: number = DEFAULT_TTL_MS): Promise<boolean> {
    const { total, lastSyncedAt } = await this.getStats();
    if (total === 0) return false;
    return (Date.now() - lastSyncedAt) < ttlMs;
  }
};
