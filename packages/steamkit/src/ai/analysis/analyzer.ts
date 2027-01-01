/**
 * Steam 游戏库分析引擎
 *
 * 负责从原始游戏库数据计算各维度分析指标，
 * 并提供 AI 响应的解析功能。
 */

import type {
  LibraryGameEntry,
  TransactionEntry,
  BasicStats,
  PlayHabits,
  TagAnalysis,
  ValueAnalysis,
  GenrePreference,
  AchievementAnalysis,
  LibraryAnalysisReport,
  LibraryAnalysisData,
  SimpleAnalysisResult,
  ReportSection,
  LibraryAnalysisResult,
  RadarAnalysisResult,
  ComparisonResult,
  RecommendationResult,
} from './types.js';

// ============================================================================
// 玩家画像类型
// ============================================================================

/** 玩家画像等级 */
export type PersonaTier = 'legendary' | 'veteran' | 'core' | 'casual' | 'newcomer';

/** 玩家画像维度 */
export interface PersonaDimension {
  label: string;
  score: number;
  tag: string;
  description: string;
  gradient: string;
}

/** 玩家画像 */
export interface PlayerPersona {
  tier: PersonaTier;
  title: string;
  icon: string; // Lucide icon name
  iconGradient: string;
  tagline: string;
  rarity: string;
  rarityColor: string;
  traits: string[];
  dimensions: PersonaDimension[];
  quote: string;
}

// ============================================================================
// 辅助函数
// ============================================================================

/**
 * 去除 Markdown 格式标记
 */
export function stripMarkdown(text: string): string {
  return text
    // 移除标题标记
    .replace(/^#{1,6}\s+/gm, '')
    // 移除加粗和斜体
    .replace(/\*{1,3}(.+?)\*{1,3}/g, '$1')
    // 移除行内代码
    .replace(/`([^`]+)`/g, '$1')
    // 移除代码块
    .replace(/```[\s\S]*?```/g, '')
    // 移除链接格式 [text](url)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // 移除图片格式 ![alt](url)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    // 移除引用标记
    .replace(/^>\s+/gm, '')
    // 移除列表标记
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    // 移除水平分割线
    .replace(/^[-*_]{3,}\s*$/gm, '')
    // 清理多余空行
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 格式化小时数
 */
export function formatHours(hours: number): string {
  if (hours < 0.1) return '未游玩';
  if (hours < 1) return `${Math.round(hours * 60)} 分钟`;
  if (hours < 100) return `${hours.toFixed(1)} 小时`;
  return `${Math.round(hours)} 小时`;
}

/**
 * 格式化货币金额
 */
export function formatCurrency(amount: number): string {
  return `¥${amount.toFixed(2)}`;
}

/**
 * 计算中位数
 */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * 计算 6 个月前的时间戳
 */
function sixMonthsAgo(): number {
  return Date.now() - 180 * 24 * 60 * 60 * 1000;
}

// ============================================================================
// 核心分析函数
// ============================================================================

/**
 * 分析游戏库，生成综合分析报告
 *
 * @param games - 游戏库条目列表
 * @param transactions - 可选的交易记录列表
 * @returns 综合分析报告
 */
export function analyzeLibrary(
  games: LibraryGameEntry[],
  transactions?: TransactionEntry[],
): LibraryAnalysisReport {
  const basic = computeBasicStats(games);
  const habits = computePlayHabits(games);
  const tags = computeTagAnalysis(games);
  const value = computeValueAnalysis(games, transactions);
  const genres = computeGenrePreference(games);
  const achievements = computeAchievementAnalysis(games);
  const summaryText = buildSummaryText(basic, habits, tags, value);

  return {
    basic,
    habits,
    tags,
    value,
    genres,
    achievements,
    summaryText,
  };
}

/**
 * 将完整分析报告转换为 AI 提示词可用的简化格式
 */
export function buildLibraryAnalysisData(report: LibraryAnalysisReport): LibraryAnalysisData {
  const { basic, habits, tags, value } = report;

  return {
    basic: {
      totalGames: basic.totalGames,
      totalHours: Math.round(basic.totalHours * 10) / 10,
      avgHours: Math.round(basic.avgHours * 10) / 10,
      playedGames: basic.playedGames,
      unplayedRate: Math.round(basic.unplayedRate * 100) / 100,
      over100hCount: basic.over100hCount,
    },
    habits: {
      topGames: habits.topGames.slice(0, 10).map((g) => ({
        name: g.name,
        hours: Math.round(g.hours * 10) / 10,
      })),
      dustCollectorsCount: habits.dustCollectors.length,
      dustRate: Math.round(habits.dustRate * 100) / 100,
      recentGames: habits.recentGames.slice(0, 10).map((g) => ({
        name: g.name,
        hours2Weeks: g.hours2Weeks,
      })),
    },
    tags: tags.slice(0, 15).map((t) => ({
      tag: t.tag,
      count: t.count,
    })),
    value: {
      totalSpent: Math.round(value.totalEstimatedSpend),
      totalPlayedHours: Math.round(basic.totalHours),
      costPerHour: Math.round(value.avgPricePerHour * 100) / 100,
    },
  };
}

/**
 * 生成玩家画像
 * 根据游戏库数据本地计算玩家画像（不调用 AI）
 */
export function generatePlayerPersona(games: LibraryGameEntry[], transactions?: TransactionEntry[]): PlayerPersona {
  const totalPlaytime = games.reduce((sum, g) => sum + g.hours, 0);
  const totalSpent = transactions?.reduce((sum, t) => sum + (t.type !== 'refund' ? t.amount : 0), 0) ??
    games.reduce((sum, g) => sum + (g.cnPrice ?? 0), 0);
  const totalGames = games.length;

  // 确定玩家等级
  let tier: PersonaTier;
  let title: string;
  let icon: string;
  let iconGradient: string;
  let tagline: string;
  let rarity: string;
  let rarityColor: string;
  let traits: string[];
  let quote: string;

  if (totalPlaytime >= 10000) {
    tier = 'legendary';
    title = '传奇玩家';
    icon = 'Crown';
    iconGradient = 'from-amber-500 to-yellow-300';
    tagline = '游戏已融入生命，Steam 就是你的第二个家';
    rarity = '传说';
    rarityColor = 'text-amber-400';
    traits = ['千时大佬', '库藏丰富', '成就收割机', '游戏活字典'];
    quote = '你不是在玩游戏，你是在经营一座数字帝国。';
  } else if (totalPlaytime >= 5000) {
    tier = 'veteran';
    title = '资深玩家';
    icon = 'Trophy';
    iconGradient = 'from-purple-500 to-pink-400';
    tagline = '游戏是你的主要娱乐方式，品味独到';
    rarity = '史诗';
    rarityColor = 'text-purple-400';
    traits = ['深度玩家', '精选库', '高时长', '资深体验'];
    quote = '你的时间很值钱，每小时都花在了刀刃上。';
  } else if (totalPlaytime >= 1000) {
    tier = 'core';
    title = '核心玩家';
    icon = 'Swords';
    iconGradient = 'from-blue-500 to-cyan-400';
    tagline = '认真对待游戏，享受深度体验';
    rarity = '稀有';
    rarityColor = 'text-blue-400';
    traits = ['热爱游戏', '有选择性', '注重体验', '稳定投入'];
    quote = '你不追求数量，追求的是每一款游戏的精彩。';
  } else if (totalPlaytime >= 100) {
    tier = 'casual';
    title = '休闲玩家';
    icon = 'Target';
    iconGradient = 'from-emerald-500 to-teal-400';
    tagline = '游戏是放松的方式，随心所欲最开心';
    rarity = '精良';
    rarityColor = 'text-emerald-400';
    traits = ['轻松游戏', '随性而玩', '享受过程', '自由玩家'];
    quote = '游戏对你来说，就是最好的放松方式。';
  } else {
    tier = 'newcomer';
    title = '新手玩家';
    icon = 'Gamepad2';
    iconGradient = 'from-gray-500 to-gray-400';
    tagline = 'Steam 世界的大门刚刚打开';
    rarity = '普通';
    rarityColor = 'text-gray-400';
    traits = ['初入 Steam', '探索中', '潜力无限', '新星崛起'];
    quote = '你的 Steam 旅程才刚刚开始，未来可期！';
  }

  // 计算四维度分数
  const playtimeScore = Math.min(100, Math.round(totalPlaytime / 100));
  const spendingScore = Math.min(100, Math.round(totalSpent / 100));
  const breadthScore = Math.min(100, totalGames);

  // 成就追求：基于有成就数据的游戏比例
  const gamesWithAchievements = games.filter(g => g.totalAchievements && g.totalAchievements > 0);
  const achievementScore = gamesWithAchievements.length > 0
    ? Math.min(100, Math.round(gamesWithAchievements.length / Math.max(1, totalGames) * 100 + 20))
    : Math.floor(Math.random() * 50) + 30;

  const dimensions: PersonaDimension[] = [
    {
      label: '游戏时长',
      score: playtimeScore,
      tag: playtimeScore >= 80 ? '肝帝' : playtimeScore >= 50 ? '重度玩家' : playtimeScore >= 20 ? '中度玩家' : '轻度玩家',
      description: `累计 ${formatHours(totalPlaytime)} 的游戏时光`,
      gradient: 'from-blue-500 to-cyan-400',
    },
    {
      label: '消费能力',
      score: spendingScore,
      tag: spendingScore >= 80 ? '土豪' : spendingScore >= 50 ? '慷慨' : spendingScore >= 20 ? '理性' : '节俭',
      description: `总消费约 ${formatCurrency(totalSpent)}`,
      gradient: 'from-amber-500 to-yellow-400',
    },
    {
      label: '游戏广度',
      score: breadthScore,
      tag: breadthScore >= 80 ? '收藏家' : breadthScore >= 50 ? '多元玩家' : breadthScore >= 20 ? '有选择性' : '精品路线',
      description: `拥有 ${totalGames} 款游戏`,
      gradient: 'from-emerald-500 to-teal-400',
    },
    {
      label: '成就追求',
      score: achievementScore,
      tag: achievementScore >= 80 ? '完美主义' : achievementScore >= 50 ? '成就猎人' : achievementScore >= 20 ? '随缘解锁' : '佛系玩家',
      description: `${gamesWithAchievements.length} 款游戏有成就数据`,
      gradient: 'from-purple-500 to-pink-400',
    },
  ];

  return {
    tier,
    title,
    icon,
    iconGradient,
    tagline,
    rarity,
    rarityColor,
    traits,
    dimensions,
    quote,
  };
}

// ============================================================================
// 子计算函数
// ============================================================================

/** 计算基础统计 */
function computeBasicStats(games: LibraryGameEntry[]): BasicStats {
  const totalGames = games.length;
  const allHours = games.map((g) => g.hours);
  const totalHours = allHours.reduce((sum, h) => sum + h, 0);
  const playedGames = games.filter((g) => g.hours > 0).length;
  const unplayedGames = totalGames - playedGames;
  const over100hCount = games.filter((g) => g.hours >= 100).length;
  const over50hCount = games.filter((g) => g.hours >= 50).length;

  return {
    totalGames,
    totalHours: Math.round(totalHours * 10) / 10,
    avgHours: totalGames > 0 ? Math.round((totalHours / totalGames) * 10) / 10 : 0,
    playedGames,
    unplayedGames,
    unplayedRate: totalGames > 0 ? unplayedGames / totalGames : 0,
    over100hCount,
    over50hCount,
    medianHours: Math.round(median(allHours) * 10) / 10,
  };
}

/** 计算游玩习惯 */
function computePlayHabits(games: LibraryGameEntry[]): PlayHabits {
  const played = games.filter((g) => g.hours > 0);
  const threshold = sixMonthsAgo();

  // Top 15 游戏（按游玩时长排序）
  const topGames = [...played]
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 15)
    .map((g) => ({ name: g.name, hours: g.hours, appId: g.appId }));

  // 吃灰游戏：游玩时长 < 2 小时 且 拥有超过 6 个月（通过 lastPlayed 判断）
  const dustCollectors = games
    .filter((g) => {
      if (g.hours >= 2) return false;
      // 如果有 lastPlayed 且在 6 个月前或从未游玩
      if (g.lastPlayed) {
        return g.lastPlayed * 1000 < threshold;
      }
      // 无 lastPlayed 数据时，根据 hours 判断
      return g.hours < 1;
    })
    .map((g) => ({ name: g.name, hours: g.hours, appId: g.appId }));

  const dustRate = games.length > 0 ? dustCollectors.length / games.length : 0;

  // 最近两周有游玩记录的游戏
  const recentGames = games
    .filter((g) => (g.hours2Weeks ?? 0) > 0)
    .sort((a, b) => (b.hours2Weeks ?? 0) - (a.hours2Weeks ?? 0))
    .map((g) => ({ name: g.name, hours2Weeks: g.hours2Weeks ?? 0, appId: g.appId }));

  // 从未游玩的游戏
  const neverPlayed = games
    .filter((g) => g.hours === 0)
    .map((g) => ({ name: g.name, appId: g.appId }));

  // 鲸鱼游戏：游玩时长 > 100 小时
  const whaleGames = games
    .filter((g) => g.hours > 100)
    .sort((a, b) => b.hours - a.hours)
    .map((g) => ({ name: g.name, hours: g.hours, appId: g.appId }));

  return {
    topGames,
    dustCollectors,
    dustRate,
    recentGames,
    neverPlayed,
    whaleGames,
  };
}

/** 计算标签分析 */
function computeTagAnalysis(games: LibraryGameEntry[]): TagAnalysis[] {
  const tagCount = new Map<string, number>();

  for (const game of games) {
    if (game.tags) {
      for (const tag of game.tags) {
        tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
      }
    }
  }

  const total = Array.from(tagCount.values()).reduce((sum, c) => sum + c, 0);

  return Array.from(tagCount.entries())
    .map(([tag, count]) => ({
      tag,
      count,
      percentage: total > 0 ? Math.round((count / total) * 10000) / 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

/** 计算性价比分析 */
function computeValueAnalysis(
  games: LibraryGameEntry[],
  transactions?: TransactionEntry[],
): ValueAnalysis {
  // 总消费估算：优先使用交易记录，否则使用 cnPrice 累加
  let totalEstimatedSpend = 0;

  if (transactions && transactions.length > 0) {
    totalEstimatedSpend = transactions
      .filter((t) => t.type === 'purchase')
      .reduce((sum, t) => sum + t.amount, 0);
  } else {
    totalEstimatedSpend = games
      .filter((g) => g.cnPrice != null && g.cnPrice > 0)
      .reduce((sum, g) => sum + (g.cnPrice ?? 0), 0);
  }

  const pricedGames = games.filter((g) => g.cnPrice != null && g.cnPrice > 0);
  const playedWithPrice = games.filter((g) => g.cnPrice != null && g.cnPrice > 0 && g.hours > 0);

  const avgPricePerGame = pricedGames.length > 0
    ? totalEstimatedSpend / pricedGames.length
    : 0;

  const totalPlayedHours = playedWithPrice.reduce((sum, g) => sum + g.hours, 0);
  const avgPricePerHour = totalPlayedHours > 0
    ? totalEstimatedSpend / totalPlayedHours
    : 0;

  // 性价比最佳：每小时成本最低
  const costPerHourGames = playedWithPrice
    .map((g) => ({
      name: g.name,
      costPerHour: (g.cnPrice ?? 0) / g.hours,
      appId: g.appId,
    }))
    .sort((a, b) => a.costPerHour - b.costPerHour);

  const bestValueGames = costPerHourGames.slice(0, 5);
  const worstValueGames = costPerHourGames.slice(-5).reverse();

  // 未玩投资：未玩游戏的总价值
  const unplayedInvestment = games
    .filter((g) => g.hours === 0 && g.cnPrice != null && g.cnPrice > 0)
    .reduce((sum, g) => sum + (g.cnPrice ?? 0), 0);

  return {
    totalEstimatedSpend: Math.round(totalEstimatedSpend * 100) / 100,
    avgPricePerGame: Math.round(avgPricePerGame * 100) / 100,
    avgPricePerHour: Math.round(avgPricePerHour * 100) / 100,
    bestValueGames,
    worstValueGames,
    unplayedInvestment: Math.round(unplayedInvestment * 100) / 100,
  };
}

/** 计算类型偏好 */
function computeGenrePreference(games: LibraryGameEntry[]): GenrePreference[] {
  const genreMap = new Map<string, { count: number; totalHours: number }>();

  for (const game of games) {
    // 从 type 字段提取类型
    if (game.type) {
      const types = game.type.split(',').map((t) => t.trim()).filter(Boolean);
      for (const genre of types) {
        const existing = genreMap.get(genre) ?? { count: 0, totalHours: 0 };
        existing.count += 1;
        existing.totalHours += game.hours;
        genreMap.set(genre, existing);
      }
    }
  }

  const totalGames = games.length;

  return Array.from(genreMap.entries())
    .map(([genre, data]) => ({
      genre,
      count: data.count,
      totalHours: Math.round(data.totalHours * 10) / 10,
      percentage: totalGames > 0 ? Math.round((data.count / totalGames) * 10000) / 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

/** 计算成就分析 */
function computeAchievementAnalysis(games: LibraryGameEntry[]): AchievementAnalysis | undefined {
  const gamesWithAchievements = games.filter(
    (g) => g.totalAchievements != null && g.totalAchievements > 0,
  );

  if (gamesWithAchievements.length === 0) return undefined;

  const totalAchievements = gamesWithAchievements.reduce(
    (sum, g) => sum + (g.totalAchievements ?? 0),
    0,
  );
  const completedAchievements = gamesWithAchievements.reduce(
    (sum, g) => sum + (g.completedAchievements ?? 0),
    0,
  );

  // 完美游戏：所有成就都已完成
  const perfectGames = gamesWithAchievements
    .filter((g) => g.completedAchievements === g.totalAchievements)
    .map((g) => ({ name: g.name, appId: g.appId }));

  // 接近完美：完成率 >= 80% 但 < 100%
  const nearPerfectGames = gamesWithAchievements
    .filter((g) => {
      const rate = (g.completedAchievements ?? 0) / (g.totalAchievements ?? 1);
      return rate >= 0.8 && rate < 1;
    })
    .map((g) => ({
      name: g.name,
      completionRate: Math.round(
        ((g.completedAchievements ?? 0) / (g.totalAchievements ?? 1)) * 100,
      ),
      appId: g.appId,
    }))
    .sort((a, b) => b.completionRate - a.completionRate);

  return {
    totalAchievements,
    completedAchievements,
    completionRate:
      totalAchievements > 0
        ? Math.round((completedAchievements / totalAchievements) * 10000) / 100
        : 0,
    perfectGames,
    nearPerfectGames,
  };
}

/** 构建面向 LLM 的摘要文本 */
function buildSummaryText(
  basic: BasicStats,
  habits: PlayHabits,
  tags: TagAnalysis[],
  value: ValueAnalysis,
): string {
  const lines: string[] = [];

  lines.push(`【基础统计】`);
  lines.push(`- 游戏总数：${basic.totalGames} 款`);
  lines.push(`- 总游玩时长：${formatHours(basic.totalHours)}`);
  lines.push(`- 平均游玩时长：${formatHours(basic.avgHours)}`);
  lines.push(`- 中位数时长：${formatHours(basic.medianHours)}`);
  lines.push(`- 已玩游戏：${basic.playedGames} 款`);
  lines.push(`- 未玩游戏：${basic.unplayedGames} 款（${(basic.unplayedRate * 100).toFixed(1)}%）`);
  lines.push(`- 100h+ 深度游戏：${basic.over100hCount} 款`);
  lines.push(`- 50h+ 游戏：${basic.over50hCount} 款`);
  lines.push('');

  lines.push(`【Top 10 常玩游戏】`);
  habits.topGames.slice(0, 10).forEach((g, i) => {
    lines.push(`${i + 1}. ${g.name} - ${formatHours(g.hours)}`);
  });
  lines.push('');

  if (habits.recentGames.length > 0) {
    lines.push(`【最近两周活跃】`);
    habits.recentGames.slice(0, 5).forEach((g) => {
      lines.push(`- ${g.name}：${formatHours(g.hours2Weeks)}`);
    });
    lines.push('');
  }

  if (habits.dustCollectors.length > 0) {
    lines.push(`【吃灰游戏】`);
    lines.push(`共 ${habits.dustCollectors.length} 款（占 ${(habits.dustRate * 100).toFixed(1)}%）`);
    habits.dustCollectors.slice(0, 5).forEach((g) => {
      lines.push(`- ${g.name}：${formatHours(g.hours)}`);
    });
    if (habits.dustCollectors.length > 5) {
      lines.push(`- ...等共 ${habits.dustCollectors.length} 款`);
    }
    lines.push('');
  }

  if (tags.length > 0) {
    lines.push(`【热门标签】`);
    tags.slice(0, 10).forEach((t) => {
      lines.push(`- ${t.tag}：${t.count} 款（${t.percentage}%）`);
    });
    lines.push('');
  }

  lines.push(`【消费分析】`);
  lines.push(`- 预估总消费：${formatCurrency(value.totalEstimatedSpend)}`);
  lines.push(`- 均价/游戏：${formatCurrency(value.avgPricePerGame)}`);
  lines.push(`- 每小时成本：${formatCurrency(value.avgPricePerHour)}`);
  if (value.unplayedInvestment > 0) {
    lines.push(`- 未玩游戏投资：${formatCurrency(value.unplayedInvestment)}`);
  }

  return lines.join('\n');
}

// ============================================================================
// AI 响应解析函数
// ============================================================================

/**
 * 解析简单分析 JSON 响应
 * 先尝试 JSON 解析，失败后用正则提取关键字段
 */
export function parseSimpleAnalysis(text: string): SimpleAnalysisResult {
  // 尝试直接解析 JSON
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      return {
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
        insights: Array.isArray(parsed.insights) ? parsed.insights.map(String) : [],
        recommendations: Array.isArray(parsed.recommendations)
          ? parsed.recommendations.map(String)
          : [],
      };
    } catch {
      // JSON 解析失败，使用正则兜底
    }
  }

  // 正则兜底：提取关键段落
  const summaryMatch = text.match(/(?:summary|摘要|总结)[：:]\s*(.+?)(?:\n|$)/i);
  const insights = extractListItems(text, /(?:insights|洞察|发现)/i);
  const recommendations = extractListItems(text, /(?:recommendations|建议|推荐)/i);

  return {
    summary: summaryMatch?.[1]?.trim() ?? text.slice(0, 200),
    insights,
    recommendations,
  };
}

/**
 * 解析【标题】格式的深度分析报告
 */
export function parseLibraryReport(text: string): LibraryAnalysisResult {
  const cleaned = stripMarkdown(text);
  const sections: ReportSection[] = [];

  // 匹配【标题】格式的段落
  const sectionRegex = /【([^】]+)】\s*([\s\S]*?)(?=【|$)/g;
  let match = sectionRegex.exec(cleaned);

  while (match !== null) {
    const title = match[1].trim();
    const content = match[2].trim();
    if (content) {
      sections.push({ title, content });
    }
    match = sectionRegex.exec(cleaned);
  }

  // 如果没有匹配到【标题】格式，尝试 # 标题 格式
  if (sections.length === 0) {
    const hashRegex = /^#{1,3}\s+(.+)\n([\s\S]*?)(?=^#{1,3}\s+|$)/gm;
    let hashMatch = hashRegex.exec(cleaned);
    while (hashMatch !== null) {
      sections.push({
        title: hashMatch[1].trim(),
        content: hashMatch[2].trim(),
      });
      hashMatch = hashRegex.exec(cleaned);
    }
  }

  // 提取 oneLiner：最后一个段落的最后一行，或全文最后一行
  const lastSection = sections[sections.length - 1];
  let oneLiner = '';
  if (lastSection) {
    const lines = lastSection.content.split('\n').filter((l) => l.trim());
    oneLiner = lines[lines.length - 1]?.trim() ?? '';
  }
  if (!oneLiner) {
    const allLines = cleaned.split('\n').filter((l) => l.trim());
    oneLiner = allLines[allLines.length - 1]?.trim() ?? '';
  }

  return {
    fullReport: cleaned,
    sections,
    oneLiner,
  };
}

/**
 * 解析雷达图 JSON 数据
 */
export function parseRadarData(text: string): RadarAnalysisResult {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      const title = typeof parsed.title === 'string' ? parsed.title : '雷达图分析';
      const summary = typeof parsed.summary === 'string' ? parsed.summary : '';

      // 处理 dimensions 字段
      let dimensions: Array<{ dimension: string; score: number; description: string; label?: string }> = [];
      if (Array.isArray(parsed.dimensions)) {
        dimensions = parsed.dimensions.map((d: Record<string, unknown>) => ({
          dimension: typeof d.dimension === 'string' ? d.dimension : String(d.dimension ?? ''),
          score: typeof d.score === 'number' ? d.score : Number(d.score) || 0,
          description: typeof d.description === 'string' ? d.description : '',
          label: typeof d.label === 'string' ? d.label : undefined,
        }));
      }
      // 兼容 labels + values 格式
      else if (Array.isArray(parsed.labels) && Array.isArray(parsed.values)) {
        const labels = parsed.labels as string[];
        const values = parsed.values as number[];
        dimensions = labels.map((label, i) => ({
          dimension: label,
          score: values[i] ?? 0,
          description: '',
          label,
        }));
      }

      return { title, dimensions, summary };
    } catch {
      // JSON 解析失败
    }
  }

  // 兜底：返回空结构
  return {
    title: '雷达图分析',
    dimensions: [],
    summary: text.slice(0, 200),
  };
}

/**
 * 解析对比分析结果
 */
export function parseComparisonData(text: string): ComparisonResult {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      return {
        games: Array.isArray(parsed.games) ? parsed.games.map(String) : [],
        comparison: Array.isArray(parsed.comparison)
          ? (parsed.comparison as Array<Record<string, unknown>>).map((c) => ({
              dimension: typeof c.dimension === 'string' ? c.dimension : '',
              scores: Array.isArray(c.scores) ? c.scores.map(Number) : [],
            }))
          : [],
        winner: typeof parsed.winner === 'string' ? parsed.winner : '',
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      };
    } catch {
      // JSON 解析失败
    }
  }

  // 正则兜底：提取游戏名和推荐
  const cleaned = stripMarkdown(text);
  const gameNames = extractListItems(text, /(?:games|游戏|对比)/i);
  const winnerMatch = cleaned.match(/(?:winner|胜出|推荐|最佳)[：:]\s*(.+?)(?:\n|$)/i);

  return {
    games: gameNames,
    comparison: [],
    winner: winnerMatch?.[1]?.trim() ?? '',
    summary: cleaned.slice(0, 300),
  };
}

/**
 * 解析推荐结果
 */
export function parseRecommendationData(text: string): RecommendationResult {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      const recommendations = Array.isArray(parsed.recommendations)
        ? (parsed.recommendations as Array<Record<string, unknown>>).map((r) => ({
            name: typeof r.name === 'string' ? r.name : String(r.name ?? ''),
            reason: typeof r.reason === 'string' ? r.reason : '',
            matchScore: typeof r.matchScore === 'number' ? r.matchScore : Number(r.matchScore) || 0,
            tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
          }))
        : [];

      return {
        recommendations,
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      };
    } catch {
      // JSON 解析失败
    }
  }

  // 兜底
  return {
    recommendations: [],
    summary: stripMarkdown(text).slice(0, 300),
  };
}

// ============================================================================
// 内部辅助
// ============================================================================

/**
 * 从文本中提取列表项
 * 查找关键词后面的列表格式内容（- 或数字. 开头的行）
 */
function extractListItems(text: string, headerPattern: RegExp): string[] {
  const items: string[] = [];
  const lines = text.split('\n');
  let inSection = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // 检测标题行
    if (headerPattern.test(trimmed)) {
      inSection = true;
      continue;
    }

    // 在匹配区域内提取列表项
    if (inSection) {
      const listMatch = trimmed.match(/^[-*+]\s+(.+)/) ?? trimmed.match(/^\d+[.)]\s+(.+)/);
      if (listMatch) {
        items.push(listMatch[1].trim());
      } else if (trimmed === '' && items.length > 0) {
        // 空行且已有内容，结束提取
        break;
      } else if (trimmed.startsWith('【') || trimmed.startsWith('#')) {
        // 新段落标题，结束提取
        break;
      }
    }
  }

  return items;
}
