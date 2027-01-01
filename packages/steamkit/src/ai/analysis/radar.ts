/**
 * 雷达图数据生成工具
 *
 * 从游戏库数据生成多维度雷达图数据，用于可视化展示玩家画像
 */

import type { LibraryGameEntry, LibraryAnalysisReport, RadarAnalysisResult } from './types.js';

// ============================================================================
// 雷达图数据接口
// ============================================================================

export interface RadarChartDataset {
  label: string;
  data: number[];
  backgroundColor?: string;
  borderColor?: string;
}

export interface RadarChartData {
  labels: string[];
  datasets: RadarChartDataset[];
}

// ============================================================================
// 辅助函数
// ============================================================================

/**
 * 归一化分数到 0-100 范围
 */
function normalizeScore(value: number, min: number, max: number): number {
  if (max === min) return 50;
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(((clamped - min) / (max - min)) * 100);
}

/**
 * 从游戏标签统计中提取类型分布
 */
function getTagDistribution(games: LibraryGameEntry[]): Map<string, number> {
  const tagCount = new Map<string, number>();

  for (const game of games) {
    if (game.tags) {
      for (const tag of game.tags) {
        tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
      }
    }
    // 也从 type 字段提取
    if (game.type) {
      const types = game.type.split(',').map((t) => t.trim()).filter(Boolean);
      for (const t of types) {
        tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
      }
    }
  }

  return tagCount;
}

// ============================================================================
// 雷达图数据生成
// ============================================================================

/**
 * 生成玩家游戏偏好雷达图数据
 * 基于游戏标签分布计算各维度得分
 */
export function generatePreferenceRadar(games: LibraryGameEntry[]): RadarChartData {
  // 定义偏好维度及其关联标签
  const dimensions: { label: string; tags: string[] }[] = [
    { label: '动作', tags: ['动作', 'Action', '格斗', 'Fighting'] },
    { label: '冒险', tags: ['冒险', 'Adventure', '探索', 'Exploration'] },
    { label: '策略', tags: ['策略', 'Strategy', '战术', 'Tactical', '回合制', 'Turn-Based'] },
    { label: '角色扮演', tags: ['角色扮演', 'RPG', 'JRPG', 'ARPG'] },
    { label: '射击', tags: ['射击', 'Shooter', 'FPS', 'TPS', '第一人称'] },
    { label: '模拟', tags: ['模拟', 'Simulation', '经营', '管理'] },
    { label: '休闲', tags: ['休闲', 'Casual', '独立', 'Indie', '解谜', 'Puzzle'] },
    { label: '多人', tags: ['多人', 'Multiplayer', '合作', 'Co-op', 'MMO', '在线'] },
  ];

  const tagDist = getTagDistribution(games);
  const playedGames = games.filter((g) => g.hours > 0);

  const scores = dimensions.map((dim) => {
    let matchCount = 0;
    for (const tag of dim.tags) {
      matchCount += tagDist.get(tag) ?? 0;
    }
    // 按已玩游戏数量归一化
    return playedGames.length > 0
      ? normalizeScore(matchCount / playedGames.length, 0, 0.8)
      : 0;
  });

  return {
    labels: dimensions.map((d) => d.label),
    datasets: [
      {
        label: '游戏偏好',
        data: scores,
        backgroundColor: 'rgba(54, 162, 235, 0.2)',
        borderColor: 'rgba(54, 162, 235, 1)',
      },
    ],
  };
}

/**
 * 生成游玩习惯雷达图数据
 * 基于游玩时长、频率等计算各维度得分
 */
export function generateHabitsRadar(report: LibraryAnalysisReport): RadarChartData {
  const { basic, habits } = report;

  // 维度：库深度、时长集中度、新鲜感、活跃度、收藏习惯、忠诚度
  const labels = ['库深度', '时长集中度', '新鲜感', '活跃度', '收藏习惯', '忠诚度'];

  // 库深度：游戏总数（0-500 归一化）
  const libraryDepth = normalizeScore(basic.totalGames, 0, 500);

  // 时长集中度：top 游戏时长占比
  const topHours = habits.topGames.reduce((sum, g) => sum + g.hours, 0);
  const concentration = basic.totalHours > 0
    ? normalizeScore(topHours / basic.totalHours, 0, 1)
    : 0;

  // 新鲜感：最近两周有游玩记录的游戏数
  const recentCount = habits.recentGames.length;
  const freshness = normalizeScore(recentCount, 0, 20);

  // 活跃度：已玩游戏比例
  const activity = normalizeScore(1 - basic.unplayedRate, 0, 1);

  // 收藏习惯：未玩游戏比例（越高 = 越爱收藏不玩）
  const collectionHabit = normalizeScore(basic.unplayedRate, 0, 1);

  // 忠诚度：100h+ 游戏占比
  const loyalty = basic.totalGames > 0
    ? normalizeScore(basic.over100hCount / basic.totalGames, 0, 0.3)
    : 0;

  const data = [libraryDepth, concentration, freshness, activity, collectionHabit, loyalty];

  return {
    labels,
    datasets: [
      {
        label: '游玩习惯',
        data,
        backgroundColor: 'rgba(255, 99, 132, 0.2)',
        borderColor: 'rgba(255, 99, 132, 1)',
      },
    ],
  };
}

/**
 * 生成价值分析雷达图数据
 */
export function generateValueRadar(report: LibraryAnalysisReport): RadarChartData {
  const { basic, value } = report;

  const labels = ['游玩价值', '库利用率', '重度投入', '价格敏感', '消费活跃', '性价比'];

  // 游玩价值：平均游玩时长（0-200h 归一化）
  const playValue = normalizeScore(basic.avgHours, 0, 200);

  // 库利用率：已玩比例
  const utilization = normalizeScore(1 - basic.unplayedRate, 0, 1);

  // 重度投入：100h+ 游戏数量
  const deepInvest = normalizeScore(basic.over100hCount, 0, 30);

  // 价格敏感：平均价格（越低越敏感）
  const priceSensitivity = value.avgPricePerGame > 0
    ? normalizeScore(200 - value.avgPricePerGame, 0, 200)
    : 50;

  // 消费活跃：总消费金额
  const spending = normalizeScore(value.totalEstimatedSpend, 0, 20000);

  // 性价比：每小时成本（越低越好）
  const costEfficiency = value.avgPricePerHour > 0
    ? normalizeScore(50 - value.avgPricePerHour, 0, 50)
    : 50;

  const data = [playValue, utilization, deepInvest, priceSensitivity, spending, costEfficiency];

  return {
    labels,
    datasets: [
      {
        label: '价值分析',
        data,
        backgroundColor: 'rgba(75, 192, 192, 0.2)',
        borderColor: 'rgba(75, 192, 192, 1)',
      },
    ],
  };
}

/**
 * 从 AI 分析结果生成雷达图数据
 */
export function generateRadarFromAI(result: RadarAnalysisResult): RadarChartData {
  return {
    labels: result.dimensions.map((d) => d.label ?? d.dimension),
    datasets: [
      {
        label: result.title,
        data: result.dimensions.map((d) => d.score),
        backgroundColor: 'rgba(153, 102, 255, 0.2)',
        borderColor: 'rgba(153, 102, 255, 1)',
      },
    ],
  };
}
