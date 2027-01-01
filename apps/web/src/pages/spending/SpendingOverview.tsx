import { useMemo, useState, useCallback, useEffect } from 'react';
import { motion } from 'motion/react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useTransactionStore } from '@/store';
import {
  STEAM_COLORS,
  steamTooltipConfig,
  steamGridConfig,
  steamXAxisConfig,
  steamYAxisConfig,
  steamBarItemStyle,
} from '../../lib/chart-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import {
  parseAmount,
  safeParseDate,
  getMultiCurrencyStats,
  filterByCurrency,
  getCurrencySymbol,
  getCurrencyFlag,
  getCurrencyChartColor,
  formatAmountPrecise,
  loadCurrencyPreference,
  saveCurrencyPreference,
  analyzeRegionCD,
  calculateRegionSpendingBreakdown,
  extractCurrencyCode,
} from '@/services/expenseAnalytics';
import { convertToCNY } from '@/services/exchange-rate-service';
import type { MultiCurrencyBreakdownEntry } from '@/services/expenseAnalytics';
import {
  CalendarDays,
  TrendingUp,
  Wallet,
  BarChart3,
  PieChart,
  Trophy,
  ArrowUpRight,
  ArrowDownRight,
  Globe,
  Clock,
  Shield,
  Calculator,
  Hash,
  Target,
  Search,
  X,
  ChevronDown,
  Check,
} from 'lucide-react';
import { getPinyinInitials, matchChineseSearch } from '../../lib/pinyin';

/* ── 分类配置 ── */
const CATEGORY_CONFIG: Record<
  string,
  { label: string; color: string; gradient: string }
> = {
  store: { label: '商店购买', color: '#66c0f4', gradient: 'bg-gradient-blue' },
  in_game: {
    label: '游戏内购',
    color: '#a855f7',
    gradient: 'bg-gradient-purple',
  },
  market: {
    label: '社区市场',
    color: '#10b981',
    gradient: 'bg-gradient-emerald',
  },
  wallet: {
    label: '钱包充值',
    color: '#f59e0b',
    gradient: 'bg-gradient-amber',
  },
  gift: { label: '赠送礼物', color: '#f43f5e', gradient: 'bg-gradient-rose' },
  refund: { label: '退款', color: '#ef4444', gradient: 'bg-gradient-rose' },
  other: { label: '其他', color: '#06b6d4', gradient: 'bg-gradient-cyan' },
};

function getCategoryConfig(category: string) {
  return CATEGORY_CONFIG[category] || CATEGORY_CONFIG.other;
}

// ── Top-N 显示阈值 ──
const TOP_CURRENCY_COUNT = 4;

/* ── 消费趋势聚合粒度 ── */
type TrendMode = 'daily' | 'weekly' | 'monthly' | '6months' | 'all';

const TREND_MODE_OPTIONS: { value: TrendMode; label: string }[] = [
  { value: 'daily', label: '日' },
  { value: 'weekly', label: '周' },
  { value: 'monthly', label: '月' },
  { value: '6months', label: '6 个月' },
  { value: 'all', label: '全部' },
];

/** 把日期归到 ISO 周(YYYY-Www),稳定可排序 */
function isoWeekKey(date: Date): string {
  const start = new Date(date.getFullYear(), 0, 1);
  const dayOfYear = Math.floor((date.getTime() - start.getTime()) / 86_400_000);
  const week = Math.floor(dayOfYear / 7) + 1;
  return `${date.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

/* ── 多货币仪表板组件 ── */
function MultiCurrencyDashboard({
  currencyBreakdown,
  activeCurrency,
  onCurrencyChange,
}: {
  currencyBreakdown: MultiCurrencyBreakdownEntry[];
  activeCurrency: string;
  onCurrencyChange: (currency: string) => void;
}) {
  const [showAllDialog, setShowAllDialog] = useState(false);

  const topCurrencies = currencyBreakdown.slice(0, TOP_CURRENCY_COUNT);
  const hasMore = currencyBreakdown.length > TOP_CURRENCY_COUNT;
  const moreCount = currencyBreakdown.length - TOP_CURRENCY_COUNT;
  const totalTransactions = currencyBreakdown.reduce(
    (s, c) => s + c.count,
    0,
  );

  return (
    <>
      <ScrollReveal>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {/* "全部" 卡片 */}
          <CurrencyCard
            flag="🌐"
            code="ALL"
            label="全部货币"
            totalExpense={null}
            count={totalTransactions}
            percentage={100}
            isActive={activeCurrency === 'ALL'}
            onClick={() => onCurrencyChange('ALL')}
            accentColor={STEAM_COLORS.primary}
          />

          {/* Top N 货币卡片 */}
          {topCurrencies.map((entry) => (
            <CurrencyCard
              key={entry.currency}
              flag={entry.flag}
              code={entry.currency}
              label={entry.label}
              totalExpense={entry.totalExpense}
              count={entry.count}
              percentage={entry.percentageByCount}
              isActive={activeCurrency === entry.currency}
              onClick={() => onCurrencyChange(entry.currency)}
              accentColor={getCurrencyChartColor(entry.currency)}
            />
          ))}

          {/* "+N 更多" 按钮 */}
          {hasMore && (
            <motion.button
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border/60 bg-card/50 p-4 text-muted-foreground transition-colors hover:border-primary/40 hover:bg-card hover:text-foreground"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setShowAllDialog(true)}
            >
              <span className="text-2xl font-bold text-primary">
                +{moreCount}
              </span>
              <span className="text-xs">更多货币</span>
            </motion.button>
          )}
        </div>
      </ScrollReveal>

      {/* 全部货币对话框 */}
      <Dialog open={showAllDialog} onOpenChange={setShowAllDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Globe size={18} className="text-primary" />
              所有货币明细
            </DialogTitle>
          </DialogHeader>
          <div className="mt-2 max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {currencyBreakdown.map((entry) => (
              <motion.button
                key={entry.currency}
                className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                  activeCurrency === entry.currency
                    ? 'border-primary/50 bg-primary/10'
                    : 'border-border bg-background/50 hover:border-primary/30 hover:bg-background/80'
                }`}
                whileHover={{ x: 4 }}
                onClick={() => {
                  onCurrencyChange(entry.currency);
                  setShowAllDialog(false);
                }}
              >
                <span className="text-xl">{entry.flag}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">
                      {entry.currency}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {entry.label}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
                    <span>
                      {entry.symbol}
                      {entry.totalExpense.toLocaleString()}
                    </span>
                    <span>{entry.count} 笔</span>
                    <span>{Math.round(entry.percentageByCount)}%</span>
                  </div>
                </div>
                <div
                  className="h-8 w-1.5 rounded-full"
                  style={{
                    backgroundColor: getCurrencyChartColor(entry.currency),
                  }}
                />
              </motion.button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ── 单个货币卡片 ── */
function CurrencyCard({
  flag,
  code,
  label,
  totalExpense,
  count,
  percentage,
  isActive,
  onClick,
  accentColor,
}: {
  flag: string;
  code: string;
  label: string;
  totalExpense: number | null;
  count: number;
  percentage: number;
  isActive: boolean;
  onClick: () => void;
  accentColor: string;
}) {
  return (
    <motion.button
      className={`relative flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition-all ${
        isActive
          ? 'border-primary/60 bg-primary/10 shadow-lg shadow-primary/10'
          : 'border-border bg-card hover:border-primary/30 hover:bg-card/80'
      }`}
      whileHover={{ scale: 1.03, y: -2 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
    >
      {/* 活跃指示条 */}
      {isActive && (
        <motion.div
          className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full"
          style={{ backgroundColor: accentColor }}
          layoutId="activeCurrencyIndicator"
          transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        />
      )}

      <div className="flex w-full items-center gap-2">
        <span className="text-lg">{flag}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight">{code}</p>
          <p className="truncate text-[10px] text-muted-foreground">{label}</p>
        </div>
      </div>

      {totalExpense !== null ? (
        <p className="mt-1 text-base font-bold" style={{ color: accentColor }}>
          {getCurrencySymbol(code)}
          {totalExpense.toLocaleString()}
        </p>
      ) : (
        <p className="mt-1 text-base font-bold text-primary">
          {count} 笔
        </p>
      )}

      <div className="flex w-full items-center justify-between text-[10px] text-muted-foreground">
        <span>{count} 笔</span>
        <span>{Math.round(percentage)}%</span>
      </div>
    </motion.button>
  );
}

/* ── 主组件 ── */
export function SpendingOverview() {
  const { transactions } = useTransactionStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [trendMode, setTrendMode] = useState<TrendMode>('monthly');

  /* ── 多货币统计 ── */
  const multiCurrencyStats = useMemo(
    () => getMultiCurrencyStats(transactions),
    [transactions],
  );

  /* ── 活动货币（持久化） ── */
  // 自动回退：如果保存的偏好不在当前数据中，则使用 ALL
  const [activeCurrency, setActiveCurrency] = useState<string>(() => {
    const saved = loadCurrencyPreference();
    return saved || 'ALL';
  });

  // 当 transactions 变化时，如果当前活动货币在数据中不存在，自动切换
  useEffect(() => {
    if (transactions.length === 0) return;
    const availableCurrencies = new Set(
      transactions
        .map(tx => tx.currency || 'CNY')
        .filter(Boolean)
    );
    if (activeCurrency !== 'ALL' && !availableCurrencies.has(activeCurrency)) {
      // 保存的偏好货币不在数据中，切回 ALL
      setActiveCurrency('ALL');
    }
  }, [transactions, activeCurrency]);

  const handleCurrencyChange = useCallback((currency: string) => {
    setActiveCurrency(currency);
    saveCurrencyPreference(currency);
  }, []);

  /* ── 按货币筛选后的交易 ── */
  const filteredTransactions = useMemo(
    () => filterByCurrency(transactions, activeCurrency),
    [transactions, activeCurrency],
  );

  /* ── 活动货币符号 ── */
  const activeSymbol = useMemo(() => {
    if (activeCurrency === 'ALL') {
      // 使用主货币的符号
      return getCurrencySymbol(multiCurrencyStats.primaryCurrency);
    }
    return getCurrencySymbol(activeCurrency);
  }, [activeCurrency, multiCurrencyStats.primaryCurrency]);

  /* ── 多货币统一转换辅助函数 ── */
  // 当选择"全部货币"时，将各币种金额统一转换为 CNY 用于汇总展示
  // 当选择特定货币时，筛选后的交易已是同一币种，直接返回原始金额
  const txToDisplayAmount = useCallback(
    (tx: { total: string; currency?: string }) => {
      const raw = Math.abs(parseAmount(tx.total));
      if (activeCurrency !== 'ALL') return raw;
      const cur = tx.currency || extractCurrencyCode(tx.total) || 'CNY';
      return convertToCNY(raw, cur) ?? raw;
    },
    [activeCurrency],
  );

  /* ── 计算统计数据（基于筛选后的交易） ── */
  const stats = useMemo(() => {
    const now = new Date();
    const thisYear = now.getFullYear();
    const thisMonth = now.getMonth();

    // 辅助函数：单笔消费金额（取绝对值，退款作为正向消费额）
    // 注意：退款在"消费额"统计中不算消费，但会作为负数影响"净支出"——这里 KPI 显示的是"消费额"
    const isRefund = (tx: typeof filteredTransactions[0]) => {
      const act = (tx.action || '').toLowerCase();
      const cat = (tx.category || '').toLowerCase();
      return /退款|refund/.test(act) || cat === 'refund';
    };

    // 本月消费（排除退款）
    const thisMonthTx = filteredTransactions.filter((tx) => {
      const d = safeParseDate(tx.date);
      return d && d.getMonth() === thisMonth && d.getFullYear() === thisYear;
    });
    const totalThisMonth = thisMonthTx
      .filter(tx => !isRefund(tx))
      .reduce((s, tx) => s + txToDisplayAmount(tx), 0);

    // 本年消费（排除退款）
    const thisYearTx = filteredTransactions.filter((tx) => {
      const d = safeParseDate(tx.date);
      return d && d.getFullYear() === thisYear;
    });
    const totalThisYear = thisYearTx
      .filter(tx => !isRefund(tx))
      .reduce((s, tx) => s + txToDisplayAmount(tx), 0);

    // 总消费（排除退款）
    const totalAll = filteredTransactions
      .filter(tx => !isRefund(tx))
      .reduce((s, tx) => s + txToDisplayAmount(tx), 0);

    // 上月消费（用于对比，排除退款）
    const lastMonthDate = new Date(thisYear, thisMonth - 1, 1);
    const lastMonthTx = filteredTransactions.filter((tx) => {
      const d = safeParseDate(tx.date);
      return (
        d &&
        d.getMonth() === lastMonthDate.getMonth() &&
        d.getFullYear() === lastMonthDate.getFullYear()
      );
    });
    const totalLastMonth = lastMonthTx
      .filter(tx => !isRefund(tx))
      .reduce((s, tx) => s + txToDisplayAmount(tx), 0);

    const monthlyChange =
      totalLastMonth > 0
        ? ((totalThisMonth - totalLastMonth) / totalLastMonth) * 100
        : 0;

    // 平均每笔消费（排除退款）
    const purchaseCount = filteredTransactions.filter(tx => !isRefund(tx)).length;
    const avgPerTransaction = purchaseCount > 0 ? totalAll / purchaseCount : 0;

    // 最大单笔消费（排除退款）
    let maxSingle = 0;
    let maxSingleItem = '';
    for (const tx of filteredTransactions) {
      if (isRefund(tx)) continue;
      const amount = txToDisplayAmount(tx);
      if (amount > maxSingle) {
        maxSingle = amount;
        maxSingleItem = tx.item;
      }
    }

    return {
      totalThisMonth,
      totalThisYear,
      totalAll,
      totalLastMonth,
      monthlyChange,
      thisMonthCount: thisMonthTx.filter(tx => !isRefund(tx)).length,
      thisYearCount: thisYearTx.filter(tx => !isRefund(tx)).length,
      totalCount: purchaseCount,
      avgPerTransaction,
      maxSingle,
      maxSingleItem,
    };
  }, [filteredTransactions, txToDisplayAmount]);

  /* ── 转区 CD 分析（使用全量交易数据） ── */
  const regionCD = useMemo(() => analyzeRegionCD(transactions), [transactions]);

  /* ── 区域消费分布（使用全量交易数据） ── */
  const regionSpending = useMemo(
    () => calculateRegionSpendingBreakdown(transactions),
    [transactions],
  );

  /* ── 消费趋势数据（支持日/周/月/6个月/全部 5 种粒度） ── */
  const monthlyTrend = useMemo(() => {
    const map = new Map<string, number>();
    filteredTransactions.forEach((tx) => {
      const act = (tx.action || '').toLowerCase();
      const cat = (tx.category || '').toLowerCase();
      const isRefundTx = /退款|refund/.test(act) || cat === 'refund';
      if (isRefundTx) return; // 退款不计入消费趋势
      const d = safeParseDate(tx.date);
      if (!d) return;
      const amount = txToDisplayAmount(tx);
      if (!amount) return;

      let key: string;
      let label: string;
      if (trendMode === 'daily' || trendMode === '6months') {
        // 按日聚合
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        key = `${y}-${m}-${day}`;
        label = `${parseInt(m)}/${parseInt(day)}`;
      } else if (trendMode === 'weekly') {
        // 按周聚合
        key = isoWeekKey(d);
        label = key;
      } else {
        // monthly / all — 按月聚合
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        label = `${parseInt(key.split('-')[1])}月`;
      }
      map.set(key, (map.get(key) || 0) + amount);
    });

    let entries = Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));

    // 6 个月模式:只保留最近 6 个月窗口
    if (trendMode === '6months') {
      const now = new Date();
      const cutoff = new Date(now);
      cutoff.setMonth(now.getMonth() - 6);
      const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
      entries = entries.filter(([k]) => k >= cutoffStr);
    } else if (trendMode === 'monthly') {
      // monthly 模式保持最近 12 个月窗口
      entries = entries.slice(-12);
    }

    return {
      labels: entries.map(([k]) => {
        if (trendMode === 'daily' || trendMode === '6months') {
          const [, m, day] = k.split('-');
          return `${parseInt(m)}/${parseInt(day)}`;
        }
        if (trendMode === 'weekly') return k;
        return `${parseInt(k.split('-')[1])}月`;
      }),
      values: entries.map(([, v]) => Math.round(v * 100) / 100),
    };
  }, [filteredTransactions, txToDisplayAmount, trendMode]);

  /* ── 分类统计数据（基于筛选后的交易） ── */
  const categoryStats = useMemo(() => {
    const map = new Map<string, number>();
    filteredTransactions.forEach((tx) => {
      const act = (tx.action || '').toLowerCase();
      const isRefundTx = /退款|refund/.test(act);
      if (isRefundTx) return; // 退款不计入分类消费
      const cat = tx.category || 'other';
      map.set(cat, (map.get(cat) || 0) + txToDisplayAmount(tx));
    });
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);

    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount: Math.round(amount * 100) / 100,
        percent: total > 0 ? Math.round((amount / total) * 100) : 0,
        ...getCategoryConfig(category),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [filteredTransactions, txToDisplayAmount]);

  /* ── 搜索筛选后的交易 ── */
  const searchedTransactions = useMemo(() => {
    if (!searchQuery.trim()) return filteredTransactions;
    const s = searchQuery.toLowerCase().trim();
    return filteredTransactions.filter((tx) => {
      const itemText = (tx.item || '').toLowerCase();
      const initials = getPinyinInitials(tx.item || '');
      return matchChineseSearch(s, itemText, initials);
    });
  }, [filteredTransactions, searchQuery]);

  /* ── 消费排行（基于搜索筛选后的交易） ── */
  const topSpending = useMemo(() => {
    const sorted = [...searchedTransactions]
      .filter((tx) => {
        const act = (tx.action || '').toLowerCase();
        const isRefundTx = /退款|refund/.test(act);
        return !isRefundTx && txToDisplayAmount(tx) > 0;
      })
      .sort((a, b) => txToDisplayAmount(b) - txToDisplayAmount(a))
      .slice(0, 15);

    return sorted.map((tx) => ({
      uid: tx.uid,
      item: tx.item,
      date: tx.date,
      amount: txToDisplayAmount(tx),
      currency: tx.currency || 'CNY',
      category: tx.category || 'other',
      ...getCategoryConfig(tx.category || 'other'),
    }));
  }, [searchedTransactions, txToDisplayAmount]);

  /* ── ECharts: 月度趋势 ── */
  const trendOption: EChartsOption = {
    tooltip: {
      ...steamTooltipConfig(),
      trigger: 'axis' as const,
      formatter: (params: any) => {
        if (!params || !Array.isArray(params) || params.length === 0) return '';
        const p = params[0];
        return `<div style="font-weight:600;margin-bottom:4px">${p.axisValue}</div>` +
          `<div>${p.marker} ${p.seriesName}: <b>${activeSymbol}${typeof p.value === 'number' ? p.value.toLocaleString() : p.value}</b></div>`;
      },
    },
    grid: steamGridConfig(),
    xAxis: steamXAxisConfig(monthlyTrend.labels),
    yAxis: steamYAxisConfig((v: number) => {
      const sym = activeSymbol;
      return (
        sym + (v >= 10000 ? (v / 10000).toFixed(1) + '万' : v.toLocaleString())
      );
    }),
    series: [
      {
        type: 'bar',
        data: monthlyTrend.values,
        itemStyle: steamBarItemStyle(STEAM_COLORS.primary, '#3b82f6'),
        emphasis: {
          itemStyle: { color: '#93d5ff' },
        },
        barMaxWidth: 32,
      },
    ],
  };

  const pieTotal = categoryStats.reduce((s, c) => s + c.amount, 0);

  /* ── ECharts: 分类环形图 ── */
  const pieOption: EChartsOption = {
    tooltip: steamTooltipConfig(
      `{b}: ${activeSymbol}{c} ({d}%)`,
    ),
    graphic: [
      {
        type: 'text',
        left: 'center',
        top: '38%',
        style: {
          text: `${activeSymbol}${pieTotal.toLocaleString()}`,
          textAlign: 'center',
          fill: '#f8fafc',
          fontSize: 16,
          fontWeight: 'bold',
        },
      },
      {
        type: 'text',
        left: 'center',
        top: '50%',
        style: {
          text: '总消费',
          textAlign: 'center',
          fill: '#8b939c',
          fontSize: 11,
        },
      },
    ] as any,
    series: [
      {
        type: 'pie',
        radius: ['50%', '75%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        padAngle: 2,
        itemStyle: { borderRadius: 6 },
        color: [
          STEAM_COLORS.primary,
          STEAM_COLORS.cyan,
          STEAM_COLORS.green,
          STEAM_COLORS.orange,
          STEAM_COLORS.purple,
          STEAM_COLORS.red,
        ],
        label: {
          show: true,
          color: '#8b939c',
          fontSize: 11,
          formatter: '{b}\n{d}%',
        },
        emphasis: {
          label: {
            show: true,
            fontSize: 13,
            fontWeight: 'bold',
            color: '#f8fafc',
          },
          scaleSize: 8,
          itemStyle: {
            shadowBlur: 20,
            shadowColor: 'rgba(102,192,244,0.3)',
          },
        },
        animationType: 'scale',
        animationEasing: 'elasticOut',
        animationDelay: (idx: number) => idx * 120,
        data: categoryStats.map((c) => ({
          value: c.amount,
          name: c.label,
        })),
      },
    ],
  };

  /* ── KPI 卡片配置 ── */
  const kpiCards = [
    {
      label: '本月消费',
      value: stats.totalThisMonth,
      count: stats.thisMonthCount,
      icon: CalendarDays,
      gradient: 'bg-gradient-blue',
      change: stats.monthlyChange,
    },
    {
      label: '本年消费',
      value: stats.totalThisYear,
      count: stats.thisYearCount,
      icon: TrendingUp,
      gradient: 'bg-gradient-purple',
    },
    {
      label: '总消费',
      value: stats.totalAll,
      count: stats.totalCount,
      icon: Wallet,
      gradient: 'bg-gradient-amber',
    },
    {
      label: '平均每笔',
      value: stats.avgPerTransaction,
      count: null,
      icon: Calculator,
      gradient: 'bg-gradient-cyan',
      decimals: 2,
    },
    {
      label: '最大单笔',
      value: stats.maxSingle,
      count: null,
      icon: Target,
      gradient: 'bg-gradient-rose',
      subtitle: stats.maxSingleItem
        ? stats.maxSingleItem.length > 16
          ? stats.maxSingleItem.slice(0, 16) + '...'
          : stats.maxSingleItem
        : undefined,
    },
    {
      label: '总交易笔数',
      value: stats.totalCount,
      count: null,
      icon: Hash,
      gradient: 'bg-gradient-emerald',
      isInteger: true,
      noSymbol: true,
    },
  ];

  /* ── 空状态 ── */
  if (transactions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Wallet size={48} className="mb-4 opacity-30" />
        <p className="text-lg font-medium">暂无消费记录</p>
        <p className="mt-1 text-sm">导入 Steam 消费数据开始分析</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ═══ 多货币仪表板 ═══ */}
      {multiCurrencyStats.isMulti && (
        <MultiCurrencyDashboard
          currencyBreakdown={multiCurrencyStats.currencyBreakdown}
          activeCurrency={activeCurrency}
          onCurrencyChange={handleCurrencyChange}
        />
      )}

      {/* ═══ 交易搜索 ═══ */}
      <ScrollReveal>
        <div className="flex items-center gap-4">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索交易项目名或拼音首字母..."
              className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-8 text-sm transition-colors focus:border-primary focus:outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <span className="text-sm text-muted-foreground">
            共 {searchedTransactions.length} 笔交易
          </span>
        </div>
      </ScrollReveal>

      {/* ═══ KPI 卡片 ═══ */}
      <ScrollReveal>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kpiCards.map((card) => (
            <HoverCard key={card.label} glowColor="rgba(102,192,244,0.15)">
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg ${card.gradient}`}
                  >
                    <card.icon size={18} className="text-white" />
                  </div>
                  {card.change !== undefined && (
                    <span
                      className={`flex items-center gap-0.5 text-xs font-medium ${
                        card.change < 0 ? 'text-success' : 'text-danger'
                      }`}
                    >
                      {card.change < 0 ? (
                        <ArrowDownRight size={14} />
                      ) : (
                        <ArrowUpRight size={14} />
                      )}
                      {card.change >= 0 ? '+' : ''}
                      {card.change.toFixed(1)}%
                    </span>
                  )}
                </div>
                <p className="mt-3 text-2xl font-bold">
                  {card.noSymbol ? (
                    <AnimatedCounter
                      to={card.value}
                      decimals={0}
                      duration={1.5}
                    />
                  ) : (
                    <AnimatedCounter
                      to={card.value}
                      prefix={activeSymbol}
                      decimals={card.decimals ?? 2}
                      duration={1.5}
                    />
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {card.label}
                  {card.count !== null && card.count !== undefined && (
                    <span className="ml-2 text-xs opacity-60">
                      {card.count} 笔
                    </span>
                  )}
                </p>
                {card.subtitle && (
                  <p
                    className="mt-0.5 truncate text-[10px] text-muted-foreground/60"
                    title={stats.maxSingleItem}
                  >
                    {card.subtitle}
                  </p>
                )}
              </div>
            </HoverCard>
          ))}
        </div>
      </ScrollReveal>

      {/* ═══ 月度趋势 + 分类环形图 ═══ */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* 月度趋势图 */}
        <ScrollReveal delay={0.1} className="lg:col-span-3">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 size={18} className="text-primary" />
                  消费趋势
                  {activeCurrency !== 'ALL' && (
                    <Badge variant="outline" className="ml-2 text-[10px]">
                      {getCurrencyFlag(activeCurrency)} {activeCurrency}
                    </Badge>
                  )}
                </CardTitle>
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
            <CardContent>
              {monthlyTrend.values.length > 0 ? (
                <div role="img" aria-label="消费趋势柱状图">
                  <ReactECharts
                    key={trendMode}
                    option={trendOption}
                    style={{ height: 280 }}
                    notMerge
                  />
                </div>
              ) : (
                <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                  暂无{TREND_MODE_OPTIONS.find(o => o.value === trendMode)?.label}度数据
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>

        {/* 分类统计 */}
        <ScrollReveal delay={0.15} className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PieChart size={18} className="text-chart-4" />
                消费分类统计
              </CardTitle>
            </CardHeader>
            <CardContent>
              {categoryStats.length > 0 ? (
                <>
                  <div role="img" aria-label="消费分类环形图">
                    <ReactECharts
                      option={pieOption}
                      style={{ height: 200 }}
                    />
                  </div>
                  <div className="mt-3 space-y-2">
                    {categoryStats.map((cat) => (
                      <div
                        key={cat.category}
                        className="flex items-center gap-2"
                      >
                        <span
                          className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="flex-1 text-sm">{cat.label}</span>
                        <span className="text-xs text-muted-foreground">
                          {cat.percent}%
                        </span>
                        <span
                          className="text-sm font-medium"
                          style={{ color: cat.color }}
                        >
                          {activeSymbol}
                          {cat.amount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                  暂无分类数据
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      </div>

      {/* ═══ 转区 CD 分析 ═══ */}
      {transactions.length > 0 && (
        <ScrollReveal delay={0.18}>
          <HoverCard
            glowColor={
              regionCD.isFree
                ? 'rgba(16,185,129,0.15)'
                : 'rgba(245,158,11,0.15)'
            }
          >
            <div className="p-5">
              <div className="mb-4 flex items-center gap-2">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                    regionCD.isFree ? 'bg-gradient-emerald' : 'bg-gradient-amber'
                  }`}
                >
                  <Globe size={16} className="text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold">转区冷却 (CD)</h3>
                  <p className="text-xs text-muted-foreground">
                    Steam 转区后 90 天冷却期
                  </p>
                </div>
              </div>

              {regionCD.found ? (
                <div className="space-y-3">
                  {/* CD 进度环 */}
                  <div className="flex items-center gap-4">
                    <div className="relative h-20 w-20">
                      <svg
                        className="h-20 w-20 -rotate-90"
                        viewBox="0 0 80 80"
                      >
                        <circle
                          cx="40"
                          cy="40"
                          r="34"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="6"
                          className="text-muted/30"
                        />
                        <motion.circle
                          cx="40"
                          cy="40"
                          r="34"
                          fill="none"
                          stroke={regionCD.isFree ? '#10b981' : '#f59e0b'}
                          strokeWidth="6"
                          strokeLinecap="round"
                          strokeDasharray={`${2 * Math.PI * 34}`}
                          initial={{
                            strokeDashoffset: 2 * Math.PI * 34,
                          }}
                          animate={{
                            strokeDashoffset:
                              2 *
                              Math.PI *
                              34 *
                              (1 - regionCD.progress / 100),
                          }}
                          transition={{ duration: 1.5, delay: 0.3 }}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-lg font-bold">
                          {regionCD.isFree ? '\u2713' : regionCD.remainDays}
                        </span>
                        <span className="text-[9px] text-muted-foreground">
                          {regionCD.isFree ? '已解封' : '天'}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 space-y-1">
                      <Badge
                        variant="outline"
                        className={
                          regionCD.isFree
                            ? 'border-success/50 bg-success/10 text-success'
                            : regionCD.remainDays <= 30
                              ? 'border-warning/50 bg-warning/10 text-warning'
                              : 'border-border'
                        }
                      >
                        {regionCD.isFree
                          ? '已解封'
                          : regionCD.remainDays <= 30
                            ? '即将解封'
                            : '冷却中'}
                      </Badge>
                      <p className="text-xs text-muted-foreground">
                        上次转区:{' '}
                        {regionCD.changeDate
                          ? regionCD.changeDate.toISOString().slice(0, 10)
                          : '-'}
                      </p>
                      {regionCD.expireDate && !regionCD.isFree && (
                        <p className="text-xs text-muted-foreground">
                          解封日期:{' '}
                          {regionCD.expireDate.toISOString().slice(0, 10)}
                        </p>
                      )}
                      {regionCD.currentCurrency && (
                        <p className="text-xs text-muted-foreground">
                          当前区域:{' '}
                          {getCurrencyFlag(regionCD.currentCurrency)}{' '}
                          {regionCD.currentCurrency}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* 统计 */}
                  <div className="flex items-center gap-4 rounded-lg bg-background/50 p-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock size={12} /> 已过 {Math.round(regionCD.progress)}%
                    </span>
                    <span>历史转区 {regionCD.conversionCount} 次</span>
                  </div>

                  {/* 区域消费分布 */}
                  {regionSpending.length > 1 && (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">各区域消费分布</p>
                      {regionSpending.slice(0, 6).map((region) => (
                        <div key={region.currency} className="flex items-center gap-2">
                          <span className="text-sm">{region.flag}</span>
                          <span className="flex-1 truncate text-xs">{region.label} ({region.currency})</span>
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, region.percentage)}%`,
                                backgroundColor: getCurrencyChartColor(region.currency),
                              }}
                            />
                          </div>
                          <span className="w-10 text-right text-[10px] text-muted-foreground">
                            {region.percentage}%
                          </span>
                          <span
                            className="w-20 text-right text-xs font-semibold"
                            style={{ color: getCurrencyChartColor(region.currency) }}
                          >
                            {getCurrencySymbol(region.currency)}{region.totalSpending.toLocaleString()}
                          </span>
                        </div>
                      ))}
                      {regionSpending[0]?.dateRange && (
                        <p className="text-[10px] text-muted-foreground/60">
                          不同区域消费按当地货币结算，转区后原区域余额不可跨区转移
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-6 text-center">
                  <Shield size={32} className="mb-2 text-success/40" />
                  <p className="text-sm font-medium text-success">
                    未检测到转区记录
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    消费记录中无货币转换事件
                  </p>
                  {regionSpending.length > 1 && (
                    <div className="mt-4 w-full space-y-2 text-left">
                      <p className="text-xs font-medium text-muted-foreground">
                        但检测到 {regionSpending.length} 种货币消费
                      </p>
                      {regionSpending.slice(0, 4).map((region) => (
                        <div key={region.currency} className="flex items-center gap-2">
                          <span className="text-sm">{region.flag}</span>
                          <span className="flex-1 truncate text-xs">{region.currency}</span>
                          <span className="text-xs font-semibold" style={{ color: getCurrencyChartColor(region.currency) }}>
                            {getCurrencySymbol(region.currency)}{region.totalSpending.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </HoverCard>
        </ScrollReveal>
      )}

      {/* ═══ 消费排行 ═══ */}
      <ScrollReveal delay={0.2}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy size={18} className="text-warning" />
              消费排行 TOP 15
              {activeCurrency !== 'ALL' && (
                <Badge variant="outline" className="ml-2 text-[10px]">
                  {getCurrencyFlag(activeCurrency)} {activeCurrency}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {topSpending.map((tx, i) => (
                <div
                  key={tx.uid || `top-${i}`}
                  className="card-hover flex items-center gap-3 rounded-lg border border-border bg-background/50 p-3"
                >
                  <span
                    className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      i < 3
                        ? 'bg-primary/15 text-primary'
                        : 'bg-secondary text-muted-foreground'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{tx.item}</p>
                    <p className="text-xs text-muted-foreground">{tx.date}</p>
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    {tx.label}
                  </Badge>
                  <span className="text-sm font-semibold text-primary">
                    {formatAmountPrecise(tx.amount, tx.currency)}
                  </span>
                </div>
              ))}
              {topSpending.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  暂无消费数据
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>
    </div>
  );
}
