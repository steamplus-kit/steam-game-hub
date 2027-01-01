/**
 * 好友游戏库对比服务
 *
 * 提供好友间游戏库的多维度对比分析功能：
 * - 游戏库重叠度分析（共同游戏 / 独有游戏）
 * - 游戏库价值对比（基于价格数据）
 * - 游戏时长对比（基于本地或 API 时长数据）
 * - 游戏类型偏好分析
 * - 结果缓存与增量更新
 *
 * 数据流：
 * 1. Steam API → 好友游戏列表（AppID + 游戏名 + 游戏图标）
 * 2. 本地 PriceStore → 游戏价格信息
 * 3. 本地 GameStore / PlaytimeStore → 当前用户的游戏和时长
 * 4. 对比分析 → 生成结构化对比结果
 */

import type { SteamOwnedGame } from '@steam/steamkit';
import type { SteamClient } from './steam-client';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** 好友游戏库基础信息 */
export interface FriendGameLibrary {
  /** 好友 Steam ID */
  steamid: string;
  /** 好友昵称 */
  displayName: string;
  /** 游戏列表 */
  games: FriendGameInfo[];
  /** 总游戏数 */
  totalGames: number;
  /** 获取时间戳 */
  fetchedAt: number;
  /** 是否为私密库 */
  isPrivate: boolean;
  /** 获取失败时的错误信息 */
  fetchError?: string;
}

/** 好友游戏信息 */
export interface FriendGameInfo {
  appid: number;
  name: string;
  /** 游戏时长（分钟） */
  playtimeForever: number;
  /** 最近两周游戏时长（分钟） */
  playtime2Weeks: number;
  /** 图标 URL */
  iconUrl: string;
  /** 最后游玩时间 */
  rtimeLastPlayed: number;
}

/** 对比分析结果 */
export interface CompareResult {
  /** 好友信息 */
  friend: {
    steamid: string;
    displayName: string;
  };
  /** 我的游戏库 */
  myLibrary: {
    totalGames: number;
    totalValue: number;
    totalPlaytime: number;
  };
  /** 好友的游戏库 */
  friendLibrary: {
    totalGames: number;
    totalValue: number;
    totalPlaytime: number;
  };
  /** 共同游戏 */
  sharedGames: ComparedGame[];
  /** 我独有的游戏 */
  myOnlyGames: ComparedGame[];
  /** 好友独有的游戏 */
  friendOnlyGames: ComparedGame[];
  /** 对比维度统计 */
  stats: CompareStats;
  /** 游戏类型偏好对比 */
  genreComparison: GenreComparison[];
  /** 价值分布对比 */
  valueDistribution: ValueDistribution;
  /** 时长分布对比 */
  playtimeDistribution: PlaytimeDistribution;
}

/** 被对比的游戏条目 */
export interface ComparedGame {
  appid: number;
  name: string;
  /** 我的游戏时长（分钟） */
  myPlaytime: number;
  /** 好友的游戏时长（分钟） */
  friendPlaytime: number;
  /** 游戏价格（分） */
  price: number;
  /** 游戏图标 */
  iconUrl: string;
  /** 时长差异（正数表示我玩得多） */
  playtimeDiff: number;
}

/** 对比统计摘要 */
export interface CompareStats {
  /** 共同游戏数 */
  sharedCount: number;
  /** 我独有游戏数 */
  myOnlyCount: number;
  /** 好友独有游戏数 */
  friendOnlyCount: number;
  /** 游戏库重叠度 (0-1) */
  overlapRate: number;
  /** 我的总游戏价值（分） */
  myTotalValue: number;
  /** 好友的总游戏价值（分） */
  friendTotalValue: number;
  /** 价值差异（分，正数表示我更贵） */
  valueDiff: number;
  /** 我的总游戏时长（分钟） */
  myTotalPlaytime: number;
  /** 好友的总游戏时长（分钟） */
  friendTotalPlaytime: number;
  /** 时长差异（分钟，正数表示我玩得多） */
  playtimeDiff: number;
  /** 共同游戏总价值（分） */
  sharedValue: number;
  /** 共同游戏价值占比 */
  sharedValueRate: number;
}

/** 游戏类型对比 */
export interface GenreComparison {
  genre: string;
  myCount: number;
  friendCount: number;
  sharedCount: number;
}

/** 价值分布对比 */
export interface ValueDistribution {
  ranges: string[];
  myCounts: number[];
  friendCounts: number[];
}

/** 时长分布对比 */
export interface PlaytimeDistribution {
  ranges: string[];
  myCounts: number[];
  friendCounts: number[];
}

/** 价格记录（从 PriceStore 获取） */
export interface PriceInfo {
  appId: number;
  /** 当前价格（分） */
  currentPrice: number;
  /** 原价（分） */
  originalPrice: number;
  /** 折扣百分比 */
  discountPercent: number;
}

// ═══════════════════════════════════════════════════════
// 缓存管理
// ═══════════════════════════════════════════════════════

const CACHE_KEY = 'friend-game-library-cache';
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24小时

interface CacheEntry {
  library: FriendGameLibrary;
  timestamp: number;
}

function getCache(): Map<string, CacheEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return new Map();
    const entries = JSON.parse(raw) as [string, CacheEntry][];
    return new Map(entries);
  } catch {
    return new Map();
  }
}

function setCache(cache: Map<string, CacheEntry>): void {
  try {
    const entries = Array.from(cache.entries());
    localStorage.setItem(CACHE_KEY, JSON.stringify(entries));
  } catch {
    // 缓存写入失败，忽略
  }
}

function getCachedLibrary(steamid: string): FriendGameLibrary | null {
  const cache = getCache();
  const entry = cache.get(steamid);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL) {
    cache.delete(steamid);
    setCache(cache);
    return null;
  }
  return entry.library;
}

function setCachedLibrary(library: FriendGameLibrary): void {
  const cache = getCache();
  cache.set(library.steamid, {
    library,
    timestamp: Date.now(),
  });
  // 限制缓存大小
  if (cache.size > 50) {
    const oldest = Array.from(cache.entries())
      .sort((a, b) => a[1].timestamp - b[1].timestamp)
      .slice(0, cache.size - 50)
      .map(([key]) => key);
    oldest.forEach((key) => cache.delete(key));
  }
  setCache(cache);
}

export function clearCompareCache(): void {
  localStorage.removeItem(CACHE_KEY);
}

// ═══════════════════════════════════════════════════════
// Steam API 数据获取（通过 SteamClient）
// ═══════════════════════════════════════════════════════

/**
 * 构建游戏图标 URL
 */
function buildIconUrl(appid: number, iconHash: string): string {
  if (iconHash) {
    return `https://media.steampowered.com/steamcommunity/public/images/apps/${appid}/${iconHash}.jpg`;
  }
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`;
}

/**
 * 将 SteamOwnedGame 转换为 FriendGameInfo
 */
function toFriendGameInfo(game: SteamOwnedGame): FriendGameInfo {
  return {
    appid: game.appid,
    name: game.name,
    playtimeForever: game.playtime_forever || 0,
    playtime2Weeks: game.playtime_2weeks || 0,
    iconUrl: buildIconUrl(game.appid, game.img_icon_url || ''),
    rtimeLastPlayed: game.rtime_last_played || 0,
  };
}

/**
 * 获取好友的游戏库
 *
 * 通过 SteamClient 获取指定用户的游戏列表。
 * SteamClient 内部会依次尝试：
 * 1. IPlayerService/GetOwnedGames API（传输层感知，支持 Tauri/Web 双模式）
 * 2. Steam Community XML API（降级方案）
 * 3. Steam Community 页面抓取（最后手段）
 *
 * 优先使用缓存数据，缓存过期则重新获取。
 *
 * @param steamid 好友的 Steam ID
 * @param steamClient SteamClient 实例（提供 API 访问和传输层支持）
 * @param displayName 好友昵称（可选，用于显示）
 * @returns 好友游戏库信息
 */
export async function fetchFriendGameLibrary(
  steamid: string,
  steamClient: SteamClient,
  displayName?: string,
): Promise<FriendGameLibrary> {
  // 检查缓存
  const cached = getCachedLibrary(steamid);
  if (cached) {
    console.log(`[FriendCompare] 使用缓存数据: ${steamid} (${cached.totalGames} 款游戏)`);
    return cached;
  }

  console.log(`[FriendCompare] 从 SteamClient 获取游戏库: ${steamid}`);

  let games: FriendGameInfo[] = [];
  let isPrivate = false;
  let fetchError: string | undefined;
  let method = 'none';

  try {
    const result = await steamClient.getFriendOwnedGames(steamid);
    method = result.method;

    if (result.games.length > 0) {
      games = result.games.map(toFriendGameInfo);
      isPrivate = false;
      console.log(`[FriendCompare] 成功获取 ${steamid} 的游戏库 (${method}, ${games.length} 款游戏)`);
    } else {
      isPrivate = true;
      fetchError = result.isPrivate ? '游戏库为私密状态' : '无法获取游戏列表';
    }
  } catch (err) {
    isPrivate = true;
    fetchError = `获取失败: ${err instanceof Error ? err.message : '未知错误'}`;
    console.warn(`[FriendCompare] 获取 ${steamid} 游戏库失败:`, err);
  }

  const library: FriendGameLibrary = {
    steamid,
    displayName: displayName || `玩家 ${steamid.slice(-6)}`,
    games,
    totalGames: games.length,
    fetchedAt: Date.now(),
    isPrivate,
    fetchError: isPrivate ? fetchError : undefined,
  };

  // 写入缓存
  if (!isPrivate) {
    setCachedLibrary(library);
  }

  return library;
}

/**
 * 批量获取多个好友的游戏库
 */
export async function fetchMultipleFriendLibraries(
  friends: Array<{ steamid: string; displayName: string }>,
  steamClient: SteamClient,
  onProgress?: (done: number, total: number) => void,
): Promise<FriendGameLibrary[]> {
  const results: FriendGameLibrary[] = [];
  for (let i = 0; i < friends.length; i++) {
    const friend = friends[i];
    try {
      const library = await fetchFriendGameLibrary(friend.steamid, steamClient, friend.displayName);
      results.push(library);
    } catch (err) {
      console.warn(`[FriendCompare] 获取 ${friend.displayName} 的游戏库失败:`, err);
      results.push({
        steamid: friend.steamid,
        displayName: friend.displayName,
        games: [],
        totalGames: 0,
        fetchedAt: Date.now(),
        isPrivate: true,
      });
    }
    onProgress?.(i + 1, friends.length);
    // 避免请求过快
    if (i < friends.length - 1) {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  return results;
}

// ═══════════════════════════════════════════════════════
// 对比分析核心算法
// ═══════════════════════════════════════════════════════

/**
 * 执行好友游戏库对比分析
 *
 * @param myGames 当前用户的游戏列表
 * @param myPlaytimeMap 当前用户的游戏时长 Map<appid, minutes>
 * @param priceMap 价格信息 Map<appid, priceInCents>
 * @param friendLibrary 好友的游戏库
 * @returns 完整的对比分析结果
 */
export function compareGameLibraries(
  myGames: Array<{ appid: number; name: string; playtimeForever?: number; iconUrl?: string }>,
  myPlaytimeMap: Map<number, number>,
  priceMap: Map<number, number>,
  friendLibrary: FriendGameLibrary,
): CompareResult {
  // 构建我的游戏 Map
  const myGameMap = new Map<number, { name: string; playtime: number; price: number; iconUrl: string }>();
  for (const game of myGames) {
    const playtime = myPlaytimeMap.get(game.appid) ?? game.playtimeForever ?? 0;
    const price = priceMap.get(game.appid) ?? 0;
    myGameMap.set(game.appid, {
      name: game.name,
      playtime,
      price,
      iconUrl: game.iconUrl || '',
    });
  }

  // 构建好友游戏 Map
  const friendGameMap = new Map<number, { name: string; playtime: number; price: number; iconUrl: string }>();
  for (const game of friendLibrary.games) {
    const price = priceMap.get(game.appid) ?? 0;
    friendGameMap.set(game.appid, {
      name: game.name,
      playtime: game.playtimeForever,
      price,
      iconUrl: game.iconUrl,
    });
  }

  // 分类游戏
  const sharedGames: ComparedGame[] = [];
  const myOnlyGames: ComparedGame[] = [];
  const friendOnlyGames: ComparedGame[] = [];

  // 遍历我的游戏
  for (const [appid, myGame] of myGameMap) {
    const friendGame = friendGameMap.get(appid);
    if (friendGame) {
      // 共同游戏
      sharedGames.push({
        appid,
        name: myGame.name,
        myPlaytime: myGame.playtime,
        friendPlaytime: friendGame.playtime,
        price: myGame.price,
        iconUrl: myGame.iconUrl || friendGame.iconUrl,
        playtimeDiff: myGame.playtime - friendGame.playtime,
      });
    } else {
      // 我独有的游戏
      myOnlyGames.push({
        appid,
        name: myGame.name,
        myPlaytime: myGame.playtime,
        friendPlaytime: 0,
        price: myGame.price,
        iconUrl: myGame.iconUrl,
        playtimeDiff: myGame.playtime,
      });
    }
  }

  // 遍历好友游戏，找好友独有的
  for (const [appid, friendGame] of friendGameMap) {
    if (!myGameMap.has(appid)) {
      friendOnlyGames.push({
        appid,
        name: friendGame.name,
        myPlaytime: 0,
        friendPlaytime: friendGame.playtime,
        price: friendGame.price,
        iconUrl: friendGame.iconUrl,
        playtimeDiff: -friendGame.playtime,
      });
    }
  }

  // 计算统计
  const myTotalValue = Array.from(myGameMap.values()).reduce((sum, g) => sum + g.price, 0);
  const friendTotalValue = Array.from(friendGameMap.values()).reduce((sum, g) => sum + g.price, 0);
  const myTotalPlaytime = Array.from(myGameMap.values()).reduce((sum, g) => sum + g.playtime, 0);
  const friendTotalPlaytime = Array.from(friendGameMap.values()).reduce((sum, g) => sum + g.playtime, 0);
  const sharedValue = sharedGames.reduce((sum, g) => sum + g.price, 0);
  const totalUnique = myGameMap.size + friendGameMap.size - sharedGames.length;

  const stats: CompareStats = {
    sharedCount: sharedGames.length,
    myOnlyCount: myOnlyGames.length,
    friendOnlyCount: friendOnlyGames.length,
    overlapRate: totalUnique > 0 ? sharedGames.length / totalUnique : 0,
    myTotalValue,
    friendTotalValue,
    valueDiff: myTotalValue - friendTotalValue,
    myTotalPlaytime,
    friendTotalPlaytime,
    playtimeDiff: myTotalPlaytime - friendTotalPlaytime,
    sharedValue,
    sharedValueRate: myTotalValue > 0 ? sharedValue / myTotalValue : 0,
  };

  // 价值分布对比
  const valueDistribution = computeValueDistribution(myGameMap, friendGameMap);

  // 时长分布对比
  const playtimeDistribution = computePlaytimeDistribution(myGameMap, friendGameMap);

  return {
    friend: {
      steamid: friendLibrary.steamid,
      displayName: friendLibrary.displayName,
    },
    myLibrary: {
      totalGames: myGameMap.size,
      totalValue: myTotalValue,
      totalPlaytime: myTotalPlaytime,
    },
    friendLibrary: {
      totalGames: friendGameMap.size,
      totalValue: friendTotalValue,
      totalPlaytime: friendTotalPlaytime,
    },
    sharedGames,
    myOnlyGames,
    friendOnlyGames,
    stats,
    genreComparison: [],
    valueDistribution,
    playtimeDistribution,
  };
}

/**
 * 计算价值分布
 */
function computeValueDistribution(
  myMap: Map<number, { price: number }>,
  friendMap: Map<number, { price: number }>,
): ValueDistribution {
  const ranges = [
    '免费',
    '1-30元',
    '31-60元',
    '61-100元',
    '101-200元',
    '200元以上',
  ];
  const myCounts = [0, 0, 0, 0, 0, 0];
  const friendCounts = [0, 0, 0, 0, 0, 0];

  function categorize(price: number): number {
    if (price <= 0) return 0;
    if (price <= 3000) return 1;
    if (price <= 6000) return 2;
    if (price <= 10000) return 3;
    if (price <= 20000) return 4;
    return 5;
  }

  for (const [, game] of myMap) {
    myCounts[categorize(game.price)]++;
  }
  for (const [, game] of friendMap) {
    friendCounts[categorize(game.price)]++;
  }

  return { ranges, myCounts, friendCounts };
}

/**
 * 计算时长分布
 */
function computePlaytimeDistribution(
  myMap: Map<number, { playtime: number }>,
  friendMap: Map<number, { playtime: number }>,
): PlaytimeDistribution {
  const ranges = [
    '未游玩',
    '1-10小时',
    '11-50小时',
    '51-100小时',
    '101-500小时',
    '500小时以上',
  ];
  const myCounts = [0, 0, 0, 0, 0, 0];
  const friendCounts = [0, 0, 0, 0, 0, 0];

  function categorize(minutes: number): number {
    if (minutes <= 0) return 0;
    if (minutes <= 600) return 1;
    if (minutes <= 3000) return 2;
    if (minutes <= 6000) return 3;
    if (minutes <= 30000) return 4;
    return 5;
  }

  for (const [, game] of myMap) {
    myCounts[categorize(game.playtime)]++;
  }
  for (const [, game] of friendMap) {
    friendCounts[categorize(game.playtime)]++;
  }

  return { ranges, myCounts, friendCounts };
}

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

/**
 * 格式化价格（分 → 元）
 */
export function formatPrice(cents: number): string {
  if (cents <= 0) return '免费';
  return `¥${(cents / 100).toFixed(2)}`;
}

/**
 * 格式化时长（分钟 → 可读字符串）
 */
export function formatPlaytime(minutes: number): string {
  if (minutes <= 0) return '未游玩';
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours < 24) return mins > 0 ? `${hours} 小时 ${mins} 分` : `${hours} 小时`;
  const days = Math.floor(hours / 24);
  const remainHours = hours % 24;
  return `${days} 天 ${remainHours} 小时`;
}

/**
 * 格式化百分比
 */
export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}
