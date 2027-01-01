import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useGameStore, useTransactionStore, useSettingsStore } from '../../store';
import type { GameRecord, TransactionRecord } from '../../db/types';
import { getAIService } from '../../services';
import { cn } from '../../lib/utils';

// ── steam-kit AI 模块 ──────────────────────────────────────────
import {
  generatePlayerPersona,
  analyzeLibrary,
  generatePreferenceRadar,
  generateHabitsRadar,
  generateValueRadar,
} from '@steam/steamkit/ai';
import {
  RadarChart,
  ReportSection,
  AnalysisLoading,
} from '@steam/steamkit/ai/components';
import type {
  LibraryGameEntry,
  TransactionEntry,
  LibraryAnalysisReport,
  RadarChartData,
} from '@steam/steamkit/ai';

// ── Lucide 图标 ────────────────────────────────────────────────
import {
  Bot, Sparkles, RefreshCw, Copy, Gamepad2, Clock, DollarSign,
  Crown, Trophy, Swords, Target, Check, Loader2,
  BarChart3, TrendingUp, Zap, Eye, Archive, AlertTriangle,
  Radar,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// ─── 数据转换工具 ─────────────────────────────────────────────

/** Lucide 图标名称 → 组件映射 */
const ICON_MAP: Record<string, LucideIcon> = {
  Crown,
  Trophy,
  Swords,
  Target,
  Gamepad2,
};

/** 获取玩家画像对应的 Lucide 图标组件 */
function getPersonaIcon(iconName: string): LucideIcon {
  return ICON_MAP[iconName] || Gamepad2;
}

/** Tailwind 渐变类名 → CSS 渐变值 */
const TW_GRADIENT_COLORS: Record<string, string> = {
  'amber-500': '#f59e0b',
  'yellow-300': '#fcd34d',
  'yellow-400': '#facc15',
  'purple-500': '#a855f7',
  'pink-400': '#f472b6',
  'blue-500': '#3b82f6',
  'cyan-400': '#22d3ee',
  'emerald-500': '#10b981',
  'teal-400': '#2dd4bf',
  'gray-500': '#6b7280',
  'gray-400': '#9ca3af',
};

/** 将 steam-kit 返回的 Tailwind 渐变类名转换为 CSS 渐变值 */
function twGradientToCSS(tw: string): string {
  const parts = tw.split(' ');
  const fromColor = parts[0]?.replace('from-', '') ?? '';
  const toColor = parts[1]?.replace('to-', '') ?? '';
  const from = TW_GRADIENT_COLORS[fromColor] || '#3b82f6';
  const to = TW_GRADIENT_COLORS[toColor] || '#8b5cf6';
  return `linear-gradient(135deg, ${from}, ${to})`;
}

/** 报告段落循环渐变色 */
const REPORT_GRADIENTS = [
  'linear-gradient(135deg, #3b82f6, #60a5fa)',
  'linear-gradient(135deg, #06b6d4, #22d3ee)',
  'linear-gradient(135deg, #8b5cf6, #a78bfa)',
  'linear-gradient(135deg, #f43f5e, #fb7185)',
  'linear-gradient(135deg, #f59e0b, #fbbf24)',
];

/** KPI 卡片渐变色 */
const KPI_GRADIENTS = {
  blue: 'linear-gradient(135deg, #3b82f6, #06b6d4)',
  cyan: 'linear-gradient(135deg, #06b6d4, #22d3ee)',
  amber: 'linear-gradient(135deg, #f59e0b, #fbbf24)',
  purple: 'linear-gradient(135deg, #8b5cf6, #a855f7)',
};

/**
 * 将本地 GameRecord[] 转换为 steam-kit 的 LibraryGameEntry[]
 */
function toKitGames(games: GameRecord[]): LibraryGameEntry[] {
  return games.map((g) => ({
    appId: g.appId,
    name: g.name?.cn || g.name?.en || '',
    nameCn: g.name?.cn,
    hours: (g.playtime || 0) / 60,
    hours2Weeks: g.extensions?.playtime?.twoWeeksMinutes
      ? g.extensions.playtime.twoWeeksMinutes / 60
      : undefined,
    lastPlayed: g.lastPlayed
      ? new Date(g.lastPlayed).getTime() / 1000
      : undefined,
    rating: g.rating,
    cnPrice: g.pricing?.cnPrice ?? undefined,
    type: g.type || g.metadata?.type,
    tags: g.genres || g.metadata?.genres,
    totalAchievements: g.extensions?.achievements?.total,
    completedAchievements: g.extensions?.achievements?.unlocked,
  }));
}

/**
 * 将本地 TransactionRecord[] 转换为 steam-kit 的 TransactionEntry[]
 */
function toKitTransactions(transactions: TransactionRecord[]): TransactionEntry[] {
  return transactions
    .filter((t) => t.relatedAppId != null)
    .map((t) => ({
      appId: t.relatedAppId!,
      amount: Math.abs(parseFloat(t.total?.replace(/[^\d.-]/g, '') || '0')),
      type: (t.action === '退款'
        ? 'refund'
        : t.action === '礼物购买'
          ? 'gift'
          : 'purchase') as 'purchase' | 'refund' | 'gift',
      timestamp: t.date ? new Date(t.date).getTime() / 1000 : undefined,
    }));
}

/**
 * 将 steam-kit 的 LibraryAnalysisReport 适配为本地 AIService.analyzeLibrary 所需格式
 */
function adaptReportForLocalAI(report: LibraryAnalysisReport) {
  return {
    basic: {
      totalGames: report.basic.totalGames,
      totalHours: report.basic.totalHours,
      avgHours: report.basic.avgHours,
    },
    habits: {
      topGames: report.habits.topGames.map((g) => ({ name: g.name, hours: g.hours })),
      over100hCount: report.basic.over100hCount,
      dustCollectorsCount: report.habits.dustCollectors.length,
      dustRate: report.habits.dustRate,
      recentGames: report.habits.recentGames.map((g) => ({
        name: g.name,
        hours: g.hours2Weeks,
      })),
    },
    tags: report.tags.map((t) => ({ tag: t.tag, count: t.count })),
    value: {
      totalSpent: report.value.totalEstimatedSpend,
      totalPlayedHours: report.basic.totalHours,
      costPerHour: report.value.avgPricePerHour,
    },
  };
}

// ─── 指标小胶囊 ──────────────────────────────────────────────

function MetricPill({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  accent: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-card/60 px-3 py-2">
      <div
        className={cn('flex h-7 w-7 items-center justify-center rounded-md')}
        style={{ background: accent }}
      >
        <Icon size={14} className="text-white" />
      </div>
      <div className="flex flex-col">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-sm font-semibold text-foreground">{value}</span>
      </div>
    </div>
  );
}

// ─── 雷达图卡片包装 ──────────────────────────────────────────

function RadarCard({
  title,
  data,
  delay = 0,
}: {
  title: string;
  data: RadarChartData;
  delay?: number;
}) {
  return (
    <div
      className="rounded-xl border border-border bg-card p-5"
      style={{ animation: `fadeInUp 0.5s ease-out ${delay}ms both` }}
    >
      <div className="mb-3 flex items-center gap-2">
        <Radar size={16} className="text-muted-foreground" />
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      </div>
      <div className="flex justify-center">
        <RadarChart data={data} size={240} showLabels showScores animated />
      </div>
    </div>
  );
}

// ─── 本地 KPI 卡片（继承项目深色主题，避免 steam-kit 默认样式不协调） ───

interface LocalKpiCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  gradient: string;
  subtitle?: string;
  delay?: number;
}

function LocalKpiCard({ label, value, icon, gradient, subtitle, delay = 0 }: LocalKpiCardProps) {
  return (
    <div
      className="rounded-xl border border-border bg-card p-5 flex flex-col gap-4 transition-colors duration-200 hover:border-primary/30 hover:bg-card/80"
      style={{ animation: `fadeInUp 0.5s ease-out ${delay}ms both` }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: gradient }}
        >
          <span className="w-5 h-5 text-white flex items-center justify-center">
            {icon}
          </span>
        </div>
        <span className="text-sm text-muted-foreground font-medium truncate">{label}</span>
      </div>
      <div className="flex items-end gap-2">
        <span className="text-3xl font-bold text-foreground leading-none tabular-nums">
          {value}
        </span>
        {subtitle && (
          <span className="text-xs text-muted-foreground pb-1">{subtitle}</span>
        )}
      </div>
    </div>
  );
}

// ─── 本地维度卡片（同上，继承项目主题） ───

interface LocalDimensionCardProps {
  label: string;
  score: number;
  tag: string;
  description: string;
  gradient: string;
  delay?: number;
}

function LocalDimensionCard({ label, score, tag, description, gradient, delay = 0 }: LocalDimensionCardProps) {
  const getProgressColor = (s: number): string => {
    if (s >= 80) return 'bg-emerald-500';
    if (s >= 60) return 'bg-blue-500';
    if (s >= 40) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const getTagColor = (s: number): string => {
    if (s >= 80) return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
    if (s >= 60) return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
    if (s >= 40) return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
    return 'bg-red-500/20 text-red-400 border-red-500/30';
  };

  return (
    <div
      className="relative flex overflow-hidden rounded-xl border border-border bg-card transition-colors duration-200 hover:border-primary/30 hover:bg-card/80"
      style={{ animation: `fadeInUp 0.5s ease-out ${delay}ms both` }}
    >
      <div className="w-1 min-w-[4px] shrink-0" style={{ background: gradient }} />
      <div className="flex-1 p-4 min-w-0">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-semibold text-foreground truncate">{label}</h3>
            <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full font-medium border ${getTagColor(score)}`}>
              {tag}
            </span>
          </div>
          <span className="shrink-0 text-lg font-bold text-foreground tabular-nums">{score}</span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-muted/50 overflow-hidden mb-3">
          <div
            className={`h-full rounded-full transition-all duration-700 ${getProgressColor(score)}`}
            style={{ width: `${score}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{description}</p>
      </div>
    </div>
  );
}

// ─── 主页面 ──────────────────────────────────────────────────

export default function AIPage() {
  const games = useGameStore((s) => s.games);
  const hydrated = useGameStore((s) => s.hydrated);
  const transactions = useTransactionStore((s) => s.transactions);
  const settings = useSettingsStore((s) => s.settings);

  const [loading, setLoading] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [libraryResult, setLibraryResult] = useState<{
    fullReport: string;
    sections: { title: string; content: string }[];
    oneLiner: string;
  } | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // ── 数据转换 ──────────────────────────────────────────────
  const kitGames = useMemo(() => toKitGames(games), [games]);
  const kitTransactions = useMemo(() => toKitTransactions(transactions), [transactions]);

  // ── steam-kit 本地计算（不调用 AI，即时生成）─────────────
  const report = useMemo(
    () => analyzeLibrary(kitGames, kitTransactions),
    [kitGames, kitTransactions],
  );
  const persona = useMemo(
    () => generatePlayerPersona(kitGames, kitTransactions),
    [kitGames, kitTransactions],
  );

  // ── 雷达图数据（本地计算，即时展示）─────────────────────
  const preferenceRadar = useMemo(() => generatePreferenceRadar(kitGames), [kitGames]);
  const habitsRadar = useMemo(() => generateHabitsRadar(report), [report]);
  const valueRadar = useMemo(() => generateValueRadar(report), [report]);

  // ── 派生数据 ──────────────────────────────────────────────
  const totalPlaytime = report.basic.totalHours;
  const totalSpent = report.value.totalEstimatedSpend;
  const PersonaIcon = getPersonaIcon(persona.icon);

  // ── AI 深度解读（简单分析）──────────────────────────────
  const handleAnalyze = async () => {
    if (games.length === 0) return;
    setLoading(true);
    try {
      const aiService = getAIService();
      await aiService.loadApiKey();
      const result = await aiService.analyzeGameData({
        games: games.length,
        totalPlaytime: totalPlaytime * 60,
        totalSpent,
        topGames: report.habits.topGames.slice(0, 5).map((g) => g.name),
      });
      setAiResult(result.summary);
    } catch (error) {
      console.error('AI analysis failed:', error);
    } finally {
      setLoading(false);
    }
  };

  // ── 游戏库深度分析（五维度犀利评价）────────────────────
  const handleLibraryAnalyze = async () => {
    if (games.length === 0) return;
    setLibraryLoading(true);
    setLibraryResult(null);
    try {
      const aiService = getAIService();
      await aiService.loadApiKey();
      const aiData = adaptReportForLocalAI(report);
      const result = await aiService.analyzeLibrary(aiData as any);
      setLibraryResult(result);
    } catch (error) {
      console.error('Library analysis failed:', error);
    } finally {
      setLibraryLoading(false);
    }
  };

  // ── 复制报告 ─────────────────────────────────────────────
  const handleCopy = () => {
    const parts = [
      `${persona.title} [${persona.rarity}]`,
      persona.tagline,
      '',
      ...persona.dimensions.map((d) => `${d.label}: ${d.tag} (${d.score}分)`),
    ];

    if (libraryResult) {
      parts.push(
        '',
        '═══════════════════════════',
        '游戏库深度分析报告',
        '═══════════════════════════',
        '',
      );
      libraryResult.sections.forEach((s) => {
        parts.push(`【${s.title}】`, s.content, '');
      });
    }
    if (aiResult) parts.push('', '--- AI 解读 ---', aiResult);

    navigator.clipboard.writeText(parts.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* ═══════ 页头 ═══════ */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">AI 分析</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            智能分析你的游戏数据，生成专属玩家画像与雷达图
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleCopy}
            className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent"
          >
            {copied ? <Check size={16} className="text-success" /> : <Copy size={16} />}
            {copied ? '已复制' : '复制报告'}
          </button>
          <button
            onClick={handleAnalyze}
            disabled={loading || games.length === 0 || !hydrated}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            重新分析
          </button>
        </div>
      </div>

      {/* ═══════ KPI 卡片（steam-kit KpiCard）═══════ */}
      <style>{`
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <LocalKpiCard
          label="游戏库"
          value={games.length}
          icon={<Gamepad2 size={20} className="text-white" />}
          gradient={KPI_GRADIENTS.blue}
        />
        <LocalKpiCard
          label="游戏时长"
          value={`${Math.round(totalPlaytime)}h`}
          icon={<Clock size={20} className="text-white" />}
          gradient={KPI_GRADIENTS.cyan}
        />
        <LocalKpiCard
          label="总消费"
          value={`¥${totalSpent.toFixed(0)}`}
          icon={<DollarSign size={20} className="text-white" />}
          gradient={KPI_GRADIENTS.amber}
        />
        <LocalKpiCard
          label="玩家等级"
          value={persona.title}
          icon={<Sparkles size={20} className="text-white" />}
          gradient={KPI_GRADIENTS.purple}
          subtitle={persona.rarity}
        />
      </div>

      {/* ═══════ 玩家画像卡片 ═══════ */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div
          className="flex items-center gap-4 px-6 py-5"
          style={{ background: twGradientToCSS(persona.iconGradient) }}
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-white/20 backdrop-blur">
            <PersonaIcon size={32} className="text-white" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-bold text-white">{persona.title}</h2>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur">
                {persona.rarity}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-white/80">{persona.tagline}</p>
          </div>
        </div>
        <div className="p-6">
          <div className="flex items-start justify-between gap-6">
            <div className="flex flex-wrap gap-2">
              {persona.traits.map((trait, i) => (
                <span
                  key={i}
                  className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground"
                >
                  {trait}
                </span>
              ))}
            </div>
            <div className="max-w-xs rounded-lg bg-accent p-3">
              <p className="text-sm italic text-muted-foreground">"{persona.quote}"</p>
            </div>
          </div>
        </div>
      </div>

      {/* ═══════ 维度卡片（本地实现，继承项目深色主题）═══════ */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {persona.dimensions.map((dimension, i) => (
          <LocalDimensionCard
            key={dimension.label}
            label={dimension.label}
            score={dimension.score}
            tag={dimension.tag}
            description={dimension.description}
            gradient={twGradientToCSS(dimension.gradient)}
            delay={i * 100}
          />
        ))}
      </div>

      {/* ═══════ 雷达图可视化（新增）═══════ */}
      {kitGames.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg"
              style={{ background: KPI_GRADIENTS.cyan }}
            >
              <Radar size={18} className="text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-foreground">多维雷达图</h3>
              <p className="text-xs text-muted-foreground">
                基于游戏库数据本地计算，即时生成
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <RadarCard title="游戏偏好" data={preferenceRadar} delay={0} />
            <RadarCard title="游玩习惯" data={habitsRadar} delay={100} />
            <RadarCard title="价值分析" data={valueRadar} delay={200} />
          </div>
        </div>
      )}

      {/* ═══════ 游戏库深度分析 ═══════ */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {/* 标题栏 */}
        <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-primary/10 to-transparent px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ background: KPI_GRADIENTS.purple }}
            >
              <Eye size={18} className="text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-foreground">游戏库深度分析</h3>
              <p className="text-xs text-muted-foreground">
                AI 犀利点评你的 Steam 库存，五维度全方位画像
              </p>
            </div>
          </div>
          <button
            onClick={handleLibraryAnalyze}
            disabled={libraryLoading || games.length === 0 || !hydrated}
            className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-purple-500 to-blue-500 px-4 py-2 text-sm font-semibold text-white shadow transition-all hover:shadow-lg hover:brightness-110 disabled:opacity-50"
          >
            {libraryLoading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Zap size={16} />
            )}
            {libraryLoading ? 'AI 分析中...' : libraryResult ? '重新分析' : '开始深度分析'}
          </button>
        </div>

        {/* 数据指标概览 */}
        <div className="border-b border-border px-6 py-4">
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            关键数据一览
          </p>
          <div className="flex flex-wrap gap-3">
            <MetricPill
              icon={Archive}
              label="游戏总数"
              value={`${report.basic.totalGames} 款`}
              accent={KPI_GRADIENTS.blue}
            />
            <MetricPill
              icon={Clock}
              label="总时长"
              value={`${Math.round(report.basic.totalHours)}h`}
              accent={KPI_GRADIENTS.cyan}
            />
            <MetricPill
              icon={TrendingUp}
              label="超100h"
              value={`${report.basic.over100hCount} 款`}
              accent="linear-gradient(135deg, #10b981, #2dd4bf)"
            />
            <MetricPill
              icon={BarChart3}
              label="吃灰率"
              value={`${(report.habits.dustRate * 100).toFixed(1)}%`}
              accent="linear-gradient(135deg, #f43f5e, #fb7185)"
            />
            <MetricPill
              icon={DollarSign}
              label="每小时成本"
              value={`¥${report.value.avgPricePerHour.toFixed(2)}`}
              accent={KPI_GRADIENTS.amber}
            />
            <MetricPill
              icon={Sparkles}
              label="平均时长"
              value={`${report.basic.avgHours}h/款`}
              accent={KPI_GRADIENTS.purple}
            />
          </div>
        </div>

        {/* 分析结果区 */}
        <div className="px-6 py-5">
          {/* 加载中 */}
          {libraryLoading && (
            <AnalysisLoading message="正在扫描你的游戏库，生成犀利分析" />
          )}

          {/* 分析结果 */}
          {!libraryLoading && libraryResult && (
            <div className="space-y-5">
              {/* 一句话总结高亮 */}
              {libraryResult.oneLiner && (
                <div className="rounded-xl bg-gradient-to-r from-purple-500/15 via-blue-500/10 to-transparent p-4 ring-1 ring-purple-500/20">
                  <div className="flex items-start gap-2">
                    <Target size={20} className="mt-0.5 text-purple-400" />
                    <p className="text-sm font-semibold leading-relaxed text-foreground">
                      {libraryResult.oneLiner}
                    </p>
                  </div>
                </div>
              )}
              {/* 五维度分段（steam-kit ReportSection） */}
              {libraryResult.sections.map((section, i) => (
                <ReportSection
                  key={section.title}
                  title={section.title}
                  content={section.content}
                  gradient={REPORT_GRADIENTS[i % REPORT_GRADIENTS.length]}
                  index={i}
                />
              ))}
            </div>
          )}

          {/* 空数据提示 */}
          {!libraryLoading && !libraryResult && games.length === 0 && hydrated && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-warning/10">
                <AlertTriangle size={32} className="text-warning" />
              </div>
              <p className="text-sm font-medium text-foreground/80">游戏库数据为空</p>
              <p className="mt-1 text-xs text-muted-foreground">
                请先同步或导入游戏数据，AI 才能进行分析
              </p>
              <Link
                to="/sync"
                className="mt-3 flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <RefreshCw size={14} />
                前往数据同步
              </Link>
            </div>
          )}

          {/* 数据加载中 */}
          {!libraryLoading && !libraryResult && !hydrated && (
            <div className="flex flex-col items-center justify-center gap-3 py-12">
              <Loader2 size={32} className="animate-spin text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">正在加载游戏数据...</p>
            </div>
          )}

          {/* 待分析 */}
          {!libraryLoading && !libraryResult && games.length > 0 && hydrated && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary/60">
                <Bot size={32} className="text-muted-foreground/60" />
              </div>
              <p className="text-sm font-medium text-foreground/80">
                点击「开始深度分析」按钮
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                AI 将从库存概况、游玩习惯、偏好画像、亮点槽点、一句话总结五个维度犀利点评
              </p>
              {!settings.ai.openaiApiKey && !settings.ai.geminiApiKey && (
                <p className="mt-3 rounded-md bg-warning/10 px-3 py-1.5 text-xs text-warning">
                  ⚠️ 未配置 AI API Key，请先在「设置」页配置 OpenAI 或 Gemini Key
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ═══════ AI 深度解读（简单分析）═══════ */}
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <Bot size={18} className="text-primary" />
          </div>
          <h3 className="text-lg font-semibold">AI 深度解读</h3>
        </div>
        <div className="mt-4">
          {aiResult ? (
            <p className="whitespace-pre-line leading-relaxed text-muted-foreground">
              {aiResult}
            </p>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Bot size={40} className="text-muted-foreground/50" />
              <p className="mt-3 text-sm text-muted-foreground">
                点击"重新分析"按钮生成 AI 深度解读
              </p>
              {!settings.ai.openaiApiKey && !settings.ai.geminiApiKey && (
                <p className="mt-1 text-xs text-warning">
                  未配置 AI API Key，请先在设置页配置
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
