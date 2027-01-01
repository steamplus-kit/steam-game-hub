/**
 * 硬件分析引擎
 *
 * 核心功能：
 * 1. 解析 Steam appdetails pc_requirements HTML 文本 → 结构化需求
 * 2. 将需求文本中的 GPU/CPU/RAM 匹配到硬件数据库等级
 * 3. 比较用户 PC 配置 vs 游戏需求，计算兼容性
 * 4. 预测画质和 FPS 范围
 *
 * 参考 dropreference.com 的硬件分级模型。
 */

import type {
  ParsedRequirements,
  GameRequirement,
  PCConfig,
  GameCompatibility,
  CompatibilityStatus,
  QualityPreset,
  BottleneckType,
  HardwareComponent,
  HardwareStats,
  PerformanceTier,
} from '@/types/hardware';
import { GPU_DATABASE, CPU_DATABASE, getGPUById, getCPUById, getRAMById, compareTiers, RESOLUTION_FACTORS } from '@/data/hardware';
import type { GameRecord } from '@/db/types';

// ═══════════════════════════════════════════════════════
// 1. Steam 需求 HTML 解析
// ═══════════════════════════════════════════════════════

/**
 * 解析 Steam appdetails 的 pc_requirements HTML 文本
 *
 * Steam 需求格式示例：
 * "<strong>Minimum:</strong><br><ul class="bb_ul"><li>OS: Windows 10 64-bit</li>
 * <li>Processor: Intel Core i5-6600K / AMD Ryzen 5 1600</li>
 * <li>Memory: 8 GB RAM</li>
 * <li>Graphics: NVIDIA GTX 1060 / AMD RX 580</li>
 * <li>DirectX: Version 12</li>
 * <li>Storage: 50 GB available space</li></ul>"
 */
export function parseRequirements(
  rawMinimum?: string,
  rawRecommended?: string,
): ParsedRequirements {
  return {
    minimum: rawMinimum ? parseRequirementBlock(rawMinimum) : undefined,
    recommended: rawRecommended ? parseRequirementBlock(rawRecommended) : undefined,
    rawMinimum,
    rawRecommended,
  };
}

/** 解析单个需求块（minimum 或 recommended） */
function parseRequirementBlock(html: string): GameRequirement {
  const text = htmlToText(html);
  const req: GameRequirement = {};

  // 提取 OS
  const osMatch = text.match(/OS:\s*(.+?)(?:\n|Processor|Memory|Graphics|DirectX|Storage|Network|Notes|$)/i);
  if (osMatch) req.os = osMatch[1].trim();

  // 提取 CPU
  const cpuMatch = text.match(/(?:Processor|CPU):\s*(.+?)(?:\n|Memory|Graphics|DirectX|Storage|Network|Notes|$)/i);
  if (cpuMatch) {
    req.cpu = cpuMatch[1].trim();
    req.cpuTier = matchCPUTier(req.cpu);
  }

  // 提取 RAM
  const ramMatch = text.match(/(?:Memory|RAM):\s*(\d+)\s*GB/i);
  if (ramMatch) {
    req.ram = parseInt(ramMatch[1], 10);
    req.ramTier = ramToTier(req.ram);
  }

  // 提取 GPU
  const gpuMatch = text.match(/(?:Graphics|GPU|Video):\s*(.+?)(?:\n|DirectX|Storage|Network|Notes|$)/i);
  if (gpuMatch) {
    req.gpu = gpuMatch[1].trim();
    req.gpuTier = matchGPUTier(req.gpu);
  }

  // 提取存储
  const storageMatch = text.match(/Storage:\s*(.+?)(?:\n|Network|Notes|$)/i);
  if (storageMatch) {
    req.storage = storageMatch[1].trim();
    req.storageTier = storageToTier(req.storage);
  }

  // 提取网络
  const networkMatch = text.match(/Network:\s*(.+?)(?:\n|Notes|$)/i);
  if (networkMatch) req.network = networkMatch[1].trim();

  // 提取备注
  const notesMatch = text.match(/Notes:\s*(.+)$/i);
  if (notesMatch) req.notes = notesMatch[1].trim();

  return req;
}

/** HTML 转纯文本 */
function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '')
    .replace(/<\/?ul[^>]*>/gi, '')
    .replace(/<\/?strong[^>]*>/gi, '')
    .replace(/<\/?a[^>]*>/gi, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ═══════════════════════════════════════════════════════
// 2. 硬件名称匹配到等级
// ═══════════════════════════════════════════════════════

/**
 * 将需求文本中的 GPU 名称匹配到硬件数据库等级
 */
export function matchGPUTier(gpuText: string): PerformanceTier {
  const text = gpuText.toLowerCase();

  // 精确匹配
  for (const gpu of GPU_DATABASE) {
    const pattern = gpu.name.toLowerCase().replace(/\s+/g, '.*');
    if (new RegExp(pattern, 'i').test(text)) {
      return gpu.tier;
    }
  }

  // 模糊匹配 - NVIDIA
  if (text.includes('rtx 50')) {
    if (text.includes('90') || text.includes('80')) return 'S+';
    if (text.includes('70')) return 'S';
    return 'A';
  }
  if (text.includes('rtx 40')) {
    if (text.includes('90')) return 'S+';
    if (text.includes('80')) return 'S';
    if (text.includes('70')) return 'A';
    return 'B';
  }
  if (text.includes('rtx 30')) {
    if (text.includes('90')) return 'A';
    if (text.includes('80')) return 'A';
    if (text.includes('70')) return 'B';
    return 'C';
  }
  if (text.includes('rtx 20')) {
    if (text.includes('80')) return 'B';
    return 'C';
  }
  if (text.includes('gtx 16')) return 'D';
  if (text.includes('gtx 10')) return 'D';

  // 模糊匹配 - AMD
  if (text.includes('rx 90')) {
    if (text.includes('xt')) return 'S';
    return 'A';
  }
  if (text.includes('rx 79')) return 'S';
  if (text.includes('rx 78')) return 'A';
  if (text.includes('rx 77')) return 'A';
  if (text.includes('rx 76')) return 'C';
  if (text.includes('rx 68')) return 'A';
  if (text.includes('rx 67')) return 'B';
  if (text.includes('rx 66')) return 'C';
  if (text.includes('rx 65') || text.includes('rx 64')) return 'D';
  if (text.includes('rx 5')) return 'D';

  // 通用关键词
  if (text.includes('intel arc')) return 'C';
  if (text.includes('iris') || text.includes('uhd') || text.includes('hd ')) return 'F';

  return 'C'; // 默认中等
}

/**
 * 将需求文本中的 CPU 名称匹配到等级
 */
export function matchCPUTier(cpuText: string): PerformanceTier {
  const text = cpuText.toLowerCase();

  // 精确匹配
  for (const cpu of CPU_DATABASE) {
    const pattern = cpu.name.toLowerCase().replace(/\s+/g, '.*').replace(/-/g, '[-]?');
    if (new RegExp(pattern, 'i').test(text)) {
      return cpu.tier;
    }
  }

  // 模糊匹配 - Intel
  if (text.includes('ultra 9') || text.includes('i9-14') || text.includes('i9-13')) return 'S+';
  if (text.includes('ultra 7') || text.includes('i9-12') || text.includes('i7-14') || text.includes('i7-13')) return 'S';
  if (text.includes('ultra 5') || text.includes('i7-12') || text.includes('i7-11') || text.includes('i5-14') || text.includes('i5-13')) return 'A';
  if (text.includes('i5-12') || text.includes('i5-10') || text.includes('i7-10')) return 'B';
  if (text.includes('i5-9') || text.includes('i5-8') || text.includes('i3')) return 'C';

  // 模糊匹配 - AMD
  if (text.includes('ryzen 9 99') || text.includes('ryzen 9 79')) return 'S+';
  if (text.includes('ryzen 9')) return 'S';
  if (text.includes('ryzen 7 97') || text.includes('ryzen 7 78') || text.includes('ryzen 7 77')) return 'A';
  if (text.includes('ryzen 7')) return 'B';
  if (text.includes('ryzen 5 96') || text.includes('ryzen 5 76')) return 'A';
  if (text.includes('ryzen 5 56') || text.includes('ryzen 5 36')) return 'B';
  if (text.includes('ryzen 5')) return 'C';
  if (text.includes('ryzen 3')) return 'D';

  return 'C';
}

/** RAM GB 转等级 */
function ramToTier(ram: number): PerformanceTier {
  if (ram >= 32) return 'S';
  if (ram >= 16) return 'A';
  if (ram >= 8) return 'B';
  if (ram >= 4) return 'C';
  return 'D';
}

/** 存储需求转等级 */
function storageToTier(storage: string): PerformanceTier {
  const text = storage.toLowerCase();
  if (text.includes('ssd') || text.includes('nvme')) return 'A';
  if (text.includes('hdd') || text.includes('hard')) return 'C';
  return 'B';
}

// ═══════════════════════════════════════════════════════
// 3. 兼容性分析
// ═══════════════════════════════════════════════════════

/**
 * 分析单个游戏的兼容性
 */
export function analyzeGameCompatibility(
  appId: number,
  name: string,
  headerImage: string | undefined,
  requirements: ParsedRequirements | undefined,
  config: PCConfig,
): GameCompatibility {
  const userGpu = getGPUById(config.gpuId);
  const userCpu = getCPUById(config.cpuId);
  const userRam = getRAMById(config.ramId);

  // 无需求数据时返回默认结果
  if (!requirements || (!requirements.minimum && !requirements.recommended)) {
    return {
      appId,
      name,
      headerImage,
      minimumStatus: { met: true, failedComponents: [], details: '无最低配置数据' },
      recommendedStatus: { met: true, failedComponents: [], details: '无推荐配置数据' },
      predictedQuality: 'high',
      predictedFPS: { min: 45, avg: 60, max: 90 },
      bottleneck: 'none',
      score: 70,
      requirements,
      hasRequirements: false,
    };
  }

  // 检查最低配置
  const minimumStatus = requirements.minimum
    ? checkCompatibility(requirements.minimum, config, userGpu, userCpu, userRam)
    : { met: true, failedComponents: [], details: '无最低配置数据' };

  // 检查推荐配置
  const recommendedStatus = requirements.recommended
    ? checkCompatibility(requirements.recommended, config, userGpu, userCpu, userRam)
    : { met: true, failedComponents: [], details: '无推荐配置数据' };

  // 预测画质和 FPS
  const { quality, fps, bottleneck } = predictPerformance(
    requirements,
    config,
    userGpu,
    userCpu,
    userRam,
  );

  // 计算综合分数
  const score = calculateScore(minimumStatus, recommendedStatus, quality);

  return {
    appId,
    name,
    headerImage,
    minimumStatus,
    recommendedStatus,
    predictedQuality: quality,
    predictedFPS: fps,
    bottleneck,
    score,
    requirements,
    hasRequirements: true,
  };
}

/** 检查单个需求等级的兼容性 */
function checkCompatibility(
  req: GameRequirement,
  config: PCConfig,
  userGpu: ReturnType<typeof getGPUById>,
  userCpu: ReturnType<typeof getCPUById>,
  userRam: ReturnType<typeof getRAMById>,
): CompatibilityStatus {
  const failed: HardwareComponent[] = [];
  const details: string[] = [];

  // GPU 检查
  if (req.gpuTier && userGpu) {
    if (compareTiers(userGpu.tier, req.gpuTier) < 0) {
      failed.push('gpu');
      details.push(`GPU 不达标: 需要 ${req.gpuTier} 级（${req.gpu}），当前 ${userGpu.tier} 级（${userGpu.name}）`);
    }
  }

  // CPU 检查
  if (req.cpuTier && userCpu) {
    if (compareTiers(userCpu.tier, req.cpuTier) < 0) {
      failed.push('cpu');
      details.push(`CPU 不达标: 需要 ${req.cpuTier} 级（${req.cpu}），当前 ${userCpu.tier} 级（${userCpu.name}）`);
    }
  }

  // RAM 检查
  if (req.ram && userRam) {
    if (userRam.capacity < req.ram) {
      failed.push('ram');
      details.push(`内存不足: 需要 ${req.ram}GB，当前 ${userRam.capacity}GB`);
    }
  }

  // 存储检查
  if (req.storageTier && config.storageType) {
    const userStorageTier = config.storageType === 'nvme' ? 'S' : config.storageType === 'ssd' ? 'A' : 'C';
    if (compareTiers(userStorageTier as PerformanceTier, req.storageTier) < 0) {
      failed.push('storage');
      details.push(`存储不达标: 需要 ${req.storageTier} 级，当前 ${userStorageTier} 级`);
    }
  }

  return {
    met: failed.length === 0,
    failedComponents: failed,
    details: details.length > 0 ? details.join('；') : '全部达标',
  };
}

// ═══════════════════════════════════════════════════════
// 4. 性能预测
// ═══════════════════════════════════════════════════════

/**
 * 预测游戏在用户配置下的性能
 */
function predictPerformance(
  requirements: ParsedRequirements,
  config: PCConfig,
  userGpu: ReturnType<typeof getGPUById>,
  userCpu: ReturnType<typeof getCPUById>,
  userRam: ReturnType<typeof getRAMById>,
): { quality: QualityPreset; fps: { min: number; avg: number; max: number }; bottleneck: BottleneckType } {
  const resolutionFactor = RESOLUTION_FACTORS[config.resolution] ?? 1.0;

  // GPU 性能基准（1080p Ultra 下的 FPS 估算）
  const gpuBaseFPS = userGpu ? userGpu.score / 100 : 30;
  const adjustedFPS = gpuBaseFPS * resolutionFactor;

  // 需求系数：如果游戏需求高，降低 FPS
  const reqGpuTier = requirements.recommended?.gpuTier ?? requirements.minimum?.gpuTier ?? 'C';
  const tierPenalty: Record<PerformanceTier, number> = {
    'S+': 0.4, 'S': 0.55, 'A': 0.7, 'B': 0.85, 'C': 1.0, 'D': 1.2, 'F': 1.4,
  };
  const finalFPS = adjustedFPS * (tierPenalty[reqGpuTier] ?? 1.0);

  // 确定画质
  let quality: QualityPreset;
  if (finalFPS >= 90) quality = 'ultra';
  else if (finalFPS >= 60) quality = 'high';
  else if (finalFPS >= 40) quality = 'medium';
  else if (finalFPS >= 25) quality = 'low';
  else quality = 'unplayable';

  // FPS 范围
  const fps = {
    min: Math.round(finalFPS * 0.7),
    avg: Math.round(finalFPS),
    max: Math.round(finalFPS * 1.3),
  };

  // 识别瓶颈
  const bottleneck = identifyBottleneck(requirements, config, userGpu, userCpu, userRam);

  return { quality, fps, bottleneck };
}

/** 识别瓶颈组件 */
function identifyBottleneck(
  requirements: ParsedRequirements,
  _config: PCConfig,
  userGpu: ReturnType<typeof getGPUById>,
  userCpu: ReturnType<typeof getCPUById>,
  userRam: ReturnType<typeof getRAMById>,
): BottleneckType {
  const req = requirements.recommended ?? requirements.minimum;
  if (!req) return 'none';

  const issues: { component: BottleneckType; severity: number }[] = [];

  // GPU 瓶颈
  if (req.gpuTier && userGpu) {
    const gap = compareTiers(req.gpuTier, userGpu.tier);
    if (gap > 0) issues.push({ component: 'gpu', severity: gap });
  }

  // CPU 瓶颈
  if (req.cpuTier && userCpu) {
    const gap = compareTiers(req.cpuTier, userCpu.tier);
    if (gap > 0) issues.push({ component: 'cpu', severity: gap });
  }

  // RAM 瓶颈
  if (req.ram && userRam) {
    const gap = req.ram - userRam.capacity;
    if (gap > 0) issues.push({ component: 'ram', severity: gap / 8 });
  }

  if (issues.length === 0) return 'none';
  issues.sort((a, b) => b.severity - a.severity);
  return issues[0].component;
}

/** 计算综合兼容性分数 */
function calculateScore(
  minimum: CompatibilityStatus,
  recommended: CompatibilityStatus,
  quality: QualityPreset,
): number {
  let score = 50;
  if (minimum.met) score += 20;
  if (recommended.met) score += 20;
  const qualityBonus: Record<QualityPreset, number> = {
    ultra: 10, high: 7, medium: 4, low: 0, unplayable: -15,
  };
  score += qualityBonus[quality];
  return Math.max(0, Math.min(100, score));
}

// ═══════════════════════════════════════════════════════
// 5. 批量分析 + 统计
// ═══════════════════════════════════════════════════════

/** 获取游戏显示名称 */
function getGameName(game: GameRecord): string {
  return game.name?.cn || game.name?.en || `App ${game.appId}`;
}

/**
 * 批量分析游戏库兼容性
 *
 * @param games 游戏记录列表（GameRecord[]）
 * @param requirementsMap appId → ParsedRequirements 映射
 * @param config 用户 PC 配置
 */
export function batchAnalyzeGames(
  games: GameRecord[],
  requirementsMap: Map<number, ParsedRequirements>,
  config: PCConfig,
): GameCompatibility[] {
  return games.map((game) => {
    const req = requirementsMap.get(game.appId);
    const name = getGameName(game);
    const headerImage = game.metadata?.coverUrl;
    return analyzeGameCompatibility(game.appId, name, headerImage, req, config);
  });
}

/** 计算硬件分析统计 */
export function computeHardwareStats(results: GameCompatibility[]): HardwareStats {
  const total = results.length;
  const withReq = results.filter((r) => r.hasRequirements);
  const ultra = results.filter((r) => r.predictedQuality === 'ultra').length;
  const high = results.filter((r) => r.predictedQuality === 'high').length;
  const medium = results.filter((r) => r.predictedQuality === 'medium').length;
  const low = results.filter((r) => r.predictedQuality === 'low').length;
  const unplayable = results.filter((r) => r.predictedQuality === 'unplayable').length;
  const noData = results.filter((r) => !r.hasRequirements).length;

  const avgScore = total > 0
    ? Math.round(results.reduce((s, r) => s + r.score, 0) / total)
    : 0;

  // 最常见瓶颈
  const bottleneckCounts = new Map<BottleneckType, number>();
  for (const r of results) {
    if (r.bottleneck !== 'none') {
      bottleneckCounts.set(r.bottleneck, (bottleneckCounts.get(r.bottleneck) ?? 0) + 1);
    }
  }
  let topBottleneck: BottleneckType = 'none';
  let maxCount = 0;
  for (const [type, count] of bottleneckCounts) {
    if (count > maxCount) {
      maxCount = count;
      topBottleneck = type;
    }
  }

  return {
    totalGames: total,
    gamesWithRequirements: withReq.length,
    ultraCount: ultra,
    highCount: high,
    mediumCount: medium,
    lowCount: low,
    unplayableCount: unplayable,
    noDataCount: noData,
    avgScore,
    topBottleneck,
  };
}

// ═══════════════════════════════════════════════════════
// 6. 获取 Steam 需求数据
// ═══════════════════════════════════════════════════════

/**
 * 从 Steam Store API 获取游戏的 PC 需求
 *
 * 使用 steam-game-hub 的 getSteamClient() 获取 appdetails，
 * 从 pc_requirements 字段解析最低/推荐配置。
 */
export async function fetchGameRequirements(
  appId: number,
): Promise<ParsedRequirements | undefined> {
  try {
    const { getSteamClient } = await import('@/services');
    const client = getSteamClient();
    const response = await client.getAppDetailsSingle(appId, undefined, 'cn', 'schinese');

    if (!response?.data) return undefined;

    const data = response.data as unknown as {
      pc_requirements?: { minimum?: string; recommended?: string } | [];
    };

    const req = data.pc_requirements;
    if (!req || Array.isArray(req)) return undefined;

    return parseRequirements(req.minimum, req.recommended);
  } catch {
    return undefined;
  }
}

/**
 * 批量获取游戏需求（并发控制）
 */
export async function batchFetchRequirements(
  appIds: number[],
  concurrency = 3,
  onProgress?: (done: number, total: number) => void,
): Promise<Map<number, ParsedRequirements>> {
  const result = new Map<number, ParsedRequirements>();
  let done = 0;

  for (let i = 0; i < appIds.length; i += concurrency) {
    const batch = appIds.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      batch.map(async (appId) => {
        const req = await fetchGameRequirements(appId);
        return { appId, req };
      }),
    );

    for (const r of results) {
      done++;
      if (r.status === 'fulfilled' && r.value.req) {
        result.set(r.value.appId, r.value.req);
      }
      onProgress?.(done, appIds.length);
    }

    // 批次间延迟
    if (i + concurrency < appIds.length) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  return result;
}

/**
 * 批量获取游戏需求并返回 updates 数组（用于 GameStore.bulkUpdatePcRequirements）
 *
 * 与 batchFetchRequirements 不同，此函数：
 * - 对无需求的游戏也返回 undefined（标记为已查询过）
 * - 支持 AbortSignal 取消
 * - 返回格式直接适配 GameStore.bulkUpdatePcRequirements
 */
export async function fetchRequirementsAsUpdates(
  appIds: number[],
  options?: {
    concurrency?: number;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<Array<{ appId: number; requirements: ParsedRequirements | undefined }>> {
  const concurrency = options?.concurrency ?? 3;
  const signal = options?.signal;
  const result: Array<{ appId: number; requirements: ParsedRequirements | undefined }> = [];
  let done = 0;

  for (let i = 0; i < appIds.length; i += concurrency) {
    if (signal?.aborted) break;

    const batch = appIds.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      batch.map(async (appId) => {
        if (signal?.aborted) return { appId, requirements: undefined };
        const req = await fetchGameRequirements(appId);
        return { appId, requirements: req };
      }),
    );

    for (let j = 0; j < results.length; j++) {
      done++;
      const r = results[j];
      if (r.status === 'fulfilled') {
        result.push(r.value);
      } else {
        // 失败的游戏也标记为已查询（requirements = undefined）
        result.push({ appId: batch[j], requirements: undefined });
      }
      options?.onProgress?.(done, appIds.length);
    }

    if (i + concurrency < appIds.length && !signal?.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  return result;
}
