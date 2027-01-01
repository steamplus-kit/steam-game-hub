/**
 * ReportSection - AI 分析报告段落组件
 *
 * 渲染单个分析报告段落，支持渐变色条、图标和交错动画。
 * 文本内容保留换行格式。
 */

// ============================================================================
// Props 定义
// ============================================================================

export interface ReportSectionProps {
  /** 段落标题 */
  title: string;
  /** 段落内容（支持换行） */
  content: string;
  /** 左侧渐变色条（CSS gradient） */
  gradient: string;
  /** 可选标题图标 */
  icon?: React.ReactNode;
  /** 段落序号（用于交错动画延迟计算） */
  index?: number;
  /** 自定义 CSS 类名 */
  className?: string;
}

// ============================================================================
// 组件实现
// ============================================================================

export function ReportSection({
  title,
  content,
  gradient,
  icon,
  index = 0,
  className = '',
}: ReportSectionProps) {
  // 根据序号计算交错动画延迟
  const delay = index * 100;

  return (
    <>
      <style>{`
        @keyframes reportSectionFadeIn {
          from {
            opacity: 0;
            transform: translateY(16px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>

      <div
        className={`
          relative flex overflow-hidden rounded-xl
          bg-gray-800/60 border border-gray-700/50
          ${className}
        `}
        style={{
          animation: `reportSectionFadeIn 0.5s ease-out ${delay}ms both`,
        }}
      >
        {/* 左侧渐变色条 */}
        <div
          className="w-1 min-w-[4px] shrink-0"
          style={{ background: gradient }}
        />

        {/* 内容区域 */}
        <div className="flex-1 p-5 min-w-0">
          {/* 标题 */}
          <div className="flex items-center gap-2 mb-3">
            {icon && (
              <span className="text-gray-400 w-5 h-5 flex items-center justify-center shrink-0">
                {icon}
              </span>
            )}
            <h3 className="text-base font-semibold text-white">
              {title}
            </h3>
          </div>

          {/* 正文内容 - 保留换行 */}
          <div
            className="text-sm text-gray-300 leading-relaxed whitespace-pre-line"
          >
            {content}
          </div>
        </div>
      </div>
    </>
  );
}
