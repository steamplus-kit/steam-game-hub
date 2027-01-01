/**
 * AI 硬件性能分析面板
 *
 * 调用 AI 对用户 PC 配置 + 游戏库兼容性数据进行深度分析：
 * 1. 总体评估 + 性能预测摘要
 * 2. 瓶颈分析
 * 3. 游戏运行预测表
 * 4. 升级建议卡片
 * 5. 推荐装机配置卡片
 */

import {
  Brain,
  AlertCircle,
  Loader2,
  RefreshCw,
  Settings,
  Zap,
  Cpu,
  MemoryStick,
  HardDrive,
  Monitor,
  Sparkles,
  TrendingUp,
  ArrowRight,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type {
  AIHardwareAnalysisResult,
  AIGamePrediction,
  AIUpgradeSuggestion,
  AIRecommendedBuild,
  QualityPreset,
  BottleneckType,
  HardwareComponent,
} from '@/types/hardware';

interface AIHardwareAnalysisPanelProps {
  analysis: AIHardwareAnalysisResult | undefined;
  isAnalyzing: boolean;
  error: Error | null;
  onAnalyze: () => void;
  aiEnabled: boolean;
  canAnalyze: boolean;
}

// 画质颜色与标签
const QUALITY_COLORS: Record<QualityPreset, string> = {
  ultra: '#00d2d3',
  high: '#54a0ff',
  medium: '#feca57',
  low: '#ff9f43',
  unplayable: '#ee5253',
};

const QUALITY_LABELS: Record<QualityPreset, string> = {
  ultra: '极致',
  high: '高',
  medium: '中',
  low: '低',
  unplayable: '不可玩',
};

const BOTTLENECK_LABELS: Record<BottleneckType, string> = {
  gpu: 'GPU',
  cpu: 'CPU',
  ram: '内存',
  storage: '存储',
  none: '无',
};

const COMPONENT_ICONS: Record<HardwareComponent, LucideIcon> = {
  gpu: Sparkles,
  cpu: Cpu,
  ram: MemoryStick,
  storage: HardDrive,
  resolution: Monitor,
};

const COMPONENT_LABELS: Record<HardwareComponent, string> = {
  gpu: 'GPU',
  cpu: 'CPU',
  ram: '内存',
  storage: '存储',
  resolution: '分辨率',
};

const PRIORITY_STYLES: Record<'high' | 'medium' | 'low', { label: string; color: string; bg: string }> = {
  high: { label: '高', color: 'text-red-500', bg: 'bg-red-500/10' },
  medium: { label: '中', color: 'text-amber-500', bg: 'bg-amber-500/10' },
  low: { label: '低', color: 'text-blue-500', bg: 'bg-blue-500/10' },
};

function QualityBadge({ quality }: { quality: QualityPreset }) {
  return (
    <span
      className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold text-white"
      style={{ backgroundColor: QUALITY_COLORS[quality] }}
    >
      {QUALITY_LABELS[quality]}
    </span>
  );
}

export function AIHardwareAnalysisPanel({
  analysis,
  isAnalyzing,
  error,
  onAnalyze,
  aiEnabled,
  canAnalyze,
}: AIHardwareAnalysisPanelProps) {
  // AI 未启用
  if (!aiEnabled) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10">
            <AlertCircle className="h-6 w-6 text-amber-500" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">AI 功能未启用</h3>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            需要先配置 AI API Key 才能使用硬件性能分析功能。请前往设置页面配置。
          </p>
          <Button variant="outline" size="sm" asChild className="mt-4 gap-1.5">
            <Link to="/settings">
              <Settings className="h-3.5 w-3.5" />
              前往设置
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
      {/* 标题栏 */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <Brain className="h-4 w-4 text-primary" />
          </div>
          <h2 className="text-base font-semibold text-foreground">AI 硬件性能分析</h2>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onAnalyze}
          disabled={isAnalyzing || !canAnalyze}
          className="gap-1.5"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              分析中...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              {analysis ? '重新分析' : '开始分析'}
            </>
          )}
        </Button>
      </div>

      {/* 加载状态 */}
      {isAnalyzing && !analysis && (
        <div className="flex flex-col items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="mt-3 text-sm text-muted-foreground">AI 正在分析您的硬件配置...</p>
          <p className="mt-1 text-xs text-muted-foreground/70">这可能需要几秒钟</p>
        </div>
      )}

      {/* 错误展示 */}
      {error && (
        <div className="mb-4 rounded-lg border border-red-500/20 bg-red-500/10 p-3">
          <div className="flex items-start gap-2 text-sm text-red-500">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-medium">分析失败</div>
              <div className="mt-0.5 text-xs text-red-500/80">{error.message}</div>
            </div>
          </div>
        </div>
      )}

      {/* 分析结果 */}
      {analysis && (
        <div className="space-y-5">
          {/* 1. 总体评估 + 性能摘要 */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-muted/50 p-3">
              <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">总体评估</h3>
              <p className="text-sm leading-relaxed text-foreground">{analysis.overallAssessment}</p>
            </div>
            <div className="rounded-lg border border-border bg-muted/50 p-3">
              <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">性能预测摘要</h3>
              <p className="text-sm leading-relaxed text-foreground">{analysis.performanceSummary}</p>
            </div>
          </div>

          {/* 2. 瓶颈分析 */}
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3">
            <div className="mb-1.5 flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-500" />
              <h3 className="text-xs font-semibold text-amber-500">瓶颈分析</h3>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-500">
                {BOTTLENECK_LABELS[analysis.bottleneckAnalysis.component]}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-foreground">{analysis.bottleneckAnalysis.impact}</p>
            <p className="mt-1 text-xs text-muted-foreground">{analysis.bottleneckAnalysis.suggestion}</p>
          </div>

          {/* 3. 游戏运行预测表 */}
          {analysis.gamePredictions.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">游戏运行预测</h3>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">游戏</th>
                      <th className="px-3 py-2 font-medium">画质</th>
                      <th className="px-3 py-2 font-medium">FPS</th>
                      <th className="px-3 py-2 font-medium">分辨率</th>
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">备注</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {analysis.gamePredictions.map((pred, idx) => (
                      <GamePredictionRow key={idx} prediction={pred} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. 升级建议 */}
          {analysis.upgradeSuggestions.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">升级建议</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {analysis.upgradeSuggestions.map((sug, idx) => (
                  <UpgradeSuggestionCard key={idx} suggestion={sug} />
                ))}
              </div>
            </div>
          )}

          {/* 5. 推荐配置 */}
          {analysis.recommendedBuilds.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">推荐装机配置</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {analysis.recommendedBuilds.map((build, idx) => (
                  <RecommendedBuildCard key={idx} build={build} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 空状态 */}
      {!analysis && !isAnalyzing && !error && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Brain className="h-6 w-6 text-primary" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">尚未进行 AI 分析</h3>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            点击"开始分析"按钮，AI 将根据您的 PC 配置和游戏库数据生成深度硬件性能分析报告。
          </p>
          <Button
            variant="default"
            size="sm"
            onClick={onAnalyze}
            disabled={!canAnalyze}
            className="mt-4 gap-1.5"
          >
            <Brain className="h-3.5 w-3.5" />
            开始分析
          </Button>
        </div>
      )}
    </div>
  );
}

// ── 游戏预测行 ──
function GamePredictionRow({ prediction }: { prediction: AIGamePrediction }) {
  return (
    <tr className="transition-colors hover:bg-muted/50">
      <td className="px-3 py-2">
        <div className="truncate font-medium text-foreground" style={{ maxWidth: '180px' }}>
          {prediction.gameName}
        </div>
      </td>
      <td className="px-3 py-2">
        <QualityBadge quality={prediction.quality} />
      </td>
      <td className="px-3 py-2 tabular-nums text-foreground">{prediction.fps}</td>
      <td className="px-3 py-2 text-muted-foreground">{prediction.resolution.toUpperCase()}</td>
      <td className="hidden px-3 py-2 text-xs text-muted-foreground sm:table-cell">
        {prediction.notes}
      </td>
    </tr>
  );
}

// ── 升级建议卡片 ──
function UpgradeSuggestionCard({ suggestion }: { suggestion: AIUpgradeSuggestion }) {
  const Icon = COMPONENT_ICONS[suggestion.component] || Cpu;
  const priority = PRIORITY_STYLES[suggestion.priority];

  return (
    <div className="rounded-lg border border-border bg-muted/50 p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-primary/10">
            <Icon className="h-3.5 w-3.5 text-primary" />
          </div>
          <span className="text-xs font-medium text-foreground">
            {COMPONENT_LABELS[suggestion.component]}
          </span>
        </div>
        <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', priority.bg, priority.color)}>
          优先级 {priority.label}
        </span>
      </div>

      {/* 当前 → 推荐 */}
      <div className="mb-2 flex items-center gap-2 text-xs">
        <span className="rounded bg-muted px-2 py-0.5 text-muted-foreground">{suggestion.current}</span>
        <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
        <span className="rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
          {suggestion.recommended}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">{suggestion.reason}</p>

      <div className="mt-2 flex items-center gap-1 text-xs">
        <TrendingUp className="h-3 w-3 text-emerald-500" />
        <span className="font-medium text-emerald-500">{suggestion.estimatedImprovement}</span>
      </div>
    </div>
  );
}

// ── 推荐配置卡片 ──
function RecommendedBuildCard({ build }: { build: AIRecommendedBuild }) {
  return (
    <div className="rounded-lg border border-border bg-muted/50 p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">{build.name}</h4>
          <span className="text-xs text-muted-foreground">{build.budget}</span>
        </div>
        <QualityBadge quality={build.targetQuality} />
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3 w-3 text-muted-foreground" />
          <span className="text-muted-foreground">GPU</span>
          <span className="truncate font-medium text-foreground">{build.gpu}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Cpu className="h-3 w-3 text-muted-foreground" />
          <span className="text-muted-foreground">CPU</span>
          <span className="truncate font-medium text-foreground">{build.cpu}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <MemoryStick className="h-3 w-3 text-muted-foreground" />
          <span className="text-muted-foreground">RAM</span>
          <span className="truncate font-medium text-foreground">{build.ram}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Monitor className="h-3 w-3 text-muted-foreground" />
          <span className="text-muted-foreground">分辨率</span>
          <span className="font-medium text-foreground">{build.targetResolution.toUpperCase()}</span>
        </div>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{build.description}</p>
    </div>
  );
}
