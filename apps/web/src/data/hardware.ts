/**
 * 硬件数据库
 *
 * GPU 数据来源：dropreference.com/en/stock/gpu（实时抓取的参考价格 + 性能分数）
 * CPU/RAM 数据来源：业界通用性能分级
 *
 * 性能分数 (score) 基于 1080p Ultra 画质下的平均 FPS 估算，
 * 用于横向比较和兼容性计算。
 */

import type { GPUEntry, CPUEntry, RAMEntry, PCConfig, PerformanceTier } from '@/types/hardware';

// ═══════════════════════════════════════════════════════
// GPU 数据库（来自 dropreference.com + 业界基准）
// ═══════════════════════════════════════════════════════

export const GPU_DATABASE: GPUEntry[] = [
  // ── NVIDIA RTX 50 系列 ──
  { id: 'rtx-5090', name: 'RTX 5090', vendor: 'nvidia', score: 9800, vram: 32, tier: 'S+', priceEur: 3973, generation: 'RTX 50 (Blackwell)' },
  { id: 'rtx-5080', name: 'RTX 5080', vendor: 'nvidia', score: 8500, vram: 16, tier: 'S+', priceEur: 1189, generation: 'RTX 50 (Blackwell)' },
  { id: 'rtx-5070-ti', name: 'RTX 5070 Ti', vendor: 'nvidia', score: 7200, vram: 16, tier: 'S', priceEur: 879, generation: 'RTX 50 (Blackwell)' },
  { id: 'rtx-5070', name: 'RTX 5070', vendor: 'nvidia', score: 6200, vram: 12, tier: 'S', priceEur: 596, generation: 'RTX 50 (Blackwell)' },
  { id: 'rtx-5060-ti', name: 'RTX 5060 Ti', vendor: 'nvidia', score: 4800, vram: 16, tier: 'A', priceEur: 329, generation: 'RTX 50 (Blackwell)' },
  { id: 'rtx-5060', name: 'RTX 5060', vendor: 'nvidia', score: 3800, vram: 8, tier: 'A', priceEur: 299, generation: 'RTX 50 (Blackwell)' },
  { id: 'rtx-5050', name: 'RTX 5050', vendor: 'nvidia', score: 2800, vram: 8, tier: 'B', priceEur: 277, generation: 'RTX 50 (Blackwell)' },

  // ── NVIDIA RTX 40 系列 ──
  { id: 'rtx-4090', name: 'RTX 4090', vendor: 'nvidia', score: 8800, vram: 24, tier: 'S+', priceEur: 3390, generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4080-super', name: 'RTX 4080 Super', vendor: 'nvidia', score: 7500, vram: 16, tier: 'S', priceEur: 1500, generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4080', name: 'RTX 4080', vendor: 'nvidia', score: 7100, vram: 16, tier: 'S', priceEur: 1390, generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4070-ti-super', name: 'RTX 4070 Ti Super', vendor: 'nvidia', score: 6500, vram: 16, tier: 'S', generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4070-ti', name: 'RTX 4070 Ti', vendor: 'nvidia', score: 5800, vram: 12, tier: 'A', priceEur: 1090, generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4070-super', name: 'RTX 4070 Super', vendor: 'nvidia', score: 5500, vram: 12, tier: 'A', priceEur: 629, generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4070', name: 'RTX 4070', vendor: 'nvidia', score: 4800, vram: 12, tier: 'A', priceEur: 990, generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4060-ti', name: 'RTX 4060 Ti', vendor: 'nvidia', score: 3600, vram: 8, tier: 'B', priceEur: 653, generation: 'RTX 40 (Ada)' },
  { id: 'rtx-4060', name: 'RTX 4060', vendor: 'nvidia', score: 2900, vram: 8, tier: 'B', priceEur: 495, generation: 'RTX 40 (Ada)' },

  // ── NVIDIA RTX 30 系列 ──
  { id: 'rtx-3090-ti', name: 'RTX 3090 Ti', vendor: 'nvidia', score: 5600, vram: 24, tier: 'A', priceEur: 1474, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3090', name: 'RTX 3090', vendor: 'nvidia', score: 5200, vram: 24, tier: 'A', priceEur: 1805, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3080-ti', name: 'RTX 3080 Ti', vendor: 'nvidia', score: 4900, vram: 12, tier: 'A', priceEur: 894, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3080', name: 'RTX 3080', vendor: 'nvidia', score: 4400, vram: 10, tier: 'A', priceEur: 320, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3070-ti', name: 'RTX 3070 Ti', vendor: 'nvidia', score: 3800, vram: 8, tier: 'B', priceEur: 668, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3070', name: 'RTX 3070', vendor: 'nvidia', score: 3400, vram: 8, tier: 'B', priceEur: 442, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3060-ti', name: 'RTX 3060 Ti', vendor: 'nvidia', score: 3000, vram: 8, tier: 'B', priceEur: 433, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3060', name: 'RTX 3060', vendor: 'nvidia', score: 2400, vram: 12, tier: 'C', priceEur: 339, generation: 'RTX 30 (Ampere)' },
  { id: 'rtx-3050', name: 'RTX 3050', vendor: 'nvidia', score: 1600, vram: 8, tier: 'C', priceEur: 190, generation: 'RTX 30 (Ampere)' },

  // ── NVIDIA RTX 20 / GTX 16 系列 ──
  { id: 'rtx-2080-ti', name: 'RTX 2080 Ti', vendor: 'nvidia', score: 2800, vram: 11, tier: 'B', generation: 'RTX 20 (Turing)' },
  { id: 'rtx-2080', name: 'RTX 2080', vendor: 'nvidia', score: 2500, vram: 8, tier: 'B', generation: 'RTX 20 (Turing)' },
  { id: 'rtx-2070', name: 'RTX 2070', vendor: 'nvidia', score: 2100, vram: 8, tier: 'C', generation: 'RTX 20 (Turing)' },
  { id: 'rtx-2060-super', name: 'RTX 2060 Super', vendor: 'nvidia', score: 1900, vram: 8, tier: 'C', priceEur: 352, generation: 'RTX 20 (Turing)' },
  { id: 'rtx-2060', name: 'RTX 2060', vendor: 'nvidia', score: 1700, vram: 6, tier: 'C', priceEur: 213, generation: 'RTX 20 (Turing)' },
  { id: 'gtx-1660-super', name: 'GTX 1660 Super', vendor: 'nvidia', score: 1400, vram: 6, tier: 'D', priceEur: 213, generation: 'GTX 16 (Turing)' },
  { id: 'gtx-1660-ti', name: 'GTX 1660 Ti', vendor: 'nvidia', score: 1500, vram: 6, tier: 'D', priceEur: 247, generation: 'GTX 16 (Turing)' },
  { id: 'gtx-1660', name: 'GTX 1660', vendor: 'nvidia', score: 1300, vram: 6, tier: 'D', priceEur: 230, generation: 'GTX 16 (Turing)' },
  { id: 'gtx-1650', name: 'GTX 1650', vendor: 'nvidia', score: 1000, vram: 4, tier: 'D', priceEur: 323, generation: 'GTX 16 (Turing)' },

  // ── AMD Radeon RX 9000 系列 ──
  { id: 'rx-9070-xt', name: 'RX 9070 XT', vendor: 'amd', score: 6800, vram: 16, tier: 'S', priceEur: 655, generation: 'RX 9000 (RDNA4)' },
  { id: 'rx-9070', name: 'RX 9070', vendor: 'amd', score: 5800, vram: 16, tier: 'A', priceEur: 547, generation: 'RX 9000 (RDNA4)' },
  { id: 'rx-9060-xt', name: 'RX 9060 XT', vendor: 'amd', score: 3800, vram: 16, tier: 'B', priceEur: 331, generation: 'RX 9000 (RDNA4)' },

  // ── AMD Radeon RX 7000 系列 ──
  { id: 'rx-7900-xtx', name: 'RX 7900 XTX', vendor: 'amd', score: 6800, vram: 24, tier: 'S', generation: 'RX 7000 (RDNA3)' },
  { id: 'rx-7900-xt', name: 'RX 7900 XT', vendor: 'amd', score: 6000, vram: 20, tier: 'S', priceEur: 688, generation: 'RX 7000 (RDNA3)' },
  { id: 'rx-7800-xt', name: 'RX 7800 XT', vendor: 'amd', score: 5200, vram: 16, tier: 'A', priceEur: 697, generation: 'RX 7000 (RDNA3)' },
  { id: 'rx-7700-xt', name: 'RX 7700 XT', vendor: 'amd', score: 4400, vram: 12, tier: 'A', priceEur: 488, generation: 'RX 7000 (RDNA3)' },
  { id: 'rx-7600-xt', name: 'RX 7600 XT', vendor: 'amd', score: 3000, vram: 16, tier: 'B', priceEur: 520, generation: 'RX 7000 (RDNA3)' },
  { id: 'rx-7600', name: 'RX 7600', vendor: 'amd', score: 2600, vram: 8, tier: 'C', priceEur: 264, generation: 'RX 7000 (RDNA3)' },

  // ── AMD Radeon RX 6000 系列 ──
  { id: 'rx-6900-xt', name: 'RX 6900 XT', vendor: 'amd', score: 4300, vram: 16, tier: 'A', priceEur: 670, generation: 'RX 6000 (RDNA2)' },
  { id: 'rx-6800-xt', name: 'RX 6800 XT', vendor: 'amd', score: 4000, vram: 16, tier: 'A', priceEur: 790, generation: 'RX 6000 (RDNA2)' },
  { id: 'rx-6700-xt', name: 'RX 6700 XT', vendor: 'amd', score: 3200, vram: 12, tier: 'B', priceEur: 603, generation: 'RX 6000 (RDNA2)' },
  { id: 'rx-6600-xt', name: 'RX 6600 XT', vendor: 'amd', score: 2500, vram: 8, tier: 'C', priceEur: 323, generation: 'RX 6000 (RDNA2)' },
  { id: 'rx-6600', name: 'RX 6600', vendor: 'amd', score: 2100, vram: 8, tier: 'C', priceEur: 296, generation: 'RX 6000 (RDNA2)' },
  { id: 'rx-6500-xt', name: 'RX 6500 XT', vendor: 'amd', score: 1200, vram: 4, tier: 'D', priceEur: 189, generation: 'RX 6000 (RDNA2)' },
  { id: 'rx-6400', name: 'RX 6400', vendor: 'amd', score: 900, vram: 4, tier: 'D', priceEur: 185, generation: 'RX 6000 (RDNA2)' },

  // ── Intel Arc ──
  { id: 'arc-a770', name: 'Arc A770', vendor: 'intel', score: 2400, vram: 16, tier: 'C', priceEur: 324, generation: 'Arc Alchemist' },
  { id: 'arc-a750', name: 'Arc A750', vendor: 'intel', score: 1900, vram: 8, tier: 'C', priceEur: 218, generation: 'Arc Alchemist' },
  { id: 'arc-b570', name: 'Arc B570', vendor: 'intel', score: 2200, vram: 10, tier: 'C', priceEur: 247, generation: 'Arc Battlemage' },
  { id: 'arc-b580', name: 'Arc B580', vendor: 'intel', score: 2800, vram: 12, tier: 'B', generation: 'Arc Battlemage' },

  // ── 集成显卡 ──
  { id: 'igpu-radeon-780m', name: 'Radeon 780M (iGPU)', vendor: 'amd', score: 800, vram: 0, tier: 'F', generation: '集成显卡' },
  { id: 'igpu-iris-xe', name: 'Iris Xe (iGPU)', vendor: 'intel', score: 500, vram: 0, tier: 'F', generation: '集成显卡' },
];

// ═══════════════════════════════════════════════════════
// CPU 数据库
// ═══════════════════════════════════════════════════════

export const CPU_DATABASE: CPUEntry[] = [
  // ── Intel Core Ultra 200 系列 ──
  { id: 'ultra-9-285k', name: 'Core Ultra 9 285K', vendor: 'intel', score: 9200, cores: 24, threads: 24, tier: 'S+', generation: 'Arrow Lake' },
  { id: 'ultra-7-265k', name: 'Core Ultra 7 265K', vendor: 'intel', score: 7800, cores: 20, threads: 20, tier: 'S', generation: 'Arrow Lake' },
  { id: 'ultra-5-245k', name: 'Core Ultra 5 245K', vendor: 'intel', score: 6000, cores: 14, threads: 14, tier: 'A', generation: 'Arrow Lake' },

  // ── Intel Core 14 代 ──
  { id: 'i9-14900k', name: 'Core i9-14900K', vendor: 'intel', score: 9000, cores: 24, threads: 32, tier: 'S+', generation: 'Raptor Lake Refresh' },
  { id: 'i7-14700k', name: 'Core i7-14700K', vendor: 'intel', score: 7500, cores: 20, threads: 28, tier: 'S', generation: 'Raptor Lake Refresh' },
  { id: 'i5-14600k', name: 'Core i5-14600K', vendor: 'intel', score: 5800, cores: 14, threads: 20, tier: 'A', generation: 'Raptor Lake Refresh' },

  // ── Intel Core 13 代 ──
  { id: 'i9-13900k', name: 'Core i9-13900K', vendor: 'intel', score: 8500, cores: 24, threads: 32, tier: 'S+', generation: 'Raptor Lake' },
  { id: 'i7-13700k', name: 'Core i7-13700K', vendor: 'intel', score: 7000, cores: 16, threads: 24, tier: 'S', generation: 'Raptor Lake' },
  { id: 'i5-13600k', name: 'Core i5-13600K', vendor: 'intel', score: 5400, cores: 14, threads: 20, tier: 'A', generation: 'Raptor Lake' },
  { id: 'i5-13400f', name: 'Core i5-13400F', vendor: 'intel', score: 3800, cores: 10, threads: 16, tier: 'B', generation: 'Raptor Lake' },

  // ── Intel Core 12 代 ──
  { id: 'i9-12900k', name: 'Core i9-12900K', vendor: 'intel', score: 6800, cores: 16, threads: 24, tier: 'A', generation: 'Alder Lake' },
  { id: 'i7-12700k', name: 'Core i7-12700K', vendor: 'intel', score: 5500, cores: 12, threads: 20, tier: 'A', generation: 'Alder Lake' },
  { id: 'i5-12400f', name: 'Core i5-12400F', vendor: 'intel', score: 3500, cores: 6, threads: 12, tier: 'B', generation: 'Alder Lake' },

  // ── Intel Core 10/11 代 ──
  { id: 'i7-11700k', name: 'Core i7-11700K', vendor: 'intel', score: 4200, cores: 8, threads: 16, tier: 'B', generation: 'Rocket Lake' },
  { id: 'i5-10400f', name: 'Core i5-10400F', vendor: 'intel', score: 2500, cores: 6, threads: 12, tier: 'C', generation: 'Comet Lake' },

  // ── AMD Ryzen 9000 系列 ──
  { id: 'r9-9950x', name: 'Ryzen 9 9950X', vendor: 'amd', score: 9500, cores: 16, threads: 32, tier: 'S+', generation: 'Zen 5' },
  { id: 'r9-9900x', name: 'Ryzen 9 9900X', vendor: 'amd', score: 8200, cores: 12, threads: 24, tier: 'S+', generation: 'Zen 5' },
  { id: 'r7-9700x', name: 'Ryzen 7 9700X', vendor: 'amd', score: 6200, cores: 8, threads: 16, tier: 'A', generation: 'Zen 5' },
  { id: 'r5-9600x', name: 'Ryzen 5 9600X', vendor: 'amd', score: 4800, cores: 6, threads: 12, tier: 'A', generation: 'Zen 5' },

  // ── AMD Ryzen 7000 系列 ──
  { id: 'r9-7950x', name: 'Ryzen 9 7950X', vendor: 'amd', score: 8800, cores: 16, threads: 32, tier: 'S+', generation: 'Zen 4' },
  { id: 'r9-7900x', name: 'Ryzen 9 7900X', vendor: 'amd', score: 7500, cores: 12, threads: 24, tier: 'S', generation: 'Zen 4' },
  { id: 'r7-7800x3d', name: 'Ryzen 7 7800X3D', vendor: 'amd', score: 7000, cores: 8, threads: 16, tier: 'S', generation: 'Zen 4 (3D V-Cache)' },
  { id: 'r7-7700x', name: 'Ryzen 7 7700X', vendor: 'amd', score: 5800, cores: 8, threads: 16, tier: 'A', generation: 'Zen 4' },
  { id: 'r5-7600x', name: 'Ryzen 5 7600X', vendor: 'amd', score: 4500, cores: 6, threads: 12, tier: 'A', generation: 'Zen 4' },
  { id: 'r5-7600', name: 'Ryzen 5 7600', vendor: 'amd', score: 4200, cores: 6, threads: 12, tier: 'B', generation: 'Zen 4' },

  // ── AMD Ryzen 5000 系列 ──
  { id: 'r9-5950x', name: 'Ryzen 9 5950X', vendor: 'amd', score: 6000, cores: 16, threads: 32, tier: 'A', generation: 'Zen 3' },
  { id: 'r7-5800x3d', name: 'Ryzen 7 5800X3D', vendor: 'amd', score: 5500, cores: 8, threads: 16, tier: 'A', generation: 'Zen 3 (3D V-Cache)' },
  { id: 'r7-5800x', name: 'Ryzen 7 5800X', vendor: 'amd', score: 4800, cores: 8, threads: 16, tier: 'A', generation: 'Zen 3' },
  { id: 'r5-5600x', name: 'Ryzen 5 5600X', vendor: 'amd', score: 3500, cores: 6, threads: 12, tier: 'B', generation: 'Zen 3' },
  { id: 'r5-5600', name: 'Ryzen 5 5600', vendor: 'amd', score: 3200, cores: 6, threads: 12, tier: 'B', generation: 'Zen 3' },
  { id: 'r5-3600', name: 'Ryzen 5 3600', vendor: 'amd', score: 2200, cores: 6, threads: 12, tier: 'C', generation: 'Zen 2' },
];

// ═══════════════════════════════════════════════════════
// RAM 数据库
// ═══════════════════════════════════════════════════════

export const RAM_DATABASE: RAMEntry[] = [
  { id: 'ddr5-64-6000', capacity: 64, generation: 'DDR5', frequency: 6000, tier: 'S+' },
  { id: 'ddr5-32-6000', capacity: 32, generation: 'DDR5', frequency: 6000, tier: 'S' },
  { id: 'ddr5-32-5600', capacity: 32, generation: 'DDR5', frequency: 5600, tier: 'A' },
  { id: 'ddr5-16-5600', capacity: 16, generation: 'DDR5', frequency: 5600, tier: 'B' },
  { id: 'ddr5-16-5200', capacity: 16, generation: 'DDR5', frequency: 5200, tier: 'B' },
  { id: 'ddr4-32-3600', capacity: 32, generation: 'DDR4', frequency: 3600, tier: 'A' },
  { id: 'ddr4-32-3200', capacity: 32, generation: 'DDR4', frequency: 3200, tier: 'B' },
  { id: 'ddr4-16-3600', capacity: 16, generation: 'DDR4', frequency: 3600, tier: 'B' },
  { id: 'ddr4-16-3200', capacity: 16, generation: 'DDR4', frequency: 3200, tier: 'C' },
  { id: 'ddr4-16-2666', capacity: 16, generation: 'DDR4', frequency: 2666, tier: 'C' },
  { id: 'ddr4-8-3200', capacity: 8, generation: 'DDR4', frequency: 3200, tier: 'D' },
  { id: 'ddr4-8-2666', capacity: 8, generation: 'DDR4', frequency: 2666, tier: 'D' },
];

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

/** 默认 PC 配置 */
export const DEFAULT_PC_CONFIG: PCConfig = {
  gpuId: 'rtx-4060',
  cpuId: 'r5-7600',
  ramId: 'ddr5-16-5600',
  storageType: 'ssd',
  resolution: '1080p',
  hasRayTracing: true,
};

/** 根据 ID 查找 GPU */
export function getGPUById(id: string): GPUEntry | undefined {
  return GPU_DATABASE.find((g) => g.id === id);
}

/** 根据 ID 查找 CPU */
export function getCPUById(id: string): CPUEntry | undefined {
  return CPU_DATABASE.find((c) => c.id === id);
}

/** 根据 ID 查找 RAM */
export function getRAMById(id: string): RAMEntry | undefined {
  return RAM_DATABASE.find((r) => r.id === id);
}

/** 等级数值映射（用于比较） */
const TIER_VALUES: Record<PerformanceTier, number> = {
  'S+': 7,
  'S': 6,
  'A': 5,
  'B': 4,
  'C': 3,
  'D': 2,
  'F': 1,
};

/** 比较两个性能等级，返回正数表示 a 更高 */
export function compareTiers(a: PerformanceTier, b: PerformanceTier): number {
  return TIER_VALUES[a] - TIER_VALUES[b];
}

/** 根据性能分数推断等级 */
export function scoreToTier(score: number): PerformanceTier {
  if (score >= 8000) return 'S+';
  if (score >= 6000) return 'S';
  if (score >= 4000) return 'A';
  if (score >= 2500) return 'B';
  if (score >= 1500) return 'C';
  if (score >= 800) return 'D';
  return 'F';
}

/** 分辨率性能折损系数 */
export const RESOLUTION_FACTORS: Record<string, number> = {
  '1080p': 1.0,
  '1440p': 0.68,
  '4k': 0.38,
};

/** 按 vendor 过滤 GPU */
export function getGPUsByVendor(vendor: 'nvidia' | 'amd' | 'intel'): GPUEntry[] {
  return GPU_DATABASE.filter((g) => g.vendor === vendor);
}

/** 按 vendor 过滤 CPU */
export function getCPUsByVendor(vendor: 'intel' | 'amd'): CPUEntry[] {
  return CPU_DATABASE.filter((c) => c.vendor === vendor);
}

/** 获取等级对应的颜色（用于 UI） */
export function tierToColor(tier: PerformanceTier): string {
  const colors: Record<PerformanceTier, string> = {
    'S+': '#ff6b6b',
    'S': '#ff9f43',
    'A': '#54a0ff',
    'B': '#5f27cd',
    'C': '#00d2d3',
    'D': '#778ca3',
    'F': '#4b6584',
  };
  return colors[tier] || '#778ca3';
}
