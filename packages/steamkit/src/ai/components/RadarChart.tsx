/**
 * RadarChart - 可复用的雷达图组件
 *
 * 基于 SVG 实现，无外部图表库依赖。
 * 接受 RadarChartData 数据，支持深色主题（Steam 风格）、标签/分数显示和挂载动画。
 */

import { useMemo } from 'react';
import type { RadarChartData } from '../analysis/radar.js';

// ============================================================================
// Props 定义
// ============================================================================

export interface RadarChartProps {
  /** 雷达图数据 */
  data: RadarChartData;
  /** 图表尺寸（像素） */
  size?: number;
  /** 自定义 CSS 类名 */
  className?: string;
  /** 是否显示维度标签 */
  showLabels?: boolean;
  /** 是否显示分数 */
  showScores?: boolean;
  /** 是否启用挂载动画 */
  animated?: boolean;
}

// ============================================================================
// 辅助函数
// ============================================================================

/**
 * 将极坐标转换为笛卡尔坐标
 */
function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleInDegrees: number,
): { x: number; y: number } {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

/**
 * 生成多边形点的 SVG path 或 points 字符串
 */
function getPolygonPoints(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  values: number[],
  maxValue: number = 100,
): string {
  const angleStep = 360 / sides;
  return values
    .map((value, i) => {
      const r = (value / maxValue) * radius;
      const point = polarToCartesian(cx, cy, r, i * angleStep);
      return `${point.x},${point.y}`;
    })
    .join(' ');
}

// ============================================================================
// 组件实现
// ============================================================================

export function RadarChart({
  data,
  size = 300,
  className = '',
  showLabels = true,
  showScores = true,
  animated = true,
}: RadarChartProps) {
  // 从数据集中取第一个数据集
  const dataset = data.datasets[0];
  const sides = data.labels.length;
  const values = dataset?.data ?? [];

  // 计算布局参数
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 50; // 留出标签空间
  const gridLevels = 5;
  const angleStep = 360 / sides;

  // 数据集颜色（使用默认 Steam 蓝色或数据中的颜色）
  const fillColor = dataset?.backgroundColor ?? 'rgba(54, 162, 235, 0.2)';
  const strokeColor = dataset?.borderColor ?? 'rgba(54, 162, 235, 1)';

  // 生成网格线
  const gridPaths = useMemo(() => {
    const paths: string[] = [];
    for (let level = 1; level <= gridLevels; level++) {
      const r = (radius / gridLevels) * level;
      const points: string[] = [];
      for (let i = 0; i < sides; i++) {
        const point = polarToCartesian(cx, cy, r, i * angleStep);
        points.push(`${point.x},${point.y}`);
      }
      paths.push(points.join(' '));
    }
    return paths;
  }, [cx, cy, radius, sides, angleStep, gridLevels]);

  // 生成轴线
  const axisLines = useMemo(() => {
    return Array.from({ length: sides }, (_, i) => {
      const point = polarToCartesian(cx, cy, radius, i * angleStep);
      return { x1: cx, y1: cy, x2: point.x, y2: point.y };
    });
  }, [cx, cy, radius, sides, angleStep]);

  // 数据多边形点
  const dataPoints = useMemo(
    () => getPolygonPoints(cx, cy, radius, sides, values),
    [cx, cy, radius, sides, values],
  );

  // 标签位置
  const labelPositions = useMemo(() => {
    return data.labels.map((label, i) => {
      const labelRadius = radius + 28;
      const point = polarToCartesian(cx, cy, labelRadius, i * angleStep);
      // 根据位置调整文本对齐
      const angle = i * angleStep;
      let textAnchor: 'start' | 'middle' | 'end' = 'middle';
      if (angle > 0 && angle < 180) textAnchor = 'start';
      else if (angle > 180 && angle < 360) textAnchor = 'end';

      return {
        label,
        x: point.x,
        y: point.y,
        textAnchor,
        score: values[i],
      };
    });
  }, [data.labels, cx, cy, radius, angleStep, values]);

  // 动画类名
  const animationClass = animated ? 'radar-chart-animate' : '';

  return (
    <div className={`relative inline-block ${className}`}>
      <style>{`
        @keyframes radarFadeIn {
          from { opacity: 0; transform: scale(0.8); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes radarDataGrow {
          from { opacity: 0; transform: scale(0); }
          to { opacity: 1; transform: scale(1); }
        }
        .radar-chart-animate {
          animation: radarFadeIn 0.6s ease-out forwards;
        }
        .radar-data-polygon {
          transform-origin: ${cx}px ${cy}px;
          ${animated ? 'animation: radarDataGrow 0.8s ease-out 0.3s forwards; opacity: 0;' : ''}
        }
        .radar-label {
          font-size: 12px;
          fill: #d1d5db;
        }
        .radar-score {
          font-size: 11px;
          fill: #9ca3af;
        }
        .radar-grid-line {
          stroke: rgba(75, 85, 99, 0.3);
          stroke-width: 1;
          fill: none;
        }
        .radar-axis-line {
          stroke: rgba(75, 85, 99, 0.2);
          stroke-width: 1;
        }
      `}</style>

      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className={animationClass}
      >
        {/* 网格背景 */}
        {gridPaths.map((points, i) => (
          <polygon
            key={`grid-${i}`}
            points={points}
            className="radar-grid-line"
          />
        ))}

        {/* 轴线 */}
        {axisLines.map((line, i) => (
          <line
            key={`axis-${i}`}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            className="radar-axis-line"
          />
        ))}

        {/* 数据多边形 */}
        <polygon
          points={dataPoints}
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth={2}
          className="radar-data-polygon"
        />

        {/* 数据点 */}
        {values.map((value, i) => {
          const r = (value / 100) * radius;
          const point = polarToCartesian(cx, cy, r, i * angleStep);
          return (
            <circle
              key={`point-${i}`}
              cx={point.x}
              cy={point.y}
              r={4}
              fill={strokeColor}
              stroke="#1a1a2e"
              strokeWidth={2}
              className="radar-data-polygon"
            />
          );
        })}

        {/* 标签和分数 */}
        {showLabels &&
          labelPositions.map((item, i) => (
            <g key={`label-${i}`}>
              <text
                x={item.x}
                y={item.y - (showScores ? 6 : 0)}
                textAnchor={item.textAnchor}
                className="radar-label"
                dominantBaseline="middle"
              >
                {item.label}
              </text>
              {showScores && (
                <text
                  x={item.x}
                  y={item.y + 10}
                  textAnchor={item.textAnchor}
                  className="radar-score"
                  dominantBaseline="middle"
                >
                  {item.score}
                </text>
              )}
            </g>
          ))}
      </svg>
    </div>
  );
}
