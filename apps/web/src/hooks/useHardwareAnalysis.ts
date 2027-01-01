/**
 * 硬件分析 Hooks
 *
 * 提供：
 * - usePCConfig: 管理 PC 配置（持久化到 localStorage）
 * - useStoredRequirements: 从已持久化的 GameRecord.pcRequirements 构建 requirementsMap
 * - useHardwareCompatibility: 游戏库兼容性分析
 * - useAIHardwareAnalysis: AI 硬件性能分析
 * - useHardwareRequirementsSync: 手动触发配置需求同步（用于同步页面）
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useGameStore, useSettingsStore } from '@/store';
import {
  batchAnalyzeGames,
  computeHardwareStats,
} from '@/services/hardware/analysisEngine';
import { analyzeHardwareWithAI } from '@/services/hardware/aiHardwareAnalysis';
import { DEFAULT_PC_CONFIG } from '@/data/hardware';
import type { PCConfig, GameCompatibility, HardwareStats, ParsedRequirements, AIHardwareAnalysisResult } from '@/types/hardware';
import type { GameRecord } from '@/db/types';

const CONFIG_STORAGE_KEY = 'steam-hub:pc-config';

// ═══════════════════════════════════════════════════════
// usePCConfig
// ═══════════════════════════════════════════════════════

/**
 * PC 配置管理 Hook（持久化到 localStorage）
 */
export function usePCConfig() {
  const [config, setConfig] = useState<PCConfig>(() => {
    try {
      const stored = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (stored) return { ...DEFAULT_PC_CONFIG, ...JSON.parse(stored) };
    } catch {
      // ignore
    }
    return DEFAULT_PC_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  const updateConfig = useCallback(<K extends keyof PCConfig>(key: K, value: PCConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  }, []);

  const resetConfig = useCallback(() => {
    setConfig(DEFAULT_PC_CONFIG);
  }, []);

  return { config, setConfig, updateConfig, resetConfig };
}

// ═══════════════════════════════════════════════════════
// useStoredRequirements
// ═══════════════════════════════════════════════════════

/**
 * 从已持久化的 GameRecord.pcRequirements 构建 requirementsMap
 *
 * 数据在同步流程中已获取并持久化，此处只需从 GameStore 读取。
 * 如果用户尚未同步过配置需求，requirementsMap 为空，UI 层应引导前往同步。
 */
export function useStoredRequirements(games: GameRecord[]): {
  requirementsMap: Map<number, ParsedRequirements>;
  requirementsCoverage: { total: number; withRequirements: number; withoutRequirements: number };
} {
  const requirementsMap = useMemo(() => {
    const map = new Map<number, ParsedRequirements>();
    for (const game of games) {
      if (game.pcRequirements) {
        map.set(game.appId, game.pcRequirements);
      }
    }
    return map;
  }, [games]);

  const requirementsCoverage = useMemo(() => {
    const total = games.length;
    const withRequirements = requirementsMap.size;
    return {
      total,
      withRequirements,
      withoutRequirements: total - withRequirements,
    };
  }, [games.length, requirementsMap.size]);

  return { requirementsMap, requirementsCoverage };
}

// ═══════════════════════════════════════════════════════
// useHardwareCompatibility
// ═══════════════════════════════════════════════════════

/**
 * 游戏库兼容性分析
 *
 * 当配置或需求数据变化时，重新计算兼容性结果。
 */
export function useHardwareCompatibility(
  games: GameRecord[],
  requirementsMap: Map<number, ParsedRequirements>,
  config: PCConfig,
): { results: GameCompatibility[]; stats: HardwareStats } {
  const results = useMemo(() => {
    if (games.length === 0) return [];
    return batchAnalyzeGames(games, requirementsMap, config);
  }, [games, requirementsMap, config]);

  const stats = useMemo(() => computeHardwareStats(results), [results]);

  return { results, stats };
}

// ═══════════════════════════════════════════════════════
// useAIHardwareAnalysis
// ═══════════════════════════════════════════════════════

/**
 * AI 硬件性能分析
 *
 * AI 是否已启用通过 useSettingsStore 检查 apiKey。
 * 使用 plain state 替代 useMutation。
 */
export function useAIHardwareAnalysis() {
  const settings = useSettingsStore((s) => s.settings);
  const aiEnabled = !!(settings?.ai?.openaiApiKey || settings?.ai?.geminiApiKey);

  const [analysis, setAnalysis] = useState<AIHardwareAnalysisResult | undefined>(undefined);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const analyze = useCallback(async (params: {
    config: PCConfig;
    stats: HardwareStats;
    topGames: GameCompatibility[];
    bottleneckGames: GameCompatibility[];
  }) => {
    setIsAnalyzing(true);
    setError(null);
    try {
      const result = await analyzeHardwareWithAI(
        params.config,
        params.stats,
        params.topGames,
        params.bottleneckGames,
      );
      setAnalysis(result);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  const reset = useCallback(() => {
    setAnalysis(undefined);
    setError(null);
    setIsAnalyzing(false);
  }, []);

  return {
    analysis,
    isAnalyzing,
    error,
    analyze,
    reset,
    aiEnabled,
  };
}

// ═══════════════════════════════════════════════════════
// useHardwareGames
// ═══════════════════════════════════════════════════════

/**
 * 获取游戏库数据（用于硬件分析）
 *
 * 直接从 useGameStore 获取，无需额外的 useQuery。
 */
export function useHardwareGames(): { games: GameRecord[]; isLoading: boolean } {
  const games = useGameStore((s) => s.games);
  const hydrated = useGameStore((s) => s.hydrated);

  return {
    games,
    isLoading: !hydrated,
  };
}

// ═══════════════════════════════════════════════════════
// useHardwareRequirementsSync
// ═══════════════════════════════════════════════════════

/**
 * 手动触发配置需求同步
 *
 * 用于同步页面「同步配置需求」按钮：
 * - 从 Steam appdetails 批量获取 pc_requirements
 * - 解析后通过 GameStore.bulkUpdatePcRequirements 持久化
 * - 支持 AbortController 取消
 */
export function useHardwareRequirementsSync() {
  const [isSyncing, setIsSyncing] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const abortRef = useRef<AbortController | null>(null);

  const syncRequirements = useCallback(async (forceRefetch = false) => {
    if (isSyncing) return;
    const abortCtrl = new AbortController();
    abortRef.current = abortCtrl;
    setIsSyncing(true);
    setProgress({ done: 0, total: 0 });

    try {
      const { fetchRequirementsAsUpdates } = await import('@/services/hardware/analysisEngine');
      const { useGameStore } = await import('@/store');
      const allGames = useGameStore.getState().games;

      const appIdsToFetch = forceRefetch
        ? allGames.map((g) => g.appId).filter((id): id is number => id != null)
        : allGames
            .filter((g) => g.appId != null && (!g.pcRequirementsUpdatedAt || !g.pcRequirements))
            .map((g) => g.appId)
            .filter((id): id is number => id != null);

      if (appIdsToFetch.length === 0) {
        return { synced: 0, skipped: allGames.length, failed: 0 };
      }

      setProgress({ done: 0, total: appIdsToFetch.length });

      const updates = await fetchRequirementsAsUpdates(appIdsToFetch, {
        concurrency: 3,
        signal: abortCtrl.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });

      await useGameStore.getState().bulkUpdatePcRequirements(updates);

      const synced = updates.filter((u) => u.requirements !== undefined).length;
      const failed = updates.filter((u) => u.requirements === undefined).length;

      return { synced, skipped: allGames.length - appIdsToFetch.length, failed };
    } finally {
      abortRef.current = null;
      setIsSyncing(false);
      setProgress({ done: 0, total: 0 });
    }
  }, [isSyncing]);

  const cancelSync = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return {
    isSyncing,
    progress,
    syncRequirements,
    cancelSync,
  };
}
