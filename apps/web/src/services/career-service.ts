import { getTauriInvoke, isTauri } from '@/lib/tauri';
import { getDB } from '@/db/database';
import { useTransactionStore } from '@/store/transactionStore';
import { useFriendsStore } from '@/store/friendsStore';
import { usePlaytimeStore } from '@/store/playtimeStore';
import { useLocalGameStore } from '@/store/localGameStore';
import type { CareerEvent, TransactionRecord, LicenseRecord, FriendRecord, LocalGameRecord } from '@/db/types';
import type { PlaytimeSummaryRecord } from '@/store/playtimeStore';
import { 
  makeTransactionUid, 
  makeLicenseUid, 
  normalizeDate 
} from './report-dedupe';

// ── snake_case ↔ camelCase 转换工具 ──

/** 将 snake_case 键名转为 camelCase */
function snakeToCamel(s: string): string {
  return s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
}

/** 递归将对象的所有 snake_case 键转为 camelCase（浅拷贝，不修改原始对象） */
function camelizeKeys<T = any>(obj: any): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(camelizeKeys) as T;
  if (typeof obj !== 'object' || obj instanceof Date) return obj as T;
  const result: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    result[snakeToCamel(key)] = camelizeKeys(obj[key]);
  }
  return result as T;
}

// ── 本地聚合工具 ──

/**
 * 从 Dexie playtime_sessions 聚合游玩时长汇总
 * 用于 Web 端 summaryRecords 为空时的降级方案
 */
async function aggregatePlaytimeFromDexie(): Promise<PlaytimeSummaryRecord[]> {
  try {
    const db = getDB();
    const sessions = await db.playtime_sessions.toArray();
    if (sessions.length === 0) return [];

    const aggregated = new Map<number, {
      appId: number;
      appName: string;
      totalDuration: number; // 秒
      lastSeen: number;
    }>();

    for (const session of sessions) {
      const existing = aggregated.get(session.appId);
      if (existing) {
        existing.totalDuration += session.duration;
        if (session.startTime > existing.lastSeen) {
          existing.lastSeen = session.startTime;
        }
      } else {
        aggregated.set(session.appId, {
          appId: session.appId,
          appName: session.appName || `Game ${session.appId}`,
          totalDuration: session.duration,
          lastSeen: session.startTime,
        });
      }
    }

    return Array.from(aggregated.values()).map((g, idx) => ({
      id: -(idx + 1), // 负数 ID 表示本地聚合数据
      app_id: g.appId,
      steam_id: '',
      app_name: g.appName,
      api_playtime: 0,
      local_playtime: Math.round(g.totalDuration / 60), // 秒 → 分钟
      total_playtime: Math.round(g.totalDuration / 60),
      last_api_sync: 0,
      last_local_update: Math.floor(g.lastSeen / 1000),
    }));
  } catch (err) {
    console.warn('[career] Failed to aggregate playtime from Dexie:', err);
    return [];
  }
}

/**
 * 从 Dexie local_games 读取本地游戏列表
 * 用于 Web 端 LocalGameStore 未水合时的降级方案
 */
async function loadLocalGamesFromDexie(): Promise<LocalGameRecord[]> {
  try {
    const db = getDB();
    return await db.local_games.toArray();
  } catch (err) {
    console.warn('[career] Failed to load local games from Dexie:', err);
    return [];
  }
}

// ── Store 水合等待工具 ──

/** 等待所有相关 store 完成水合（最多等待 maxWait 毫秒） */
async function waitForStoresReady(maxWait = 5000): Promise<void> {
  const startTime = Date.now();
  const check = () => {
    const txOk = useTransactionStore.getState().hydrated;
    const frOk = useFriendsStore.getState().hydrated;
    const ptOk = usePlaytimeStore.getState().hydrated;
    const lgOk = useLocalGameStore.getState().hydrated;
    return txOk && frOk && ptOk && lgOk;
  };
  
  // 如果已经水合完成，直接返回
  if (check()) return;
  
  // 否则轮询等待
  return new Promise<void>((resolve) => {
    const interval = setInterval(() => {
      if (check() || Date.now() - startTime > maxWait) {
        clearInterval(interval);
        resolve();
      }
    }, 100);
  });
}

export interface CareerQuery {
  limit: number;
  offset: number;
  eventType?: string;
  yearMonth?: string;
  appId?: number;
  search?: string;
}

export interface CareerBuilderSnapshot {
  transactions: TransactionRecord[];
  licenses: LicenseRecord[];
  friends: FriendRecord[];
  playtime_summary: PlaytimeSummaryRecord[];
  steam_apps: LocalGameRecord[];
}

export interface CareerBuildResult {
  added: number;
  updated: number;
  removed: number;
  total: number;
  durationMs: number;
}

export interface CareerStats {
  total: number;
  byType: Record<string, number>;
  byYearMonth: { ym: string; count: number }[];
  firstEventDate: string | null;
  lastEventDate: string | null;
  totalAmount: number | null;
}

/**
 * 生涯报告服务
 * 桌面端走 Tauri IPC，浏览器端走 Web Fallback (Dexie)
 */
export const careerService = {
  /** 等待 stores 水合完成后再操作 */
  async ensureStoresReady(): Promise<void> {
    await waitForStoresReady();
  },

  /**
   * 获取当前数据快照
   *
   * 关键改进：Web 端 summaryRecords 为空时，从 Dexie playtime_sessions 聚合；
   * LocalGameStore 未水合时，从 Dexie local_games 读取。
   * 不再依赖 store 完全水合才能获取有效快照。
   */
  async getSnapshot(steamId: string): Promise<CareerBuilderSnapshot> {
    // 确保 store 已水合（最多等 5 秒）
    await waitForStoresReady();
    
    if (isTauri()) {
      try {
        const invoke = await getTauriInvoke();
        if (invoke) {
          const rawSnap = await invoke('career_snapshot', { steamId }) as CareerBuilderSnapshot;
          // 注意：不使用 camelizeKeys，保持 Rust serde 的原始键名，
          // 确保 playtime_summary/steam_apps 在传回 career_rebuild 时能正确反序列化
          return {
            ...rawSnap,
            transactions: rawSnap.transactions?.length > 0 ? rawSnap.transactions : useTransactionStore.getState().transactions,
            licenses: rawSnap.licenses?.length > 0 ? rawSnap.licenses : useTransactionStore.getState().licenses,
          };
        }
      } catch (err) {
        console.warn('[career] Tauri invoke careerSnapshot failed, falling back to web:', err);
      }
    }
    
    // Fallback: 全部从 Web store 拼装
    let summaryRecords = usePlaytimeStore.getState().summaryRecords;
    
    // summaryRecords 为空时，从 Dexie playtime_sessions 聚合
    if (!summaryRecords || summaryRecords.length === 0) {
      summaryRecords = await aggregatePlaytimeFromDexie();
    }

    let localGames = useLocalGameStore.getState().games;
    
    // localGames 为空时，从 Dexie local_games 读取
    if (!localGames || localGames.length === 0) {
      localGames = await loadLocalGamesFromDexie();
    }

    return {
      transactions: useTransactionStore.getState().transactions,
      licenses: useTransactionStore.getState().licenses,
      friends: useFriendsStore.getState().friends,
      playtime_summary: summaryRecords || [],
      steam_apps: localGames || [],
    };
  },

  /**
   * 重新构建生涯事件
   *
   * 修复：Tauri rebuild 失败后不再 fallback 到 Web rebuild，
   * 避免数据被操作两次（一次在 SQLite 中，一次在 Dexie 中）。
   * 仅在非 Tauri 环境下使用 Web fallback。
   */
  async rebuild(snap: CareerBuilderSnapshot): Promise<CareerBuildResult> {
    if (isTauri()) {
      const invoke = await getTauriInvoke();
      if (invoke) {
        try {
          const rawResult = await invoke('career_rebuild', { snap: snap as any });
          const result = camelizeKeys<CareerBuildResult>(rawResult);
          
          // Tauri rebuild 成功后，同步结果到 Dexie 缓存
          try {
            const rawEvents = await invoke('career_list_events', { limit: 99999, offset: 0 });
            const events = (rawEvents as any[]).map((e: any) => camelizeKeys<CareerEvent>(e));
            const { careerCache } = await import('./career-cache');
            await careerCache.putAll(events);
          } catch (syncErr) {
            console.warn('[career] Failed to sync Tauri rebuild result to Dexie:', syncErr);
          }
          
          return result;
        } catch (err) {
          // Tauri rebuild 失败：直接抛出错误，不 fallback 到 Web
          console.error('[career] Tauri career_rebuild failed:', err);
          throw new Error(`生涯数据重建失败: ${err}`);
        }
      }
    }
    
    // 仅在非 Tauri 环境下使用 Web fallback
    console.warn('[career] Tauri not available, using web fallback for rebuild');
    return await webFallback.rebuild(snap);
  },

  /** 列出生涯事件 */
  async listEvents(q: CareerQuery): Promise<CareerEvent[]> {
    if (isTauri()) {
      try {
        const invoke = await getTauriInvoke();
        if (invoke) {
          const rawEvents = await invoke('career_list_events', q as any);
          // Tauri 返回 snake_case 字段名，需要转为 camelCase
          return (rawEvents as any[]).map((e: any) => camelizeKeys<CareerEvent>(e));
        }
      } catch (err) {
        console.warn('[career] Tauri invoke careerListEvents failed, falling back to web:', err);
      }
    }
    
    return await webFallback.listEvents(q);
  },

  /** 获取生涯统计 */
  async getStats(): Promise<CareerStats> {
    if (isTauri()) {
      try {
        const invoke = await getTauriInvoke();
        if (invoke) {
          const rawStats = await invoke('career_stats');
          // Tauri 返回 snake_case 字段名
          return camelizeKeys<CareerStats>(rawStats);
        }
      } catch (err) {
        console.warn('[career] Tauri invoke careerStats failed, falling back to web:', err);
      }
    }
    
    return await webFallback.getStats();
  },

  /** 清空生涯数据 */
  async clear(): Promise<number> {
    if (isTauri()) {
      try {
        const invoke = await getTauriInvoke();
        if (invoke) {
          return await invoke('career_clear') as number;
        }
      } catch (err) {
        console.warn('[career] Tauri invoke careerClear failed, falling back to web:', err);
      }
    }
    
    return await webFallback.clear();
  }
};

/**
 * Web 端 Fallback 实现（使用 Dexie career_cache 表）
 */
const webFallback = {
  async rebuild(snap: CareerBuilderSnapshot): Promise<CareerBuildResult> {
    const { careerCache } = await import('./career-cache');
    const start = Date.now();
    const events: CareerEvent[] = [];
    
    // 处理所有事件类型
    for (const tx of snap.transactions) {
      const date = normalizeDate(tx.date);
      const timestamp = new Date(date).getTime() / 1000;
      const eventType = tx.action === '退款' ? 'refund' : (tx.category === 'wallet' ? 'topup' : 'purchase');
      
      events.push({
        uid: makeTransactionUid(tx),
        eventType,
        eventDate: date,
        eventTimestamp: timestamp,
        yearMonth: date.substring(0, 7),
        gameName: tx.item,
        appId: tx.relatedAppId,
        source: 'transaction',
        payload: JSON.stringify({ 
          total: tx.total, 
          action: tx.action, 
          total_amount: tx.total 
        }),
        computedAt: start,
        lastSeenAt: start,
      });
    }

    for (const lic of snap.licenses) {
      const date = normalizeDate(lic.date);
      const timestamp = new Date(date).getTime() / 1000;
      
      events.push({
        uid: makeLicenseUid(lic),
        eventType: 'license',
        eventDate: date,
        eventTimestamp: timestamp,
        yearMonth: date.substring(0, 7),
        gameName: lic.name,
        appId: lic.relatedAppId,
        source: 'license',
        payload: JSON.stringify({ category: lic.category, category_label: lic.categoryLabel }),
        computedAt: start,
        lastSeenAt: start,
      });
    }

    // 处理好友事件
    for (const f of snap.friends) {
      const addedDate = f.friendSince ? new Date(f.friendSince * 1000).toISOString().substring(0, 10) : '';
      if (!addedDate || !f.steamid) continue;
      const timestamp = new Date(addedDate).getTime() / 1000;
      events.push({
        uid: `friend:${addedDate}:${f.steamid}`,
        eventType: 'friend',
        eventDate: addedDate,
        eventTimestamp: timestamp,
        yearMonth: addedDate.substring(0, 7),
        appId: undefined,
        gameName: f.name || '',
        source: 'friend',
        payload: JSON.stringify({
          steamid: f.steamid,
          country_code: f.countryCode || '',
          relation: '',
          isOnline: f.personaState === 1,
        }),
        computedAt: start,
        lastSeenAt: start,
      });
    }

    // 处理游玩时长事件
    for (const p of snap.playtime_summary) {
      if (!p.app_id || p.total_playtime <= 0) continue;
      const eventDate = p.last_api_sync
        ? new Date(p.last_api_sync * 1000).toISOString().substring(0, 10)
        : (p.last_local_update
          ? new Date(p.last_local_update * 1000).toISOString().substring(0, 10)
          : new Date().toISOString().substring(0, 10));
      const timestamp = new Date(eventDate).getTime() / 1000;
      events.push({
        uid: `playtime:${eventDate}:${p.app_id}`,
        eventType: 'playtime',
        eventDate,
        eventTimestamp: timestamp,
        yearMonth: eventDate.substring(0, 7),
        appId: p.app_id,
        gameName: p.app_name || '',
        source: 'playtime',
        payload: JSON.stringify({
          total_playtime: p.total_playtime,
          api_playtime: p.api_playtime,
          local_playtime: p.local_playtime,
        }),
        computedAt: start,
        lastSeenAt: start,
      });
    }

    // 处理本地安装事件
    for (const g of snap.steam_apps) {
      if (!g.appId || !g.isInstalled) continue;
      const eventDate = g.lastUpdated
        ? new Date(g.lastUpdated * 1000).toISOString().substring(0, 10)
        : new Date().toISOString().substring(0, 10);
      const timestamp = new Date(eventDate).getTime() / 1000;
      events.push({
        uid: `local_install:${eventDate}:${g.appId}`,
        eventType: 'local_install',
        eventDate,
        eventTimestamp: timestamp,
        yearMonth: eventDate.substring(0, 7),
        appId: g.appId,
        gameName: g.name || '',
        source: 'local_install',
        payload: JSON.stringify({
          size_bytes: g.sizeOnDisk || 0,
          installdir: g.installDir || '',
          last_played: null,
        }),
        computedAt: start,
        lastSeenAt: start,
      });
    }

    await careerCache.putAll(events);
    
    return {
      added: events.length,
      updated: 0,
      removed: 0,
      total: events.length,
      durationMs: Date.now() - start,
    };
  },

  async listEvents(q: CareerQuery): Promise<CareerEvent[]> {
    const { careerCache } = await import('./career-cache');
    return await careerCache.getAll(q.limit, q.offset, q);
  },

  async getStats(): Promise<CareerStats> {
    const { careerCache } = await import('./career-cache');
    const allEvents = await careerCache.getAll(99999, 0);
    const byType: Record<string, number> = {};
    const byYearMonthMap: Record<string, number> = {};
    let totalAmount = 0;
    let firstEventDate: string | null = null;
    let lastEventDate: string | null = null;

    for (const e of allEvents) {
      byType[e.eventType] = (byType[e.eventType] || 0) + 1;
      if (e.yearMonth) {
        byYearMonthMap[e.yearMonth] = (byYearMonthMap[e.yearMonth] || 0) + 1;
      }
      if (!firstEventDate || e.eventDate < firstEventDate) firstEventDate = e.eventDate;
      if (!lastEventDate || e.eventDate > lastEventDate) lastEventDate = e.eventDate;
      if (e.eventType === 'purchase' || e.eventType === 'refund') {
        try {
          const p = JSON.parse(e.payload);
          if (p.total_amount) totalAmount += p.total_amount;
        } catch {}
      }
    }

    const byYearMonth = Object.entries(byYearMonthMap)
      .map(([ym, count]) => ({ ym, count }))
      .sort((a, b) => b.ym.localeCompare(a.ym));

    return {
      total: allEvents.length,
      byType,
      byYearMonth,
      firstEventDate,
      lastEventDate,
      totalAmount: totalAmount > 0 ? totalAmount : null,
    };
  },

  async clear(): Promise<number> {
    const { careerCache } = await import('./career-cache');
    const count = (await careerCache.getStats()).total;
    await careerCache.clear();
    return count;
  }
};
