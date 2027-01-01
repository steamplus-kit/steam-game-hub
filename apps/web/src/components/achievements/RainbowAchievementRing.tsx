/**
 * 彩虹强度成就环
 *
 * 7 色彩虹渐变,完成度越高,炫彩越强 + 光晕越强 + 脉动光环
 *   0-20%   → 强度 0.30 (灰淡)
 *   20-50%  → 强度 0.50 (中等)
 *   50-80%  → 强度 0.75 (鲜艳)
 *   80-100% → 强度 1.00 (炫彩 + 强烈发光)
 */

import { motion } from 'motion/react';
import { useMemo } from 'react';

interface RainbowRingProps {
  /** 0-100 完成率 */
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  subLabel?: string;
  /** 自定义主色(低强度时) */
  baseColor?: string;
}

const RAINBOW_STOPS: Array<[number, string]> = [
  [0.0, '#ff0080'], // 玫红
  [0.17, '#ff4500'], // 橙红
  [0.34, '#ffb300'], // 琥珀
  [0.5, '#00ff7f'], // 翠绿
  [0.67, '#00bfff'], // 天蓝
  [0.84, '#7b2cff'], // 紫罗兰
  [1.0, '#ff00d4'], // 品红
];

export function RainbowAchievementRing({
  percent,
  size = 120,
  strokeWidth = 10,
  label,
  subLabel,
  baseColor = '#a4b0be',
}: RainbowRingProps) {
  const clampedPercent = Math.max(0, Math.min(100, percent));
  const intensity = useMemo(
    () => Math.max(0.3, Math.min(1.0, 0.25 + (clampedPercent / 100) * 0.85)),
    [clampedPercent],
  );
  const radius = (size - strokeWidth) / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (clampedPercent / 100) * circumference;
  const gradId = `rainbow-grad-${size}-${clampedPercent.toFixed(0)}`;
  const glowId = `${gradId}-glow`;

  return (
    <div
      className="relative inline-block"
      style={
        intensity >= 0.75
          ? ({ '--rainbow-intensity': intensity } as React.CSSProperties)
          : undefined
      }
    >
      <motion.svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        initial={{ rotate: -90, scale: 0.9, opacity: 0 }}
        animate={{ rotate: -90, scale: 1, opacity: 1 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            {RAINBOW_STOPS.map(([off, c]) => (
              <stop
                key={c}
                offset={`${(off * 100).toFixed(0)}%`}
                stopColor={c}
                stopOpacity={intensity}
              />
            ))}
          </linearGradient>
          {intensity >= 0.5 && (
            <filter id={glowId} x="-50%" y="-50%" width="200%" height="200%">
              {/* React JSX 类型不识别 feGaussianBlur 的 stdDev,使用类型断言 */}
              <feGaussianBlur {...({ stdDev: intensity * 3 } as React.SVGProps<SVGFEGaussianBlurElement>)} />
              <feComposite in="SourceGraphic" operator="over" />
            </filter>
          )}
        </defs>
        {/* 底圈 */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-secondary opacity-30"
        />
        {/* 进度环 */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          filter={intensity >= 0.5 ? `url(#${glowId})` : undefined}
          style={{
            transition: 'stroke-dasharray 0.8s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        />
        {/* 脉动光环(高强度) */}
        {intensity >= 0.9 && (
          <motion.circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth / 2}
            opacity={0.4}
            initial={{ scale: 1 }}
            animate={{ scale: 1.15 }}
            transition={{ duration: 1.5, repeat: Infinity, repeatType: 'reverse' }}
            style={{ transformOrigin: 'center' }}
          />
        )}
      </motion.svg>
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        style={{ color: intensity >= 0.5 ? '#fff' : baseColor }}
      >
        {label && (
          <span
            className="font-bold tabular-nums"
            style={{ fontSize: size * 0.18 }}
          >
            {label}
          </span>
        )}
        {subLabel && (
          <span className="text-[10px] text-muted-foreground mt-0.5">{subLabel}</span>
        )}
      </div>
    </div>
  );
}
