/**
 * 价格稳定性量化分析模块
 *
 * 移植自 AetherSwap 项目 (gitee: vexed-wilson/AetherSwap) 的
 * analysis/stability.py 和 utils/trend.py。
 *
 * 提供完整的数学管线：
 *   IQR 离群清洗 → CV 变异系数 → R² 趋势拟合 → 布林带 → VWAP → 百分位定位
 *   → 市场状态分类 (STABLE / RISING / FALLING / CHAOS)
 *
 * 适用于游戏价格与饰品价格序列。当样本量 < 10 时自动降级为
 * "仅百分位 + 历史最低"模式，避免虚假精确。
 */

// ---------------------------------------------------------------------------
// 类型定义
// ---------------------------------------------------------------------------

/** 市场状态分类 */
export type MarketStatus = 'STABLE' | 'RISING' | 'FALLING' | 'CHAOS' | 'UNKNOWN';

/** 交易状态三分类（基于历史最低价） */
export type DealStatus = 'NEW_LOW' | 'MATCH_LOW' | 'REGULAR';

/** 价格历史条目（通用格式，用于稳定性分析） */
export interface StabilityPriceEntry {
  price: number;
  date?: string | number | Date;
  volume?: number;
  regular?: number;
}

/** 完整分析结果 */
export interface StabilityAnalysis {
  /** 数据是否有效（样本量足够） */
  valid: boolean;
  /** 无效原因 */
  message?: string;

  // ── 基础统计 ──
  count: number;
  avg: number;
  median: number;
  min: number;
  max: number;
  stdev: number;

  // ── 波动性 ──
  /** 变异系数 (stdev / mean) */
  cv: number;
  /** 动态 CV 阈值（基于价格档位） */
  cvThreshold: number;
  /** 是否波动合格 */
  cvPass: boolean;

  // ── 趋势 ──
  /** 线性回归斜率 */
  slope: number;
  /** R² 拟合度 */
  rSquared: number;
  /** 趋势方向: up / down / sideways */
  trend: 'up' | 'down' | 'sideways';

  // ── 均线与布林带 ──
  ema7: number;
  ema30: number;
  bbUpper: number;
  bbLower: number;

  // ── VWAP ──
  vwap: number | null;

  // ── 百分位定位 ──
  /** 当前价在历史序列中的百分位 (0-1) */
  pricePercentile: number | null;
  /** 近14天百分位 */
  recentPercentile: number | null;

  // ── 市场状态 ──
  status: MarketStatus;
  /** 是否稳定可入 */
  isStable: boolean;
  /** 不稳定原因列表 */
  reasons: string[];

  // ── 交易状态（需传入 historicalLow） ──
  dealStatus?: DealStatus;
}

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

const MIN_SAMPLES = 5;
const MIN_SAMPLES_FOR_FULL = 10;
const R2_TREND_THRESHOLD = 0.6;
const R2_RISING_THRESHOLD = 0.8;
const SLOPE_DAYS = 7;
const SLOPE_DOWN_THRESHOLD = -0.5;
const SLOPE_STABLE_FLOOR = -0.005;
const PRICE_PERCENTILE_CEIL = 0.8;
const PRICE_PERCENTILE_CEIL_RISING = 0.5;
const SLOPE_PCT_CEIL = 0.01;
const TRIM_RATIO = 0.1;

// ---------------------------------------------------------------------------
// 基础统计工具
// ---------------------------------------------------------------------------

/** 百分位数计算 */
export function percentile(sortedArr: number[], p: number): number {
  const n = sortedArr.length;
  if (n === 0) return 0;
  if (n === 1) return sortedArr[0];
  const pos = ((n - 1) * p) / 100;
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, n - 1);
  const frac = pos - lo;
  return sortedArr[lo] * (1 - frac) + sortedArr[hi] * frac;
}

/** 均值 */
export function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/** 标准差 (样本) */
export function stdev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  const variance = arr.reduce((sum, v) => sum + (v - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

/** 中位数 */
export function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  return percentile(sorted, 50);
}

// ---------------------------------------------------------------------------
// IQR 离群清洗
// ---------------------------------------------------------------------------

/** 计算 IQR 上下界 */
export function iqrBounds(prices: number[]): { lower: number; upper: number } {
  if (!prices || prices.length < 3) {
    return { lower: -Infinity, upper: Infinity };
  }
  const sorted = [...prices].sort((a, b) => a - b);
  const q1 = percentile(sorted, 25);
  const q3 = percentile(sorted, 75);
  const iqr = q3 - q1;
  const meanP = mean(sorted);
  const minBuffer = Math.max(0.5, meanP * 0.05);
  const effectiveIqr = Math.max(iqr, minBuffer);
  return { lower: q1 - 1.5 * effectiveIqr, upper: q3 + 1.5 * effectiveIqr };
}

/** IQR 过滤离群值 */
export function iqrFilter(prices: number[]): number[] {
  if (!prices || prices.length < 3) return [...prices];
  const sorted = [...prices].sort((a, b) => a - b);
  const { lower, upper } = iqrBounds(sorted);
  const clean = sorted.filter((p) => p >= lower && p <= upper);
  if (clean.length === 0) {
    const trimCount = Math.max(1, Math.floor(sorted.length * TRIM_RATIO));
    const n = sorted.length;
    return trimCount * 2 < n ? sorted.slice(trimCount, n - trimCount) : sorted;
  }
  return clean;
}

// ---------------------------------------------------------------------------
// 变异系数 (CV)
// ---------------------------------------------------------------------------

/** 计算变异系数 (IQR 清洗后) */
export function coefficientOfVariation(prices: number[]): number {
  const cleaned = iqrFilter(prices);
  if (cleaned.length === 0) return 1;
  const m = mean(cleaned);
  if (m <= 0) return 1;
  return stdev(cleaned) / m;
}

/** 动态 CV 阈值：低价品松、高价品严 */
export function dynamicCvThreshold(price: number): number {
  if (price <= 15) return 0.08;
  if (price >= 100) return 0.04;
  const ratio = (price - 15) / 85;
  return 0.08 - ratio * 0.04;
}

// ---------------------------------------------------------------------------
// 线性回归 (斜率 + R²)
// ---------------------------------------------------------------------------

/** 线性回归斜率 */
export function linearRegressionSlope(ys: number[]): number | null {
  const n = ys.length;
  if (n < 2) return null;
  const xs = Array.from({ length: n }, (_, i) => i);
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = ys.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((sum, x, i) => sum + x * ys[i], 0);
  const sumX2 = xs.reduce((sum, x) => sum + x * x, 0);
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return null;
  return (n * sumXY - sumX * sumY) / denom;
}

/** 线性回归 R² (拟合度) */
export function linearRegressionRSquared(ys: number[]): number | null {
  const n = ys.length;
  if (n < 2) return null;
  const slope = linearRegressionSlope(ys);
  if (slope === null) return null;
  const xs = Array.from({ length: n }, (_, i) => i);
  const meanX = mean(xs);
  const meanY = mean(ys);
  const intercept = meanY - slope * meanX;
  const yPred = xs.map((x) => slope * x + intercept);
  const ssTot = ys.reduce((sum, y) => sum + (y - meanY) ** 2, 0);
  if (ssTot === 0) return 0;
  const ssRes = ys.reduce((sum, y, i) => sum + (y - yPred[i]) ** 2, 0);
  return 1 - ssRes / ssTot;
}

// ---------------------------------------------------------------------------
// EMA + 布林带
// ---------------------------------------------------------------------------

/** 指数移动平均 */
export function ema(values: number[], span: number): number {
  if (values.length === 0) return 0;
  const alpha = 2 / (span + 1);
  let result = values[0];
  for (let i = 1; i < values.length; i++) {
    result = values[i] * alpha + result * (1 - alpha);
  }
  return result;
}

/** 布林带 (基于 EMA) */
export function bollingerBands(
  prices: number[],
  period = 30,
  stdMult = 2,
): { upper: number; lower: number; mid: number } {
  const slice = prices.slice(-period);
  const mid = ema(slice, Math.min(period, slice.length));
  const sd = slice.length > 1 ? stdev(slice) : 0;
  const minBand = mid * 0.02;
  const width = Math.max(stdMult * sd, minBand);
  return { upper: mid + width, lower: mid - width, mid };
}

// ---------------------------------------------------------------------------
// VWAP (成交量加权均价)
// ---------------------------------------------------------------------------

/** VWAP 计算 (带 IQR 过滤) */
export function vwap(
  prices: number[],
  volumes: number[],
): number | null {
  if (!prices.length || prices.length !== volumes.length) return null;
  const { lower, upper } = iqrBounds(prices);
  let sumPV = 0;
  let sumV = 0;
  for (let i = 0; i < prices.length; i++) {
    if (volumes[i] > 0 && prices[i] >= lower && prices[i] <= upper) {
      sumPV += prices[i] * volumes[i];
      sumV += volumes[i];
    }
  }
  return sumV > 0 ? sumPV / sumV : null;
}

// ---------------------------------------------------------------------------
// 趋势分析 (移植自 utils/trend.py)
// ---------------------------------------------------------------------------

/** 动态灵敏度（基于价格档位） */
function dynamicSensitivity(price: number): number {
  if (price < 5) return 0.015;
  if (price < 50) return 0.008;
  return 0.004;
}

/**
 * 鲁棒趋势计算 (中位数过滤 + 相对斜率)
 * @returns 1=上升, -1=下降, 0=横盘
 */
export function calculateTrendRobust(
  prices: number[],
  useDynamicSensitivity = true,
): -1 | 0 | 1 {
  if (prices.length < 3) return 0;
  const med = median(prices);
  if (med <= 0) return 0;

  // 中位数过滤：偏离 30% 以上视为离群
  const filtered = prices.filter((p) => Math.abs(p - med) / med < 0.3);
  const y = filtered.length >= 3 ? filtered : prices;

  const slope = linearRegressionSlope(y);
  if (slope === null) return 0;

  const basePrice = mean(y);
  if (basePrice <= 0) return 0;

  let sensitivity = 0.005;
  if (useDynamicSensitivity) sensitivity = dynamicSensitivity(basePrice);

  const relativeSlope = slope / basePrice;
  const minAbsSlope = 0.005;

  if (relativeSlope > sensitivity && slope > minAbsSlope) return 1;
  if (relativeSlope < -sensitivity && slope < -minAbsSlope) return -1;
  return 0;
}

// ---------------------------------------------------------------------------
// 市场状态分类
// ---------------------------------------------------------------------------

/**
 * 基于斜率和 R² 的市场状态分类
 */
export function classifyMarketStatus(
  slope: number,
  rSquared: number,
  r2Threshold = R2_TREND_THRESHOLD,
): MarketStatus {
  if (rSquared > r2Threshold) {
    return slope > 0 ? 'RISING' : 'FALLING';
  }
  return 'STABLE';
}

// ---------------------------------------------------------------------------
// 交易状态三分类
// ---------------------------------------------------------------------------

/**
 * 交易状态三分类（基于历史最低价）
 *
 * - NEW_LOW: 当前价 < 历史最低价 × 0.98 (新史低，2% 容差)
 * - MATCH_LOW: 当前价在历史最低价 98%-105% 范围 (平史低)
 * - REGULAR: 其他普通打折
 */
export function classifyDealStatus(
  currentPrice: number,
  historicalLow: number | null,
): DealStatus {
  if (!historicalLow || historicalLow <= 0 || currentPrice <= 0) return 'REGULAR';
  const ratio = currentPrice / historicalLow;
  if (ratio < 0.98) return 'NEW_LOW';
  if (ratio <= 1.05) return 'MATCH_LOW';
  return 'REGULAR';
}

// ---------------------------------------------------------------------------
// 综合分析入口
// ---------------------------------------------------------------------------

/**
 * 综合价格稳定性分析
 *
 * @param history 价格历史序列
 * @param currentPrice 当前价格（可选，默认取序列最后一个）
 * @param historicalLow 历史最低价（可选，用于交易状态分类）
 * @param options 配置选项
 */
export function analyzePriceStability(
  history: StabilityPriceEntry[],
  currentPrice?: number,
  historicalLow?: number | null,
  options: {
    days?: number;
    useVwap?: boolean;
  } = {},
): StabilityAnalysis {
  const { days = 30, useVwap = true } = options;

  // ── 1. 数据准备 ──
  if (!history || history.length === 0) {
    return createInvalid('无历史数据');
  }

  // 按日期过滤
  const now = Date.now();
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  const filtered = history.filter((h) => {
    if (!h.date) return true;
    const ts = h.date instanceof Date ? h.date.getTime() : new Date(h.date).getTime();
    return ts >= cutoff;
  });

  // 过滤无效价格时同步过滤 volume，保证 prices / volumes 索引一一对应
  const validSamples = filtered.filter((h) => h.price > 0);
  const prices = validSamples.map((h) => h.price);
  const volumes = validSamples.map((h) => h.volume ?? 0);

  if (prices.length === 0) return createInvalid('无有效价格数据');

  const count = prices.length;
  if (count < MIN_SAMPLES) {
    return createInvalid(`样本量不足 (${count} < ${MIN_SAMPLES})`);
  }

  // 当前价默认取最后一个
  const current = currentPrice ?? prices[prices.length - 1];

  // ── 2. IQR 清洗 ──
  const cleanPrices = iqrFilter(prices);

  // ── 3. 基础统计 ──
  const avg = mean(cleanPrices);
  const med = median(cleanPrices);
  const minP = Math.min(...cleanPrices);
  const maxP = Math.max(...cleanPrices);
  const sd = stdev(cleanPrices);

  // ── 4. CV 变异系数 ──
  const cv = avg > 0 ? sd / avg : 1;
  const cvThreshold = dynamicCvThreshold(current);
  const cvPass = cv <= cvThreshold;

  // ── 5. 趋势分析 ──
  // 取最近 slopeDays 天的日均价做趋势
  const dailyPrices = groupByDay(filtered).slice(-SLOPE_DAYS).map((d) => d.avgPrice);
  const slope = linearRegressionSlope(dailyPrices) ?? 0;
  const rSquared = linearRegressionRSquared(dailyPrices) ?? 0;
  const trend: 'up' | 'down' | 'sideways' =
    slope > 0 ? 'up' : slope < SLOPE_DOWN_THRESHOLD ? 'down' : 'sideways';

  // ── 6. EMA + 布林带 ──
  const dailyPrices30 = groupByDay(filtered).slice(-30).map((d) => d.avgPrice);
  const ema7 = ema(dailyPrices, SLOPE_DAYS);
  const ema30 = ema(dailyPrices30, Math.min(30, dailyPrices30.length));
  const bb = bollingerBands(dailyPrices30, 30, 2);

  // ── 7. VWAP ──
  const vwapVal = useVwap ? vwap(prices, volumes) : null;
  const refPrice = vwapVal ?? avg;

  // ── 8. 百分位定位 ──
  let pricePercentile: number | null = null;
  if (maxP > minP) {
    pricePercentile = (current - minP) / (maxP - minP);
  } else if (maxP === minP) {
    pricePercentile = 0.5;
  }

  // 近14天百分位
  const cutoff14 = now - 14 * 24 * 60 * 60 * 1000;
  const recentPrices = filtered
    .filter((h) => {
      if (!h.date) return true;
      const ts = h.date instanceof Date ? h.date.getTime() : new Date(h.date).getTime();
      return ts >= cutoff14;
    })
    .map((h) => h.price)
    .filter((p) => p > 0);
  const recentClean = iqrFilter(recentPrices);
  let recentPercentile: number | null = null;
  if (recentClean.length > 0) {
    const rMin = Math.min(...recentClean);
    const rMax = Math.max(...recentClean);
    if (rMax > rMin) {
      recentPercentile = (current - rMin) / (rMax - rMin);
    } else {
      recentPercentile = 0.5;
    }
  }

  // ── 9. 市场状态分类 ──
  let status: MarketStatus;
  const reasons: string[] = [];

  // 样本量不足时降级
  const isFullMode = count >= MIN_SAMPLES_FOR_FULL && dailyPrices.length >= 5;

  if (!isFullMode) {
    // 降级模式：仅用百分位 + 历史最低
    status = 'UNKNOWN';
    if (pricePercentile !== null && pricePercentile > PRICE_PERCENTILE_CEIL) {
      reasons.push(`当前价处于历史高位(分位=${pricePercentile.toFixed(2)}>${PRICE_PERCENTILE_CEIL})`);
    }
  } else {
    status = classifyMarketStatus(slope, rSquared);

    const slopePct = refPrice > 0 ? slope / refPrice : 1;
    const percentileCeil =
      status === 'RISING' ? PRICE_PERCENTILE_CEIL_RISING : PRICE_PERCENTILE_CEIL;

    // 检查各项稳定性条件
    if (status === 'STABLE') {
      if (slope < SLOPE_STABLE_FLOOR) {
        reasons.push(`趋势下跌(斜率${slope.toFixed(4)}<${SLOPE_STABLE_FLOOR})`);
      }
      if (!cvPass) {
        reasons.push(`波动过大(CV=${cv.toFixed(4)}>${cvThreshold.toFixed(4)})`);
      }
    } else if (status === 'RISING') {
      if (rSquared <= R2_RISING_THRESHOLD) {
        reasons.push(`上涨趋势分散(R²=${rSquared.toFixed(4)}<=${R2_RISING_THRESHOLD})`);
      }
      if (slopePct > SLOPE_PCT_CEIL) {
        reasons.push(`暴涨风险(斜率占比=${slopePct.toFixed(4)}>${SLOPE_PCT_CEIL})`);
      }
      if (!cvPass) {
        reasons.push(`波动过大(CV=${cv.toFixed(4)}>${cvThreshold.toFixed(4)})`);
      }
    } else {
      reasons.push(`趋势异常(${status})`);
    }

    // 百分位检查
    if (pricePercentile !== null && pricePercentile > percentileCeil) {
      reasons.push(`当前价处于历史高位(分位=${pricePercentile.toFixed(2)}>${percentileCeil})`);
    }

    // 布林带突破
    if (ema7 > bb.upper) {
      reasons.push(`近期均线暴涨(EMA7=${ema7.toFixed(2)}>BB+=${bb.upper.toFixed(2)})`);
    }

    // CHAOS 判定：多个条件不满足
    if (reasons.length >= 3) {
      status = 'CHAOS';
    }
  }

  const isStable = reasons.length === 0 && status !== 'UNKNOWN';

  // ── 10. 交易状态 ──
  const dealStatus = classifyDealStatus(current, historicalLow ?? null);

  return {
    valid: true,
    count,
    avg: round2(avg),
    median: round2(med),
    min: round2(minP),
    max: round2(maxP),
    stdev: round2(sd),
    cv: round4(cv),
    cvThreshold: round4(cvThreshold),
    cvPass,
    slope: round4(slope),
    rSquared: round4(rSquared),
    trend,
    ema7: round2(ema7),
    ema30: round2(ema30),
    bbUpper: round2(bb.upper),
    bbLower: round2(bb.lower),
    vwap: vwapVal !== null ? round2(vwapVal) : null,
    pricePercentile: pricePercentile !== null ? round4(pricePercentile) : null,
    recentPercentile: recentPercentile !== null ? round4(recentPercentile) : null,
    status,
    isStable,
    reasons,
    dealStatus,
  };
}

// ---------------------------------------------------------------------------
// 综合性价比评分 (替代旧的 valueScore 启发式)
// ---------------------------------------------------------------------------

/**
 * 基于量化模型的综合性价比评分
 *
 * 评分维度：
 *   - 价格分位 (越低越好, 权重 30%)
 *   - 波动率 CV (越低越好, 权重 20%)
 *   - 趋势方向 (下降/横盘好, 权重 15%)
 *   - 折扣力度 (越大越好, 权重 20%)
 *   - 交易状态 (新史低加分, 权重 15%)
 *
 * @returns 0-100 分
 */
export function calculateValueScore(
  analysis: StabilityAnalysis,
  discount: number,
  currentPrice: number,
  rating: number = 0,
): number {
  if (!analysis.valid) {
    // 降级：用旧启发式（带 clamp 防止低价导致分数爆炸）
    if (currentPrice <= 0) return 0;
    const logPrice = Math.log(currentPrice + 1);
    if (logPrice <= 0) {
      return Math.round(Math.min(100, rating * 0.4 + discount * 0.3) * 100) / 100;
    }
    const raw = (rating * 0.4 + discount * 0.3) / logPrice;
    return Math.round(Math.min(100, Math.max(0, raw)) * 100) / 100;
  }

  // 1. 价格分位得分 (0-100): 分位越低分越高
  let percentileScore = 50;
  if (analysis.pricePercentile !== null) {
    percentileScore = (1 - analysis.pricePercentile) * 100;
  }

  // 2. 波动率得分: CV 越低分越高
  const cvScore = analysis.cvPass
    ? Math.max(0, 100 - analysis.cv * 500)
    : Math.max(0, 50 - analysis.cv * 300);

  // 3. 趋势得分: 下降最好(可能继续降), 横盘次之, 上升最差
  let trendScore = 50;
  if (analysis.status === 'FALLING') trendScore = 80;
  else if (analysis.status === 'STABLE') trendScore = 60;
  else if (analysis.status === 'RISING') trendScore = 30;
  else if (analysis.status === 'CHAOS') trendScore = 20;

  // 4. 折扣得分
  const discountScore = Math.min(100, discount * 1.5);

  // 5. 交易状态得分
  let dealScore = 50;
  if (analysis.dealStatus === 'NEW_LOW') dealScore = 100;
  else if (analysis.dealStatus === 'MATCH_LOW') dealScore = 80;
  else if (analysis.dealStatus === 'REGULAR') dealScore = 40;

  // 加权汇总
  const total =
    percentileScore * 0.3 +
    cvScore * 0.2 +
    trendScore * 0.15 +
    discountScore * 0.2 +
    dealScore * 0.15;

  return Math.round(total * 100) / 100;
}

// ---------------------------------------------------------------------------
// 辅助函数
// ---------------------------------------------------------------------------

/** 按天分组并计算日均价 */
function groupByDay(
  history: StabilityPriceEntry[],
): Array<{ date: string; avgPrice: number; count: number }> {
  const byDay = new Map<string, number[]>();
  for (const h of history) {
    if (!h.date) continue;
    const ts = h.date instanceof Date ? h.date.getTime() : new Date(h.date).getTime();
    if (isNaN(ts)) continue;
    const dayKey = new Date(ts).toISOString().slice(0, 10);
    if (!byDay.has(dayKey)) byDay.set(dayKey, []);
    if (h.price > 0) byDay.get(dayKey)!.push(h.price);
  }
  return Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, prices]) => ({
      date,
      avgPrice: mean(prices),
      count: prices.length,
    }));
}

function createInvalid(msg: string): StabilityAnalysis {
  return {
    valid: false,
    message: msg,
    count: 0,
    avg: 0,
    median: 0,
    min: 0,
    max: 0,
    stdev: 0,
    cv: 0,
    cvThreshold: 0,
    cvPass: false,
    slope: 0,
    rSquared: 0,
    trend: 'sideways',
    ema7: 0,
    ema30: 0,
    bbUpper: 0,
    bbLower: 0,
    vwap: null,
    pricePercentile: null,
    recentPercentile: null,
    status: 'UNKNOWN',
    isStable: false,
    reasons: [msg],
    dealStatus: 'REGULAR',
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}
