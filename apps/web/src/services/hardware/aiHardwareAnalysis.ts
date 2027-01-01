/**
 * AI 硬件性能分析服务
 *
 * 调用 AI (callAiApi + getAiConfig) 进行：
 * 1. 综合性能评估 — 基于用户 PC 配置 + 游戏库需求数据
 * 2. 瓶颈分析 — 识别最影响性能的组件
 * 3. 升级建议 — 给出性价比升级路径
 * 4. 推荐配置 — 根据用户预算和目标分辨率推荐装机方案
 *
 * 参考 dropreference.com 的 Guided/Expert 装机模式。
 */

import { callAiApi, getAiConfig } from '@/lib/aiClient';
import { getGPUById, getCPUById, getRAMById } from '@/data/hardware';
import type { PCConfig, GameCompatibility, HardwareStats, AIHardwareAnalysisResult } from '@/types/hardware';

/**
 * 安全解析 AI 返回的 JSON
 *
 * 处理 AI 返回中可能包含的 markdown 代码块包裹。
 */
function safeParseJson<T>(content: string): T {
  let text = content.trim();

  // 去除 markdown 代码块包裹
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  }

  // 尝试提取第一个 JSON 对象
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    text = jsonMatch[0];
  }

  return JSON.parse(text) as T;
}

/**
 * 构建硬件分析提示词
 */
function buildHardwarePrompt(
  config: PCConfig,
  stats: HardwareStats,
  topGames: GameCompatibility[],
  bottleneckGames: GameCompatibility[],
): string {
  const gpu = getGPUById(config.gpuId);
  const cpu = getCPUById(config.cpuId);
  const ram = getRAMById(config.ramId);

  const configSummary = `## 用户当前 PC 配置
- GPU: ${gpu?.name ?? config.gpuId}（等级 ${gpu?.tier ?? '?'}，性能分 ${gpu?.score ?? 0}，显存 ${gpu?.vram ?? 0}GB）
- CPU: ${cpu?.name ?? config.cpuId}（等级 ${cpu?.tier ?? '?'}，性能分 ${cpu?.score ?? 0}，${cpu?.cores ?? 0}核${cpu?.threads ?? 0}线程）
- 内存: ${ram?.capacity ?? 0}GB ${ram?.generation ?? ''} @ ${ram?.frequency ?? 0}MHz（等级 ${ram?.tier ?? '?'}）
- 存储: ${config.storageType.toUpperCase()}
- 目标分辨率: ${config.resolution}
- 光线追踪: ${config.hasRayTracing ? '支持' : '不支持'}`;

  const statsSummary = `## 游戏库兼容性统计
- 游戏总数: ${stats.totalGames}
- 有配置需求数据: ${stats.gamesWithRequirements}
- 预测可跑 Ultra: ${stats.ultraCount} 款
- 预测可跑 High: ${stats.highCount} 款
- 预测可跑 Medium: ${stats.mediumCount} 款
- 预测仅 Low: ${stats.lowCount} 款
- 预测无法运行: ${stats.unplayableCount} 款
- 无需求数据: ${stats.noDataCount} 款
- 平均兼容性分数: ${stats.avgScore}/100
- 最常见瓶颈: ${stats.topBottleneck === 'none' ? '无显著瓶颈' : stats.topBottleneck.toUpperCase()}`;

  const topGamesText = topGames.length > 0
    ? topGames.slice(0, 10).map((g) =>
        `- ${g.name} (AppID:${g.appId}): 预测画质=${g.predictedQuality}, FPS=${g.predictedFPS.avg}, 瓶颈=${g.bottleneck}, 分数=${g.score}/100`
      ).join('\n')
    : '无游戏数据';

  const bottleneckGamesText = bottleneckGames.length > 0
    ? bottleneckGames.slice(0, 10).map((g) =>
        `- ${g.name}: 预测画质=${g.predictedQuality}, 瓶颈=${g.bottleneck}, 最低配置${g.minimumStatus.met ? '达标' : '不达标'}, 推荐配置${g.recommendedStatus.met ? '达标' : '不达标'}`
      ).join('\n')
    : '无瓶颈游戏';

  return `# 角色
你是一位精通 PC 硬件和游戏性能优化的资深硬件分析师，熟悉 NVIDIA/AMD/Intel 全线产品、Steam 游戏配置需求和性能基准测试数据。你的分析风格类似 dropreference.com 的专家模式：数据驱动、精准到位、给出可执行的升级建议。

# 任务
基于用户的 PC 配置和 Steam 游戏库兼容性分析数据，生成一份全面的硬件性能分析报告，包含：总体评估、性能预测摘要、瓶颈分析、游戏运行预测、升级建议和推荐配置。

${configSummary}

${statsSummary}

## 表现最佳的游戏（Top 10）
${topGamesText}

## 存在瓶颈的游戏（Top 10）
${bottleneckGamesText}

# 输出格式
严格按以下 JSON 格式输出，不要输出任何其他文字。
{
  "overallAssessment": "2-4句总体评估：当前配置的整体水平、能流畅运行的游戏比例、主要优势与不足",
  "performanceSummary": "2-3句性能预测摘要：平均 FPS 水平、目标分辨率下的表现、光追能力评估",
  "bottleneckAnalysis": {
    "component": "gpu|cpu|ram|storage|none",
    "impact": "1-2句瓶颈影响描述，包含具体数据",
    "suggestion": "1-2句针对性的解决建议"
  },
  "gamePredictions": [
    {
      "gameName": "游戏名称",
      "appId": 0,
      "quality": "ultra|high|medium|low|unplayable",
      "fps": 60,
      "resolution": "1080p|1440p|4k",
      "rayTracing": false,
      "notes": "1句备注：为什么能达到这个画质或为什么达不到"
    }
  ],
  "upgradeSuggestions": [
    {
      "component": "gpu|cpu|ram|storage",
      "current": "当前型号",
      "recommended": "推荐升级型号",
      "reason": "1-2句升级理由，包含性能提升数据",
      "estimatedImprovement": "预计提升：如 +30% FPS 或 从 medium 到 ultra",
      "priority": "high|medium|low"
    }
  ],
  "recommendedBuilds": [
    {
      "name": "配置名称（如'1080p高画质主机'）",
      "budget": "预算范围（如 ¥5000-7000）",
      "gpu": "推荐 GPU",
      "cpu": "推荐 CPU",
      "ram": "推荐内存",
      "targetResolution": "1080p|1440p|4k",
      "targetQuality": "ultra|high|medium",
      "description": "1-2句配置说明"
    }
  ]
}

# 要求
1. gamePredictions 包含 5-8 款游戏的预测，从上面的游戏列表中选择，优先选择热门或瓶颈游戏
2. upgradeSuggestions 包含 2-4 条升级建议，按优先级排序
3. recommendedBuilds 包含 2-3 套推荐配置，覆盖不同预算档位
4. 所有 FPS 数值为整数，基于用户当前配置和目标分辨率估算
5. rayTracing 仅在 GPU 支持光追且游戏支持时为 true
6. 输出必须是合法 JSON`;
}

/**
 * AI 硬件性能分析
 *
 * @param config 用户 PC 配置
 * @param stats 硬件分析统计
 * @param topGames 表现最佳的游戏列表
 * @param bottleneckGames 存在瓶颈的游戏列表
 */
export async function analyzeHardwareWithAI(
  config: PCConfig,
  stats: HardwareStats,
  topGames: GameCompatibility[],
  bottleneckGames: GameCompatibility[],
): Promise<AIHardwareAnalysisResult> {
  const prompt = buildHardwarePrompt(config, stats, topGames, bottleneckGames);

  const ai = await getAiConfig();
  const apiKey = ai.openaiApiKey || ai.geminiApiKey || '';
  if (!apiKey) {
    throw new Error('未配置 AI API Key，请在设置页配置');
  }

  const content = await callAiApi(prompt, ai, apiKey, {
    temperature: 0.4,
    maxTokens: 4096,
  });

  const result = safeParseJson<AIHardwareAnalysisResult>(content);

  if (!result.overallAssessment || !result.bottleneckAnalysis) {
    throw new Error('AI 返回结构不完整');
  }

  return result;
}

/**
 * AI 单游戏性能预测
 *
 * 针对单个游戏，结合用户配置和 Steam 推荐配置数据，
 * 给出更精确的 FPS 预测和画质设置建议。
 */
export async function predictGamePerformanceWithAI(
  config: PCConfig,
  game: GameCompatibility,
): Promise<{
  predictedFPS: number;
  recommendedSettings: string;
  bottleneck: string;
  tips: string[];
}> {
  const gpu = getGPUById(config.gpuId);
  const cpu = getCPUById(config.cpuId);
  const ram = getRAMById(config.ramId);

  const minReq = game.requirements?.minimum;
  const recReq = game.requirements?.recommended;

  const prompt = `# 角色
你是一位 PC 游戏性能优化专家，能根据硬件配置和游戏需求精确预测游戏运行表现。

# 任务
基于用户 PC 配置和游戏配置需求，预测该游戏在用户配置下的运行表现，给出 FPS 预测、推荐画质设置和优化建议。

# 输入数据
## 用户配置
- GPU: ${gpu?.name ?? '未知'}（${gpu?.vram ?? 0}GB VRAM，等级 ${gpu?.tier ?? '?'}）
- CPU: ${cpu?.name ?? '未知'}（${cpu?.cores ?? 0}核）
- 内存: ${ram?.capacity ?? 0}GB ${ram?.generation ?? ''}
- 存储: ${config.storageType.toUpperCase()}
- 目标分辨率: ${config.resolution}
- 光追支持: ${config.hasRayTracing ? '是' : '否'}

## 游戏信息
- 名称: ${game.name} (AppID: ${game.appId})
- 最低配置: ${minReq ? `GPU=${minReq.gpu ?? '未知'}(${minReq.gpuTier ?? '?'}), CPU=${minReq.cpu ?? '未知'}(${minReq.cpuTier ?? '?'}), RAM=${minReq.ram ?? '?'}GB` : '无数据'}
- 推荐配置: ${recReq ? `GPU=${recReq.gpu ?? '未知'}(${recReq.gpuTier ?? '?'}), CPU=${recReq.cpu ?? '未知'}(${recReq.cpuTier ?? '?'}), RAM=${recReq.ram ?? '?'}GB` : '无数据'}
- 本地引擎预测: 画质=${game.predictedQuality}, FPS=${game.predictedFPS.avg}, 瓶颈=${game.bottleneck}

# 输出格式
严格按以下 JSON 格式输出，不要输出其他文字。
{
  "predictedFPS": 60,
  "recommendedSettings": "推荐的画质设置：如'高画质 1080p，关闭光追'",
  "bottleneck": "瓶颈组件及影响描述",
  "tips": ["优化建议1", "优化建议2", "优化建议3"]
}

# 要求
- predictedFPS 为整数，基于目标分辨率估算
- tips 包含 2-4 条具体可操作的优化建议
- 输出必须是合法 JSON`;

  const ai = await getAiConfig();
  const apiKey = ai.openaiApiKey || ai.geminiApiKey || '';
  if (!apiKey) {
    throw new Error('未配置 AI API Key');
  }

  const content = await callAiApi(prompt, ai, apiKey, {
    temperature: 0.3,
    maxTokens: 1024,
  });

  return safeParseJson(content);
}
