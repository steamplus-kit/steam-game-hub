import { useMemo } from 'react';
import { motion } from 'motion/react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useTransactionStore } from '@/store';
import {
  parseAmount,
  safeParseDate,
  getCurrencySymbol,
  getMultiCurrencyStats,
  extractCurrencyCode,
} from '@/services/expenseAnalytics';
import {
  STEAM_COLORS,
  steamTooltipConfig,
  steamGridConfig,
  steamXAxisConfig,
  steamYAxisConfig,
} from '@/lib/chart-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import {
  ShoppingCart,
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  BarChart3,
  Repeat,
  Target,
  CalendarDays,
  Globe,
} from 'lucide-react';

/* ── 主组件 ── */
export function MarketTransactions() {
  const { transactions } = useTransactionStore();

  /* ── 市场交易记录 ── */
  const marketTxs = useMemo(
    () => transactions.filter((tx) => tx.category === 'market'),
    [transactions],
  );

  /* ── 货币检测 ── */
  const { primaryCurrency, isMulti, totalCurrencies } = useMemo(
    () => getMultiCurrencyStats(marketTxs),
    [marketTxs],
  );
  const currencySymbol = getCurrencySymbol(primaryCurrency);

  /* ── 统计数据 ── */
  const stats = useMemo(() => {
    const now = new Date();
    const thisYear = now.getFullYear();
    const thisMonth = now.getMonth();
    const lastMonthDate = new Date(thisYear, thisMonth - 1, 1);

    let buyTotal = 0;
    let sellTotal = 0;
    let buyCount = 0;
    let sellCount = 0;

    // 本月市场交易金额
    let thisMonthVolume = 0;
    // 上月市场交易金额
    let lastMonthVolume = 0;

    marketTxs.forEach((tx) => {
      const amount = parseAmount(tx.total);
      const action = tx.action || '';
      const isSell =
        action.includes('卖出') || action.includes('sell') || action.includes('Sell');

      if (isSell) {
        sellTotal += amount;
        sellCount++;
      } else {
        buyTotal += amount;
        buyCount++;
      }

      // 月度变化
      const d = safeParseDate(tx.date);
      if (d) {
        if (d.getFullYear() === thisYear && d.getMonth() === thisMonth) {
          thisMonthVolume += amount;
        }
        if (
          d.getFullYear() === lastMonthDate.getFullYear() &&
          d.getMonth() === lastMonthDate.getMonth()
        ) {
          lastMonthVolume += amount;
        }
      }
    });

    const monthlyChange =
      lastMonthVolume > 0
        ? ((thisMonthVolume - lastMonthVolume) / lastMonthVolume) * 100
        : 0;

    return {
      buyTotal: Math.round(buyTotal * 100) / 100,
      sellTotal: Math.round(sellTotal * 100) / 100,
      buyCount,
      sellCount,
      netTotal: Math.round((sellTotal - buyTotal) * 100) / 100,
      totalCount: marketTxs.length,
      avgBuy: buyCount > 0 ? Math.round((buyTotal / buyCount) * 100) / 100 : 0,
      avgSell: sellCount > 0 ? Math.round((sellTotal / sellCount) * 100) / 100 : 0,
      thisMonthVolume: Math.round(thisMonthVolume * 100) / 100,
      monthlyChange: Math.round(monthlyChange * 10) / 10,
    };
  }, [marketTxs]);

  /* ── KPI 卡片配置 ── */
  const kpiCards = [
    {
      label: '市场买入',
      value: stats.buyTotal,
      count: stats.buyCount,
      icon: ArrowDownCircle,
      gradient: 'bg-gradient-rose',
      glow: 'rgba(244,63,94,0.15)',
      color: 'text-danger',
      change: undefined,
    },
    {
      label: '市场卖出',
      value: stats.sellTotal,
      count: stats.sellCount,
      icon: ArrowUpCircle,
      gradient: 'bg-gradient-emerald',
      glow: 'rgba(16,185,129,0.15)',
      color: 'text-success',
      change: undefined,
    },
    {
      label: '总交易次数',
      value: stats.totalCount,
      count: undefined,
      icon: Repeat,
      gradient: 'bg-gradient-blue',
      glow: 'rgba(59,130,246,0.15)',
      color: undefined,
      change: undefined,
      suffix: ' 笔',
      noPrefix: true,
    },
    {
      label: '净收益',
      value: Math.abs(stats.netTotal),
      count: undefined,
      icon: TrendingUp,
      gradient: 'bg-gradient-purple',
      glow: 'rgba(168,85,247,0.15)',
      color: stats.netTotal >= 0 ? 'text-success' : 'text-danger',
      change: undefined,
      prefix: stats.netTotal >= 0 ? `+${currencySymbol}` : `-${currencySymbol}`,
    },
    {
      label: '平均买入',
      value: stats.avgBuy,
      count: undefined,
      icon: Target,
      gradient: 'bg-gradient-rose',
      glow: 'rgba(244,63,94,0.1)',
      color: undefined,
      change: undefined,
    },
    {
      label: '平均卖出',
      value: stats.avgSell,
      count: undefined,
      icon: Target,
      gradient: 'bg-gradient-emerald',
      glow: 'rgba(16,185,129,0.1)',
      color: undefined,
      change: undefined,
    },
    {
      label: '本月交易量',
      value: stats.thisMonthVolume,
      count: undefined,
      icon: CalendarDays,
      gradient: 'bg-gradient-amber',
      glow: 'rgba(245,158,11,0.15)',
      color: undefined,
      change: stats.monthlyChange,
    },
  ];

  /* ── 月度交易趋势 ── */
  const monthlyTrend = useMemo(() => {
    const buyMap = new Map<string, number>();
    const sellMap = new Map<string, number>();

    marketTxs.forEach((tx) => {
      const d = safeParseDate(tx.date);
      if (!d) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const amount = parseAmount(tx.total);
      const action = tx.action || '';

      if (action.includes('卖出') || action.includes('sell') || action.includes('Sell')) {
        sellMap.set(key, (sellMap.get(key) || 0) + amount);
      } else {
        buyMap.set(key, (buyMap.get(key) || 0) + amount);
      }
    });

    const allKeys = new Set([...buyMap.keys(), ...sellMap.keys()]);
    const sorted = Array.from(allKeys).sort().slice(-12);

    return {
      labels: sorted.map((k) => {
        const [, m] = k.split('-');
        return `${parseInt(m)}月`;
      }),
      buy: sorted.map((k) => Math.round((buyMap.get(k) || 0) * 100) / 100),
      sell: sorted.map((k) => Math.round((sellMap.get(k) || 0) * 100) / 100),
    };
  }, [marketTxs]);

  /* ── 最近交易记录 ── */
  const recentTxs = useMemo(() => {
    return [...marketTxs]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 15)
      .map((tx) => {
        const amount = parseAmount(tx.total);
        const action = tx.action || '';
        const isSell =
          action.includes('卖出') || action.includes('sell') || action.includes('Sell');
        const txCurrency =
          tx.currency || extractCurrencyCode(tx.total) || primaryCurrency;
        return {
          uid: tx.uid,
          item: tx.item,
          date: tx.date,
          amount,
          isSell,
          action: tx.action,
          currency: txCurrency,
          symbol: getCurrencySymbol(txCurrency),
          showCurrencyBadge: txCurrency !== primaryCurrency,
        };
      });
  }, [marketTxs, primaryCurrency]);

  /* ── ECharts: 月度趋势 ── */
  const trendOption: EChartsOption = {
    tooltip: {
      ...steamTooltipConfig(),
      trigger: 'axis',
    },
    legend: {
      data: ['买入', '卖出'],
      textStyle: { color: STEAM_COLORS.muted, fontSize: 11 },
      top: 0,
      right: 0,
    },
    grid: steamGridConfig({ top: 35 }),
    xAxis: steamXAxisConfig(monthlyTrend.labels),
    yAxis: steamYAxisConfig((v: number) =>
      `${currencySymbol}${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`,
    ),
    series: [
      {
        name: '买入',
        type: 'line',
        data: monthlyTrend.buy,
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { color: STEAM_COLORS.red, width: 2 },
        itemStyle: { color: STEAM_COLORS.red },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(231,76,60,0.15)' },
              { offset: 1, color: 'rgba(231,76,60,0)' },
            ],
          },
        },
      },
      {
        name: '卖出',
        type: 'line',
        data: monthlyTrend.sell,
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { color: STEAM_COLORS.cyan, width: 2 },
        itemStyle: { color: STEAM_COLORS.cyan },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(6,214,160,0.15)' },
              { offset: 1, color: 'rgba(6,214,160,0)' },
            ],
          },
        },
      },
    ],
  };

  /* ── 空状态 ── */
  if (marketTxs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <ShoppingCart size={48} className="mb-4 opacity-30" />
        <p className="text-lg font-medium">暂无社区市场交易记录</p>
        <p className="mt-1 text-sm">导入 Steam 消费数据开始分析</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI 卡片 */}
      <ScrollReveal>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpiCards.map((card) => (
            <HoverCard key={card.label} glowColor={card.glow}>
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg ${card.gradient}`}
                  >
                    <card.icon size={18} className="text-white" />
                  </div>
                  {card.count !== undefined && (
                    <Badge variant="secondary">{card.count} 笔</Badge>
                  )}
                  {card.change !== undefined && (
                    <motion.span
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.5, delay: 0.8 }}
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
                    </motion.span>
                  )}
                </div>
                <p
                  className={`mt-3 text-2xl font-bold ${card.color || ''}`}
                >
                  <AnimatedCounter
                    to={card.value}
                    prefix={card.noPrefix ? undefined : card.prefix || currencySymbol}
                    suffix={card.suffix}
                    decimals={card.noPrefix ? 0 : 2}
                    duration={1.5}
                  />
                </p>
                <p className="text-sm text-muted-foreground">{card.label}</p>
              </div>
            </HoverCard>
          ))}
        </div>
      </ScrollReveal>

      {/* 交易趋势图 */}
      <ScrollReveal delay={0.1}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 size={18} className="text-primary" />
              市场交易趋势
              {isMulti && (
                <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                  <Globe size={12} />
                  {totalCurrencies} 种货币
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {monthlyTrend.labels.length > 0 ? (
              <div role="img" aria-label="市场交易趋势双线面积图">
                <ReactECharts
                  option={trendOption}
                  style={{ height: 300 }}
                  opts={{ renderer: 'svg' }}
                />
              </div>
            ) : (
              <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
                暂无市场交易数据
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* 最近交易记录 */}
      <ScrollReveal delay={0.15}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart size={18} className="text-warning" />
              最近市场交易记录
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {recentTxs.map((tx, i) => (
                <div
                  key={tx.uid || `market-${i}`}
                  className="card-hover flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background/50 p-3 sm:flex-nowrap sm:gap-3"
                >
                  <div
                    className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg ${
                      tx.isSell ? 'bg-gradient-emerald' : 'bg-gradient-rose'
                    }`}
                  >
                    {tx.isSell ? (
                      <ArrowUpCircle size={14} className="text-white" />
                    ) : (
                      <ArrowDownCircle size={14} className="text-white" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{tx.item}</p>
                    <p className="text-xs text-muted-foreground">{tx.date}</p>
                  </div>
                  <Badge
                    variant={tx.isSell ? 'success' : 'danger'}
                    className="text-[10px]"
                  >
                    {tx.isSell ? '卖出' : '买入'}
                  </Badge>
                  {tx.showCurrencyBadge && (
                    <Badge variant="outline" className="text-[10px]">
                      {tx.currency}
                    </Badge>
                  )}
                  <span
                    className={`flex-shrink-0 text-sm font-semibold ${
                      tx.isSell ? 'text-success' : 'text-danger'
                    }`}
                  >
                    {tx.isSell ? '+' : '-'}
                    {tx.symbol}
                    {tx.amount.toLocaleString()}
                  </span>
                </div>
              ))}
              {recentTxs.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  暂无市场交易记录
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>
    </div>
  );
}
