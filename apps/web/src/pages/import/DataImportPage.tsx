/**
 * 全方位数据导入中心
 *
 * 支持导入各类 Steam 离线数据：
 * - 消费历史（Transaction）
 * - 许可记录（License）
 * - 游戏库（Game）
 * - 游玩时长（Playtime）
 * - 愿望单（Wishlist）
 * - Steam Report（完整报告，含消费+许可）
 *
 * 流程：文件选择 -> 自动检测与预览 -> 确认导入 -> 数据分析仪表
 */

import { useState, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import ReactECharts from 'echarts-for-react';
import {
  detectDataFormatAndType,
  parseTransactionData,
  parseLicenseData,
  parseGameData,
  parsePlaytimeData,
  parseWishlistData,
  parseSteamReport,
  isSteamReportFormat,
  safeParseJSON,
  type DetectionResult,
  type ParseResult,
  type ParsedSteamReport,
} from '@steam/data-core';
import type { UnifiedTransaction, UnifiedLicense } from '@steam/data-core';
import type { UnifiedGame, UnifiedPlaytime, UnifiedWishlist } from '@steam/data-core';
import { useTransactionStore, useGameStore, usePriceStore } from '@/store';
import { cn } from '@/lib/utils';
import { STEAM_COLORS, steamTooltipConfig } from '@/lib/chart-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import {
  Upload,
  FileJson,
  FileSpreadsheet,
  FileWarning,
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
  Download,
  Database,
  Gamepad2,
  Receipt,
  KeyRound,
  Clock,
  Heart,
  BarChart3,
  Trash2,
  Eye,
  EyeOff,
  ArrowRight,
  Award,
} from 'lucide-react';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** 文件检测状态 */
type FileStatus = 'detecting' | 'detected' | 'parsing' | 'parsed' | 'importing' | 'imported' | 'error';

/** 导入文件项 */
interface ImportFileItem {
  /** 唯一 ID */
  id: string;
  /** 原始文件名 */
  fileName: string;
  /** 文件大小 */
  fileSize: number;
  /** 文件内容 */
  content: string;
  /** 检测结果 */
  detection?: DetectionResult;
  /** 解析结果（通用类型） */
  parseResult?: ParseResult<unknown>;
  /** Steam Report 特殊解析结果 */
  steamReport?: ParsedSteamReport;
  /** 当前状态 */
  status: FileStatus;
  /** 错误信息 */
  error?: string;
  /** 是否展开预览 */
  expanded: boolean;
}

/** 导入结果汇总 */
interface ImportSummary {
  transactions: number;
  licenses: number;
  games: number;
  playtime: number;
  wishlist: number;
  totalImported: number;
  errors: string[];
}

/** 数据类型显示配置 */
const DATA_TYPE_CONFIG: Record<string, { label: string; icon: typeof Gamepad2; color: string; bgColor: string }> = {
  history: { label: '消费历史', icon: Receipt, color: 'text-amber-400', bgColor: 'bg-amber-400/10' },
  license: { label: '许可记录', icon: KeyRound, color: 'text-purple-400', bgColor: 'bg-purple-400/10' },
  game: { label: '游戏库', icon: Gamepad2, color: 'text-emerald-400', bgColor: 'bg-emerald-400/10' },
  playtime: { label: '游玩时长', icon: Clock, color: 'text-sky-400', bgColor: 'bg-sky-400/10' },
  wishlist: { label: '愿望单', icon: Heart, color: 'text-rose-400', bgColor: 'bg-rose-400/10' },
  'steam-report': { label: 'Steam 完整报告', icon: Database, color: 'text-blue-400', bgColor: 'bg-blue-400/10' },
  badge: { label: '徽章', icon: Award, color: 'text-yellow-400', bgColor: 'bg-yellow-400/10' },
  collection: { label: '收藏', icon: Database, color: 'text-cyan-400', bgColor: 'bg-cyan-400/10' },
  unknown: { label: '未知类型', icon: FileWarning, color: 'text-zinc-400', bgColor: 'bg-zinc-400/10' },
};

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatNumber(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10000) return n.toLocaleString();
  return `${(n / 10000).toFixed(1)}万`;
}

function getTypeConfig(type: string) {
  return DATA_TYPE_CONFIG[type] || DATA_TYPE_CONFIG.unknown;
}

function getStatusBadge(status: FileStatus) {
  switch (status) {
    case 'detecting':
    case 'parsing':
      return <Badge className="bg-sky-500/10 text-sky-400 border-sky-500/20"><Loader2 className="h-3 w-3 animate-spin mr-1" />处理中</Badge>;
    case 'detected':
      return <Badge className="bg-amber-500/10 text-amber-400 border-amber-500/20">已检测</Badge>;
    case 'parsed':
      return <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20"><CheckCircle2 className="h-3 w-3 mr-1" />已解析</Badge>;
    case 'importing':
      return <Badge className="bg-blue-500/10 text-blue-400 border-blue-500/20"><Loader2 className="h-3 w-3 animate-spin mr-1" />导入中</Badge>;
    case 'imported':
      return <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20"><CheckCircle2 className="h-3 w-3 mr-1" />已导入</Badge>;
    case 'error':
      return <Badge variant="danger"><AlertTriangle className="h-3 w-3 mr-1" />错误</Badge>;
    default:
      return null;
  }
}

// ═══════════════════════════════════════════════════════
// 数据分析仪表组件
// ═══════════════════════════════════════════════════════

function AnalyticsDashboard({ summary: _summary }: { summary: ImportSummary }) {
  const { transactions } = useTransactionStore();
  const { games } = useGameStore();
  const { playtime } = usePriceStore();

  // KPI 数据
  const kpiData = useMemo(() => {
    const totalPlaytimeMinutes = playtime.reduce((sum, p) => sum + (p.foreverMinutes || 0), 0);
    return [
      { label: '总游戏数', value: games.length, icon: Gamepad2, color: STEAM_COLORS.cyan, suffix: '款' },
      { label: '消费记录', value: transactions.length, icon: Receipt, color: STEAM_COLORS.orange, suffix: '条' },
      { label: '总游玩时长', value: Math.round(totalPlaytimeMinutes / 60), icon: Clock, color: STEAM_COLORS.primary, suffix: 'h' },
      { label: '许可数量', value: useTransactionStore.getState().licenses.length, icon: KeyRound, color: STEAM_COLORS.purple, suffix: '条' },
    ];
  }, [games.length, transactions.length, playtime]);

  // 消费分类分布
  const categoryChartOption = useMemo(() => {
    const categoryMap = new Map<string, number>();
    for (const tx of transactions) {
      const cat = tx.category || 'other';
      categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);
    }
    const categoryLabels: Record<string, string> = {
      store: '商店购买',
      market: '市场交易',
      in_game: '游戏内购买',
      wallet: '钱包充值',
      gift: '礼物',
      other: '其他',
    };
    const data = Array.from(categoryMap.entries()).map(([name, value]) => ({
      name: categoryLabels[name] || name,
      value,
    }));
    return {
      tooltip: {
        ...steamTooltipConfig('{b}: {c} ({d}%)'),
      },
      color: [STEAM_COLORS.primary, STEAM_COLORS.cyan, STEAM_COLORS.orange, STEAM_COLORS.purple, STEAM_COLORS.red, STEAM_COLORS.muted],
      series: [
        {
          type: 'pie',
          radius: ['45%', '72%'],
          center: ['50%', '55%'],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderColor: 'rgba(22,32,44,0.95)', borderWidth: 2 },
          label: { show: true, color: '#c7d5e0', fontSize: 11 },
          emphasis: {
            label: { show: true, fontSize: 14, fontWeight: 'bold' },
          },
          data,
        },
      ],
    };
  }, [transactions]);

  // 货币分布
  const currencyChartOption = useMemo(() => {
    const currencyMap = new Map<string, number>();
    for (const tx of transactions) {
      const cur = tx.currency || '未知';
      currencyMap.set(cur, (currencyMap.get(cur) || 0) + 1);
    }
    const data = Array.from(currencyMap.entries()).map(([name, value]) => ({ name, value }));
    if (data.length <= 1) return null;
    return {
      tooltip: {
        ...steamTooltipConfig('{b}: {c} 笔 ({d}%)'),
      },
      color: [STEAM_COLORS.primary, STEAM_COLORS.cyan, STEAM_COLORS.orange, STEAM_COLORS.purple, STEAM_COLORS.green, STEAM_COLORS.red],
      series: [
        {
          type: 'pie',
          radius: ['45%', '72%'],
          center: ['50%', '55%'],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderColor: 'rgba(22,32,44,0.95)', borderWidth: 2 },
          label: { show: true, color: '#c7d5e0', fontSize: 11 },
          data,
        },
      ],
    };
  }, [transactions]);

  // 最近导入的消费记录
  const recentTransactions = useMemo(() => {
    return [...transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);
  }, [transactions]);

  return (
    <div className="space-y-6">
      {/* KPI 卡片 */}
      <ScrollReveal>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {kpiData.map((kpi, idx) => (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.08 }}
            >
              <Card className="relative overflow-hidden">
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${kpi.color}15` }}
                    >
                      <kpi.icon className="h-5 w-5" style={{ color: kpi.color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground truncate">{kpi.label}</p>
                      <p className="text-xl font-bold" style={{ color: kpi.color }}>
                        {formatNumber(kpi.value)}
                        <span className="text-xs font-normal text-muted-foreground ml-1">{kpi.suffix}</span>
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </ScrollReveal>

      {/* 图表区域 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 消费分类分布 */}
        {transactions.length > 0 && (
          <ScrollReveal delay={0.1}>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">消费分类分布</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="h-[240px]">
                  <ReactECharts
                    option={categoryChartOption}
                    style={{ height: '100%', width: '100%' }}
                    opts={{ renderer: 'canvas' }}
                  />
                </div>
              </CardContent>
            </Card>
          </ScrollReveal>
        )}

        {/* 货币分布 */}
        {currencyChartOption && (
          <ScrollReveal delay={0.15}>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">货币分布</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="h-[240px]">
                  <ReactECharts
                    option={currencyChartOption}
                    style={{ height: '100%', width: '100%' }}
                    opts={{ renderer: 'canvas' }}
                  />
                </div>
              </CardContent>
            </Card>
          </ScrollReveal>
        )}
      </div>

      {/* 最近导入的消费记录 */}
      {recentTransactions.length > 0 && (
        <ScrollReveal delay={0.2}>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">最近消费记录摘要</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="space-y-2">
                {recentTransactions.map((tx, idx) => (
                  <motion.div
                    key={tx.uid || `import-${idx}`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    className="flex items-center justify-between py-2 px-3 rounded-lg bg-white/[0.02] hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs text-muted-foreground whitespace-nowrap">{tx.date}</span>
                      <span className="text-sm truncate">{tx.item}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        {tx.action || tx.category}
                      </Badge>
                      <span className="text-sm font-mono" style={{ color: STEAM_COLORS.orange }}>
                        {tx.total || '-'}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 文件项卡片组件
// ═══════════════════════════════════════════════════════

function FileItemCard({
  item,
  onToggleExpand,
  onRemove,
}: {
  item: ImportFileItem;
  onToggleExpand: () => void;
  onRemove: () => void;
}) {
  const typeConfig = getTypeConfig(item.detection?.type || 'unknown');
  const TypeIcon = typeConfig.icon;

  // 计算解析预览信息
  const previewInfo = useMemo(() => {
    if (item.steamReport) {
      const histories = item.steamReport.histories;
      const splitOrderCount = histories.filter((h) => (h as any).splitInfo).length;
      const currencies = new Set<string>();
      const dates: string[] = [];
      histories.forEach((h) => {
        if (h.currency) currencies.add(h.currency);
        if (h.date) dates.push(h.date);
      });
      dates.sort();
      return {
        count: histories.length + item.steamReport.licenses.length,
        sample: histories.slice(0, 3).map((h) => `${h.date} - ${h.item} ${h.total}`),
        extra: `消费 ${histories.length} 条，许可 ${item.steamReport.licenses.length} 条`,
        splitOrderCount: splitOrderCount > 0 ? splitOrderCount : undefined,
        currencySummary: currencies.size > 0 ? Array.from(currencies).join(', ') : undefined,
        dateRange: dates.length > 0 ? `${dates[0]} ~ ${dates[dates.length - 1]}` : undefined,
      };
    }
    if (item.parseResult) {
      const isHistory = item.detection?.type === 'history' || item.detection?.type === 'steam-report';
      const data = item.parseResult.data as Record<string, unknown>[];
      let splitOrderCount: number | undefined;
      let currencySummary: string | undefined;
      let dateRange: string | undefined;
      if (isHistory && data.length > 0) {
        const splitCount = data.filter((tx) => tx.splitInfo).length;
        if (splitCount > 0) splitOrderCount = splitCount;
        const curSet = new Set<string>();
        const dates: string[] = [];
        data.forEach((tx) => {
          if (tx.currency) curSet.add(tx.currency as string);
          if (tx.date) dates.push(tx.date as string);
        });
        if (curSet.size > 0) currencySummary = Array.from(curSet).join(', ');
        if (dates.length > 0) {
          dates.sort();
          dateRange = `${dates[0]} ~ ${dates[dates.length - 1]}`;
        }
      }
      return {
        count: item.parseResult.stats.parsed,
        sample: data.slice(0, 3).map((d: unknown) => {
          const rec = d as Record<string, unknown>;
          return String(rec.item || rec.name || rec.date || JSON.stringify(rec).slice(0, 60));
        }),
        extra: item.parseResult.warnings.length > 0 ? `${item.parseResult.warnings.length} 条警告` : undefined,
        splitOrderCount,
        currencySummary,
        dateRange,
      };
    }
    return null;
  }, [item.steamReport, item.parseResult, item.detection?.type]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.96 }}
      transition={{ duration: 0.25 }}
    >
      <Card className="overflow-hidden">
        <CardContent className="p-4">
          {/* 文件头信息 */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', typeConfig.bgColor)}>
                <TypeIcon className={cn('h-4 w-4', typeConfig.color)} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{item.fileName}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-muted-foreground">{formatFileSize(item.fileSize)}</span>
                  {item.detection && (
                    <>
                      <span className="text-xs text-muted-foreground">|</span>
                      <span className={cn('text-xs font-medium', typeConfig.color)}>{typeConfig.label}</span>
                      <Badge variant="outline" className="text-[10px] px-1 py-0 h-4">
                        {item.detection.format.toUpperCase()}
                      </Badge>
                      <span className="text-[10px] text-muted-foreground">
                        置信度 {Math.round((item.detection.confidence || 0) * 100)}%
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {getStatusBadge(item.status)}
              {previewInfo && (
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onToggleExpand}>
                  {item.expanded ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              )}
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-red-400" onClick={onRemove}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* 错误信息 */}
          {item.error && (
            <div className="mt-3 p-2.5 rounded-lg bg-red-500/10 border border-red-500/20">
              <p className="text-xs text-red-400 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {item.error}
              </p>
            </div>
          )}

          {/* 解析预览 */}
          <AnimatePresence>
            {item.expanded && previewInfo && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="mt-3 p-3 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">解析条数</span>
                    <span className="text-sm font-semibold" style={{ color: STEAM_COLORS.cyan }}>
                      {formatNumber(previewInfo.count)} 条
                    </span>
                  </div>
                  {previewInfo.splitOrderCount != null && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">拆分订单</span>
                      <span className="text-xs font-medium text-amber-400">{previewInfo.splitOrderCount} 条</span>
                    </div>
                  )}
                  {previewInfo.currencySummary && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">货币种类</span>
                      <span className="text-xs font-medium text-emerald-400">{previewInfo.currencySummary}</span>
                    </div>
                  )}
                  {previewInfo.dateRange && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">日期范围</span>
                      <span className="text-xs font-mono text-zinc-400">{previewInfo.dateRange}</span>
                    </div>
                  )}
                  {previewInfo.extra && (
                    <p className="text-xs text-muted-foreground">{previewInfo.extra}</p>
                  )}
                  {previewInfo.sample.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">样本数据：</p>
                      {previewInfo.sample.map((s, i) => (
                        <p key={i} className="text-xs text-zinc-400 font-mono truncate pl-2 border-l-2 border-white/10">
                          {s}
                        </p>
                      ))}
                    </div>
                  )}
                  {/* 检测详情 */}
                  {item.detection?.details && (
                    <p className="text-[10px] text-zinc-500 mt-1">{item.detection.details}</p>
                  )}
                  {/* 解析警告 */}
                  {item.parseResult?.warnings && item.parseResult.warnings.length > 0 && (
                    <div className="space-y-0.5 mt-1">
                      {item.parseResult.warnings.slice(0, 3).map((w, i) => (
                        <p key={i} className="text-[10px] text-amber-400/70">{w}</p>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════
// 主页面组件
// ═══════════════════════════════════════════════════════

export default function DataImportPage() {
  const [files, setFiles] = useState<ImportFileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { importTransactions, importLicenses } = useTransactionStore();
  const { importGames } = useGameStore();
  const { importPlaytime, importWishlist } = usePriceStore();

  // ── 文件读取与检测 ──

  const processFile = useCallback((file: File) => {
    const fileId = generateId();
    const newItem: ImportFileItem = {
      id: fileId,
      fileName: file.name,
      fileSize: file.size,
      content: '',
      status: 'detecting',
      expanded: false,
    };

    setFiles((prev) => [...prev, newItem]);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result as string;
      if (!content) {
        setFiles((prev) =>
          prev.map((f) => (f.id === fileId ? { ...f, status: 'error' as const, error: '文件读取失败' } : f))
        );
        return;
      }

      try {
        // 自动检测格式和类型
        const detection = detectDataFormatAndType(content, file.name);

        // 根据类型调用对应的解析函数
        let parseResult: ParseResult<unknown> | undefined;
        let steamReport: ParsedSteamReport | undefined;

        if (detection.type === 'steam-report' || detection.type === 'history') {
          // 先检查是否为 Steam Report 格式
          const jsonCheck = safeParseJSON(content);
          if (jsonCheck.success && jsonCheck.data && isSteamReportFormat(jsonCheck.data)) {
            steamReport = parseSteamReport(content);
            // 也生成一个模拟的 parseResult 用于统一显示
            parseResult = {
              success: true,
              data: [...steamReport.histories, ...steamReport.licenses],
              format: 'json',
              type: 'steam-report',
              errors: [],
              warnings: [],
              stats: {
                total: steamReport.histories.length + steamReport.licenses.length,
                parsed: steamReport.histories.length + steamReport.licenses.length,
                skipped: 0,
              },
            };
            // 覆盖 detection type
            detection.type = 'steam-report';
          } else {
            parseResult = parseTransactionData(content, file.name) as ParseResult<unknown>;
          }
        } else if (detection.type === 'license') {
          parseResult = parseLicenseData(content, file.name) as ParseResult<unknown>;
        } else if (detection.type === 'game') {
          parseResult = parseGameData(content, file.name) as ParseResult<unknown>;
        } else if (detection.type === 'playtime') {
          parseResult = parsePlaytimeData(content, file.name) as ParseResult<unknown>;
        } else if (detection.type === 'wishlist') {
          parseResult = parseWishlistData(content, file.name) as ParseResult<unknown>;
        } else {
          // unknown 类型：尝试所有解析器
          const attempts = [
            () => {
              const jsonCheck = safeParseJSON(content);
              if (jsonCheck.success && jsonCheck.data && isSteamReportFormat(jsonCheck.data)) {
                const sr = parseSteamReport(content);
                if (sr.histories.length > 0 || sr.licenses.length > 0) {
                  steamReport = sr;
                  detection.type = 'steam-report';
                  return {
                    success: true,
                    data: [...sr.histories, ...sr.licenses],
                    format: 'json' as const,
                    type: 'steam-report',
                    errors: [],
                    warnings: [],
                    stats: { total: sr.histories.length + sr.licenses.length, parsed: sr.histories.length + sr.licenses.length, skipped: 0 },
                  };
                }
              }
              return null;
            },
            () => parseTransactionData(content, file.name),
            () => parseLicenseData(content, file.name),
            () => parseGameData(content, file.name),
            () => parsePlaytimeData(content, file.name),
            () => parseWishlistData(content, file.name),
          ];

          for (const attempt of attempts) {
            const result = attempt();
            if (result && result.success) {
              parseResult = result as ParseResult<unknown>;
              break;
            }
          }
        }

        if (parseResult && parseResult.success) {
          // 为历史类型数据添加扩展统计信息
          if ((detection.type === 'history' || detection.type === 'steam-report') && parseResult.data) {
            const parsedData = parseResult.data as Record<string, unknown>[];
            const currencies = new Set<string>();
            const splitOrderCount = parsedData.filter((tx) => tx.splitInfo).length;
            parsedData.forEach((tx) => {
              if (tx.currency) currencies.add(tx.currency as string);
            });
            const stats = parseResult.stats as Record<string, unknown>;
            if (currencies.size > 0) stats.currencySummary = Array.from(currencies).join(', ');
            if (splitOrderCount > 0) stats.splitOrderCount = splitOrderCount;
          }
          setFiles((prev) =>
            prev.map((f) =>
              f.id === fileId
                ? { ...f, content, detection, parseResult, steamReport, status: 'parsed' as const }
                : f
            )
          );
        } else if (steamReport && (steamReport.histories.length > 0 || steamReport.licenses.length > 0)) {
          setFiles((prev) =>
            prev.map((f) =>
              f.id === fileId
                ? { ...f, content, detection, steamReport, status: 'parsed' as const }
                : f
            )
          );
        } else {
          setFiles((prev) =>
            prev.map((f) =>
              f.id === fileId
                ? {
                    ...f,
                    content,
                    detection,
                    parseResult,
                    status: 'error' as const,
                    error: '无法解析此文件，请检查格式是否正确',
                  }
                : f
            )
          );
        }
      } catch (err) {
        setFiles((prev) =>
          prev.map((f) =>
            f.id === fileId
              ? { ...f, status: 'error' as const, error: `解析异常: ${err instanceof Error ? err.message : String(err)}` }
              : f
          )
        );
      }
    };

    reader.onerror = () => {
      setFiles((prev) =>
        prev.map((f) => (f.id === fileId ? { ...f, status: 'error' as const, error: '文件读取失败' } : f))
      );
    };

    reader.readAsText(file);
  }, []);

  // ── 拖拽处理 ──

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      const droppedFiles = Array.from(e.dataTransfer.files);
      const acceptedExts = ['.json', '.csv'];
      const validFiles = droppedFiles.filter((f) => {
        const ext = '.' + f.name.split('.').pop()?.toLowerCase();
        return acceptedExts.includes(ext);
      });

      if (validFiles.length === 0) {
        return;
      }

      validFiles.forEach(processFile);
    },
    [processFile]
  );

  // ── 文件选择 ──

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selectedFiles = Array.from(e.target.files || []);
      selectedFiles.forEach(processFile);
      // 重置 input
      e.target.value = '';
    },
    [processFile]
  );

  // ── 操作 ──

  const handleToggleExpand = useCallback((fileId: string) => {
    setFiles((prev) => prev.map((f) => (f.id === fileId ? { ...f, expanded: !f.expanded } : f)));
  }, []);

  const handleRemoveFile = useCallback((fileId: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== fileId));
  }, []);

  const handleClearAll = useCallback(() => {
    setFiles([]);
    setImportSummary(null);
  }, []);

  // ── 导入 ──

  const handleImportAll = useCallback(async () => {
    const importableFiles = files.filter((f) => f.status === 'parsed');
    if (importableFiles.length === 0) return;

    setIsImporting(true);
    const summary: ImportSummary = {
      transactions: 0,
      licenses: 0,
      games: 0,
      playtime: 0,
      wishlist: 0,
      totalImported: 0,
      errors: [],
    };

    // 标记所有文件为导入中
    setFiles((prev) => prev.map((f) => (f.status === 'parsed' ? { ...f, status: 'importing' as const } : f)));

    for (const file of importableFiles) {
      try {
        const detectionType = file.detection?.type;

        if (detectionType === 'steam-report' && file.steamReport) {
          // Steam Report：分别导入消费历史和许可
          if (file.steamReport.histories.length > 0) {
            await importTransactions(file.steamReport.histories, 'import');
            summary.transactions += file.steamReport.histories.length;
          }
          if (file.steamReport.licenses.length > 0) {
            await importLicenses(file.steamReport.licenses, 'import');
            summary.licenses += file.steamReport.licenses.length;
          }
        } else if (detectionType === 'history' && file.parseResult) {
          await importTransactions(file.parseResult.data as UnifiedTransaction[], 'import');
          summary.transactions += file.parseResult.stats.parsed;
        } else if (detectionType === 'license' && file.parseResult) {
          await importLicenses(file.parseResult.data as UnifiedLicense[], 'import');
          summary.licenses += file.parseResult.stats.parsed;
        } else if (detectionType === 'game' && file.parseResult) {
          await importGames(file.parseResult.data as UnifiedGame[], 'import');
          summary.games += file.parseResult.stats.parsed;
        } else if (detectionType === 'playtime' && file.parseResult) {
          await importPlaytime(file.parseResult.data as UnifiedPlaytime[], 'import');
          summary.playtime += file.parseResult.stats.parsed;
        } else if (detectionType === 'wishlist' && file.parseResult) {
          await importWishlist(file.parseResult.data as UnifiedWishlist[], 'import');
          summary.wishlist += file.parseResult.stats.parsed;
        }

        // 标记单个文件为已导入
        setFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, status: 'imported' as const } : f)));
      } catch (err) {
        const errMsg = `${file.fileName}: ${err instanceof Error ? err.message : String(err)}`;
        summary.errors.push(errMsg);
        setFiles((prev) =>
          prev.map((f) => (f.id === file.id ? { ...f, status: 'error' as const, error: errMsg } : f))
        );
      }
    }

    summary.totalImported = summary.transactions + summary.licenses + summary.games + summary.playtime + summary.wishlist;
    setImportSummary(summary);
    setIsImporting(false);
  }, [files, importTransactions, importLicenses, importGames, importPlaytime, importWishlist]);

  // ── 派生状态 ──

  const hasFiles = files.length > 0;
  const parsedCount = files.filter((f) => f.status === 'parsed').length;
  const importedCount = files.filter((f) => f.status === 'imported').length;
  const canImport = parsedCount > 0 && !isImporting;

  // ── 渲染 ──

  return (
    <div className="min-h-screen p-6 space-y-6">
      {/* 页面标题 */}
      <ScrollReveal>
        <div className="space-y-1">
          <h1 className="text-2xl font-bold flex items-center gap-3">
            <Database className="h-6 w-6" style={{ color: STEAM_COLORS.primary }} />
            数据导入中心
          </h1>
          <p className="text-sm text-muted-foreground">
            导入各类 Steam 离线数据文件，支持 JSON / CSV 格式。系统将自动检测文件类型并解析。
          </p>
        </div>
      </ScrollReveal>

      {/* 文件上传区 */}
      <ScrollReveal delay={0.05}>
        <div
          className={cn(
            'relative rounded-xl border-2 border-dashed transition-all duration-300 cursor-pointer',
            isDragging
              ? 'border-blue-400 bg-blue-400/10 scale-[1.01] shadow-lg shadow-blue-500/10'
              : 'border-white/10 hover:border-white/20 hover:bg-white/[0.02]'
          )}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".json,.csv"
            onChange={handleFileSelect}
            className="hidden"
          />
          <div className="flex flex-col items-center justify-center py-12 px-6 gap-4">
            <motion.div
              animate={isDragging ? { scale: 1.15, y: -4 } : { scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            >
              <div
                className={cn(
                  'flex h-16 w-16 items-center justify-center rounded-2xl transition-colors',
                  isDragging ? 'bg-blue-400/20' : 'bg-white/[0.06]'
                )}
              >
                <Upload
                  className={cn('h-7 w-7 transition-colors', isDragging ? 'text-blue-400' : 'text-muted-foreground')}
                />
              </div>
            </motion.div>
            <div className="text-center space-y-1">
              <p className="text-sm font-medium">
                {isDragging ? '松开即可添加文件' : '拖拽文件到此处，或点击选择'}
              </p>
              <p className="text-xs text-muted-foreground">
                支持 JSON / CSV 格式 · 可同时上传多个文件
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground/60">
              <span className="flex items-center gap-1"><FileJson className="h-3.5 w-3.5" /> JSON</span>
              <span className="flex items-center gap-1"><FileSpreadsheet className="h-3.5 w-3.5" /> CSV</span>
              <span className="flex items-center gap-1"><Database className="h-3.5 w-3.5" /> Steam Report</span>
            </div>
          </div>

          {/* 拖拽高亮动画覆盖层 */}
          <AnimatePresence>
            {isDragging && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 rounded-xl pointer-events-none"
                style={{
                  background: 'radial-gradient(circle at center, rgba(59,130,246,0.08) 0%, transparent 70%)',
                }}
              />
            )}
          </AnimatePresence>
        </div>
      </ScrollReveal>

      {/* 文件列表 */}
      <AnimatePresence>
        {hasFiles && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">
                已选择 {files.length} 个文件
                {parsedCount > 0 && (
                  <span className="text-emerald-400 ml-2">
                    ({parsedCount} 个已就绪)
                  </span>
                )}
              </h2>
              <Button variant="ghost" size="sm" onClick={handleClearAll} className="text-xs text-muted-foreground hover:text-red-400">
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                清空全部
              </Button>
            </div>

            <div className="space-y-2">
              <AnimatePresence mode="popLayout">
                {files.map((file) => (
                  <FileItemCard
                    key={file.id}
                    item={file}
                    onToggleExpand={() => handleToggleExpand(file.id)}
                    onRemove={() => handleRemoveFile(file.id)}
                  />
                ))}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 导入按钮 */}
      {hasFiles && (
        <ScrollReveal delay={0.1}>
          <div className="flex items-center justify-center gap-4">
            <Button
              variant="accent"
              size="lg"
              disabled={!canImport}
              onClick={handleImportAll}
              className="min-w-[200px]"
            >
              {isImporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  导入中...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  一键导入 {parsedCount} 个文件
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </div>
        </ScrollReveal>
      )}

      {/* 导入结果摘要 */}
      <AnimatePresence>
        {importSummary && importSummary.totalImported > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <ScrollReveal>
              <Card className="border-emerald-500/20 bg-emerald-500/5">
                <CardContent className="p-4">
                  <div className="flex items-center gap-3 mb-3">
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    <span className="text-sm font-medium text-emerald-400">导入完成</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {importSummary.transactions > 0 && (
                      <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                        <p className="text-xs text-muted-foreground">消费记录</p>
                        <p className="text-lg font-bold text-amber-400">{formatNumber(importSummary.transactions)}</p>
                      </div>
                    )}
                    {importSummary.licenses > 0 && (
                      <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                        <p className="text-xs text-muted-foreground">许可记录</p>
                        <p className="text-lg font-bold text-purple-400">{formatNumber(importSummary.licenses)}</p>
                      </div>
                    )}
                    {importSummary.games > 0 && (
                      <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                        <p className="text-xs text-muted-foreground">游戏</p>
                        <p className="text-lg font-bold text-emerald-400">{formatNumber(importSummary.games)}</p>
                      </div>
                    )}
                    {importSummary.playtime > 0 && (
                      <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                        <p className="text-xs text-muted-foreground">游玩时长</p>
                        <p className="text-lg font-bold text-sky-400">{formatNumber(importSummary.playtime)}</p>
                      </div>
                    )}
                    {importSummary.wishlist > 0 && (
                      <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                        <p className="text-xs text-muted-foreground">愿望单</p>
                        <p className="text-lg font-bold text-rose-400">{formatNumber(importSummary.wishlist)}</p>
                      </div>
                    )}
                  </div>
                  {importSummary.errors.length > 0 && (
                    <div className="mt-3 space-y-1">
                      {importSummary.errors.map((err, i) => (
                        <p key={i} className="text-xs text-red-400 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          {err}
                        </p>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </ScrollReveal>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 数据分析仪表 */}
      <AnimatePresence>
        {importedCount > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <ScrollReveal>
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5" style={{ color: STEAM_COLORS.primary }} />
                  <h2 className="text-lg font-semibold">数据分析仪表</h2>
                  <Badge variant="outline" className="text-[10px] ml-2">导入后分析</Badge>
                </div>
                <AnalyticsDashboard summary={importSummary!} />
              </div>
            </ScrollReveal>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 空状态提示 */}
      {!hasFiles && !importSummary && (
        <ScrollReveal delay={0.15}>
          <Card className="border-dashed">
            <CardContent className="p-8 text-center space-y-4">
              <div className="flex justify-center gap-4">
                {[
                  { icon: Receipt, label: '消费历史', color: STEAM_COLORS.orange },
                  { icon: KeyRound, label: '许可记录', color: STEAM_COLORS.purple },
                  { icon: Gamepad2, label: '游戏库', color: STEAM_COLORS.cyan },
                  { icon: Clock, label: '游玩时长', color: STEAM_COLORS.primary },
                  { icon: Heart, label: '愿望单', color: STEAM_COLORS.red },
                ].map(({ icon: Icon, label, color }) => (
                  <div key={label} className="flex flex-col items-center gap-1.5">
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${color}12` }}
                    >
                      <Icon className="h-4.5 w-4.5" style={{ color }} />
                    </div>
                    <span className="text-[10px] text-muted-foreground">{label}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">拖拽文件或点击上方区域选择文件</p>
                <p className="text-xs text-muted-foreground/60">
                  支持 Steam 消费记录、许可、游戏库、游玩时长、愿望单以及 Steam Report 完整报告
                </p>
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}
