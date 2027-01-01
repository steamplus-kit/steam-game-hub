/**
 * 好友排行榜数据服务
 *
 * 参考 steam-friend-manager 1.0.17 (sfd) 社交仪表盘的社交排行实现：
 *   - 好友的好友总数排行（基于 GetFriendList）
 *   - 好友游戏总数排行（基于 GetOwnedGames）
 *   - 最近好友游戏时长排行（基于 GetRecentlyPlayedGames · 2 weeks）
 *
 * 数据源均依赖 Steam Web API：
 *   /api/steam/ISteamUser/GetFriendList/v1/
 *   /api/steam/IPlayerService/GetOwnedGames/v1/
 *   /api/steam/IPlayerService/GetRecentlyPlayedGames/v1/
 *
 * 任意好友资料/游戏库设为私密时该条数据会被标记为 private，结果在 UI 中以
 * 「私密库 / 私密列表」方式呈现，不会污染排行。
 */

import { loadSetting, saveSetting } from '../store/persist';
import type { FriendRecord } from '../db/types';

// ═════ 缓存（双层：内存 + IndexedDB） ═════

const CACHE_KEY = 'friend-ranking-cache-v1';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 小时

/**
 * 内存缓存：用于「切回页面不重抓」的核心。
 *
 *   - 内存层：同会话内同步读取，零延迟，避免反复走 IndexedDB。
 *   - 持久层：跨会话持久化（IndexedDB via Dexie）。
 *
 * 任何写操作（load 成功 / 清除缓存）都会同步通知订阅者。
 */
let memoryCache: FriendRankingData | null = null;
let memoryHydrated = false;
const subscribers = new Set<(data: FriendRankingData | null) => void>();

function notify(): void {
  for (const fn of subscribers) {
    try {
      fn(memoryCache);
    } catch (err) {
      console.warn('[rankingService] 订阅者回调失败:', err);
    }
  }
}

// ═════ 公共类型 ═════

export interface RankEntry<T extends string | number> {
  steamId: string;
  name: string;
  avatar: string;
  profileUrl?: string;
  /** 排序指标值 */
  value: T;
  /** 是否私密（资料/列表/游戏库不可见） */
  private?: boolean;
  /** 错误信息（如 429/网络） */
  error?: boolean;
}

export interface FriendsCountEntry extends RankEntry<number> {
  /** 好友数量（人） */
  friendCount: number;
}

export interface OwnedGamesEntry extends RankEntry<number> {
  /** 拥有的游戏数（款） */
  gameCount: number;
  /** 生涯总时长（分钟） */
  totalMinutes: number;
}

export interface RecentGameItem {
  appid: number;
  name: string;
  /** 近 2 周游玩时长（分钟） */
  playtime2Weeks: number;
}

export interface RecentPlaytimeEntry extends RankEntry<number> {
  /** 近 2 周总时长（分钟） */
  total2WeeksMinutes: number;
  /** Top 3 游戏 */
  topGames: RecentGameItem[];
}

export interface FriendRankingData {
  friendsCount: FriendsCountEntry[];
  ownedGames: OwnedGamesEntry[];
  recentPlaytime: RecentPlaytimeEntry[];
  generatedAt: number;
  /** 公开档案数（被纳入排行的好友数） */
  publicCount: number;
  /** 私密档案数 */
  privateCount: number;
  /** 错误数（429/网络） */
  errorCount: number;
}

export type RankingProgress = {
  done: number;
  total: number;
  stage: 'friend' | 'owned' | 'recent' | 'merge';
  message: string;
};

// ═════ 缓存读写 ═════

/**
 * 同步读取内存缓存。
 *
 * 在组件挂载阶段调用，可立即拿到上次会话内的数据，避免 loading 闪烁。
 * 首次进入会话时需要先调用 `hydrateRankingCache()` 异步从 IndexedDB 灌入内存。
 */
export function getCachedRanking(): FriendRankingData | null {
  return memoryCache;
}

/** 是否已尝试从 IndexedDB 灌入内存（无论成功与否） */
export function isRankingHydrated(): boolean {
  return memoryHydrated;
}

/** 订阅缓存变更（写入 / 清除都会触发） */
export function subscribeRanking(callback: (data: FriendRankingData | null) => void): () => void {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

/**
 * 异步从 IndexedDB 灌入内存缓存。
 *
 * 只在第一次（per-session）需要执行；之后内存缓存已经存在就立即返回。
 * 不论返回 null 还是 data 都会把 hydrated 标记为 true。
 */
export async function hydrateRankingCache(): Promise<FriendRankingData | null> {
  if (memoryHydrated) return memoryCache;
  const data = await loadRankingCacheFromStorage();
  memoryCache = data;
  memoryHydrated = true;
  notify();
  return memoryCache;
}

/** 仅从 IndexedDB 读，不动内存缓存（用于 force 刷新时比对） */
export async function loadRankingCache(): Promise<FriendRankingData | null> {
  // 优先返回内存（避免不必要的 IO）
  if (memoryCache) return memoryCache;
  return loadRankingCacheFromStorage();
}

async function loadRankingCacheFromStorage(): Promise<FriendRankingData | null> {
  const raw = await loadSetting(CACHE_KEY);
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<FriendRankingData> & { generatedAt?: number };
  if (!data.generatedAt) return null;
  if (Date.now() - data.generatedAt > CACHE_TTL_MS) return null;
  if (!data.friendsCount || !data.ownedGames || !data.recentPlaytime) return null;
  return data as FriendRankingData;
}

export async function clearRankingCache(): Promise<void> {
  memoryCache = null;
  memoryHydrated = true;
  await saveSetting(CACHE_KEY, null);
  notify();
}

/**
 * 写入内存 + 持久化（用于 loadFriendsRanking 完成时）。
 * 同时触发订阅者通知。
 */
function setCachedRanking(data: FriendRankingData): void {
  memoryCache = data;
  memoryHydrated = true;
  notify();
  // 持久化是 fire-and-forget，失败不影响内存层
  void saveSetting(CACHE_KEY, data).catch((err) => {
    console.warn('[rankingService] 持久化排行缓存失败:', err);
  });
}

// ═════ API 调用（受 Steam Web API 限流：100k/天 · 并发建议 ≤8） ═════

const API_BASE = '/api/steam';
const CONCURRENCY = 6;

async function callSteamAPI<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const search = new URLSearchParams({ format: 'json', ...params });
  const url = `${API_BASE}${path}?${search.toString()}`;
  const resp = await fetch(url, { signal });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as unknown;
  return json as T;
}

interface FriendListResponse {
  friendslist?: { friends?: Array<{ steamid: string; relationship: string; friend_since: number }> };
}

interface OwnedGamesResponse {
  response?: {
    game_count?: number;
    games?: Array<{ appid: number; name?: string; playtime_forever?: number; img_icon_url?: string }>;
  };
}

interface RecentlyPlayedResponse {
  response?: {
    total_count?: number;
    games?: Array<{ appid: number; name?: string; playtime_2weeks?: number; playtime_forever?: number; img_icon_url?: string }>;
  };
}

// ═════ 并发池 ═════

type AsyncTask<T> = () => Promise<T>;

async function runConcurrentPool<T>(tasks: AsyncTask<T>[], concurrency: number, onProgress?: (done: number, total: number) => void): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let cursor = 0;
  let done = 0;
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (true) {
      const i = cursor++;
      if (i >= tasks.length) return;
      try {
        results[i] = await tasks[i]();
      } catch {
        // swallow, individual task should handle its own errors
      }
      done++;
      onProgress?.(done, tasks.length);
    }
  });
  await Promise.all(workers);
  return results;
}

// ═════ 主入口 ═════

export interface LoadRankingOptions {
  /** 不使用缓存，强制拉取 */
  force?: boolean;
  signal?: AbortSignal;
  onProgress?: (p: RankingProgress) => void;
}

/**
 * 拉取并构建好友排行数据
 *
 * 任意时刻都可以通过 signal 取消，已完成的子任务结果会保留在返回结果中。
 */
export async function loadFriendsRanking(
  friends: FriendRecord[],
  apiKey: string,
  options: LoadRankingOptions = {},
): Promise<FriendRankingData> {
  const { force = false, signal, onProgress } = options;

  // 命中缓存
  if (!force) {
    const cached = await loadRankingCache();
    if (cached) return cached;
  }

  if (!friends.length) {
    return {
      friendsCount: [],
      ownedGames: [],
      recentPlaytime: [],
      generatedAt: Date.now(),
      publicCount: 0,
      privateCount: 0,
      errorCount: 0,
    };
  }

  // ─── 阶段 1：好友的好友数量 ───
  const friendCountTasks: AsyncTask<{ steamId: string; count: number | null; error: boolean }>[] = friends.map((f) => async () => {
    if (signal?.aborted) return { steamId: f.steamid, count: null, error: true };
    try {
      const data = await callSteamAPI<FriendListResponse>(
        '/ISteamUser/GetFriendList/v1/',
        { key: apiKey, steamid: f.steamid, relationship: 'friend' },
        signal,
      );
      const list = data.friendslist?.friends ?? [];
      return { steamId: f.steamid, count: list.length, error: false };
    } catch (err) {
      // 401 = 私密档案；其他视为错误
      const isPrivate = err instanceof Error && /401|HTTP 401/.test(err.message);
      return { steamId: f.steamid, count: isPrivate ? 0 : null, error: !isPrivate };
    }
  });

  // ─── 阶段 2：好友拥有的游戏 ───
  const ownedGamesTasks: AsyncTask<{ steamId: string; gameCount: number; totalMinutes: number; error: boolean; private: boolean }>[] = friends.map((f) => async () => {
    if (signal?.aborted) return { steamId: f.steamid, gameCount: 0, totalMinutes: 0, error: true, private: false };
    try {
      const data = await callSteamAPI<OwnedGamesResponse>(
        '/IPlayerService/GetOwnedGames/v1/',
        { key: apiKey, steamid: f.steamid, include_appinfo: '0' },
        signal,
      );
      const games = data.response?.games ?? [];
      const totalMinutes = games.reduce((sum, g) => sum + (g.playtime_forever ?? 0), 0);
      return { steamId: f.steamid, gameCount: data.response?.game_count ?? games.length, totalMinutes, error: false, private: false };
    } catch (err) {
      const isPrivate = err instanceof Error && /401|HTTP 401/.test(err.message);
      return { steamId: f.steamid, gameCount: 0, totalMinutes: 0, error: !isPrivate, private: isPrivate };
    }
  });

  // ─── 阶段 3：最近 2 周游玩记录 ───
  const recentTasks: AsyncTask<{ steamId: string; total: number; topGames: RecentGameItem[]; private: boolean; error: boolean }>[] = friends.map((f) => async () => {
    if (signal?.aborted) return { steamId: f.steamid, total: 0, topGames: [], private: false, error: true };
    try {
      const data = await callSteamAPI<RecentlyPlayedResponse>(
        '/IPlayerService/GetRecentlyPlayedGames/v1/',
        { key: apiKey, steamid: f.steamid },
        signal,
      );
      const games = data.response?.games ?? [];
      const validGames = games.filter((g) => (g.playtime_2weeks ?? 0) > 0);
      const total = validGames.reduce((sum, g) => sum + (g.playtime_2weeks ?? 0), 0);
      const topGames = validGames
        .sort((a, b) => (b.playtime_2weeks ?? 0) - (a.playtime_2weeks ?? 0))
        .slice(0, 3)
        .map((g) => ({
          appid: g.appid,
          name: g.name || `App ${g.appid}`,
          playtime2Weeks: g.playtime_2weeks ?? 0,
        }));
      return { steamId: f.steamid, total, topGames, private: false, error: false };
    } catch (err) {
      const isPrivate = err instanceof Error && /401|HTTP 401/.test(err.message);
      return { steamId: f.steamid, total: 0, topGames: [], private: isPrivate, error: !isPrivate };
    }
  });

  // 三段式并发执行
  const friendCountResults = await runConcurrentPool(friendCountTasks, CONCURRENCY, (done, total) => {
    onProgress?.({ done, total, stage: 'friend', message: `正在获取好友的好友列表 (${done}/${total})` });
  });
  const ownedGamesResults = await runConcurrentPool(ownedGamesTasks, CONCURRENCY, (done, total) => {
    onProgress?.({ done, total, stage: 'owned', message: `正在获取好友游戏库 (${done}/${total})` });
  });
  const recentResults = await runConcurrentPool(recentTasks, CONCURRENCY, (done, total) => {
    onProgress?.({ done, total, stage: 'recent', message: `正在获取最近游玩 (${done}/${total})` });
  });
  onProgress?.({ done: 1, total: 1, stage: 'merge', message: '正在汇总数据…' });

  // ─── 阶段 4：聚合结果 ───
  const friendsCount: FriendsCountEntry[] = [];
  const ownedGames: OwnedGamesEntry[] = [];
  const recentPlaytime: RecentPlaytimeEntry[] = [];
  let publicCount = 0;
  let privateCount = 0;
  let errorCount = 0;

  const friendMap = new Map(friends.map((f) => [f.steamid, f]));

  for (const r of friendCountResults) {
    const f = friendMap.get(r.steamId);
    if (!f) continue;
    if (r.error) {
      if (r.count === 0) privateCount++;
      else errorCount++;
      continue;
    }
    if (r.count === null || r.count === 0) {
      // 0 也算有效数据（好友列表为空的好友），不计入私密
      friendsCount.push({
        steamId: f.steamid,
        name: f.name,
        avatar: f.avatar || f.avatarMedium || f.avatarFull || '',
        profileUrl: f.profileUrl,
        value: r.count ?? 0,
        friendCount: r.count ?? 0,
      });
      publicCount++;
    } else {
      friendsCount.push({
        steamId: f.steamid,
        name: f.name,
        avatar: f.avatar || f.avatarMedium || f.avatarFull || '',
        profileUrl: f.profileUrl,
        value: r.count ?? 0,
        friendCount: r.count ?? 0,
      });
      publicCount++;
    }
  }

  for (const r of ownedGamesResults) {
    const f = friendMap.get(r.steamId);
    if (!f) continue;
    if (r.private) {
      privateCount++;
      continue;
    }
    if (r.error) {
      errorCount++;
      continue;
    }
    ownedGames.push({
      steamId: f.steamid,
      name: f.name,
      avatar: f.avatar || f.avatarMedium || f.avatarFull || '',
      profileUrl: f.profileUrl,
      value: r.gameCount,
      gameCount: r.gameCount,
      totalMinutes: r.totalMinutes,
    });
    publicCount++;
  }

  for (const r of recentResults) {
    const f = friendMap.get(r.steamId);
    if (!f) continue;
    if (r.private) {
      privateCount++;
      continue;
    }
    if (r.error) {
      errorCount++;
      continue;
    }
    if (r.total <= 0) continue; // 没有最近 2 周游玩记录就不上榜
    recentPlaytime.push({
      steamId: f.steamid,
      name: f.name,
      avatar: f.avatar || f.avatarMedium || f.avatarFull || '',
      profileUrl: f.profileUrl,
      value: r.total,
      total2WeeksMinutes: r.total,
      topGames: r.topGames,
    });
    publicCount++;
  }

  // 排序（降序）
  friendsCount.sort((a, b) => b.friendCount - a.friendCount);
  ownedGames.sort((a, b) => b.gameCount - a.gameCount);
  recentPlaytime.sort((a, b) => b.total2WeeksMinutes - a.total2WeeksMinutes);

  const data: FriendRankingData = {
    friendsCount,
    ownedGames,
    recentPlaytime,
    generatedAt: Date.now(),
    publicCount,
    privateCount,
    errorCount,
  };

  // 写入缓存（同时更新内存 + 持久化 + 通知订阅者）
  setCachedRanking(data);

  return data;
}
