/**
 * AI 游戏人格分析服务
 *
 * 基于玩家 Steam 数据,生成"游戏人格画像"分析报告。
 */

import { safeParseAiJson } from '../lib/aiJsonParse';
import { getOrCreateTranslation } from '../lib/ai-translation-cache';
import { getAiConfig, callAiApi } from '../lib/aiClient';
import type { GameRecord } from '../db/types';

export interface PlayerAchievement {
  id: string;
  icon: string;
  name: string;
  desc: string;
  threshold: number;
  metric: AchievementMetric;
  unlocked: boolean;
  current: number;
  progress: number;
}

export type AchievementMetric =
  | 'gameCount'
  | 'totalHours'
  | 'perfectGames'
  | 'genres'
  | 'earlyAccess'
  | 'nightOwl'
  | 'veteran'
  | 'multiplayerGames'
  | 'rpgGames'
  | 'strategyGames'
  | 'actionGames';

export interface PlayerMetrics {
  gameCount: number;
  totalHours: number;
  perfectGames: number;
  genres: number;
  earlyAccess: number;
  nightOwl: number;
  veteran: number;
  multiplayerGames: number;
  rpgGames: number;
  strategyGames: number;
  actionGames: number;
}

export interface PersonaResult {
  type: string;
  description: string;
  traits: string[];
  detail: string;
}

const ACHIEVEMENT_DEFS: { id: string; icon: string; name: string; desc: string; threshold: number; metric: AchievementMetric }[] = [
  { id: 'collector_50', icon: 'collector', name: '初级收藏家', desc: '拥有 50 款游戏', threshold: 50, metric: 'gameCount' },
  { id: 'collector_100', icon: 'collector', name: '中级收藏家', desc: '拥有 100 款游戏', threshold: 100, metric: 'gameCount' },
  { id: 'collector_500', icon: 'collector', name: '高级收藏家', desc: '拥有 500 款游戏', threshold: 500, metric: 'gameCount' },
  { id: 'collector_1000', icon: 'kingCollector', name: '游戏大王', desc: '拥有 1000 款游戏', threshold: 1000, metric: 'gameCount' },
  { id: 'playtime_1k', icon: 'clock', name: '入门玩家', desc: '总游戏时长达到 1000 小时', threshold: 1000, metric: 'totalHours' },
  { id: 'playtime_5k', icon: 'hourglass', name: '资深玩家', desc: '总游戏时长达到 5000 小时', threshold: 5000, metric: 'totalHours' },
  { id: 'playtime_10k', icon: 'hourglass', name: '硬核玩家', desc: '总游戏时长达到 10000 小时', threshold: 10000, metric: 'totalHours' },
  { id: 'completionist', icon: 'perfection', name: '完美主义者', desc: '有 10 款游戏达成 100% 成就', threshold: 10, metric: 'perfectGames' },
  { id: 'diverse_10', icon: 'dice', name: '涉猎广泛', desc: '游玩 10 种不同类型的游戏', threshold: 10, metric: 'genres' },
  { id: 'early_bird', icon: 'sunrise', name: '早鸟玩家', desc: '在游戏发行 7 天内入库 5 款游戏', threshold: 5, metric: 'earlyAccess' },
  { id: 'night_owl', icon: 'moon', name: '夜猫子', desc: '总游戏时长超过 5000 小时且拥有 200+ 游戏', threshold: 1, metric: 'nightOwl' },
  { id: 'patron', icon: 'diamond', name: 'Steam 老用户', desc: 'Steam 账号超过 10 年', threshold: 1, metric: 'veteran' },
];

/** 根据游戏库计算 12 项预制成就进度 */
export function computePlayerAchievements(games: GameRecord[]): PlayerAchievement[] {
  const metrics = computePlayerMetrics(games);
  return ACHIEVEMENT_DEFS.map((def) => {
    const current = metrics[def.metric] || 0;
    const unlocked = current >= def.threshold;
    const progress = Math.min(100, (current / def.threshold) * 100);
    return { ...def, current, unlocked, progress };
  });
}

function computePlayerMetrics(games: GameRecord[]): PlayerMetrics {
  const gameCount = games.length;
  const totalPlaytimeMin = games.reduce((s, g) => s + (g.playtime || 0), 0);
  const totalHours = Math.floor(totalPlaytimeMin / 60);

  // 完美游戏近似:playtime > 60h 作为"深度游玩"
  const perfectGames = games.filter((g) => (g.playtime || 0) > 3600).length;

  // 类型多样性:基于 tags / genres(若有)
  const genreSet = new Set<string>();
  for (const g of games) {
    const tags = (g as GameRecord & { tags?: string[] }).tags;
    if (Array.isArray(tags)) {
      for (const t of tags) genreSet.add(t);
    }
    const genres = (g as GameRecord & { genres?: string[] }).genres;
    if (Array.isArray(genres)) {
      for (const t of genres) genreSet.add(t);
    }
  }
  const genres = genreSet.size;

  // 早鸟:acquiredTime - releaseDate 在 7 天内
  const earlyAccess = games.filter((g) => {
    const acquired = (g as GameRecord & { acquiredTime?: number }).acquiredTime;
    const released = (g as GameRecord & { releaseDate?: number }).releaseDate;
    if (!acquired || !released) return false;
    const diff = acquired - released;
    return diff >= 0 && diff <= 7 * 86400000;
  }).length;

  // 夜猫子
  const nightOwl = totalHours > 5000 && gameCount > 200 ? 1 : 0;

  // 老用户(账号创建时间 > 10 年)
  const veteran = 0;

  // 类型计数(基于 tags 命中关键词近似)
  const rpgGames = countByTag(games, ['rpg', 'role-playing', 'role playing', 'jrpg', 'crpg']);
  const strategyGames = countByTag(games, ['strategy', 'rts', 'tbs', '4x', 'turn-based', 'tactics']);
  const actionGames = countByTag(games, ['action', 'shooter', 'fps', 'fighting', 'hack and slash']);
  const multiplayerGames = countByTag(games, ['multiplayer', 'co-op', 'mmo', 'online']);

  return {
    gameCount,
    totalHours,
    perfectGames,
    genres,
    earlyAccess,
    nightOwl,
    veteran,
    multiplayerGames,
    rpgGames,
    strategyGames,
    actionGames,
  };
}

function countByTag(games: GameRecord[], keywords: string[]): number {
  let count = 0;
  for (const g of games) {
    const tags = (g as GameRecord & { tags?: string[]; genres?: string[] }).tags
      || (g as GameRecord & { genres?: string[] }).genres
      || [];
    for (const tag of tags) {
      const lower = String(tag).toLowerCase();
      if (keywords.some((k) => lower.includes(k))) {
        count++;
        break;
      }
    }
  }
  return count;
}

/** 获取 12 项预制成就定义(供 UI 渲染) */
export function getAchievementDefinitions() {
  return ACHIEVEMENT_DEFS;
}

/** AI 人格 Prompt 模板 */
const PERSONA_PROMPT = `# 角色
你是一位游戏行为分析专家和玩家心理画像师。基于玩家的 Steam 游戏数据,分析其游戏人格和玩家类型。

# 任务
根据以下 Steam 玩家数据,生成一份游戏人格分析报告。

# 输入数据
- 玩家昵称: {PERSONA_NAME}
- Steam 等级: {LEVEL}
- 拥有游戏数: {GAME_COUNT}
- 总游戏时长: {TOTAL_HOURS} 小时
- 游玩最多的游戏(Top10): {TOP_GAMES}
- 已解锁成就: {UNLOCKED_ACHIEVEMENTS}
- 完美游戏数(>60h): {PERFECT_GAMES}
- 早鸟入库(发行 7 天内): {EARLY_ACCESS}

# 输出格式
严格按以下JSON格式输出,不要输出任何其他文字。

{"type":"玩家类型名称(如:收藏型玩家/硬核型玩家/休闲型玩家/探索型玩家/剧情向玩家/竞技型玩家等)","description":"一句话描述该玩家类型","traits":["特征1","特征2","特征3"],"detail":"2-4句话详细分析,包含数据支撑"}

要求:
- type 简短有力,2-6 字
- description 15-30 字
- traits 数组 3-5 项,每项 2-6 字
- detail 包含具体数字论证
- 输出必须是合法 JSON`;

/** 触发 AI 人格分析(完整流程) */
export async function triggerAiPersona(
  games: GameRecord[],
  context: { personaName?: string; level?: number; forceRefresh?: boolean } = {},
): Promise<PersonaResult> {
  const ai = await getAiConfig();
  const apiKey = ai.openaiApiKey || ai.geminiApiKey;
  if (!apiKey) throw new Error('未配置 AI API Key,请在设置中配置');

  const metrics = computePlayerMetrics(games);
  const achievements = computePlayerAchievements(games);
  const unlockedAch = achievements.filter((a) => a.unlocked).map((a) => a.name).join(', ');

  const topGames = games
    .filter((g) => (g.playtime || 0) > 0)
    .sort((a, b) => (b.playtime || 0) - (a.playtime || 0))
    .slice(0, 10)
    .map((g) => `${g.name?.cn || g.name?.en || '未知'}(${Math.floor((g.playtime || 0) / 60)}h)`)
    .join(', ');

  const prompt = PERSONA_PROMPT
    .replace('{PERSONA_NAME}', context.personaName || '未知玩家')
    .replace('{LEVEL}', String(context.level || '?'))
    .replace('{GAME_COUNT}', String(metrics.gameCount))
    .replace('{TOTAL_HOURS}', String(metrics.totalHours))
    .replace('{TOP_GAMES}', topGames || '无数据')
    .replace('{UNLOCKED_ACHIEVEMENTS}', unlockedAch || '无')
    .replace('{PERFECT_GAMES}', String(metrics.perfectGames))
    .replace('{EARLY_ACCESS}', String(metrics.earlyAccess));

  // 缓存键
  const cacheSource = `persona:${context.personaName || 'anon'}:${metrics.gameCount}:${metrics.totalHours}:${topGames.slice(0, 100)}`;
  const targetLang = 'zh-CN';

  const translatedText = await getOrCreateTranslation(
    cacheSource,
    targetLang,
    ai.modelName || 'unknown',
    async () => {
      const content = await callAiApi(prompt, ai, apiKey as string);
      const parsed = safeParseAiJson<PersonaResult>(content, '{');
      if (!parsed) throw new Error('AI 返回格式无法解析');
      return JSON.stringify(parsed);
    },
  );

  try {
    return JSON.parse(translatedText) as PersonaResult;
  } catch {
    throw new Error('缓存内容损坏');
  }
}


