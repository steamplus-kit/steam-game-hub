/**
 * 游戏时长统计图表配置
 *
 * 复用项目已有的 ECharts 6 + echarts-for-react
 */

import type { EChartsOption } from 'echarts';
import {
  STEAM_COLORS,
  STEAM_CHART_UI,
  STEAM_SERIES_PALETTE,
  steamTooltipConfig,
  steamGridConfig,
  steamBarItemStyle,
} from '../../lib/chart-theme';

/** 暗色主题颜色方案 */
const DARK_COLORS = STEAM_CHART_UI;

/** 时长分布数据项 */
export interface DistributionItem {
  appId: number;
  appName: string;
  duration: number; // 秒
}

/** 每日时长数据项 */
export interface DailyItem {
  date: string;
  duration: number; // 秒
}

/**
 * 生成游戏时长分布饼图配置
 */
export function createDistributionPieOption(data: DistributionItem[]): EChartsOption {
  return {
    tooltip: steamTooltipConfig('{b}: {c}h ({d}%)'),
    legend: {
      orient: 'vertical',
      right: '5%',
      top: 'center',
      textStyle: { color: DARK_COLORS.text },
    },
    series: [
      {
        type: 'pie',
        radius: ['40%', '70%'],
        center: ['40%', '50%'],
        avoidLabelOverlap: false,
        padAngle: 2,
        itemStyle: {
          borderRadius: 6,
          borderColor: '#1a1a2e',
          borderWidth: 2,
        },
        label: {
          show: false,
        },
        emphasis: {
          scaleSize: 8,
          label: {
            show: true,
            fontSize: 14,
            fontWeight: 'bold',
          },
          itemStyle: {
            shadowBlur: 20,
            shadowColor: 'rgba(102,192,244,0.3)',
          },
        },
        animationType: 'scale',
        animationEasing: 'elasticOut',
        animationDelay: (idx: number) => idx * 100,
        data: data.map((item, index) => ({
          name: item.appName,
          value: Math.round((item.duration / 3600) * 100) / 100,
          itemStyle: { color: STEAM_SERIES_PALETTE[index % STEAM_SERIES_PALETTE.length] },
        })),
      },
    ],
  };
}

/**
 * 生成每日游戏时长柱状图配置
 */
export function createDailyBarOption(data: DailyItem[]): EChartsOption {
  return {
    tooltip: steamTooltipConfig('{b}: {c}h'),
    grid: steamGridConfig({ left: 160 }),
    xAxis: {
      type: 'category',
      data: data.map((item) => item.date),
      axisLabel: { color: DARK_COLORS.textDim, rotate: 45 },
      axisLine: { lineStyle: { color: DARK_COLORS.axisLine } },
    },
    yAxis: {
      type: 'value',
      name: '小时',
      nameTextStyle: { color: DARK_COLORS.textDim },
      axisLabel: { color: DARK_COLORS.textDim },
      splitLine: { lineStyle: { color: DARK_COLORS.gridLine } },
    },
    series: [
      {
        type: 'bar',
        data: data.map((item) => Math.round((item.duration / 3600) * 100) / 100),
        itemStyle: steamBarItemStyle(STEAM_COLORS.primary, '#3b82f6'),
        barMaxWidth: 30,
      },
    ],
  };
}

/**
 * 生成游戏时长趋势折线图配置
 */
export function createTrendLineOption(data: DailyItem[]): EChartsOption {
  return {
    tooltip: steamTooltipConfig('{b}: {c}h'),
    grid: steamGridConfig(),
    xAxis: {
      type: 'category',
      data: data.map((item) => item.date),
      boundaryGap: false,
      axisLabel: { color: DARK_COLORS.textDim },
      axisLine: { lineStyle: { color: DARK_COLORS.axisLine } },
    },
    yAxis: {
      type: 'value',
      name: '小时',
      nameTextStyle: { color: DARK_COLORS.textDim },
      axisLabel: { color: DARK_COLORS.textDim },
      splitLine: { lineStyle: { color: DARK_COLORS.gridLine } },
    },
    series: [
      {
        type: 'line',
        data: data.map((item) => Math.round((item.duration / 3600) * 100) / 100),
        smooth: true,
        lineStyle: { color: STEAM_COLORS.cyan, width: 2 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(6, 214, 160, 0.3)' },
              { offset: 1, color: 'rgba(6, 214, 160, 0.05)' },
            ],
          },
        },
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: STEAM_COLORS.cyan },
      },
    ],
  };
}
