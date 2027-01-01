import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@radix-ui/react-tabs';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useTransactionStore } from '@/store';
import { parseSteamReport, type CdkGame, type ReportStats, type ActivationRecord } from '@/services/report-parser';
import { detectJSONType, safeParseJSON, isSteamReportFormat, parseTransactionData as coreParseTransactionData, type UnifiedTransaction } from '@steam/data-core';
import type { TransactionRecord } from '@/db/types';
import {
  getConsumptionReport,
  clearReportCache,
  getReportCacheStats,
  computeConsumptionReport,
  type ConsumptionReportResult,
} from '@/services/report-cache';
import { mergeCrossReports } from '@/services/report-dedupe';
import { parseAmount, getMultiCurrencyStats, getCurrencySymbol } from '@/services/expenseAnalytics';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { STEAM_COLORS, STEAM_CHART_UI, steamTooltipConfig, steamGridConfig, steamXAxisConfig, steamYAxisConfig } from '../../../lib/chart-theme';
import {
  Upload,
  Search,
  Wallet,
  ShoppingCart,
  Package,
  TrendingUp,
  CalendarDays,
  BarChart3,
  Gift,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Check,
  Trash2,
  Wrench,
} from 'lucide-react';

// ── 常量 ──

const CATEGORY_LABELS: Record<string, string> = {
  store: '商店购买',
  in_game: '游戏内购买',
  market: '社区市场',
  wallet: '钱包充值',
  gift: '礼物赠送',
  other: '其他',
};

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  '购买': { label: '购买', color: 'bg-blue-500/20 text-blue-400' },
  '退款': { label: '退款', color: 'bg-red-500/20 text-red-400' },
  '礼物购买': { label: '礼物', color: 'bg-purple-500/20 text-purple-400' },
  '游戏内购买': { label: '内购', color: 'bg-amber-500/20 text-amber-400' },
  '市场交易': { label: '市场', color: 'bg-emerald-500/20 text-emerald-400' },
  '钱包充值': { label: '充值', color: 'bg-cyan-500/20 text-cyan-400' },
};

// ── 子组件 ──

/** 统计卡片 */
function StatCard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <Card className="border-border bg-card">
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${color}`}>
            <Icon size={18} className="text-white" />
          </div>
        </div>
        <p className="mt-3 text-2xl font-bold">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

/** 可展开的交易行 */
function TransactionRow({ record, index, symbol }: { record: { date: string; item: string; action: string; category: string; total: string; walletChange: string; payments: Array<{ method: string; amount: string }> }; index: number; symbol: string }) {
  const [expanded, setExpanded] = useState(false);
  const amount = parseAmount(record.total);
  const actionInfo = ACTION_LABELS[record.action];

  return (
    <div
      className="border-b border-white/[0.06] last:border-0"
      key={index}
    >
      <div
        className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="text-muted-foreground">
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
        <span className="w-24 shrink-0 font-mono text-xs text-muted-foreground">
          {record.date}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm">{record.item}</span>
        {actionInfo && (
          <Badge className={`${actionInfo.color} border-0 text-[10px]`}>
            {actionInfo.label}
          </Badge>
        )}
        <span className="w-24 shrink-0 text-right font-mono text-sm font-semibold">
          {record.total || '—'}
        </span>
      </div>
      {expanded && (
        <div className="border-t border-white/[0.04] bg-white/[0.02] px-10 py-3">
          <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-4">
            <div>
              <span className="text-muted-foreground">操作类型</span>
              <p className="mt-0.5 font-medium">{record.action}</p>
            </div>
            <div>
              <span className="text-muted-foreground">分类</span>
              <p className="mt-0.5 font-medium">{CATEGORY_LABELS[record.category] || record.category}</p>
            </div>
            <div>
              <span className="text-muted-foreground">钱包变动</span>
              <p className="mt-0.5 font-medium">{record.walletChange || '—'}</p>
            </div>
            <div>
              <span className="text-muted-foreground">金额</span>
              <p className="mt-0.5 font-medium">{symbol}{amount.toFixed(2)}</p>
            </div>
          </div>
          {record.payments.length > 0 && (
            <div className="mt-2 text-xs">
              <span className="text-muted-foreground">支付方式: </span>
              <span className="font-medium">{record.payments.map(p => p.method).join(' + ')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** CDK 卡片 */
function CdkCard({ game, symbol }: { game: CdkGame; symbol: string }) {
  return (
    <Card className="border-border bg-card transition-colors hover:border-primary/30">
      <CardContent className="p-4">
        <div className="mb-2 truncate text-sm font-medium" title={game.name}>
          {game.name}
        </div>
        <div className="flex items-center gap-2">
          <Badge className="bg-green-500/20 text-green-400 border-0 text-[10px]">CDK</Badge>
          <span className="text-xs text-muted-foreground">{game.date}</span>
        </div>
        {game.price !== undefined && (
          <p className="mt-2 font-mono text-sm font-semibold">{symbol}{game.price.toFixed(2)}</p>
        )}
        <div className="mt-2 flex gap-2">
          <a
            href={`https://steamdb.info/search/?a=sub&q=${encodeURIComponent(game.name)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-0.5 text-[11px] text-primary hover:underline"
          >
            SteamDB <ExternalLink size={10} />
          </a>
          <a
            href={`https://store.steampowered.com/search/?term=${encodeURIComponent(game.name)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-0.5 text-[11px] text-primary hover:underline"
          >
            Steam <ExternalLink size={10} />
          </a>
        </div>
      </CardContent>
    </Card>
  );
}

// ── 主组件 ──

/** 消费趋势聚合粒度 */
type TrendMode = 'daily' | 'weekly' | 'monthly' | '6months' | 'all';

const TREND_MODE_OPTIONS: { value: TrendMode; label: string }[] = [
  { value: 'daily', label: '日' },
  { value: 'weekly', label: '周' },
  { value: 'monthly', label: '月' },
  { value: '6months', label: '6 个月' },
  { value: 'all', label: '全部' },
];

/** 是否为真实消费(排除退款、钱包充值) */
function isConsumptionTx(tx: TransactionRecord): boolean {
  return tx.action !== '退款' && tx.action !== '钱包充值';
}

/** 把日期归到 ISO 周(YYYY-Www),稳定可排序 */
function isoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  // 简化:用自然年 + 当年第几周
  const date = new Date(y, m - 1, d);
  const start = new Date(y, 0, 1);
  const dayOfYear = Math.floor((date.getTime() - start.getTime()) / 86_400_000);
  const week = Math.floor(dayOfYear / 7) + 1;
  return `${y}-W${String(week).padStart(2, '0')}`;
}

/** 按消费频率聚合交易 */
function aggregateTrend(
  txs: TransactionRecord[],
  mode: TrendMode,
): { labels: string[]; values: number[] } {
  const consumption = txs.filter(isConsumptionTx);
  const buckets = new Map<string, number>();

  for (const tx of consumption) {
    if (!tx.date) continue;
    const amount = Math.abs(parseAmount(tx.total));
    if (!amount) continue;

    let key: string | null = null;
    if (mode === 'daily' || mode === '6months') {
      key = tx.date;
    } else if (mode === 'weekly') {
      key = isoWeekKey(tx.date);
    } else {
      // monthly / all
      key = tx.date.substring(0, 7);
    }
    if (!key) continue;
    buckets.set(key, (buckets.get(key) || 0) + amount);
  }

  // 6months 模式:只保留最近 6 个月窗口
  let entries = Array.from(buckets.entries()).sort(([a], [b]) => a.localeCompare(b));
  if (mode === '6months') {
    const now = new Date();
    const cutoff = new Date(now);
    cutoff.setMonth(now.getMonth() - 6);
    const cutoffStr = cutoff.toISOString().substring(0, 10);
    entries = entries.filter(([k]) => k >= cutoffStr);
  }

  return {
    labels: entries.map(([k]) => k),
    values: entries.map(([, v]) => Math.round(v * 100) / 100),
  };
}

export default function ConsumptionReportPage() {
  const { transactions, licenses, importTransactions, importLicenses, dedupeAll } = useTransactionStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [cdkSearch, setCdkSearch] = useState('');
  const [importStats, setImportStats] = useState<ReportStats | null>(null);
  const [showDevTools, setShowDevTools] = useState(false);
  const [cacheInfo, setCacheInfo] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── 缓存计算结果 ──
  // 使用 reportCache（IndexedDB）缓存统计数据，数据指纹变化（导入/清空）时自动重算
  const [computed, setComputed] = useState<ConsumptionReportResult>({
    totalExpense: 0,
    refundAmount: 0,
    net: 0,
    purchaseCount: 0,
    refundCount: 0,
    monthExpense: 0,
    monthRefund: 0,
    monthlyTrend: { months: [], values: [] },
    categoryStats: [],
    cdkGames: [],
    primaryCurrency: 'CNY',
  });
  const [cacheHit, setCacheHit] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { result, cached } = await getConsumptionReport(transactions, licenses);
      if (!cancelled) {
        setComputed(result);
        setCacheHit(cached);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [transactions, licenses]);

  // ── 多货币检测 ──
  const currencyInfo = useMemo(() => {
    // 优先用缓存的 primaryCurrency
    if (computed.primaryCurrency) {
      return {
        primaryCurrency: computed.primaryCurrency,
        currencyGroups: {} as Record<string, { items: typeof transactions; total: number }>,
        total: computed.totalExpense,
        hasMultiple: false,
      };
    }
    return getMultiCurrencyStats(transactions);
  }, [computed, transactions]);
  const currencySymbol = useMemo(
    () => getCurrencySymbol(currencyInfo.primaryCurrency),
    [currencyInfo.primaryCurrency],
  );
  const formatCurrency = useCallback((v: number) => `${currencySymbol}${v.toFixed(2)}`, [currencySymbol]);

  // ── 统计数据（来自缓存） ──
  const stats = useMemo(
    () => ({
      totalExpense: computed.totalExpense,
      refundAmount: computed.refundAmount,
      net: computed.net,
      purchaseCount: computed.purchaseCount,
      refundCount: computed.refundCount,
      monthExpense: computed.monthExpense,
      monthRefund: computed.monthRefund,
    }),
    [computed],
  );

  // ── 过滤后的交易记录 ──

  const filteredTransactions = useMemo(() => {
    if (!searchQuery) return transactions;
    const q = searchQuery.toLowerCase();
    return transactions.filter(tx => tx.item.toLowerCase().includes(q));
  }, [transactions, searchQuery]);

  // ── CDK 游戏数据（来自缓存） ──

  const cdkGames = useMemo<CdkGame[]>(() => {
    return computed.cdkGames
      .filter(g => !cdkSearch || g.name.toLowerCase().includes(cdkSearch.toLowerCase()));
  }, [computed.cdkGames, cdkSearch]);

  // ── 月度趋势数据（来自缓存） ──

  const monthlyTrend = useMemo(
    () => computed.monthlyTrend,
    [computed.monthlyTrend],
  );

  // ── 趋势频率切换（daily / weekly / monthly / 6 months / all） ──

  const [trendMode, setTrendMode] = useState<TrendMode>('monthly');

  const trendData = useMemo(
    () => aggregateTrend(transactions, trendMode),
    [transactions, trendMode],
  );

  // ── 分类统计（来自缓存） ──

  const categoryStats = useMemo(
    () => computed.categoryStats,
    [computed.categoryStats],
  );

  // ── 调试工具 ──

  const refreshCacheInfo = useCallback(async () => {
    const stats = await getReportCacheStats();
    setCacheInfo(`${stats.count} 条（${stats.entries.map(e => e.reportId).join(', ') || '空'}）`);
  }, []);

  const handleClearCache = useCallback(async () => {
    const removed = await clearReportCache();
    setCacheInfo(`已清空 ${removed} 条缓存`);
    // 强制重算
    const events = mergeCrossReports(transactions, licenses);
    setComputed(computeConsumptionReport(events, transactions));
    setCacheHit(false);
  }, [transactions, licenses]);

  const handleDedupe = useCallback(async () => {
    const result = await dedupeAll();
    setCacheInfo(
      `清理交易 ${result.transactions} 条、许可证 ${result.licenses} 条`,
    );
  }, [dedupeAll]);

  const handleClearReportData = useCallback(async () => {
    if (!window.confirm('确认清空所有消费/入库记录？此操作不可撤销。')) return;
    const { clearAll } = useTransactionStore.getState();
    await clearAll();
    await clearReportCache();
    setCacheInfo('已清空数据库与缓存');
    setImportStats(null);
  }, []);

  useEffect(() => {
    refreshCacheInfo();
  }, [refreshCacheInfo, transactions, licenses]);

  // ── ECharts 选项 ──

  const trendOption: EChartsOption = {
    tooltip: steamTooltipConfig(`{b}<br/>消费: ${currencySymbol}{c0}`),
    grid: steamGridConfig({ top: 20 }),
    xAxis: steamXAxisConfig(trendData.labels),
    yAxis: steamYAxisConfig((v: number) => `${currencySymbol}${v}`),
    series: [{
      name: '消费',
      data: trendData.values,
      type: 'line',
      smooth: true,
      symbol: trendData.values.length > 60 ? 'none' : 'circle',
      symbolSize: 6,
      lineStyle: { color: STEAM_COLORS.cyan, width: 2 },
      areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(6,214,160,0.3)' }, { offset: 1, color: 'rgba(6,214,160,0)' }] } },
      itemStyle: { color: STEAM_COLORS.cyan },
    }],
  };

  const categoryOption: EChartsOption = {
    tooltip: steamTooltipConfig(`{b}: ${currencySymbol}{c} ({d}%)`),
    series: [{
      type: 'pie',
      radius: ['40%', '70%'],
      avoidLabelOverlap: true,
      itemStyle: {
        borderRadius: 6,
        padAngle: 2,
        borderColor: '#0f172a',
        borderWidth: 2,
      } as any,
      label: { show: true, color: STEAM_CHART_UI.textDim, fontSize: 11 },
      data: categoryStats.map(c => ({ name: c.name, value: c.value })),
      color: ['#66c0f4', '#06d6a0', '#1db954', '#f0ad4e', '#a855f7', '#e74c3c', '#5ba8d4', '#0db886', '#e07c4f', '#c084fc'],
      animationType: 'scale',
      animationEasing: 'elasticOut',
      animationDelay: (idx: number) => idx * 100,
    }],
  };

  // ── 文件导入处理（支持多格式自动检测） ──

  const handleFileImport = useCallback(async (content: string) => {
    try {
      // 1. 先做格式检测
      const jsonResult = safeParseJSON<unknown>(content);
      let transactions: TransactionRecord[] = [];
      let activations: ActivationRecord[] = [];
      let stats: ReportStats;

      if (jsonResult.success && jsonResult.data) {
        const dataType = detectJSONType(jsonResult.data);
        console.log('[导入] 检测到数据类型:', dataType);

        if (isSteamReportFormat(jsonResult.data)) {
          // 格式 1: Steam_Report 嵌套格式 { history, licenses }
          const report = parseSteamReport(content);
          transactions = report.transactions;
          activations = report.activations;
          stats = report.stats;
        } else if (dataType === 'history') {
          // 格式 2: 纯数组消费历史 (如 steam-history-*.json)
          // 这是 Steam 导出的"消费历史明细"格式：Array<{date, item, action, category, total, wallet_change, payments}>
          const txResult = coreParseTransactionData(content);
          if (txResult.success && txResult.data.length > 0) {
            const ts = Date.now();
            transactions = (txResult.data as UnifiedTransaction[]).map(tx => ({
              ...tx,
              uid: `${tx.date}|${tx.item}|${tx.action}|${tx.total}`,
              updatedAt: ts,
              source: 'history' as const,
            }));

            // 为纯数组格式中的"入库"或"许可证"类条目生成 license
            const licRecords = txResult.data
              .filter(tx => /入库|许可|激活|free|license|redeem|activate/i.test(tx.action) || tx.action === '入库')
              .map(tx => ({
                date: tx.date,
                name: tx.item,
                category: 'other' as const,
                categoryLabel: tx.action,
                details: '',
              }));
            if (licRecords.length > 0) {
              await importLicenses(licRecords, 'history');
            }
            stats = {
              totalTransactions: transactions.length,
              totalAmount: transactions.reduce((s, t) => s + Math.abs(parseAmount(t.total)), 0),
              cdkCount: 0,
              activationCount: licRecords.length,
              categoryBreakdown: {},
              monthlyBreakdown: {},
            };
          } else {
            throw new Error(txResult.errors.join('; ') || '解析失败');
          }
        } else {
          throw new Error(`不支持的数据类型: ${dataType}。请确认文件是消费报告/消费历史 JSON 格式。`);
        }
      } else {
        // 2. 非 JSON，尝试 Steam_Report 解析（可能为空）
        const report = parseSteamReport(content);
        if (report.transactions.length === 0) {
          throw new Error('无法识别的文件格式：不是有效的 JSON');
        }
        transactions = report.transactions;
        activations = report.activations;
        stats = report.stats;
      }

      // 导入交易
      if (transactions.length > 0) {
        await importTransactions(transactions, 'steam-report');
        console.log(`[导入] 成功导入 ${transactions.length} 条交易记录`);
      }

      // 导入激活（Steam_Report 格式）
      if (activations.length > 0) {
        const licenseRecords = activations.map(a => ({
          date: a.date,
          name: a.name,
          category: a.type === '零售 CDK' ? 'retail' : a.type === '礼物赠送' ? 'gift' : a.type === '商店购买' ? 'store' : 'other',
          categoryLabel: a.type,
          details: '',
        }));
        await importLicenses(licenseRecords, 'steam-report');
      }

      setImportStats(stats);
    } catch (err) {
      console.error('导入失败:', err);
      alert(`导入失败: ${err instanceof Error ? err.message : '未知错误'}`);
    }
  }, [importTransactions, importLicenses]);

  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const content = await file.text();
    await handleFileImport(content);
  }, [handleFileImport]);

  return (
    <div className="space-y-6">
      {/* 标题 */}
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-blue">
              <Wallet size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">消费报告</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Steam 账户消费记录分析、CDK 管理与趋势图表
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDevTools(s => !s)}
              title="调试工具"
            >
              <Wrench size={16} />
              调试
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} />
              导入报告
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleFileSelect}
            />
          </div>
        </div>
      </ScrollReveal>

      {/* 调试工具面板（仅供本地回归测试） */}
      {showDevTools && (
        <ScrollReveal delay={0.05}>
          <Card className="border-amber-500/30 bg-amber-500/[0.04]">
            <CardContent className="p-4">
              <div className="mb-3 flex items-center gap-2">
                <Wrench size={16} className="text-amber-400" />
                <span className="text-sm font-semibold text-amber-100">调试工具</span>
                <Badge variant="warning">本地回归测试</Badge>
                <span className="ml-auto text-xs text-muted-foreground">
                  缓存 {cacheInfo || '加载中…'} · {cacheHit ? '命中' : '重算'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Button variant="outline" size="sm" onClick={handleClearCache}>
                  <Trash2 size={14} />
                  清空报表缓存
                </Button>
                <Button variant="outline" size="sm" onClick={handleDedupe}>
                  去重历史数据
                </Button>
                <Button variant="destructive" size="sm" onClick={handleClearReportData}>
                  清空所有消费/入库数据
                </Button>
                <Button variant="ghost" size="sm" onClick={refreshCacheInfo}>
                  刷新缓存信息
                </Button>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                「清空报表缓存」会清除 IndexedDB 的计算结果缓存，下次渲染会重新计算并写入新缓存。
                「去重历史数据」会用归一化 uid 合并重复记录（同一天+同游戏+同动作+同金额视为一条）。
                「清空所有消费/入库数据」会彻底删除数据库中 transactions + licenses 表全部数据。
              </p>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* 统计卡片 */}
      <ScrollReveal delay={0.15}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard icon={Wallet} label="总支出" value={formatCurrency(stats.totalExpense)} color="bg-gradient-blue" />
          <StatCard icon={TrendingUp} label="已退款" value={formatCurrency(stats.refundAmount)} color="bg-gradient-emerald" />
          <StatCard icon={BarChart3} label="净消费" value={formatCurrency(stats.net)} color="bg-gradient-amber" />
          <StatCard icon={ShoppingCart} label="购买订单" value={stats.purchaseCount} color="bg-gradient-purple" />
          <StatCard icon={CalendarDays} label="本月消费" value={formatCurrency(stats.monthExpense)} color="bg-gradient-cyan" />
          <StatCard icon={Package} label="总记录数" value={transactions.length} color="bg-gradient-rose" />
        </div>
      </ScrollReveal>

      {/* Tab 切换 */}
      <ScrollReveal delay={0.2}>
        <Tabs defaultValue="transactions" className="space-y-6">
          <TabsList className="flex rounded-xl border border-border bg-card p-1">
            <TabsTrigger
              value="transactions"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <ShoppingCart size={16} />
              消费记录 ({filteredTransactions.length})
            </TabsTrigger>
            <TabsTrigger
              value="cdk"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <Gift size={16} />
              CDK / 礼物 ({cdkGames.length})
            </TabsTrigger>
            <TabsTrigger
              value="trend"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <TrendingUp size={16} />
              消费趋势
            </TabsTrigger>
          </TabsList>

          {/* 消费记录 Tab */}
          <TabsContent value="transactions">
            <Card className="border-border bg-card">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="relative flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="搜索游戏名…"
                      aria-label="搜索游戏"
                      autoComplete="off"
                      spellCheck={false}
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {filteredTransactions.length === 0 ? (
                  <div className="flex items-center justify-center py-16 text-muted-foreground">
                    暂无消费记录，请导入 Steam_Report JSON 文件
                  </div>
                ) : (
                  <div className="max-h-[600px] overflow-y-auto">
                    {filteredTransactions.map((tx, i) => (
                      <TransactionRow key={tx.uid || i} record={tx} index={i} symbol={currencySymbol} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* CDK Tab */}
          <TabsContent value="cdk">
            <div className="mb-4 flex items-center gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="搜索 CDK 游戏..."
                  value={cdkSearch}
                  onChange={e => setCdkSearch(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
                />
              </div>
              <Badge variant="secondary">{cdkGames.length} 个 CDK/礼物</Badge>
            </div>
            {cdkGames.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="flex items-center justify-center py-16 text-muted-foreground">
                  暂无 CDK/礼物记录
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {cdkGames.map((game, i) => (
                  <CdkCard key={i} game={game} symbol={currencySymbol} />
                ))}
              </div>
            )}
          </TabsContent>

          {/* 趋势 Tab */}
          <TabsContent value="trend">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
              <Card className="border-border bg-card h-full">
                <CardHeader>
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-base">消费趋势</CardTitle>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <button
                          type="button"
                          aria-label="切换趋势频率"
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs text-foreground transition-colors hover:border-primary/50 hover:bg-accent focus:outline-none focus:ring-2 focus:ring-primary/40"
                        >
                          <span>{TREND_MODE_OPTIONS.find(o => o.value === trendMode)?.label}</span>
                          <ChevronDown size={14} className="text-muted-foreground" />
                        </button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          className="z-50 min-w-[120px] rounded-lg border border-border bg-card-solid p-1 shadow-xl"
                          sideOffset={6}
                          align="end"
                        >
                          {TREND_MODE_OPTIONS.map((opt) => (
                            <DropdownMenu.Item
                              key={opt.value}
                              className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-1.5 text-sm text-foreground outline-none transition-colors data-[highlighted]:bg-accent"
                              onSelect={() => setTrendMode(opt.value)}
                            >
                              <span>{opt.label}</span>
                              {trendMode === opt.value && (
                                <Check size={14} className="text-primary" />
                              )}
                            </DropdownMenu.Item>
                          ))}
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col">
                  {trendData.labels.length > 0 ? (
                    <div role="img" aria-label="消费趋势图" className="flex-1">
                      <ReactECharts
                        key={trendMode}
                        option={trendOption}
                        style={{ height: 320 }}
                        notMerge
                      />
                    </div>
                  ) : (
                    <div className="flex h-64 items-center justify-center text-muted-foreground">
                      暂无数据
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="border-border bg-card h-full">
                <CardHeader>
                  <CardTitle className="text-base">消费分类占比</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col">
                  {categoryStats.length > 0 ? (
                    <div role="img" aria-label="分类占比图" className="flex-1">
                      <ReactECharts option={categoryOption} style={{ height: 320 }} />
                    </div>
                  ) : (
                    <div className="flex h-64 items-center justify-center text-muted-foreground">
                      暂无数据
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </ScrollReveal>

      {/* 导入结果提示 */}
      {importStats && (
        <ScrollReveal>
          <Card className="border-primary/30 bg-primary/5">
            <CardContent className="p-4">
              <p className="text-sm font-medium text-primary">导入成功</p>
              <p className="mt-1 text-xs text-muted-foreground">
                共导入 {importStats.totalTransactions} 条消费记录、
                {importStats.cdkCount} 个 CDK/礼物、
                {importStats.activationCount} 条入库记录，
                总金额 {formatCurrency(importStats.totalAmount)}
              </p>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}
