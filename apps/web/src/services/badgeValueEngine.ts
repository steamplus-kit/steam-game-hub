/**
 * 徽章价值评分引擎
 *
 * 4 维度评分:XP(25%) + 等级(20%) + 卡价(30%) + 完成度(15%) + 等级上限(10%)
 * 满分 100,反映徽章综合价值
 */

import type { BadgeRecord } from '../db/types';

export interface BadgeMarketSummary {
  appId: number;
  cardCount: number;
  totalCost: number; // 单位:分
  avgPrice: number; // 单位:分
  cards: Array<{ name?: string; iconUrl?: string; price?: number }>;
  error?: string;
}

export interface BadgeScoreBreakdown {
  xp: number;
  level: number;
  cardPrice: number;
  completion: number;
  levelMax: number;
}

export interface BadgeScore {
  appId: number;
  gameName: string;
  level: number;
  xp: number;
  completed: boolean;
  score: number;
  marketData?: BadgeMarketSummary;
  breakdown: BadgeScoreBreakdown;
  /** 稀有度 1-5 */
  rarity: number;
}

export const BADGE_VALUE_WEIGHTS = {
  xp: 0.25,
  level: 0.20,
  cardPrice: 0.30,
  completionBonus: 0.15,
  dropBonus: 0.10,
} as const;

const RARITY_THRESHOLDS: Array<{ min: number; label: string; cls: string }> = [
  { min: 80, label: '史诗', cls: 'r5' },
  { min: 60, label: '极稀有', cls: 'r4' },
  { min: 40, label: '稀有', cls: 'r3' },
  { min: 20, label: '少见', cls: 'r2' },
  { min: 0, label: '普通', cls: 'r1' },
];

/** 计算单个徽章的价值评分 */
export function computeBadgeScore(
  badge: Pick<BadgeRecord, 'appId' | 'gameName' | 'level' | 'xp' | 'isCompleted' | 'progress'>,
  market: BadgeMarketSummary | undefined,
  maxXp: number,
  maxLevel: number,
): BadgeScore {
  const appId = badge.appId || 0;
  const xpScore = maxXp > 0 ? (badge.xp || 0) / maxXp : 0;
  const levelScore = maxLevel > 1 ? ((badge.level || 1) - 1) / (maxLevel - 1) : 0;

  // 卡价评分:均价越低评分越高
  let cardPriceScore = 0;
  if (market && market.avgPrice > 0) {
    cardPriceScore = Math.max(0, 1 - market.avgPrice / 50000); // 5元=50000分
  }

  // 完成度:已合成 = 1,否则 0(也可以用 progress 软性计算)
  const completionBonus = badge.isCompleted ? 1 : (badge.progress ? badge.progress / 100 : 0);

  // 等级上限奖励
  const dropBonus = Math.min(1, (badge.level || 1) / 5);

  const w = BADGE_VALUE_WEIGHTS;
  const score = Math.round(
    (w.xp * xpScore +
      w.level * levelScore +
      w.cardPrice * cardPriceScore +
      w.completionBonus * completionBonus +
      w.dropBonus * dropBonus) *
      100,
  );

  return {
    appId,
    gameName: badge.gameName || `游戏 #${appId}`,
    level: badge.level || 1,
    xp: badge.xp || 0,
    completed: !!badge.isCompleted,
    score,
    marketData: market,
    breakdown: {
      xp: Math.round(xpScore * 100),
      level: Math.round(levelScore * 100),
      cardPrice: Math.round(cardPriceScore * 100),
      completion: Math.round(completionBonus * 100),
      levelMax: Math.round(dropBonus * 100),
    },
    rarity: getRarity(score),
  };
}

/** 批量计算徽章价值评分(并行) */
export function computeBadgeScores(
  badges: BadgeRecord[],
  markets: Record<number, BadgeMarketSummary>,
): BadgeScore[] {
  const gameBadges = badges.filter((b) => b.appId && b.appId > 0);
  if (!gameBadges.length) return [];

  const maxXp = Math.max(...gameBadges.map((b) => b.xp || 0), 1);
  const maxLevel = Math.max(...gameBadges.map((b) => b.level || 1), 1);

  return gameBadges
    .map((b) => computeBadgeScore(b, markets[b.appId || 0], maxXp, maxLevel))
    .sort((a, b) => b.score - a.score);
}

/** 取 Top N 高价值徽章 */
export function getTopValueBadges(scores: BadgeScore[], n = 6): BadgeScore[] {
  return scores.slice(0, n);
}

/** 等级分布统计 */
export function getBadgeLevelDistribution(
  badges: BadgeRecord[],
): Record<1 | 2 | 3 | 4 | 5, number> {
  const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const b of badges) {
    if (!b.appId || b.appId <= 0) continue;
    const lv = Math.min(5, Math.max(1, b.level || 1)) as 1 | 2 | 3 | 4 | 5;
    dist[lv]++;
  }
  return dist;
}

/** 基于 score 算稀有度等级 1-5 */
export function getRarity(score: number): number {
  for (const t of RARITY_THRESHOLDS) {
    if (score >= t.min) return Number(t.cls.replace('r', ''));
  }
  return 1;
}

/** 稀有度标签 */
export function rarityLabel(score: number): { label: string; cls: string } | null {
  for (const t of RARITY_THRESHOLDS) {
    if (score >= t.min) return { label: t.label, cls: t.cls };
  }
  return null;
}

/** 价值分到颜色(high/mid/low) */
export function scoreColor(score: number): 'high' | 'mid' | 'low' {
  if (score >= 70) return 'high';
  if (score >= 40) return 'mid';
  return 'low';
}
