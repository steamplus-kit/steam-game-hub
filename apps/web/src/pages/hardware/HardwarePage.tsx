/**
 * 硬件分析页面
 *
 * 参考 dropreference.com 的硬件分级模型，结合 Steam 游戏 pc_requirements 数据，
 * 分析用户 PC 配置与游戏库的兼容性，并通过 AI 提供深度性能评估与升级建议。
 *
 * 布局：
 * 1. Header       — 标题 + 简介 + 需求覆盖率指示
 * 2. ConfigPanel  — PC 硬件配置选择（GPU/CPU/RAM/存储/分辨率/光追）
 * 3. StatCards    — 兼容性统计 KPI（有需求数据后显示）
 * 4. GameList     — 游戏兼容性列表（搜索/筛选/排序/分页）
 * 5. AIPanel      — AI 硬件性能分析（有需求数据后显示）
 *
 * 数据流：
 * - pc_requirements 在数据同步时已获取并持久化到 GameRecord
 * - 页面直接从 GameStore 读取，无需手动触发获取
 * - 若需求覆盖率为 0，显示引导前往同步页面的提示
 */

import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Cpu,
  Database,
  AlertCircle,
  Link2,
} from 'lucide-react';
import { HardwareConfigPanel } from '@/components/hardware/HardwareConfigPanel';
import { HardwareStatCards } from '@/components/hardware/HardwareStatCards';
import { GameCompatibilityList } from '@/components/hardware/GameCompatibilityList';
import { AIHardwareAnalysisPanel } from '@/components/hardware/AIHardwareAnalysisPanel';
import {
  usePCConfig,
  useHardwareGames,
  useStoredRequirements,
  useHardwareCompatibility,
  useAIHardwareAnalysis,
} from '@/hooks/useHardwareAnalysis';

function HardwarePage() {
  // ── Hooks ──
  const { config, updateConfig, resetConfig } = usePCConfig();
  const { games, isLoading: gamesLoading } = useHardwareGames();
  const { requirementsMap, requirementsCoverage } = useStoredRequirements(games);
  const { results, stats } = useHardwareCompatibility(games, requirementsMap, config);
  const { analysis, isAnalyzing, error: aiError, analyze, aiEnabled } = useAIHardwareAnalysis();

  // ── AI 分析 ──
  const handleAnalyze = useCallback(() => {
    if (results.length === 0) return;
    const sorted = [...results].sort((a, b) => b.score - a.score);
    const topGames = sorted.slice(0, 10);
    const bottleneckGames = sorted
      .filter((g) => g.bottleneck !== 'none' && g.hasRequirements)
      .slice(0, 10);
    analyze({
      config,
      stats,
      topGames,
      bottleneckGames,
    });
  }, [results, config, stats, analyze]);

  // ── 状态派生 ──
  const hasRequirementsData = requirementsMap.size > 0;
  const canAnalyze = results.length > 0 && stats.gamesWithRequirements > 0;
  const coveragePercent = requirementsCoverage.total > 0
    ? Math.round((requirementsCoverage.withRequirements / requirementsCoverage.total) * 100)
    : 0;

  // ═══ Loading 骨架屏 ═══
  if (gamesLoading) {
    return <HardwareSkeleton />;
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* ═══ Header ═══ */}
      <header className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary shadow-lg shadow-primary/10">
            <Cpu className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground">
              硬件分析
            </h1>
            <p className="mt-0.5 text-muted-foreground text-xs">
              基于 Steam 游戏配置需求，评估 PC 硬件与游戏库的兼容性 · AI 深度分析升级建议
            </p>
          </div>
        </div>

        {/* 需求覆盖率指示 */}
        {games.length > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5">
            <Database className="h-3.5 w-3.5 text-primary" />
            <span className="text-xs text-muted-foreground">需求覆盖</span>
            <span className="text-sm font-bold tabular-nums text-foreground">
              {requirementsCoverage.withRequirements}/{requirementsCoverage.total}
            </span>
            <span className="text-xs font-medium tabular-nums text-primary">{coveragePercent}%</span>
          </div>
        )}
      </header>

      {/* ═══ 空状态：无游戏数据 ═══ */}
      {games.length === 0 && <HardwareEmptyState />}

      {/* ═══ 正常渲染 ═══ */}
      {games.length > 0 && (
        <>
          {/* 引导提示：尚未同步配置需求 */}
          {!hasRequirementsData && (
            <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-foreground">
                    尚未获取游戏配置需求数据
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    前往数据同步页面点击「同步配置需求」，系统将从 Steam Store API 批量拉取游戏库中每款游戏的 PC 最低/推荐配置。
                  </p>
                </div>
                <Link
                  to="/sync"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  前往同步
                </Link>
              </div>
            </div>
          )}

          {/* PC 配置面板 */}
          <HardwareConfigPanel
            config={config}
            updateConfig={updateConfig}
            resetConfig={resetConfig}
          />

          {/* 统计卡片（有需求数据后显示） */}
          {hasRequirementsData && (
            <HardwareStatCards stats={stats} />
          )}

          {/* 游戏兼容性列表（始终显示，无需求的游戏标记为「无数据」） */}
          <GameCompatibilityList results={results} />

          {/* AI 分析面板（有需求数据后显示） */}
          {hasRequirementsData && (
            <AIHardwareAnalysisPanel
              analysis={analysis}
              isAnalyzing={isAnalyzing}
              error={aiError as Error | null}
              onAnalyze={handleAnalyze}
              aiEnabled={aiEnabled}
              canAnalyze={canAnalyze}
            />
          )}

          {/* 数据源说明 */}
          <section className="rounded-lg border border-border/60 bg-muted/40 px-4 py-3">
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground flex-wrap">
              <AlertCircle className="h-3 w-3" />
              <span>数据源：</span>
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-card border border-border/60">
                <span className="text-muted-foreground">游戏库</span>
                <span className="tabular-nums text-foreground">{games.length}</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-card border border-border/60">
                <span className="text-muted-foreground">已获取需求</span>
                <span className="tabular-nums text-foreground">{requirementsMap.size}</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-card border border-border/60">
                <span className="text-muted-foreground">硬件分级</span>
                <span className="text-foreground">参考 dropreference.com</span>
              </span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 子组件
// ═══════════════════════════════════════════════════════

function HardwareEmptyState() {
  return (
    <div className="animate-fade-in space-y-6">
      <div className="rounded-xl border border-border bg-card p-8 md:p-12 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Cpu className="h-8 w-8" />
        </div>
        <h2 className="mb-2 text-xl font-bold text-foreground">还没有游戏库数据</h2>
        <p className="mb-6 max-w-md mx-auto text-sm text-muted-foreground">
          同步 Steam 游戏库后，这里会分析你的 PC 硬件与每款游戏的兼容性，
          并提供 AI 深度性能评估与升级建议。
        </p>
        <Link
          to="/sync"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
        >
          <Database className="h-4 w-4" />
          前往数据同步
        </Link>
      </div>
    </div>
  );
}

function HardwareSkeleton() {
  return (
    <div className="animate-fade-in space-y-6">
      <header className="flex items-center gap-4">
        <div className="h-12 w-12 rounded-xl bg-muted animate-pulse" />
        <div className="space-y-2">
          <div className="h-5 w-32 rounded bg-muted animate-pulse" />
          <div className="h-3 w-56 rounded bg-muted animate-pulse" />
        </div>
      </header>

      <div className="rounded-xl border border-border bg-card p-6 h-64 animate-pulse" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-lg border border-border bg-card h-24 animate-pulse"
          />
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card h-96 animate-pulse" />
    </div>
  );
}

export default HardwarePage;
