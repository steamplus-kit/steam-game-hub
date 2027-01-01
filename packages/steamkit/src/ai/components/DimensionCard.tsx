/**
 * DimensionCard - 分析维度卡片组件
 *
 * 展示单个分析维度的得分、标签和描述信息。
 * 支持渐变色条、进度条动画和淡入效果。
 */

// ============================================================================
// Props 定义
// ============================================================================

export interface DimensionCardProps {
  /** 维度名称 */
  label: string;
  /** 得分 (0-100) */
  score: number;
  /** 标签文字（如 "优秀"、"一般"） */
  tag: string;
  /** 详细描述 */
  description: string;
  /** 左侧渐变色（CSS gradient） */
  gradient: string;
  /** 可选图标 */
  icon?: React.ReactNode;
  /** 自定义 CSS 类名 */
  className?: string;
  /** 动画延迟（毫秒） */
  delay?: number;
}

// ============================================================================
// 组件实现
// ============================================================================

export function DimensionCard({
  label,
  score,
  tag,
  description,
  gradient,
  icon,
  className = '',
  delay = 0,
}: DimensionCardProps) {
  // 根据分数确定进度条颜色
  const getProgressColor = (s: number): string => {
    if (s >= 80) return 'bg-emerald-500';
    if (s >= 60) return 'bg-blue-500';
    if (s >= 40) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  // 根据分数确定标签颜色
  const getTagColor = (s: number): string => {
    if (s >= 80) return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
    if (s >= 60) return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
    if (s >= 40) return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
    return 'bg-red-500/20 text-red-400 border-red-500/30';
  };

  return (
    <>
      <style>{`
        @keyframes dimensionCardFadeIn {
          from {
            opacity: 0;
            transform: translateY(12px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes dimensionProgressBar {
          from { width: 0%; }
          to { width: var(--progress-width); }
        }
      `}</style>

      <div
        className={`
          relative flex overflow-hidden rounded-xl
          bg-gray-800/60 border border-gray-700/50
          hover:bg-gray-800/80 hover:border-gray-600/50
          transition-colors duration-200
          ${className}
        `}
        style={{
          animation: `dimensionCardFadeIn 0.4s ease-out ${delay}ms both`,
        }}
      >
        {/* 左侧渐变色条 */}
        <div
          className="w-1 min-w-[4px] shrink-0"
          style={{ background: gradient }}
        />

        {/* 内容区域 */}
        <div className="flex-1 p-4 min-w-0">
          {/* 头部：标签名 + 得分 */}
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              {icon && (
                <span className="shrink-0 text-gray-400 w-5 h-5 flex items-center justify-center">
                  {icon}
                </span>
              )}
              <h3 className="text-sm font-semibold text-white truncate">
                {label}
              </h3>
              <span
                className={`
                  shrink-0 text-[10px] px-2 py-0.5 rounded-full font-medium
                  border ${getTagColor(score)}
                `}
              >
                {tag}
              </span>
            </div>
            <span className="shrink-0 text-lg font-bold text-white tabular-nums">
              {score}
            </span>
          </div>

          {/* 进度条 */}
          <div className="w-full h-1.5 rounded-full bg-gray-700/50 overflow-hidden mb-3">
            <div
              className={`h-full rounded-full ${getProgressColor(score)}`}
              style={{
                '--progress-width': `${score}%`,
                width: `${score}%`,
                animation: `dimensionProgressBar 0.8s ease-out ${delay + 200}ms both`,
              } as React.CSSProperties}
            />
          </div>

          {/* 描述文本 */}
          <p className="text-xs text-gray-400 leading-relaxed line-clamp-2">
            {description}
          </p>
        </div>
      </div>
    </>
  );
}
