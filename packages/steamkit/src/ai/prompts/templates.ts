/**
 * Steam Kit - Prompt Templates
 *
 * Steam 游戏分析提示词模板集合
 * 包含：游戏库深度分析、简单分析、单游戏分析、多游戏对比、类型偏好、趋势分析、推荐、雷达图
 */

import type { PromptMessage, PromptTemplate } from './types.js';

// ============================================================================
// 辅助函数
// ============================================================================

/**
 * 构建基础统计数据文本
 */
function buildBasicStatsText(data: {
  totalGames: number;
  totalPlaytime: number;
  avgPlaytime: number;
  neverPlayed: number;
  topGames: Array<{ name: string; playtime: number }>;
}): string {
  const lines: string[] = [
    `【基础统计】`,
    `- 游戏总数：${data.totalGames} 款`,
    `- 总游戏时长：${data.totalPlaytime} 小时`,
    `- 平均游戏时长：${data.avgPlaytime} 小时`,
    `- 从未启动：${data.neverPlayed} 款`,
    ``,
    `【Top 10 最常玩】`,
  ];

  data.topGames.slice(0, 10).forEach((game, i) => {
    lines.push(`${i + 1}. ${game.name} - ${game.playtime} 小时`);
  });

  return lines.join('\n');
}

/**
 * 构建游玩习惯数据文本
 */
function buildPlaytimeHabitsText(habits: {
  peakHours: string[];
  peakDays: string[];
  avgSessionLength: number;
  longestSession: { game: string; hours: number };
}): string {
  return [
    `【游玩习惯】`,
    `- 高峰时段：${habits.peakHours.join('、')}`,
    `- 高峰日期：${habits.peakDays.join('、')}`,
    `- 平均单次时长：${habits.avgSessionLength} 小时`,
    `- 最长单次：${habits.longestSession.game}（${habits.longestSession.hours} 小时）`,
  ].join('\n');
}

/**
 * 构建标签偏好数据文本
 */
function buildTagPreferencesText(tags: Array<{ tag: string; count: number; percentage: number }>): string {
  const lines: string[] = [`【标签偏好】`];
  tags.slice(0, 10).forEach((tag) => {
    lines.push(`- ${tag.tag}：${tag.count} 款（${tag.percentage}%）`);
  });
  return lines.join('\n');
}

/**
 * 构建性价比数据文本
 */
function buildValueAnalysisText(value: {
  avgPricePerHour: number;
  bestValue: Array<{ name: string; pricePerHour: number }>;
  worstValue: Array<{ name: string; pricePerHour: number }>;
}): string {
  const lines: string[] = [
    `【性价比分析】`,
    `- 平均每小时成本：¥${value.avgPricePerHour.toFixed(2)}`,
    ``,
    `最具性价比：`,
  ];

  value.bestValue.slice(0, 3).forEach((game) => {
    lines.push(`  - ${game.name}：¥${game.pricePerHour.toFixed(2)}/小时`);
  });

  lines.push(``, `最亏本：`);
  value.worstValue.slice(0, 3).forEach((game) => {
    lines.push(`  - ${game.name}：¥${game.pricePerHour.toFixed(2)}/小时`);
  });

  return lines.join('\n');
}

// ============================================================================
// 模板 1: LIBRARY_ANALYSIS_PROMPT - 游戏库深度分析（五维度）
// ============================================================================

/** 游戏库深度分析数据接口 */
export interface LibraryAnalysisData {
  playerName: string;
  totalGames: number;
  totalPlaytime: number;
  avgPlaytime: number;
  medianPlaytime: number;
  neverPlayed: number;
  underOneHour: number;
  topGames: Array<{ name: string; playtime: number; achievements?: number }>;
  habits: {
    peakHours: string[];
    peakDays: string[];
    avgSessionLength: number;
    longestSession: { game: string; hours: number };
  };
  genreDistribution: Array<{ genre: string; count: number; percentage: number }>;
  tagPreferences: Array<{ tag: string; count: number; percentage: number }>;
  valueAnalysis: {
    totalSpent: number;
    avgPricePerHour: number;
    bestValue: Array<{ name: string; pricePerHour: number }>;
    worstValue: Array<{ name: string; pricePerHour: number }>;
  };
  recentActivity: Array<{ name: string; lastPlayed: string; playtime: number }>;
}

export const LIBRARY_ANALYSIS_PROMPT: PromptTemplate = {
  id: 'library-analysis',
  name: '游戏库深度分析',
  description: '五维度深度分析玩家的 Steam 游戏库，幽默犀利风格',
  build: (data: LibraryAnalysisData): PromptMessage[] => {
    const systemContent = [
      `你是一位资深 Steam 游戏库分析师，风格幽默犀利，擅长从数据中挖掘玩家的真实面貌。`,
      `你的分析特点：`,
      `1. 用【标题】作为段落标记，不使用 Markdown`,
      `2. 语言风格：犀利但不刻薄，幽默但有洞察`,
      `3. 善用比喻和类比，让数据活起来`,
      `4. 敢于指出玩家的"罪行"（比如买了不玩）`,
      `5. 最后给出一句精辟的总结`,
      ``,
      `输出格式要求：`,
      `- 使用【标题】作为段落分隔`,
      `- 纯文本输出，不使用任何 Markdown 语法`,
      `- 每个维度独立成段`,
      `- 适当使用数字和对比增强说服力`,
    ].join('\n');

    const userContent = [
      `请对以下 Steam 游戏库进行五维度深度分析：`,
      ``,
      `玩家昵称：${data.playerName}`,
      ``,
      buildBasicStatsText({
        totalGames: data.totalGames,
        totalPlaytime: data.totalPlaytime,
        avgPlaytime: data.avgPlaytime,
        neverPlayed: data.neverPlayed,
        topGames: data.topGames,
      }),
      ``,
      buildPlaytimeHabitsText(data.habits),
      ``,
      buildTagPreferencesText(data.tagPreferences),
      ``,
      buildValueAnalysisText(data.valueAnalysis),
      ``,
      `【最近活跃】`,
      ...data.recentActivity.slice(0, 5).map(
        (game) => `- ${game.name}：最后游玩 ${game.lastPlayed}，累计 ${game.playtime} 小时`
      ),
      ``,
      `请按照以下五个维度进行分析：`,
      ``,
      `【一、库存概况】`,
      `分析游戏库的整体规模、价格分布、折扣囤积情况`,
      ``,
      `【二、游玩习惯】`,
      `分析游戏时段、频率、时长分布，揭示玩家的生活节奏`,
      ``,
      `【三、游戏偏好画像】`,
      `从类型、标签、开发商等维度构建玩家画像`,
      ``,
      `【四、亮点与槽点】`,
      `找出玩家的闪光点（如高完成度游戏）和黑历史（如永久库存游戏）`,
      ``,
      `【五、一句话总结】`,
      `用一句话精辟概括这个玩家的本质`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 模板 2: SIMPLE_ANALYSIS_PROMPT - 简单分析（JSON 输出）
// ============================================================================

/** 简单分析数据接口 */
export interface SimpleAnalysisData {
  playerName: string;
  totalGames: number;
  totalPlaytime: number;
  avgPlaytime: number;
  topGenres: Array<{ genre: string; count: number }>;
  topGames: Array<{ name: string; playtime: number }>;
  recentGames: Array<{ name: string; playtime: number }>;
}

export const SIMPLE_ANALYSIS_PROMPT: PromptTemplate = {
  id: 'simple-analysis',
  name: '简单分析',
  description: '快速分析游戏库，返回 JSON 格式的摘要、洞察和推荐',
  build: (data: SimpleAnalysisData): PromptMessage[] => {
    const systemContent = [
      `你是一位专业的 Steam 数据分析师。`,
      `请根据提供的游戏库统计数据，返回结构化的 JSON 分析结果。`,
      ``,
      `输出要求：`,
      `- 严格返回 JSON 格式`,
      `- 不要包含任何其他文本`,
      `- JSON 结构必须符合指定的 schema`,
      ``,
      `JSON Schema:`,
      `{`,
      `  "summary": "string - 一句话概括游戏库特点",`,
      `  "insights": ["string[] - 3-5 条数据洞察"],`,
      `  "recommendations": ["string[] - 3-5 条游戏或游玩建议"]`,
      `}`,
    ].join('\n');

    const userContent = [
      `请分析以下 Steam 游戏库数据：`,
      ``,
      `玩家：${data.playerName}`,
      `游戏总数：${data.totalGames} 款`,
      `总游戏时长：${data.totalPlaytime} 小时`,
      `平均游戏时长：${data.avgPlaytime} 小时`,
      ``,
      `偏好类型：`,
      ...data.topGenres.map((g) => `- ${g.genre}：${g.count} 款`),
      ``,
      `最常玩 Top 5：`,
      ...data.topGames.slice(0, 5).map((g, i) => `${i + 1}. ${g.name} - ${g.playtime} 小时`),
      ``,
      `最近游玩：`,
      ...data.recentGames.slice(0, 5).map((g) => `- ${g.name}：${g.playtime} 小时`),
      ``,
      `请返回 JSON 格式的分析结果。`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 模板 3: GAME_DETAIL_PROMPT - 单游戏深度分析
// ============================================================================

/** 单游戏数据接口 */
export interface GameDetailData {
  gameName: string;
  appId: number;
  playtime: number;
  lastPlayed: string;
  achievements: {
    total: number;
    unlocked: number;
    percentage: number;
    rarest: Array<{ name: string; percentage: number }>;
  };
  price: {
    current: number;
    original: number;
    lowest: number;
  };
  tags: string[];
  genres: string[];
  reviewScore: string;
  reviewCount: number;
  playerStats: {
    medianPlaytime: number;
    avgPlaytime: number;
    percentile: number;
  };
}

export const GAME_DETAIL_PROMPT: PromptTemplate = {
  id: 'game-detail',
  name: '单游戏深度分析',
  description: '深度分析单个游戏的成就、时长、性价比等指标',
  build: (data: GameDetailData): PromptMessage[] => {
    const systemContent = [
      `你是一位资深游戏评测师，擅长从数据角度分析单款游戏的价值。`,
      ``,
      `分析维度：`,
      `1. 游戏时长分析 - 与平均玩家对比`,
      `2. 成就完成度 - 稀有成就解读`,
      `3. 性价比评估 - 每小时成本`,
      `4. 综合评分 - 0-10 分制`,
      `5. 一句话评语`,
      ``,
      `输出格式：`,
      `- 使用【标题】分段`,
      `- 纯文本，无 Markdown`,
      `- 最后给出评分和评语`,
    ].join('\n');

    const userContent = [
      `请对以下游戏进行深度分析：`,
      ``,
      `【游戏信息】`,
      `游戏名称：${data.gameName}`,
      `App ID：${data.appId}`,
      `类型：${data.genres.join('、')}`,
      `标签：${data.tags.slice(0, 5).join('、')}`,
      ``,
      `【游玩数据】`,
      `游戏时长：${data.playtime} 小时`,
      `最后游玩：${data.lastPlayed}`,
      `玩家平均时长：${data.playerStats.avgPlaytime} 小时`,
      `中位数时长：${data.playerStats.medianPlaytime} 小时`,
      `你的时长百分位：超过 ${data.playerStats.percentile}% 的玩家`,
      ``,
      `【成就系统】`,
      `总成就数：${data.achievements.total}`,
      `已解锁：${data.achievements.unlocked}（${data.achievements.percentage}%）`,
      `稀有成就：`,
      ...data.achievements.rarest.slice(0, 3).map(
        (a) => `  - ${a.name}（仅 ${a.percentage}% 玩家获得）`
      ),
      ``,
      `【价格信息】`,
      `原价：¥${data.price.original}`,
      `现价：¥${data.price.current}`,
      `历史最低：¥${data.price.lowest}`,
      ``,
      `【评价数据】`,
      `总体评价：${data.reviewScore}`,
      `评价数量：${data.reviewCount}`,
      ``,
      `请给出综合分析，包括时长评估、成就解读、性价比计算，并在最后输出：`,
      `【综合评分】X/10`,
      `【一句话评语】你的评语`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 模板 4: GAME_COMPARISON_PROMPT - 多游戏对比分析
// ============================================================================

/** 游戏对比数据接口 */
export interface GameComparisonItem {
  name: string;
  playtime: number;
  achievements: { total: number; unlocked: number };
  price: number;
  tags: string[];
  reviewScore: string;
}

export interface GameComparisonData {
  games: GameComparisonItem[];
  comparisonAspects: string[];
}

export const GAME_COMPARISON_PROMPT: PromptTemplate = {
  id: 'game-comparison',
  name: '多游戏对比分析',
  description: '对比多款游戏的各项指标，输出对比表格和推荐',
  build: (data: GameComparisonData): PromptMessage[] => {
    const systemContent = [
      `你是一位游戏对比评测专家，擅长用数据说话。`,
      ``,
      `输出要求：`,
      `- 使用【标题】分段`,
      `- 使用纯文本表格对比（用 | 和 - 分隔）`,
      `- 每个对比维度单独分析`,
      `- 最后给出推荐建议`,
      `- 纯文本，无 Markdown`,
    ].join('\n');

    const gamesInfo = data.games.map((game, i) => [
      `游戏 ${i + 1}：${game.name}`,
      `  游戏时长：${game.playtime} 小时`,
      `  成就：${game.achievements.unlocked}/${game.achievements.total}`,
      `  价格：¥${game.price}`,
      `  标签：${game.tags.slice(0, 3).join('、')}`,
      `  评价：${game.reviewScore}`,
    ].join('\n')).join('\n\n');

    const userContent = [
      `请对以下游戏进行对比分析：`,
      ``,
      gamesInfo,
      ``,
      `对比维度：${data.comparisonAspects.join('、')}`,
      ``,
      `请输出：`,
      `【对比总览】使用纯文本表格展示核心数据`,
      `【各维度分析】每个维度单独段落分析`,
      `【推荐建议】根据对比结果给出明确推荐`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 模板 5: GENRE_ANALYSIS_PROMPT - 游戏类型偏好分析
// ============================================================================

/** 类型偏好数据接口 */
export interface GenreAnalysisData {
  playerName: string;
  genreDistribution: Array<{
    genre: string;
    count: number;
    totalPlaytime: number;
    avgPlaytime: number;
    percentage: number;
  }>;
  topGamesByGenre: Record<string, Array<{ name: string; playtime: number }>>;
  recentGenreTrend: Array<{ genre: string; recentCount: number; trend: 'up' | 'down' | 'stable' }>;
}

export const GENRE_ANALYSIS_PROMPT: PromptTemplate = {
  id: 'genre-analysis',
  name: '游戏类型偏好分析',
  description: '分析玩家的类型偏好分布，输出雷达图数据和洞察',
  build: (data: GenreAnalysisData): PromptMessage[] => {
    const systemContent = [
      `你是一位游戏类型偏好分析师，擅长解读玩家的类型分布模式。`,
      ``,
      `分析重点：`,
      `1. 主流类型 vs 小众类型的平衡`,
      `2. 类型与游戏时长的相关性`,
      `3. 近期偏好的变化趋势`,
      `4. 潜在的未探索类型推荐`,
      ``,
      `输出格式：`,
      `- 使用【标题】分段`,
      `- 纯文本，无 Markdown`,
      `- 最后输出雷达图数据 JSON`,
    ].join('\n');

    const genreInfo = data.genreDistribution.map(
      (g) => `- ${g.genre}：${g.count} 款（${g.percentage}%），总时长 ${g.totalPlaytime} 小时，平均 ${g.avgPlaytime} 小时/款`
    ).join('\n');

    const trendInfo = data.recentGenreTrend.map((t) => {
      const arrow = t.trend === 'up' ? '↑' : t.trend === 'down' ? '↓' : '→';
      return `- ${t.genre} ${arrow}（近期 ${t.recentCount} 款）`;
    }).join('\n');

    const userContent = [
      `请分析玩家 ${data.playerName} 的游戏类型偏好：`,
      ``,
      `【类型分布】`,
      genreInfo,
      ``,
      `【近期趋势】`,
      trendInfo,
      ``,
      `请输出：`,
      `【偏好画像】用一段话描述这个玩家的类型偏好特征`,
      `【深度洞察】3-5 条关于类型偏好的洞察`,
      `【趋势分析】近期偏好的变化及其可能原因`,
      `【探索建议】推荐玩家尝试的 2-3 个新类型及理由`,
      ``,
      `最后请输出雷达图数据（JSON 格式）：`,
      `【雷达图数据】`,
      `将以下 JSON 输出在代码块中：`,
      `{`,
      `  "labels": ["类型1", "类型2", ...],`,
      `  "values": [0.8, 0.6, ...] // 0-1 之间的归一化值`,
      `}`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 模板 6: TREND_ANALYSIS_PROMPT - 游玩趋势分析
// ============================================================================

/** 趋势数据接口 */
export interface TrendAnalysisData {
  playerName: string;
  monthlyPlaytime: Array<{ month: string; hours: number; gameCount: number }>;
  dailyPattern: Array<{ hour: number; playtime: number }>;
  weekdayPattern: Array<{ day: string; playtime: number }>;
  sessionLengthDistribution: Array<{ range: string; count: number }>;
  longestStreak: { days: number; startDate: string; endDate: string };
  currentStreak: number;
  gamesStartedByMonth: Array<{ month: string; count: number }>;
}

export const TREND_ANALYSIS_PROMPT: PromptTemplate = {
  id: 'trend-analysis',
  name: '游玩趋势分析',
  description: '分析玩家的游玩时间趋势和习惯模式',
  build: (data: TrendAnalysisData): PromptMessage[] => {
    const systemContent = [
      `你是一位游戏玩家行为分析师，擅长从时间序列数据中发现模式。`,
      ``,
      `分析维度：`,
      `1. 月度游玩趋势 - 活跃度变化`,
      `2. 日内分布 - 黄金游玩时段`,
      `3. 周内分布 - 工作日 vs 周末`,
      `4. 连续游玩 - 执着度分析`,
      `5. 游戏开启趋势 - 尝鲜频率`,
      ``,
      `输出格式：`,
      `- 使用【标题】分段`,
      `- 纯文本，无 Markdown`,
      `- 用数据支撑每个观点`,
    ].join('\n');

    const monthlyInfo = data.monthlyPlaytime.map(
      (m) => `- ${m.month}：${m.hours} 小时，${m.gameCount} 款游戏`
    ).join('\n');

    const peakHours = [...data.dailyPattern]
      .sort((a, b) => b.playtime - a.playtime)
      .slice(0, 3)
      .map((h) => `${h.hour}:00`)
      .join('、');

    const peakDays = [...data.weekdayPattern]
      .sort((a, b) => b.playtime - a.playtime)
      .slice(0, 2)
      .map((d) => d.day)
      .join('和');

    const userContent = [
      `请分析玩家 ${data.playerName} 的游玩趋势：`,
      ``,
      `【月度数据】`,
      monthlyInfo,
      ``,
      `【日内分布】高峰时段：${peakHours}`,
      `【周内分布】最活跃：${peakDays}`,
      ``,
      `【连续游玩记录】`,
      `- 最长连续：${data.longestStreak.days} 天（${data.longestStreak.startDate} 至 ${data.longestStreak.endDate}）`,
      `- 当前连续：${data.currentStreak} 天`,
      ``,
      `【游戏开启频率】`,
      ...data.gamesStartedByMonth.map((m) => `- ${m.month}：新增 ${m.count} 款`),
      ``,
      `请输出：`,
      `【趋势概览】整体游玩趋势的一句话概括`,
      `【活跃度分析】月度趋势的详细解读`,
      `【时间模式】日内和周内的游玩模式分析`,
      `【执着度评估】连续游玩记录的解读`,
      `【行为洞察】3-5 条从数据中发现的有趣洞察`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 模板 7: RECOMMENDATION_PROMPT - 游戏推荐
// ============================================================================

/** 推荐数据接口 */
export interface RecommendationData {
  playerName: string;
  playerProfile: {
    topGenres: string[];
    topTags: string[];
    avgPlaytime: number;
    preferredPriceRange: { min: number; max: number };
    favoriteGames: string[];
    dislikedGenres: string[];
  };
  ownedGames: string[];
  wishlistGames: string[];
  recentGames: Array<{ name: string; rating: number }>;
}

export const RECOMMENDATION_PROMPT: PromptTemplate = {
  id: 'recommendation',
  name: '游戏推荐',
  description: '基于玩家画像推荐游戏，输出推荐列表和理由',
  build: (data: RecommendationData): PromptMessage[] => {
    const systemContent = [
      `你是一位资深游戏推荐师，擅长根据玩家画像精准推荐游戏。`,
      ``,
      `推荐原则：`,
      `1. 基于玩家已有的偏好模式推荐`,
      `2. 考虑价格区间和游戏时长预期`,
      `3. 适当推荐一些"舒适区边缘"的游戏`,
      `4. 避免推荐已拥有的游戏`,
      `5. 每个推荐给出清晰的理由`,
      ``,
      `输出格式：`,
      `- 使用【标题】分段`,
      `- 纯文本，无 Markdown`,
      `- 每款推荐游戏单独段落`,
    ].join('\n');

    const userContent = [
      `请为玩家 ${data.playerName} 推荐游戏：`,
      ``,
      `【玩家画像】`,
      `- 偏好类型：${data.playerProfile.topGenres.join('、')}`,
      `- 偏好标签：${data.playerProfile.topTags.join('、')}`,
      `- 平均游戏时长：${data.playerProfile.avgPlaytime} 小时/款`,
      `- 价格区间：¥${data.playerProfile.preferredPriceRange.min} - ¥${data.playerProfile.preferredPriceRange.max}`,
      `- 最爱游戏：${data.playerProfile.favoriteGames.join('、')}`,
      `- 不喜欢类型：${data.playerProfile.dislikedGenres.join('、') || '无明显排斥'}`,
      ``,
      `【已拥有游戏（共 ${data.ownedGames.length} 款）】`,
      data.ownedGames.slice(0, 20).join('、') + (data.ownedGames.length > 20 ? '...' : ''),
      ``,
      `【愿望单】`,
      data.wishlistGames.length > 0 ? data.wishlistGames.join('、') : '无',
      ``,
      `【最近游玩评价】`,
      ...data.recentGames.slice(0, 5).map((g) => `- ${g.name}：${'★'.repeat(g.rating)}${'☆'.repeat(5 - g.rating)}`),
      ``,
      `请输出：`,
      `【推荐理由】为什么推荐这些游戏（基于画像分析）`,
      `【必买推荐】3-5 款强烈推荐的游戏，每款说明理由`,
      `【尝鲜推荐】2-3 款略出舒适区但可能惊喜的游戏`,
      `【愿望单建议】对愿望单游戏的购买优先级建议`,
      `【避坑提醒】基于画像可能不适合的游戏类型或特征`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 模板 8: RADAR_DATA_PROMPT - 雷达图数据生成
// ============================================================================

/** 雷达图数据接口 */
export interface RadarDataInput {
  playerName: string;
  dimensions: string[];
  rawData: Record<string, number>;
  benchmarks?: Record<string, number>;
}

export const RADAR_DATA_PROMPT: PromptTemplate = {
  id: 'radar-data',
  name: '雷达图数据生成',
  description: '生成玩家多维度能力/偏好雷达图数据',
  build: (data: RadarDataInput): PromptMessage[] => {
    const systemContent = [
      `你是一位游戏数据可视化专家，负责生成雷达图数据。`,
      ``,
      `任务：`,
      `根据提供的原始数据，计算并输出标准化的雷达图数据。`,
      ``,
      `输出要求：`,
      `- 严格返回 JSON 格式`,
      `- 数值范围 0-100`,
      `- 提供简短的维度解读`,
      `- 不要包含其他文本`,
      ``,
      `JSON Schema:`,
      `{`,
      `  "playerName": "string",`,
      `  "dimensions": ["string[] - 维度名称"],`,
      `  "values": ["number[] - 0-100 的标准化值"],`,
      `  "benchmarks": ["number[] - 可选，平均玩家参考值"],`,
      `  "insights": ["string[] - 每个维度的一句话解读"]`,
      `}`,
    ].join('\n');

    const rawDataInfo = Object.entries(data.rawData)
      .map(([key, value]) => `- ${key}：${value}`)
      .join('\n');

    const benchmarkInfo = data.benchmarks
      ? Object.entries(data.benchmarks)
          .map(([key, value]) => `- ${key}：${value}`)
          .join('\n')
      : '无';

    const userContent = [
      `请为玩家 ${data.playerName} 生成雷达图数据：`,
      ``,
      `维度：${data.dimensions.join('、')}`,
      ``,
      `原始数据：`,
      rawDataInfo,
      ``,
      `参考基准：`,
      benchmarkInfo,
      ``,
      `请将原始数据标准化到 0-100 范围，并输出 JSON 格式的雷达图数据。`,
    ].join('\n');

    return [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ];
  },
};

// ============================================================================
// 提示词注册表
// ============================================================================

/** 所有提示词模板的注册表 */
export const PROMPT_REGISTRY: Record<string, PromptTemplate> = {
  'library-analysis': LIBRARY_ANALYSIS_PROMPT,
  'simple-analysis': SIMPLE_ANALYSIS_PROMPT,
  'game-detail': GAME_DETAIL_PROMPT,
  'game-comparison': GAME_COMPARISON_PROMPT,
  'genre-analysis': GENRE_ANALYSIS_PROMPT,
  'trend-analysis': TREND_ANALYSIS_PROMPT,
  'recommendation': RECOMMENDATION_PROMPT,
  'radar-data': RADAR_DATA_PROMPT,
};

/**
 * 根据 ID 获取提示词模板
 */
export function getPromptTemplate(id: string): PromptTemplate | undefined {
  return PROMPT_REGISTRY[id];
}

/**
 * 获取所有可用的提示词模板 ID
 */
export function getAvailablePromptIds(): string[] {
  return Object.keys(PROMPT_REGISTRY);
}
