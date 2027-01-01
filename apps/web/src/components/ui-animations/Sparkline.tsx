/**
 * Sparkline — 迷你趋势图组件
 *
 * 纯 SVG 实现，零依赖，适合嵌入 KPI 卡片。
 * 支持自定义颜色、尺寸、面积填充。
 */

import { STEAM_COLORS } from '../../lib/chart-theme';

interface SparklineProps {
  /** 数据点数组 */
  data: number[];
  /** 线条颜色 */
  color?: string;
  /** SVG 宽度 */
  width?: number;
  /** SVG 高度 */
  height?: number;
  /** 是否显示面积填充 */
  showArea?: boolean;
  /** 面积填充透明度 */
  areaOpacity?: number;
  /** 线条宽度 */
  strokeWidth?: number;
  /** CSS 类名 */
  className?: string;
}

export function Sparkline({
  data,
  color = STEAM_COLORS.primary,
  width = 76,
  height = 30,
  showArea = true,
  areaOpacity = 0.08,
  strokeWidth = 1.6,
  className = '',
}: SparklineProps) {
  if (!data || data.length < 2) return null;

  const n = data.length;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const pad = 3;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2 - 2;

  const points = data.map((v, i) => ({
    x: pad + (innerW / (n - 1)) * i,
    y: pad + innerH - ((v - min) / range) * innerH,
  }));

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD = `${pathD} L${points[n - 1].x.toFixed(1)} ${height - pad} L${points[0].x.toFixed(1)} ${height - pad}Z`;

  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {showArea && (
        <path d={areaD} fill={color} opacity={areaOpacity} />
      )}
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 末尾圆点 */}
      <circle
        cx={points[n - 1].x.toFixed(1)}
        cy={points[n - 1].y.toFixed(1)}
        r={2}
        fill={color}
      />
    </svg>
  );
}
