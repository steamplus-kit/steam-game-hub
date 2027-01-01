import { useState, useCallback } from 'react';
import { useSteamAI } from './SteamAIProvider.js';
import { 
  LIBRARY_ANALYSIS_PROMPT, 
  SIMPLE_ANALYSIS_PROMPT,
  GAME_DETAIL_PROMPT,
  GAME_COMPARISON_PROMPT,
  GENRE_ANALYSIS_PROMPT,
  TREND_ANALYSIS_PROMPT,
  RECOMMENDATION_PROMPT,
  RADAR_DATA_PROMPT,
} from '../prompts/index.js';
import { 
  parseSimpleAnalysis, 
  parseLibraryReport,
  parseRadarData,
  parseComparisonData,
  parseRecommendationData,
} from '../analysis/index.js';
import type {
  LibraryGameEntry,
  LibraryAnalysisReport,
  SimpleAnalysisResult,
  LibraryAnalysisResult,
  RadarAnalysisResult,
  ComparisonResult,
  RecommendationResult,
  GameDetailResult,
} from '../analysis/types.js';

export interface UseAIAnalysisResult {
  // 状态
  isAnalyzing: boolean;
  error: string | null;
  
  // 分析方法
  analyzeLibrary: (report: LibraryAnalysisReport) => Promise<LibraryAnalysisResult>;
  analyzeSimple: (report: LibraryAnalysisReport) => Promise<SimpleAnalysisResult>;
  analyzeGame: (game: LibraryGameEntry, achievements?: any[]) => Promise<GameDetailResult>;
  compareGames: (games: LibraryGameEntry[]) => Promise<ComparisonResult>;
  analyzeGenres: (games: LibraryGameEntry[]) => Promise<RadarAnalysisResult>;
  analyzeTrends: (games: LibraryGameEntry[]) => Promise<string>;
  getRecommendations: (games: LibraryGameEntry[]) => Promise<RecommendationResult>;
  generateRadar: (report: LibraryAnalysisReport) => Promise<RadarAnalysisResult>;
  
  // 连接测试
  testConnection: () => Promise<{ success: boolean; message: string; responseTime?: number }>;
}

export function useAIAnalysis(): UseAIAnalysisResult {
  const { client } = useSteamAI();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const withLoading = useCallback(async <T>(fn: () => Promise<T>): Promise<T> => {
    setIsAnalyzing(true);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw err;
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  const analyzeLibrary = useCallback(async (report: LibraryAnalysisReport): Promise<LibraryAnalysisResult> => {
    return withLoading(async () => {
      const prompts = LIBRARY_ANALYSIS_PROMPT.build(report);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.85,
        maxTokens: 3000,
      });
      return parseLibraryReport(result.text);
    });
  }, [client, withLoading]);

  const analyzeSimple = useCallback(async (report: LibraryAnalysisReport): Promise<SimpleAnalysisResult> => {
    return withLoading(async () => {
      const prompts = SIMPLE_ANALYSIS_PROMPT.build(report);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.7,
        maxTokens: 2048,
      });
      return parseSimpleAnalysis(result.text);
    });
  }, [client, withLoading]);

  const analyzeGame = useCallback(async (game: LibraryGameEntry, achievements?: any[]): Promise<GameDetailResult> => {
    return withLoading(async () => {
      const prompts = GAME_DETAIL_PROMPT.build(game, achievements);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.7,
        maxTokens: 1500,
      });
      try {
        const jsonMatch = result.text.match(/\{[\s\S]*\}/);
        if (jsonMatch) return JSON.parse(jsonMatch[0]);
      } catch {}
      return { score: 0, comment: result.text, highlights: [], suggestions: [] };
    });
  }, [client, withLoading]);

  const compareGames = useCallback(async (games: LibraryGameEntry[]): Promise<ComparisonResult> => {
    return withLoading(async () => {
      const prompts = GAME_COMPARISON_PROMPT.build(games);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.7,
        maxTokens: 2500,
      });
      return parseComparisonData(result.text);
    });
  }, [client, withLoading]);

  const analyzeGenres = useCallback(async (games: LibraryGameEntry[]): Promise<RadarAnalysisResult> => {
    return withLoading(async () => {
      const prompts = GENRE_ANALYSIS_PROMPT.build(games);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.7,
        maxTokens: 2000,
      });
      return parseRadarData(result.text);
    });
  }, [client, withLoading]);

  const analyzeTrends = useCallback(async (games: LibraryGameEntry[]): Promise<string> => {
    return withLoading(async () => {
      const prompts = TREND_ANALYSIS_PROMPT.build(games);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.7,
        maxTokens: 2000,
      });
      return result.text;
    });
  }, [client, withLoading]);

  const getRecommendations = useCallback(async (games: LibraryGameEntry[]): Promise<RecommendationResult> => {
    return withLoading(async () => {
      const prompts = RECOMMENDATION_PROMPT.build(games);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.85,
        maxTokens: 2500,
      });
      return parseRecommendationData(result.text);
    });
  }, [client, withLoading]);

  const generateRadar = useCallback(async (report: LibraryAnalysisReport): Promise<RadarAnalysisResult> => {
    return withLoading(async () => {
      const prompts = RADAR_DATA_PROMPT.build(report);
      const systemMsg = prompts.find(p => p.role === 'system');
      const userMsg = prompts.find(p => p.role === 'user');
      const result = await client.generate(userMsg!.content, {
        systemInstruction: systemMsg?.content,
        temperature: 0.7,
        maxTokens: 1500,
      });
      return parseRadarData(result.text);
    });
  }, [client, withLoading]);

  const testConnection = useCallback(async () => {
    return withLoading(async () => {
      return client.testConnection();
    });
  }, [client, withLoading]);

  return {
    isAnalyzing,
    error,
    analyzeLibrary,
    analyzeSimple,
    analyzeGame,
    compareGames,
    analyzeGenres,
    analyzeTrends,
    getRecommendations,
    generateRadar,
    testConnection,
  };
}
