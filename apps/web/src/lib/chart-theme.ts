/**
 * Steam 统一图表主题
 *
 * 所有 ECharts 图表和 SVG 图表应使用此配色方案，
 * 确保与 Steam 暗色主题一致。
 */

/** Steam 主色系 */
export const STEAM_COLORS = {
  /** Steam 蓝 — 主色 */
  primary: '#66c0f4',
  /** 青绿 */
  cyan: '#06d6a0',
  /** 绿 */
  green: '#1db954',
  /** 橙 */
  orange: '#f0ad4e',
  /** 紫 */
  purple: '#a855f7',
  /** 红 */
  red: '#e74c3c',
  /** 暗灰（未激活/未启动） */
  muted: '#55606d',
} as const;

/** 图表背景/边框/文字色 */
export const STEAM_CHART_UI = {
  bg: 'rgba(22, 32, 44, 0.95)',
  border: 'rgba(102, 192, 244, 0.2)',
  text: '#c7d5e0',
  textDim: '#8b939c',
  textMuted: '#55606d',
  gridLine: 'rgba(102, 192, 244, 0.06)',
  axisLine: 'rgba(102, 192, 244, 0.1)',
} as const;

/** 系列色板（最多 10 色，循环使用） */
export const STEAM_SERIES_PALETTE: readonly string[] = [
  STEAM_COLORS.primary,   // 蓝
  STEAM_COLORS.cyan,      // 青
  STEAM_COLORS.green,     // 绿
  STEAM_COLORS.orange,    // 橙
  STEAM_COLORS.purple,    // 紫
  STEAM_COLORS.red,       // 红
  '#5ba8d4',              // 浅蓝
  '#0db886',              // 深青
  '#e07c4f',              // 浅橙
  '#c084fc',              // 浅紫
] as const;

/** 渐变色对（用于柱状图/进度条） */
export const STEAM_GRADIENT_PAIRS: readonly [string, string][] = [
  ['#66c0f4', '#3b82f6'],
  ['#06d6a0', '#10b981'],
  ['#1db954', '#15803d'],
  ['#f0ad4e', '#d97706'],
  ['#a855f7', '#7c3aed'],
  ['#e74c3c', '#dc2626'],
  ['#5ba8d4', '#2563eb'],
  ['#0db886', '#047857'],
];

/** 渐变 CSS 类名映射 */
export const STEAM_GRADIENT_CLASSES = [
  'bg-gradient-blue',
  'bg-gradient-cyan',
  'bg-gradient-emerald',
  'bg-gradient-amber',
  'bg-gradient-purple',
  'bg-gradient-rose',
] as const;

/**
 * 生成 ECharts 通用 tooltip 配置（Steam 暗色风格）
 */
export function steamTooltipConfig(formatter?: string | ((params: unknown) => string)) {
  return {
    backgroundColor: STEAM_CHART_UI.bg,
    borderColor: STEAM_CHART_UI.border,
    borderWidth: 1,
    textStyle: { color: STEAM_CHART_UI.text, fontSize: 12 },
    ...(formatter ? { formatter } : {}),
  };
}

/**
 * 生成 ECharts 通用 grid 配置
 */
export function steamGridConfig(overrides?: Record<string, unknown>) {
  return {
    top: 30,
    right: 20,
    bottom: 30,
    left: 60,
    ...overrides,
  };
}

/**
 * 生成 ECharts 通用 xAxis 配置
 */
export function steamXAxisConfig(data: string[]) {
  return {
    type: 'category' as const,
    data,
    axisLabel: { color: STEAM_CHART_UI.textDim, fontSize: 11 },
    axisLine: { lineStyle: { color: STEAM_CHART_UI.axisLine } },
  };
}

/**
 * 生成 ECharts 通用 yAxis 配置
 */
export function steamYAxisConfig(formatter?: (v: number) => string) {
  return {
    type: 'value' as const,
    axisLabel: {
      color: STEAM_CHART_UI.textDim,
      fontSize: 11,
      ...(formatter ? { formatter } : {}),
    },
    splitLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
  };
}

/**
 * 生成 ECharts 渐变柱状图 itemStyle
 */
export function steamBarItemStyle(colorTop: string, colorBottom: string) {
  return {
    borderRadius: [4, 4, 0, 0] as [number, number, number, number],
    color: {
      type: 'linear' as const,
      x: 0, y: 0, x2: 0, y2: 1,
      colorStops: [
        { offset: 0, color: colorTop },
        { offset: 1, color: colorBottom },
      ],
    },
  };
}
