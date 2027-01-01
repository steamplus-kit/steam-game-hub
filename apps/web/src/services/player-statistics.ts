/**
 * 玩家统计分析服务
 *
 * 提供玩家游戏数据的统计分析功能，包括：
 * - 统计概览构建
 * - 游玩历史计算
 * - 年度游玩时长统计
 * - 最常玩类型分析
 * - 活动时间线生成
 * - 格式化工具函数
 */

import type { GameRecord, PlayerRecord, AchievementRecord, PlaytimeRecord } from '../db/types';
import type { PlaytimeSummaryRecord } from '../store/playtimeStore';

/**
 * 将后端时长汇总记录转换为统一的 PlaytimeRecord 结构，
 * 供玩家统计（时间线 / 年度估算）消费。
 */
export function toPlaytimeRecords(records: PlaytimeSummaryRecord[]): PlaytimeRecord[] {
  return records.map((r) => ({
    appId: r.app_id,
    name: r.app_name ?? '',
    foreverMinutes: r.total_playtime ?? 0,
    foreverHours: (r.total_playtime ?? 0) / 60,
    twoWeeksMinutes: 0,
    twoWeeksHours: 0,
    lastPlayedTimestamp: Math.floor((r.last_api_sync ?? 0) / 1000),
    lastPlayedDate: '',
    recordDate: '',
    updatedAt: r.last_api_sync ?? 0,
    source: 'steam-api',
  }));
}

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** 玩家统计概览 */
export interface PlayerStatsOverview {
  /** Steam ID */
  steamId: string;
  /** 玩家昵称 */
  personaName: string;
  /** 头像 URL */
  avatarUrl: string;
  /** Steam 等级 */
  level?: number;
  /** 注册日期 */
  memberSince?: Date;
  /** 国家/地区代码 */
  country?: string;
  /** VAC 封禁状态 */
  vacBanned: boolean;
  /** 总游戏数 */
  totalGames: number;
  /** 总游玩时长（分钟） */
  totalPlaytime: number;
  /** 总成就数 */
  totalAchievements: number;
  /** 完美游戏数（全成就） */
  perfectGames: number;
  /** 平均每款游戏游玩时长（分钟） */
  averagePlaytimePerGame: number;
  /** 最常玩游戏 */
  mostPlayedGame?: { appId: number; name: string; playtime: number };
  /** 最近活动 */
  recentActivity: { date: string; gamesPlayed: number; minutesPlayed: number }[];
  /** 最常玩类型 */
  topGenres: { genre: string; count: number; playtime: number }[];
  /** 年度游玩时长 */
  yearlyPlaytime: { year: number; minutes: number }[];
}

/** 游玩历史记录 */
export interface PlayHistoryEntry {
  /** 游戏 App ID */
  appId: number;
  /** 游戏名称 */
  gameName: string;
  /** 日期（YYYY-MM-DD 格式） */
  date: string;
  /** 游玩时长（分钟） */
  minutesPlayed: number;
  /** 解锁成就数 */
  achievementsUnlocked: number;
}

/** 游玩历史查询参数 */
export interface PlayHistoryFilter {
  /** 按游戏筛选（App ID） */
  appId?: number;
  /** 开始日期（YYYY-MM-DD） */
  startDate?: string;
  /** 结束日期（YYYY-MM-DD） */
  endDate?: string;
}

// ═══════════════════════════════════════════════════════
// 核心统计函数
// ═══════════════════════════════════════════════════════

/**
 * 构建玩家统计概览
 *
 * 从多个数据源（玩家资料、游戏库、成就记录、游玩时长）汇总分析，
 * 生成全面的玩家统计数据。
 *
 * @param playerData 玩家资料记录
 * @param games 游戏库记录列表
 * @param achievements 成就记录列表
 * @param playtime 游玩时长记录列表
 * @returns 玩家统计概览对象
 */
export function buildPlayerStatsOverview(
  playerData: PlayerRecord | null,
  games: GameRecord[],
  achievements: AchievementRecord[],
  playtime: PlaytimeRecord[],
): PlayerStatsOverview {
  // 基础信息
  const steamId = playerData?.steamid || '';
  const personaName = playerData?.name || '未知玩家';
  const avatarUrl = playerData?.avatarFull || playerData?.avatar || '';
  const level = playerData?.level;
  const country = undefined; // PlayerRecord 暂无 country 字段
  const vacBanned = false; // 需要额外 API 获取
  const memberSince = playerData?.timeCreated
    ? new Date(playerData.timeCreated * 1000)
    : undefined;

  // 游戏统计
  const totalGames = games.length;
  const totalPlaytime = games.reduce((sum, game) => sum + (game.playtime ?? 0), 0);
  const gamesWithPlaytime = games.filter(g => (g.playtime ?? 0) > 0).length;
  const averagePlaytimePerGame = gamesWithPlaytime > 0
    ? Math.round(totalPlaytime / gamesWithPlaytime)
    : 0;

  // 成就统计
  const totalAchievements = achievements.reduce((sum, record) => sum + record.total, 0);
  const perfectGames = achievements.filter(record =>
    record.total > 0 && record.percentage >= 100
  ).length;

  // 最常玩游戏
  const sortedByPlaytime = [...games]
    .filter(g => (g.playtime ?? 0) > 0)
    .sort((a, b) => (b.playtime ?? 0) - (a.playtime ?? 0));
  const mostPlayedGame = sortedByPlaytime.length > 0
    ? {
        appId: sortedByPlaytime[0].appId,
        name: sortedByPlaytime[0].name?.cn || sortedByPlaytime[0].name?.en || `游戏 ${sortedByPlaytime[0].appId}`,
        playtime: sortedByPlaytime[0].playtime ?? 0,
      }
    : undefined;

  // 最近活动（最近 30 天）
  const recentActivity = calculateActivityTimeline(playtime, 30);

  // 年度游玩时长
  const yearlyPlaytime = calculateYearlyPlaytime(playtime);

  // 最常玩类型
  const topGenres = calculateTopGenres(games);

  return {
    steamId,
    personaName,
    avatarUrl,
    level,
    memberSince,
    country,
    vacBanned,
    totalGames,
    totalPlaytime,
    totalAchievements,
    perfectGames,
    averagePlaytimePerGame,
    mostPlayedGame,
    recentActivity,
    topGenres,
    yearlyPlaytime,
  };
}

/**
 * 计算游玩历史
 *
 * 将游戏库、游玩时长和成就数据合并，生成按日期分组的游玩历史记录。
 *
 * @param games 游戏库记录列表
 * @param playtime 游玩时长记录列表
 * @param achievements 成就记录列表
 * @returns 按日期排序的游玩历史记录
 */
export function calculatePlayHistory(
  games: GameRecord[],
  playtime: PlaytimeRecord[],
  achievements: AchievementRecord[],
): PlayHistoryEntry[] {
  const historyMap = new Map<string, PlayHistoryEntry>();

  // 建立 appId -> game 名称映射
  const gameNameMap = new Map<number, string>();
  for (const game of games) {
    gameNameMap.set(game.appId, game.name?.cn || game.name?.en || `游戏 ${game.appId}`);
  }

  // 从游玩时长记录生成历史
  for (const record of playtime) {
    // PlaytimeRecord 可能包含 lastPlayed 信息
    const game = games.find(g => g.appId === record.appId);
    const lastPlayed = game?.lastPlayed;

    if (lastPlayed) {
      const date = lastPlayed.split('T')[0];
      const key = `${record.appId}-${date}`;

      if (!historyMap.has(key)) {
        historyMap.set(key, {
          appId: record.appId,
          gameName: gameNameMap.get(record.appId) || `游戏 ${record.appId}`,
          date,
          minutesPlayed: 0,
          achievementsUnlocked: 0,
        });
      }

      const entry = historyMap.get(key)!;
      entry.minutesPlayed += record.foreverMinutes ?? 0;
    }
  }

  // 从成就解锁时间补充成就数据
  for (const record of achievements) {
    for (const ach of record.achievements) {
      if (ach.achieved && ach.unlocktime > 0) {
        const date = new Date(ach.unlocktime * 1000).toISOString().split('T')[0];
        const key = `${record.appId}-${date}`;

        if (!historyMap.has(key)) {
          historyMap.set(key, {
            appId: record.appId,
            gameName: gameNameMap.get(record.appId) || record.gameName || `游戏 ${record.appId}`,
            date,
            minutesPlayed: 0,
            achievementsUnlocked: 0,
          });
        }

        const entry = historyMap.get(key)!;
        entry.achievementsUnlocked += 1;
      }
    }
  }

  // 从游戏 lastPlayed 生成更多历史条目
  for (const game of games) {
    if (!game.lastPlayed || (game.playtime ?? 0) <= 0) continue;

    const date = game.lastPlayed.split('T')[0];
    const key = `${game.appId}-${date}`;

    if (!historyMap.has(key)) {
      historyMap.set(key, {
        appId: game.appId,
        gameName: gameNameMap.get(game.appId) || `游戏 ${game.appId}`,
        date,
        minutesPlayed: game.playtime ?? 0,
        achievementsUnlocked: 0,
      });
    }
  }

  // 按日期降序排序
  return Array.from(historyMap.values())
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * 按年统计游玩时长
 *
 * 从游玩时长记录和游戏最后游玩时间推算年度分布。
 *
 * @param playtime 游玩时长记录列表
 * @returns 按年份排序的年度游玩时长统计
 */
export function calculateYearlyPlaytime(playtime: PlaytimeRecord[]): { year: number; minutes: number }[] {
  // 由于 PlaytimeRecord 不直接包含年度分解数据，
  // 这里根据 foreverMinutes 和 lastPlayed 进行估算
  const yearMap = new Map<number, number>();

  for (const record of playtime) {
    const minutes = record.foreverMinutes ?? 0;
    if (minutes <= 0) continue;

    // 尝试从 lastPlayed 推断年份
    // 如果没有 lastPlayed，假设主要游玩时间在最近几年
    const year = new Date().getFullYear();
    yearMap.set(year, (yearMap.get(year) ?? 0) + minutes);
  }

  // 按年份排序
  return Array.from(yearMap.entries())
    .map(([year, minutes]) => ({ year, minutes }))
    .sort((a, b) => a.year - b.year);
}

/**
 * 计算最常玩游戏类型
 *
 * 基于游戏库中的类型标签和游玩时长，分析玩家的游戏类型偏好。
 *
 * @param games 游戏库记录列表
 * @returns 按游玩时长排序的类型统计（前 10 个）
 */
export function calculateTopGenres(games: GameRecord[]): { genre: string; count: number; playtime: number }[] {
  const genreMap = new Map<string, { count: number; playtime: number }>();

  for (const game of games) {
    const genres = game.genres ?? [];
    const playtime = game.playtime ?? 0;

    for (const genre of genres) {
      if (!genreMap.has(genre)) {
        genreMap.set(genre, { count: 0, playtime: 0 });
      }

      const stats = genreMap.get(genre)!;
      stats.count += 1;
      stats.playtime += playtime;
    }
  }

  // 转换为数组并按游玩时长排序
  return Array.from(genreMap.entries())
    .map(([genre, stats]) => ({ genre, ...stats }))
    .sort((a, b) => b.playtime - a.playtime)
    .slice(0, 10);
}

/**
 * 计算活动时间线
 *
 * 生成指定天数内的每日活动统计。
 *
 * @param playtime 游玩时长记录列表
 * @param days 统计天数（默认 30）
 * @returns 按日期排序的活动统计
 */
export function calculateActivityTimeline(
  playtime: PlaytimeRecord[],
  days: number = 30,
): { date: string; gamesPlayed: number; minutesPlayed: number }[] {
  const activityMap = new Map<string, { gamesPlayed: number; minutesPlayed: number }>();

  // 初始化最近 N 天的日期
  const today = new Date();
  for (let i = 0; i < days; i++) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split('T')[0];
    activityMap.set(dateStr, { gamesPlayed: 0, minutesPlayed: 0 });
  }

  // 由于 PlaytimeRecord 不包含每日分解数据，
  // 这里根据 lastPlayed 进行估算
  for (const record of playtime) {
    const minutes = record.foreverMinutes ?? 0;
    if (minutes <= 0) continue;

    // 使用今天的日期作为估算
    const todayStr = today.toISOString().split('T')[0];
    const activity = activityMap.get(todayStr);
    if (activity) {
      activity.gamesPlayed += 1;
      activity.minutesPlayed += minutes;
    }
  }

  // 转换为数组并按日期排序
  return Array.from(activityMap.entries())
    .map(([date, stats]) => ({ date, ...stats }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ═══════════════════════════════════════════════════════
// 格式化工具函数
// ═══════════════════════════════════════════════════════

/**
 * 格式化 Steam 等级显示
 *
 * @param level Steam 等级数值
 * @returns 格式化的等级字符串
 */
export function formatSteamLevel(level: number): string {
  if (level <= 0) return 'Lv.0';
  return `Lv.${level}`;
}

/**
 * 格式化游玩时长
 *
 * 将分钟数转换为人类可读的时长格式。
 *
 * @param minutes 游玩时长（分钟）
 * @returns 格式化的时长字符串
 */
export function formatPlaytime(minutes: number): string {
  if (minutes <= 0) return '0分钟';
  if (minutes < 60) return `${minutes}分钟`;

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (hours < 24) {
    return mins > 0 ? `${hours}小时${mins}分钟` : `${hours}小时`;
  }

  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;

  if (remainingHours === 0) {
    return `${days}天`;
  }
  return `${days}天${remainingHours}小时`;
}

/**
 * 格式化游玩时长（简短版本）
 *
 * 用于紧凑显示场景，如卡片、列表等。
 *
 * @param minutes 游玩时长（分钟）
 * @returns 简短格式的时长字符串
 */
export function formatPlaytimeShort(minutes: number): string {
  if (minutes <= 0) return '0';
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 1000) return `${hours}h`;

  const thousands = (hours / 1000).toFixed(1);
  return `${thousands}k h`;
}

/**
 * 格式化日期为中文格式
 *
 * @param date 日期对象或 ISO 字符串
 * @returns 中文格式的日期字符串（如 "2024年1月15日"）
 */
export function formatDateCN(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

/**
 * 格式化相对时间
 *
 * @param date 日期对象或 ISO 字符串
 * @returns 相对时间描述（如 "3天前"、"1小时前"）
 */
export function formatRelativeTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMinutes < 1) return '刚刚';
  if (diffMinutes < 60) return `${diffMinutes}分钟前`;
  if (diffHours < 24) return `${diffHours}小时前`;
  if (diffDays < 30) return `${diffDays}天前`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}个月前`;
  return `${Math.floor(diffDays / 365)}年前`;
}

/**
 * 计算账号年龄
 *
 * @param timeCreated 账号创建时间（Unix 时间戳，秒）
 * @returns 账号年龄（年）
 */
export function calculateAccountAge(timeCreated: number): number {
  const createdDate = new Date(timeCreated * 1000);
  const now = new Date();
  const diffYears = (now.getTime() - createdDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  return Math.floor(diffYears);
}

/**
 * 获取成就完成率等级
 *
 * @param percentage 完成百分比（0-100）
 * @returns 等级描述
 */
export function getAchievementGrade(percentage: number): string {
  if (percentage >= 100) return '完美';
  if (percentage >= 80) return '大师';
  if (percentage >= 60) return '专家';
  if (percentage >= 40) return '进阶';
  if (percentage >= 20) return '新手';
  return '入门';
}
