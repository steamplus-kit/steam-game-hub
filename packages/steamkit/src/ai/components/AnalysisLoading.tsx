/**
 * AnalysisLoading - AI 分析加载状态组件
 *
 * 展示 AI 分析进行中的加载动画和提示信息。
 * 支持脉冲动画和可选进度指示器。
 */

// ============================================================================
// Props 定义
// ============================================================================

export interface AnalysisLoadingProps {
  /** 加载提示信息 */
  message?: string;
  /** 自定义 CSS 类名 */
  className?: string;
}

// ============================================================================
// 组件实现
// ============================================================================

export function AnalysisLoading({
  message = 'AI 正在分析中...',
  className = '',
}: AnalysisLoadingProps) {
  return (
    <>
      <style>{`
        @keyframes analysisPulse {
          0%, 100% { opacity: 0.4; transform: scale(0.95); }
          50% { opacity: 1; transform: scale(1); }
        }
        @keyframes analysisSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes analysisDotBounce {
          0%, 80%, 100% { transform: translateY(0); }
          40% { transform: translateY(-6px); }
        }
      `}</style>

      <div
        className={`
          flex flex-col items-center justify-center
          gap-6 py-16 px-8
          ${className}
        `}
      >
        {/* 加载动画 */}
        <div className="relative w-16 h-16">
          {/* 外圈旋转环 */}
          <div
            className="
              absolute inset-0 rounded-full
              border-2 border-transparent
              border-t-blue-500 border-r-blue-500/30
            "
            style={{ animation: 'analysisSpin 1.2s linear infinite' }}
          />

          {/* 内部脉冲图标 */}
          <div
            className="
              absolute inset-2 rounded-full
              bg-blue-500/10
              flex items-center justify-center
            "
            style={{ animation: 'analysisPulse 2s ease-in-out infinite' }}
          >
            <svg
              className="w-6 h-6 text-blue-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
              />
            </svg>
          </div>
        </div>

        {/* 加载文本 */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center gap-1">
            <span className="text-sm text-gray-300 font-medium">
              {message}
            </span>
            {/* 弹跳点动画 */}
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="w-1 h-1 rounded-full bg-blue-400 inline-block"
                style={{
                  animation: `analysisDotBounce 1.4s ease-in-out ${i * 0.16}s infinite`,
                }}
              />
            ))}
          </div>

          <span className="text-xs text-gray-500">
            这可能需要几秒钟时间
          </span>
        </div>
      </div>
    </>
  );
}
