/**
 * 成就同步核心逻辑
 *
 * 从 achievement-sync.ts 提取的纯逻辑层，不引入任何 store 或 db 依赖。
 * SteamClient 通过参数注入（使用 SteamClientLike 接口）。
 *
 * 数据获取策略（参考 SteamAchievementManager 的双 API 调用模式）：
 * 1. GetSchemaForGame — 获取成就定义（图标、描述、隐藏状态）
 * 2. GetPlayerAchievements — 获取玩家解锁状态
 * 3. GetGlobalAchievementPercentages — 获取全球完成率（可选）
 * 4. 合并三者数据为 AchievementRecord
 *
 * 限流策略：
 * - 并发池模式，默认 3 路并发，批次间 100ms 间隔
 * - 检测 429 限流时自动降级到串行 + 增大延迟
 * - 失败的游戏跳过，不阻塞整体流程
 */

import type {
  SteamClientLike,
  AchievementEntryLike,
  AchievementRecordLike,
  AchievementSyncProgress,
  AchievementSyncCandidate,
} from './types.js';

// ═══ 常量 ═══

/** 默认并发数（Steam API 约 10 req/s，每游戏 2~3 次调用，并发 3 ≈ 6~9 req/s） */
const DEFAULT_CONCURRENCY = 3;

/** 批次间延迟（ms） */
const BATCH_DELAY_MS = 100;

/** 限流降级后的串行延迟（ms） */
const THROTTLED_DELAY_MS = 500;

/** 默认批量同步上限（0 表示不限制） */
const DEFAULT_MAX_GAMES = 0;

/** Steam 成就图标 CDN 基础 URL */
const STEAM_CDN_BASE = 'https://cdn.steamstatic.com/steamcommunity/public/images';

/** 增量同步：判定"陈旧"的天数阈值 */
const STALE_DAYS_DEFAULT = 7;

// ═══ 类型 ═══

/** 同步选项 */
export interface AchievementSyncOptions {
  /** 同步语言（默认 schinese） */
  language?: string;
  /** 最大同步游戏数（默认不限制） */
  maxGames?: number;
  /** 是否获取全球完成率（额外 API 调用，默认 false） */
  includeGlobalPercent?: boolean;
  /** 最大并发数（默认 3） */
  concurrency?: number;
  /** 进度回调 */
  onProgress?: (progress: AchievementSyncProgress) => void;
  /** 实时记录回调 — 每成功获取一个游戏的成就数据时立即调用，用于边获取边保存 */
  onRecord?: (record: AchievementRecordLike) => void;
  /** 是否只同步未同步过的游戏（默认 false，即全量重新同步） */
  onlyNew?: boolean;
}

/** 单个游戏的成就同步结果 */
export interface GameAchievementResult {
  appId: number;
  record: AchievementRecordLike | null;
  error?: string;
}

// ═══ 辅助函数 ═══

/**
 * 构建成就图标 URL
 *
 * 参考 SteamAchievementManager 的图标 URL 构造逻辑：
 * - Schema API 返回的 icon/icongray 已经是完整 URL
 * - 如果是相对路径或哈希值，使用 Steam CDN 拼接
 */
function resolveIconUrl(icon: string | undefined, appId: number): string {
  if (!icon) return '';
  // 已经是完整 URL
  if (icon.startsWith('http://') || icon.startsWith('https://')) return icon;
  // 可能是哈希值，拼接 CDN
  return `${STEAM_CDN_BASE}/apps/${appId}/${icon}`;
}

/**
 * 延迟指定毫秒
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ═══ 核心同步逻辑 ═══

/**
 * 同步单个游戏的成就数据
 *
 * 合并 GetSchemaForGame 和 GetPlayerAchievements 的数据，
 * 生成完整的 AchievementRecordLike。
 *
 * @param client SteamClientLike 实例（通过参数注入）
 * @param appId 游戏 App ID
 * @param gameName 游戏名称（用于记录）
 * @param language 语言代码
 * @param includeGlobalPercent 是否获取全球完成率
 * @returns 成就记录或错误
 */
export async function syncGameAchievements(
  client: SteamClientLike,
  appId: number,
  gameName: string,
  language: string = 'schinese',
  includeGlobalPercent: boolean = false,
): Promise<GameAchievementResult> {
  try {
    // 1. 获取玩家成就状态
    const playerAch = await client.getPlayerAchievements(appId, language);
    if (!playerAch.success || !playerAch.achievements || playerAch.achievements.length === 0) {
      // 无成就/无统计数据的游戏，静默跳过（不视为错误）
      return { appId, record: null };
    }

    // 2. 获取成就 Schema（图标、描述、隐藏状态）
    let schema: Awaited<ReturnType<typeof client.getSchemaForGame>> | null = null;
    try {
      schema = await client.getSchemaForGame(appId, language);
    } catch {
      // Schema 获取失败不影响整体，使用基础数据
    }

    // 3. 获取全球完成率（可选）
    let globalPercents: Map<string, number> | null = null;
    if (includeGlobalPercent) {
      try {
        const globals = await client.getGlobalAchievementPercentages(appId);
        globalPercents = new Map(globals.map((g) => [g.name, g.percent]));
      } catch {
        // 全球数据获取失败不影响整体
      }
    }

    // 4. 构建 Schema 查找表
    const schemaMap = new Map<
      string,
      { displayName: string; description: string; hidden: boolean; icon: string; icongray: string }
    >();

    if (schema?.availableGameStats?.achievements) {
      for (const ach of schema.availableGameStats.achievements) {
        schemaMap.set(ach.name, {
          displayName: ach.displayName || ach.name,
          description: ach.description || '',
          hidden: ach.hidden === 1,
          icon: resolveIconUrl(ach.icon, appId),
          icongray: resolveIconUrl(ach.icongray, appId),
        });
      }
    }

    // 5. 合并数据为 AchievementEntryLike 列表
    const achievements: AchievementEntryLike[] = playerAch.achievements.map((pa) => {
      const schemaInfo = schemaMap.get(pa.apiname);
      return {
        apiname: pa.apiname,
        displayName: schemaInfo?.displayName || pa.name || pa.apiname,
        description: schemaInfo?.description || pa.description || '',
        hidden: schemaInfo?.hidden ?? false,
        icon: schemaInfo?.icon || '',
        icongray: schemaInfo?.icongray || '',
        achieved: pa.achieved === 1,
        unlocktime: pa.unlocktime,
        globalPercent: globalPercents?.get(pa.apiname),
      };
    });

    // 6. 计算统计
    const total = achievements.length;
    const unlocked = achievements.filter((a) => a.achieved).length;
    const percentage = total > 0 ? (unlocked / total) * 100 : 0;

    // 7. 使用实际的游戏名称（来自 API 响应）
    const actualGameName = playerAch.gameName || gameName;

    const record: AchievementRecordLike = {
      appId,
      name: actualGameName,
      unlocked,
      unlocktime: achievements
        .filter((a) => a.achieved && a.unlocktime > 0)
        .reduce((max, a) => Math.max(max, a.unlocktime), 0),
      globalPercent: percentage,
      total,
      rarity: 0,
      schemaName: actualGameName,
      schemaHidden: false,
      schemaIcon: '',
      schemaIconGray: '',
      syncedAt: Date.now(),
      achievements,
    };

    return { appId, record };
  } catch (err) {
    return {
      appId,
      record: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * 批量同步多个游戏的成就数据（并发池模式）
 *
 * 将候选列表按 concurrency 分批，每批内并发执行，批次间短暂延迟。
 * 检测到 429 限流时自动降级为串行 + 增大延迟。
 *
 * @param client SteamClientLike 实例（通过参数注入）
 * @param games 要同步的游戏列表 [{ appId, name }]
 * @param options 同步选项
 * @returns 同步结果列表
 */
export async function batchSyncAchievements(
  client: SteamClientLike,
  games: { appId: number; name: string }[],
  options: AchievementSyncOptions = {},
): Promise<GameAchievementResult[]> {
  const {
    language = 'schinese',
    maxGames = DEFAULT_MAX_GAMES,
    includeGlobalPercent = false,
    concurrency = DEFAULT_CONCURRENCY,
    onProgress,
    onRecord,
  } = options;

  const targetGames = maxGames > 0 ? games.slice(0, maxGames) : games;
  const total = targetGames.length;
  const results: GameAchievementResult[] = [];

  let completed = 0;
  let throttled = false; // 检测到 429 后降级

  // 分批执行
  // 注意：降级后批次大小会变为 1，步进必须使用实际批次长度，
  // 否则会按初始并发数跳跃，永久漏掉中间的若干游戏。
  for (let i = 0; i < targetGames.length; ) {
    const batchSize = throttled ? 1 : concurrency;
    const batch = targetGames.slice(i, i + batchSize);

    const batchResults = await Promise.all(
      batch.map(async ({ appId, name }) => {
        // 进度回调 — 开始
        onProgress?.({
          appId,
          gameName: name,
          current: completed + 1,
          total,
          stage: 'schema',
        });

        const result = await syncGameAchievements(client, appId, name, language, includeGlobalPercent);

        completed++;

        // 检测 429 限流错误，标记降级
        if (result.error && /429|rate.?limit|too many/i.test(result.error)) {
          throttled = true;
        }

        // 边获取边回调
        if (result.record && onRecord) {
          onRecord(result.record);
        }

        // 进度回调 — 完成
        if (result.error) {
          onProgress?.({
            appId,
            gameName: name,
            current: completed,
            total,
            stage: 'error',
            error: result.error,
          });
        } else if (result.record) {
          onProgress?.({
            appId,
            gameName: name,
            current: completed,
            total,
            stage: 'done',
          });
        }

        return result;
      }),
    );

    results.push(...batchResults);

    // 使用实际批次长度步进，保证限流降级时不会跳过游戏
    i += batch.length;

    // 批次间延迟
    if (i < targetGames.length) {
      await delay(throttled ? THROTTLED_DELAY_MS : BATCH_DELAY_MS);
    }
  }

  return results;
}

/**
 * 构建增量同步候选列表（基于最近游玩记录 + 已同步状态）
 *
 * 三级优先级：
 * - P0：最近两周游玩过（最可能有新成就）
 * - P1：有进度但未全成就（正在攻略中）
 * - P2：距上次同步超过 staleDays 天
 *
 * 排除：已全成就 + 近期无游玩 + 同步不久 → 跳过
 *
 * @param client SteamClientLike（用于调用 getRecentlyPlayedGames）
 * @param ownedGames 拥有的游戏列表
 * @param existingRecords 已同步的成就记录
 * @param options 选项
 * @returns 按优先级排序的候选列表
 */
export async function buildIncrementalCandidates(
  client: SteamClientLike,
  ownedGames: { appid: number; name: string; playtime_forever: number }[],
  existingRecords: AchievementRecordLike[],
  options?: { staleDays?: number },
): Promise<AchievementSyncCandidate[]> {
  const staleDays = options?.staleDays ?? STALE_DAYS_DEFAULT;
  const staleThreshold = Date.now() - staleDays * 86400000;

  // 1. 获取最近游玩列表（P0 来源）
  let recentlyPlayed = new Set<number>();
  try {
    const recent = await client.getRecentlyPlayedGames();
    recentlyPlayed = new Set(recent.games?.map((g) => g.appid) ?? []);
  } catch {
    // API 失败不阻塞，降级到本地数据
  }

  // 2. 构建已同步记录的快速查找
  const recordMap = new Map(existingRecords.map((r) => [r.appId, r]));

  // 3. 筛选候选 + 分配优先级
  const candidates: AchievementSyncCandidate[] = [];

  for (const game of ownedGames) {
    const record = recordMap.get(game.appid);

    // P0: 最近两周游玩过 → 最高优先级
    if (recentlyPlayed.has(game.appid)) {
      candidates.push({ appId: game.appid, name: game.name, priority: 0, reason: 'recently_played' });
      continue;
    }

    // 从未同步过 → 不属于增量范畴，跳过（应走全量同步）
    if (!record) continue;

    // P1: 有进度但未完成 → 高优先级
    if (record.unlocked > 0 && record.unlocked < record.total) {
      candidates.push({ appId: game.appid, name: game.name, priority: 1, reason: 'in_progress' });
      continue;
    }

    // P2: 距上次同步超过 staleDays → 低优先级刷新
    // 兼容 syncedAt（AchievementRecordLike）和 updatedAt（AchievementRecord）
    const syncTime = (record as AchievementRecordLike & { updatedAt?: number }).syncedAt
      ?? (record as AchievementRecordLike & { updatedAt?: number }).updatedAt
      ?? 0;
    if (syncTime < staleThreshold) {
      candidates.push({ appId: game.appid, name: game.name, priority: 2, reason: 'stale' });
    }
    // 已全成就 + 同步不久 + 近期无游玩 → 跳过
  }

  // 4. 按优先级排序（数字越小越优先），同优先级按 appId 排序
  candidates.sort((a, b) => a.priority - b.priority || a.appId - b.appId);

  return candidates;
}

/**
 * 从已拥有游戏列表生成同步候选列表
 *
 * 优先同步有游玩时长的游戏（更可能有成就进度），
 * 然后按 appId 排序保证一致性。
 *
 * @param ownedGames 拥有的游戏列表
 * @param existingSynced 已同步的 appId 集合
 * @param onlyNew 是否只返回未同步过的
 * @returns 候选游戏列表
 */
export function buildSyncCandidates(
  ownedGames: { appid: number; name: string; playtime_forever: number; has_community_visible_stats?: boolean }[],
  existingSynced?: Set<number>,
  onlyNew: boolean = false,
): AchievementSyncCandidate[] {
  let candidates = ownedGames.map((g) => ({
    appId: g.appid,
    name: g.name,
    playtime: g.playtime_forever,
    hasStats: g.has_community_visible_stats ?? true,
  }));

  // 过滤掉没有社区可见统计的游戏（通常没有成就）
  candidates = candidates.filter((g) => g.hasStats);

  // 如果只同步新的，过滤掉已同步的
  if (onlyNew && existingSynced) {
    candidates = candidates.filter((g) => !existingSynced.has(g.appId));
  }

  // 优先同步有游玩时长的（更可能有成就进度），然后按 appId 排序
  candidates.sort((a, b) => {
    // 有游玩时长的优先
    if (a.playtime > 0 && b.playtime === 0) return -1;
    if (a.playtime === 0 && b.playtime > 0) return 1;
    // 同类按游玩时长降序
    if (a.playtime !== b.playtime) return b.playtime - a.playtime;
    // 最后按 appId 排序
    return a.appId - b.appId;
  });

  return candidates.map(({ appId, name }) => ({
    appId,
    name,
    priority: 0,
    reason: 'full_sync',
  }));
}
