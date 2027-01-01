/**
 * 卡牌掉落推断逻辑
 *
 * 基于 GetBadges + GetOwnedGames 数据推断卡牌掉落进度。
 * 由于 Steam Web API 不直接返回剩余卡牌数（需解析社区页面才能精确获取），
 * 本模块采用经验值估算，结果为「估算值」而非精确值。
 *
 * 业务规则来源（参考项目提炼）：
 * - steampak: Steam 商店 categories 含 id=29 (APP_CATEGORY_CARDS) 表示游戏有交易卡牌
 * - Idle Master Extended: 游玩时长 < 2 小时掉卡最快；剩余 1 张时检查频率提升
 * - Steam 官方: 卡牌掉落总数由游戏消费金额决定，集齐一套可合成徽章升 1 级
 *
 * @module card-drop
 */

import type {
  SteamBadge,
  SteamOwnedGame,
  FarmableGame,
  CardDropProgress,
} from '../types/api.js';
// 复用 constants 中的权威定义，避免重复标识符
import { APP_CATEGORY_CARDS } from '../constants/steam.js';
// 重新导出，保持向后兼容（已有外部代码从 card-drop 引入此常量）
export { APP_CATEGORY_CARDS };

// ============================================================
// 经验常量（参数化，便于后续调优）
// ============================================================

/**
 * 平均卡牌掉落间隔（分钟）
 * 来源：Feature PRD 8.3 节，经验值约 30 分钟/张
 */
export const CARD_DROP_INTERVAL_MINUTES = 30;

/**
 * 快速掉卡游玩时长阈值（分钟）
 * 来源：Idle Master Extended — 游玩时长 < 2 小时（120 分钟）掉卡最快
 * 超过此阈值后掉卡速度趋缓
 */
export const FAST_DROP_PLAYTIME_THRESHOLD = 120;

/**
 * 游戏徽章最高等级（经验值）
 * Steam 游戏徽章最高通常为 5 级
 */
export const MAX_BADGE_LEVEL = 5;

/**
 * 游戏卡牌总数默认估算值
 * Steam 游戏卡牌总数通常为 5-15 张，取中位数 8 作为默认估算
 */
export const DEFAULT_TOTAL_CARDS = 8;

/**
 * 每级徽章合成所需卡牌套数
 * 合成 1 级徽章需要集齐 1 套卡牌（即 total_cards 张）
 */
export const CARDS_PER_BADGE_LEVEL = 1;

/**
 * 停滞检测：连续无变化轮询次数阈值
 * 来源：Feature PRD 8.3 节 — 连续 2 次轮询（60 秒）无变化标记为停滞
 */
export const STALL_DETECTION_POLLS = 2;

// ============================================================
// 纯函数：徽章可挂卡判断
// ============================================================

/**
 * 判断徽章是否为游戏徽章（有 appid）
 *
 * GetBadges 返回的徽章包括游戏徽章、社区徽章、活动徽章等。
 * 仅游戏徽章拥有 appid 字段，可用于卡牌挂卡判断。
 *
 * @param badge Steam 徽章数据
 * @returns 是否为游戏徽章
 */
export function isGameBadge(badge: SteamBadge): boolean {
  return typeof badge.appid === 'number' && badge.appid > 0;
}

/**
 * 判断游戏徽章是否仍可挂卡（未满级）
 *
 * 徽章等级达到 MAX_BADGE_LEVEL 视为满级，不再有卡牌掉落。
 *
 * @param badge 游戏徽章数据
 * @returns 是否仍可挂卡
 */
export function isBadgeFarmable(badge: SteamBadge): boolean {
  if (!isGameBadge(badge)) return false;
  return badge.level < MAX_BADGE_LEVEL;
}

// ============================================================
// 纯函数：卡牌掉落进度推断
// ============================================================

/**
 * 估算游戏卡牌总数
 *
 * Steam 每个有卡牌的游戏卡牌总数通常为 5-15 张。
 * 由于 Web API 无法直接获取，使用经验默认值。
 * 若徽章已合成（level > 0），最小不会低于 level 套卡牌的分量。
 *
 * @param badge 游戏徽章（可选，未合成时 badge 为 undefined）
 * @returns 估算的卡牌总数
 */
export function estimateTotalCards(badge: SteamBadge | undefined): number {
  if (badge && badge.level > 0) {
    // 有合成记录时，总数不应低于已合成的套卡数
    return Math.max(DEFAULT_TOTAL_CARDS, badge.level);
  }
  return DEFAULT_TOTAL_CARDS;
}

/**
 * 估算已掉落卡牌数
 *
 * 推断逻辑：
 * 1. 基于游玩时长：快速掉卡阶段（前 2 小时）约每 30 分钟掉 1 张；超过 2 小时后速度减半
 * 2. 基于徽章等级：每合成 1 级徽章至少消耗 total_cards 张卡牌
 * 3. 取两者较大值，确保已合成徽章的卡牌数被正确计入
 * 4. 上限为 total_cards（单套），因为掉落的是单套卡牌
 *
 * @param playtimeForever 总游玩时长（分钟）
 * @param badge 游戏徽章（可选）
 * @param totalCards 卡牌总数估算
 * @returns 估算的已掉落卡牌数
 */
export function estimateCardsDropped(
  playtimeForever: number,
  badge: SteamBadge | undefined,
  totalCards: number,
): number {
  // 基于游玩时长估算（快速掉卡阶段 + 稳定阶段）
  const fastPlaytime = Math.min(playtimeForever, FAST_DROP_PLAYTIME_THRESHOLD);
  const fastDrops = Math.floor(fastPlaytime / CARD_DROP_INTERVAL_MINUTES);
  const remainingPlaytime = Math.max(0, playtimeForever - FAST_DROP_PLAYTIME_THRESHOLD);
  // 超过阈值后掉卡速度减半（经验值）
  const steadyDrops = Math.floor(remainingPlaytime / (CARD_DROP_INTERVAL_MINUTES * 2));
  // 上限为 totalCards（单套卡牌），因为 Steam 只会掉落单套卡牌
  const playtimeBased = Math.min(fastDrops + steadyDrops, totalCards);

  // 基于徽章等级估算（合成 1 级需 totalCards 张，其中约一半来自掉落 — PRD FR-5）
  const badgeBased = badge && badge.level > 0
    ? badge.level * Math.ceil(totalCards / 2)
    : 0;

  return Math.min(Math.max(playtimeBased, badgeBased), totalCards);
}

/**
 * 计算预估剩余挂卡时长（分钟）
 *
 * 剩余时长 = 剩余卡牌数 × 平均掉卡间隔
 *
 * @param cardsRemaining 剩余卡牌数
 * @returns 预估剩余时长（分钟）
 */
export function calculateEstimatedTime(cardsRemaining: number): number {
  if (cardsRemaining <= 0) return 0;
  return Math.ceil(cardsRemaining * CARD_DROP_INTERVAL_MINUTES);
}

/**
 * 推断卡牌掉落进度
 *
 * 核心纯函数：基于游玩时长和徽章数据推断单个游戏的卡牌掉落状态。
 * 不涉及任何 IO 副作用，易于单元测试。
 *
 * @param appId 游戏 App ID
 * @param playtimeForever 总游玩时长（分钟）
 * @param badge 游戏徽章数据（可选，未合成过时为 undefined）
 * @returns 卡牌掉落进度
 */
export function inferCardDropProgress(
  appId: number,
  playtimeForever: number,
  badge: SteamBadge | undefined,
): CardDropProgress {
  const totalCards = estimateTotalCards(badge);
  const cardsDropped = estimateCardsDropped(playtimeForever, badge, totalCards);
  // 最高掉落数 = 游戏卡牌总数（PRD FR-5: 一般为 5-15 张）
  const cardsRemaining = Math.max(0, totalCards - cardsDropped);
  const badgeLevel = badge?.level ?? 0;
  const isCompleted = cardsRemaining === 0 || badgeLevel >= MAX_BADGE_LEVEL;

  return {
    appid: appId,
    badge_level: badgeLevel,
    cards_dropped: cardsDropped,
    cards_remaining: cardsRemaining,
    total_cards: totalCards,
    // completion_time 为徽章合成完成时间，作为最近掉卡时间的保守估计
    last_drop_time: badge?.completion_time,
    is_completed: isCompleted,
    is_stalled: false,
    estimated_time_remaining: calculateEstimatedTime(cardsRemaining),
  };
}

/**
 * 判断卡牌掉落是否停滞
 *
 * 比较两次轮询的已掉落卡牌数。
 * 连续 2 次轮询（共 60 秒）卡牌数量无变化标记为停滞（PRD FR-6）。
 *
 * 调用方需维护上一次比较的停滞状态：
 * ```ts
 * let wasNoChange = false;
 * // 每次轮询：
 * const stalled = detectStall(currentDropped, previousDropped, wasNoChange);
 * wasNoChange = currentDropped === previousDropped;
 * ```
 *
 * @param currentDropped 当前已掉落数
 * @param previousDropped 上次轮询已掉落数
 * @param previousNoChange 上一次比较是否无变化
 * @returns 是否停滞
 */
export function detectStall(
  currentDropped: number,
  previousDropped: number,
  previousNoChange: boolean,
): boolean {
  if (currentDropped !== previousDropped) {
    return false;
  }
  return previousNoChange;
}

// ============================================================
// 纯函数：可挂卡游戏列表构建
// ============================================================

/**
 * 精确卡牌状态（外部来源，如 Steam CM Protocol）
 */
export interface ExactCardDropStatus {
  cards_remaining: number;
  cards_dropped?: number;
  cards_total?: number;
}

/**
 * 构建可挂卡游戏
 *
 * 将拥有的游戏与徽章数据结合，生成 FarmableGame 对象。
 * 如果提供 externalCardStatus，将优先使用外部精确数据覆盖估算值。
 *
 * @param game 拥有的游戏
 * @param badge 对应的游戏徽章（可选）
 * @param externalCardStatus 外部精确卡牌状态（可选）
 * @returns 可挂卡游戏信息
 */
export function buildFarmableGame(
  game: SteamOwnedGame,
  badge: SteamBadge | undefined,
  externalCardStatus?: ExactCardDropStatus,
): FarmableGame {
  const progress = inferCardDropProgress(
    game.appid,
    game.playtime_forever,
    badge,
  );

  const cardsRemaining = externalCardStatus?.cards_remaining ?? progress.cards_remaining;
  const cardsTotal = externalCardStatus?.cards_total ?? estimateTotalCards(badge);

  return {
    appid: game.appid,
    name: game.name,
    img_icon_url: game.img_icon_url,
    playtime_forever: game.playtime_forever,
    playtime_2weeks: game.playtime_2weeks,
    card_drop_remaining: cardsRemaining,
    card_drop_total: cardsTotal,
    estimated_time_remaining: progress.estimated_time_remaining,
    is_farmable: cardsRemaining > 0,
    badge_level: progress.badge_level,
  };
}

/**
 * 构建徽章映射表（appid → badge）
 *
 * 从 GetBadges 返回的徽章列表中筛选游戏徽章，建立快速查找映射。
 * 同一 appid 可能有多条徽章记录（如普通版 + foil 版），保留 level 最高的。
 *
 * @param badges 徽章列表
 * @returns appid 到徽章的映射
 */
export function buildBadgeMap(badges: SteamBadge[]): Map<number, SteamBadge> {
  const map = new Map<number, SteamBadge>();
  for (const badge of badges) {
    if (!isGameBadge(badge)) continue;
    const appid = badge.appid!;
    const existing = map.get(appid);
    if (!existing || badge.level > existing.level) {
      map.set(appid, badge);
    }
  }
  return map;
}
