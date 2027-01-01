/**
 * KpiCard - KPI 指标卡片组件
 *
 * 展示关键绩效指标，支持渐变图标背景、大字号数值和可选副标题。
 * 深色主题（Steam 风格），适用于仪表板和分析报告。
 */

// ============================================================================
// Props 定义
// ============================================================================

export interface KpiCardProps {
  /** 指标名称 */
  label: string;
  /** 指标值（文字或数字） */
  value: string | number;
  /** 指标图标 */
  icon: React.ReactNode;
  /** 图标背景渐变色（CSS gradient） */
  gradient: string;
  /** 可选副标题 */
  subtitle?: string;
  /** 自定义 CSS 类名 */
  className?: string;
}

// ============================================================================
// 组件实现
// ============================================================================

export function KpiCard({
  label,
  value,
  icon,
  gradient,
  subtitle,
  className = '',
}: KpiCardProps) {
  return (
    <div
      className={`
        rounded-xl bg-gray-800/60 border border-gray-700/50
        hover:bg-gray-800/80 hover:border-gray-600/50
        transition-colors duration-200
        p-5 flex flex-col gap-4
        ${className}
      `}
    >
      {/* 图标 + 标签行 */}
      <div className="flex items-center gap-3">
        {/* 渐变图标背景 */}
        <div
          className="
            w-10 h-10 rounded-lg
            flex items-center justify-center
            shrink-0
          "
          style={{ background: gradient }}
        >
          <span className="w-5 h-5 text-white flex items-center justify-center">
            {icon}
          </span>
        </div>

        {/* 标签 */}
        <span className="text-sm text-gray-400 font-medium truncate">
          {label}
        </span>
      </div>

      {/* 数值 */}
      <div className="flex items-end gap-2">
        <span className="text-3xl font-bold text-white leading-none tabular-nums">
          {value}
        </span>
        {subtitle && (
          <span className="text-xs text-gray-500 pb-1">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
