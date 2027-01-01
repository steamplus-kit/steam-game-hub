/**
 * 内购与送礼分析页面
 *
 * 功能：
 * - KPI 卡片：内购消费 / 送礼消费 / 总消费 / 涉及游戏数量 / 平均内购 / 平均送礼 / 本月内购 / 本月送礼
 * - 月度趋势图：内购与送礼堆叠柱状图
 * - 送礼额度分析面板（送礼额度 = 商店直购 - 退款）
 * - 游戏内购排行 TOP 15
 * - 送礼消费排行 TOP 10
 * - 最近内购与送礼记录
 * - 多货币支持 + 动态货币符号
 * - 送礼频率分析
 */

import { useMemo } from 'react';
import { motion } from 'motion/react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useTransactionStore, useGameStore } from '@/store';
import {
  parseAmount,
  safeParseDate,
  formatAmount,
  getCurrencySymbol,
  getCurrencyFlag,
  getMultiCurrencyStats,
  calculateGiftAllowance,
} from '@/services/expenseAnalytics';
import {
  STEAM_CHART_UI,
  steamGridConfig,
  steamXAxisConfig,
  steamYAxisConfig,
  steamBarItemStyle,
} from '@/lib/chart-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import {
  Gamepad2,
  Gift,
  TrendingUp,
  Package,
  DollarSign,
  BarChart3,
  CalendarDays,
  Info,
  ArrowUpRight,
  AlertCircle,
} from 'lucide-react';

/* ── 常量 ── */

const GRADIENTS = [
  'bg-gradient-blue',
  'bg-gradient-purple',
  'bg-gradient-emerald',
  'bg-gradient-amber',
  'bg-gradient-rose',
  'bg-gradient-cyan',
];

/* ── 主组件 ── */
export function InGamePurchase() {
  const { transactions } = useTransactionStore();
  const { games } = useGameStore();

  /* ── 主货币检测 ── */
  const currencyInfo = useMemo(() => getMultiCurrencyStats(transactions), [transactions]);
  const primaryCurrency = currencyInfo.primaryCurrency;
  const currencySymbol = getCurrencySymbol(primaryCurrency);

  /* ── 过滤内购交易 ── */
  const inGameTxs = useMemo(
    () => transactions.filter((tx) => tx.category === 'in_game'),
    [transactions],
  );

  /* ── 过滤送礼交易 ── */
  const giftTxs = useMemo(
    () => transactions.filter((tx) => tx.category === 'gift'),
    [transactions],
  );

  /* ── 送礼额度分析 ── */
  const giftAllowance = useMemo(() => calculateGiftAllowance(transactions), [transactions]);

  /* ── 统计数据 ── */
  const stats = useMemo(() => {
    const now = new Date();
    const thisYear = now.getFullYear();
    const thisMonth = now.getMonth();

    const inGameTotal = inGameTxs.reduce((s, tx) => s + Math.abs(parseAmount(tx.total)), 0);
    const giftTotal = giftTxs.reduce((s, tx) => s + Math.abs(parseAmount(tx.total)), 0);
    const totalCount = inGameTxs.length + giftTxs.length;

    // 平均金额
    const avgInGame = inGameTxs.length > 0 ? inGameTotal / inGameTxs.length : 0;
    const avgGift = giftTxs.length > 0 ? giftTotal / giftTxs.length : 0;

    // 本月消费
    const thisMonthInGame = inGameTxs
      .filter((tx) => {
        const d = safeParseDate(tx.date);
        return d && d.getMonth() === thisMonth && d.getFullYear() === thisYear;
      })
      .reduce((s, tx) => s + Math.abs(parseAmount(tx.total)), 0);

    const thisMonthGift = giftTxs
      .filter((tx) => {
        const d = safeParseDate(tx.date);
        return d && d.getMonth() === thisMonth && d.getFullYear() === thisYear;
      })
      .reduce((s, tx) => s + Math.abs(parseAmount(tx.total)), 0);

    return {
      inGameTotal: Math.round(inGameTotal * 100) / 100,
      giftTotal: Math.round(giftTotal * 100) / 100,
      inGameCount: inGameTxs.length,
      giftCount: giftTxs.length,
      totalCount,
      avgInGame: Math.round(avgInGame * 100) / 100,
      avgGift: Math.round(avgGift * 100) / 100,
      thisMonthInGame: Math.round(thisMonthInGame * 100) / 100,
      thisMonthGift: Math.round(thisMonthGift * 100) / 100,
    };
  }, [inGameTxs, giftTxs]);

  /* ── 送礼频率分析 ── */
  const giftFrequency = useMemo(() => {
    if (giftTxs.length === 0) return { monthlyAvg: 0, totalMonths: 0, totalGifts: 0 };

    const monthSet = new Set<string>();
    giftTxs.forEach((tx) => {
      const d = safeParseDate(tx.date);
      if (d) {
        monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      }
    });

    const totalMonths = Math.max(1, monthSet.size);
    const monthlyAvg = Math.round((giftTxs.length / totalMonths) * 10) / 10;

    return {
      monthlyAvg,
      totalMonths,
      totalGifts: giftTxs.length,
    };
  }, [giftTxs]);

  /* ── 按游戏分组的内购消费 ── */
  const gameInGameStats = useMemo(() => {
    const gameMap = new Map(games.map((g) => [g.appId, g]));
    const spendingMap = new Map<number, { amount: number; count: number }>();

    inGameTxs.forEach((tx) => {
      if (tx.relatedAppId) {
        const existing = spendingMap.get(tx.relatedAppId) || { amount: 0, count: 0 };
        spendingMap.set(tx.relatedAppId, {
          amount: existing.amount + Math.abs(parseAmount(tx.total)),
          count: existing.count + 1,
        });
      }
    });

    return Array.from(spendingMap.entries())
      .map(([appId, data]) => {
        const game = gameMap.get(appId);
        return {
          appId,
          name: game?.name?.cn || game?.name?.en || `App ${appId}`,
          amount: Math.round(data.amount * 100) / 100,
          count: data.count,
          playtime: game?.playtime || 0,
        };
      })
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 15);
  }, [inGameTxs, games]);

  /* ── 按游戏分组的送礼消费 ── */
  const gameGiftStats = useMemo(() => {
    const gameMap = new Map(games.map((g) => [g.appId, g]));
    const spendingMap = new Map<number, { amount: number; count: number }>();

    giftTxs.forEach((tx) => {
      if (tx.relatedAppId) {
        const existing = spendingMap.get(tx.relatedAppId) || { amount: 0, count: 0 };
        spendingMap.set(tx.relatedAppId, {
          amount: existing.amount + Math.abs(parseAmount(tx.total)),
          count: existing.count + 1,
        });
      }
    });

    return Array.from(spendingMap.entries())
      .map(([appId, data]) => {
        const game = gameMap.get(appId);
        return {
          appId,
          name: game?.name?.cn || game?.name?.en || `App ${appId}`,
          amount: Math.round(data.amount * 100) / 100,
          count: data.count,
        };
      })
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);
  }, [giftTxs, games]);

  /* ── 涉及游戏数量（去重合并） ── */
  const involvedGameCount = useMemo(() => {
    const appIds = new Set<number>();
    gameInGameStats.forEach((g) => appIds.add(g.appId));
    gameGiftStats.forEach((g) => appIds.add(g.appId));
    return appIds.size;
  }, [gameInGameStats, gameGiftStats]);

  /* ── 内购月度趋势 ── */
  const monthlyTrend = useMemo(() => {
    const inGameMap = new Map<string, number>();
    const giftMap = new Map<string, number>();

    inGameTxs.forEach((tx) => {
      const d = safeParseDate(tx.date);
      if (!d) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      inGameMap.set(key, (inGameMap.get(key) || 0) + Math.abs(parseAmount(tx.total)));
    });

    giftTxs.forEach((tx) => {
      const d = safeParseDate(tx.date);
      if (!d) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      giftMap.set(key, (giftMap.get(key) || 0) + Math.abs(parseAmount(tx.total)));
    });

    const allKeys = new Set([...inGameMap.keys(), ...giftMap.keys()]);
    const sorted = Array.from(allKeys).sort().slice(-12);

    return {
      labels: sorted.map((k) => {
        const [, m] = k.split('-');
        return `${parseInt(m)}月`;
      }),
      inGame: sorted.map((k) => Math.round((inGameMap.get(k) || 0) * 100) / 100),
      gift: sorted.map((k) => Math.round((giftMap.get(k) || 0) * 100) / 100),
    };
  }, [inGameTxs, giftTxs]);

  /* ── ECharts: 月度趋势 ── */
  const trendOption: EChartsOption = {
    tooltip: {
      trigger: 'axis' as const,
      backgroundColor: STEAM_CHART_UI.bg,
      borderColor: STEAM_CHART_UI.border,
      borderWidth: 1,
      textStyle: { color: STEAM_CHART_UI.text, fontSize: 12 },
      formatter: (params: any) => {
        if (!params || !Array.isArray(params) || params.length === 0) return '';
        const header = `<div style="font-weight:600;margin-bottom:4px">${params[0].axisValue}</div>`;
        const rows = params
          .map(
            (p: any) =>
              `<div style="display:flex;justify-content:space-between;gap:12px">` +
              `<span>${p.marker} ${p.seriesName}</span>` +
              `<span style="font-weight:600">${currencySymbol}${typeof p.value === 'number' ? p.value.toLocaleString() : p.value}</span></div>`,
          )
          .join('');
        const total = params.reduce((s: number, p: any) => s + (typeof p.value === 'number' ? p.value : 0), 0);
        const footer = `<div style="border-top:1px solid rgba(102,192,244,0.15);margin-top:4px;padding-top:4px;display:flex;justify-content:space-between;gap:12px">` +
          `<span>合计</span><span style="font-weight:700">${currencySymbol}${total.toLocaleString()}</span></div>`;
        return header + rows + footer;
      },
    },
    legend: {
      data: ['游戏内购', '赠送礼物'],
      textStyle: { color: STEAM_CHART_UI.textDim, fontSize: 11 },
      top: 0,
      right: 0,
    },
    grid: steamGridConfig({ top: 35 }),
    xAxis: steamXAxisConfig(monthlyTrend.labels),
    yAxis: steamYAxisConfig(
      (v: number) =>
        `${currencySymbol}${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`,
    ),
    series: [
      {
        name: '游戏内购',
        type: 'bar',
        stack: 'spending',
        data: monthlyTrend.inGame,
        itemStyle: {
          ...steamBarItemStyle('#a855f7', '#7c3aed'),
          borderRadius: [0, 0, 0, 0] as [number, number, number, number],
        },
        barMaxWidth: 28,
      },
      {
        name: '赠送礼物',
        type: 'bar',
        stack: 'spending',
        data: monthlyTrend.gift,
        itemStyle: steamBarItemStyle('#f43f5e', '#be123c'),
        barMaxWidth: 28,
      },
    ],
  };

  /* ── 空状态 ── */
  if (transactions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Gamepad2 size={48} className="mb-4 opacity-30" />
        <p className="text-lg font-medium">暂无消费记录</p>
        <p className="mt-1 text-sm">导入 Steam 消费数据开始分析</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── 多货币提示 ── */}
      {currencyInfo.isMulti && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3">
            <Info size={16} className="mt-0.5 flex-shrink-0 text-amber-400" />
            <div className="text-sm">
              <p className="font-medium text-amber-300">检测到多货币数据</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                共 {currencyInfo.totalCurrencies} 种货币，主货币：{currencyInfo.primaryCurrency}（{getCurrencySymbol(currencyInfo.primaryCurrency)}）。
                金额以各货币原始值显示，不支持跨货币汇总。
              </p>
            </div>
          </div>
        </motion.div>
      )}

      {/* ── KPI 卡片行 1：核心指标 ── */}
      <ScrollReveal>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 游戏内购消费 */}
          <HoverCard glowColor="rgba(168,85,247,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-purple">
                  <Gamepad2 size={18} className="text-white" />
                </div>
                <Badge variant="secondary">{stats.inGameCount} 笔</Badge>
              </div>
              <p className="mt-3 text-2xl font-bold">
                <AnimatedCounter to={stats.inGameTotal} prefix={currencySymbol} decimals={2} duration={1.5} />
              </p>
              <p className="text-sm text-muted-foreground">游戏内购消费</p>
            </div>
          </HoverCard>

          {/* 赠送礼物消费 */}
          <HoverCard glowColor="rgba(244,63,94,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-rose">
                  <Gift size={18} className="text-white" />
                </div>
                <Badge variant="secondary">{stats.giftCount} 笔</Badge>
              </div>
              <p className="mt-3 text-2xl font-bold">
                <AnimatedCounter to={stats.giftTotal} prefix={currencySymbol} decimals={2} duration={1.5} />
              </p>
              <p className="text-sm text-muted-foreground">赠送礼物消费</p>
            </div>
          </HoverCard>

          {/* 内购+送礼总消费 */}
          <HoverCard glowColor="rgba(245,158,11,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-amber">
                  <DollarSign size={18} className="text-white" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold">
                <AnimatedCounter
                  to={stats.inGameTotal + stats.giftTotal}
                  prefix={currencySymbol}
                  decimals={2}
                  duration={1.5}
                />
              </p>
              <p className="text-sm text-muted-foreground">内购+送礼总消费</p>
            </div>
          </HoverCard>

          {/* 涉及游戏数量 */}
          <HoverCard glowColor="rgba(6,182,212,0.15)">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-cyan">
                  <Package size={18} className="text-white" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold">
                <AnimatedCounter to={involvedGameCount} suffix=" 款" duration={1.5} />
              </p>
              <p className="text-sm text-muted-foreground">涉及游戏数量</p>
            </div>
          </HoverCard>
        </div>
      </ScrollReveal>

      {/* ── KPI 卡片行 2：增强指标 ── */}
      <ScrollReveal delay={0.05}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 平均内购金额 */}
          <HoverCard glowColor="rgba(139,92,246,0.12)">
            <div className="p-4">
              <div className="flex items-center gap-2">
                <BarChart3 size={14} className="text-violet-400" />
                <span className="text-xs text-muted-foreground">平均内购金额</span>
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={stats.avgInGame} prefix={currencySymbol} decimals={2} duration={1.2} />
              </p>
            </div>
          </HoverCard>

          {/* 平均送礼金额 */}
          <HoverCard glowColor="rgba(251,113,133,0.12)">
            <div className="p-4">
              <div className="flex items-center gap-2">
                <Gift size={14} className="text-rose-400" />
                <span className="text-xs text-muted-foreground">平均送礼金额</span>
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={stats.avgGift} prefix={currencySymbol} decimals={2} duration={1.2} />
              </p>
            </div>
          </HoverCard>

          {/* 本月内购消费 */}
          <HoverCard glowColor="rgba(168,85,247,0.12)">
            <div className="p-4">
              <div className="flex items-center gap-2">
                <CalendarDays size={14} className="text-purple-400" />
                <span className="text-xs text-muted-foreground">本月内购消费</span>
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={stats.thisMonthInGame} prefix={currencySymbol} decimals={2} duration={1.2} />
              </p>
            </div>
          </HoverCard>

          {/* 本月送礼消费 */}
          <HoverCard glowColor="rgba(244,63,94,0.12)">
            <div className="p-4">
              <div className="flex items-center gap-2">
                <CalendarDays size={14} className="text-rose-400" />
                <span className="text-xs text-muted-foreground">本月送礼消费</span>
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={stats.thisMonthGift} prefix={currencySymbol} decimals={2} duration={1.2} />
              </p>
            </div>
          </HoverCard>
        </div>
      </ScrollReveal>

      {/* ── 月度趋势图 ── */}
      <ScrollReveal delay={0.1}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp size={18} className="text-primary" />
              内购与送礼月度趋势
            </CardTitle>
          </CardHeader>
          <CardContent>
            {monthlyTrend.labels.length > 0 ? (
              <div role="img" aria-label="内购与送礼月度趋势柱状图">
                <ReactECharts option={trendOption} style={{ height: 280 }} />
              </div>
            ) : (
              <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                暂无内购/送礼数据
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* ── 送礼额度分析 + 送礼频率分析 ── */}
      <ScrollReveal delay={0.15}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* 送礼额度分析 */}
          <HoverCard glowColor="rgba(244,63,94,0.15)">
            <div className="p-5">
              <div className="flex items-center gap-2 mb-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-rose">
                  <Gift size={16} className="text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold">送礼额度分析</h3>
                  <p className="text-xs text-muted-foreground">基于商店直购与退款计算</p>
                </div>
              </div>

              <div className="space-y-3">
                {/* 额度进度条 */}
                <div>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-muted-foreground">额度使用</span>
                    <span className="font-medium">{giftAllowance.usageRate}%</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                    <motion.div
                      className={cn(
                        'h-full rounded-full',
                        giftAllowance.usageRate > 90
                          ? 'bg-gradient-to-r from-red-500 to-rose-600'
                          : giftAllowance.usageRate > 60
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                            : 'bg-gradient-to-r from-rose-500 to-pink-500',
                      )}
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, giftAllowance.usageRate)}%` }}
                      transition={{ duration: 1, delay: 0.5, ease: 'easeOut' }}
                    />
                  </div>
                </div>

                {/* 数值明细 */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-background/50 p-2">
                    <p className="text-xs text-muted-foreground">送礼额度</p>
                    <p className="text-lg font-bold text-rose-400">
                      <AnimatedCounter to={giftAllowance.giftQuota} prefix={currencySymbol} decimals={0} duration={1.2} />
                    </p>
                  </div>
                  <div className="rounded-lg bg-background/50 p-2">
                    <p className="text-xs text-muted-foreground">已用额度</p>
                    <p className="text-lg font-bold">
                      <AnimatedCounter to={giftAllowance.sentGiftTotal} prefix={currencySymbol} decimals={0} duration={1.2} />
                    </p>
                  </div>
                  <div className="rounded-lg bg-background/50 p-2">
                    <p className="text-xs text-muted-foreground">剩余额度</p>
                    <p className="text-lg font-bold text-success">
                      <AnimatedCounter to={giftAllowance.remainingQuota} prefix={currencySymbol} decimals={0} duration={1.2} />
                    </p>
                  </div>
                  <div className="rounded-lg bg-background/50 p-2">
                    <p className="text-xs text-muted-foreground">送礼笔数</p>
                    <p className="text-lg font-bold">
                      <AnimatedCounter to={giftAllowance.sentGiftCount} duration={1} />
                    </p>
                  </div>
                </div>

                {/* 计算说明 */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 rounded-md bg-rose-500/5 border border-rose-500/10 px-2 py-1.5">
                    <Info size={10} className="flex-shrink-0 text-rose-400" />
                    <p className="text-[10px] text-muted-foreground">
                      送礼额度 = 商店直购 {currencySymbol}{giftAllowance.storePurchaseTotal.toLocaleString()} - 退款 {currencySymbol}{giftAllowance.refundTotal.toLocaleString()}
                    </p>
                  </div>
                  {giftAllowance.refundTotal > 0 && (
                    <div className="flex items-center gap-1.5 rounded-md bg-amber-500/5 border border-amber-500/10 px-2 py-1.5">
                      <AlertCircle size={10} className="flex-shrink-0 text-amber-400" />
                      <p className="text-[10px] text-amber-400/80">
                        退款已扣减送礼额度，退款过多可能导致额度不足
                      </p>
                    </div>
                  )}
                </div>

                {/* Steam 送礼规则提示 */}
                <div className="rounded-lg bg-background/30 border border-border/50 p-2.5 space-y-1">
                  <p className="text-[10px] font-medium text-muted-foreground flex items-center gap-1">
                    <Info size={9} /> Steam 送礼规则摘要
                  </p>
                  <p className="text-[9px] text-muted-foreground/70 leading-relaxed">
                    • 跨区送礼需双方位于“允许跨区交易”的国家列表中<br />
                    • 高价区→低价区通常允许，低价区→高价区可能被拒绝<br />
                    • 锁区游戏无法跨区赠送，礼物接收者需在对应区域激活<br />
                    • 礼物价格差异不能过大（通常 ±10% 内）
                  </p>
                </div>
              </div>
            </div>
          </HoverCard>

          {/* 送礼频率与趋势分析 */}
          <HoverCard glowColor="rgba(16,185,129,0.15)">
            <div className="p-5">
              <div className="flex items-center gap-2 mb-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-emerald">
                  <ArrowUpRight size={16} className="text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold">送礼频率分析</h3>
                  <p className="text-xs text-muted-foreground">月均送礼次数与消费趋势</p>
                </div>
              </div>

              <div className="space-y-4">
                {/* 频率指标 */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg bg-background/50 p-3 text-center">
                    <p className="text-xs text-muted-foreground">月均送礼</p>
                    <motion.p
                      className="mt-1 text-2xl font-bold text-emerald-400"
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.6, delay: 0.3 }}
                    >
                      {giftFrequency.monthlyAvg}
                      <span className="text-xs text-muted-foreground"> 次</span>
                    </motion.p>
                  </div>
                  <div className="rounded-lg bg-background/50 p-3 text-center">
                    <p className="text-xs text-muted-foreground">涉及月份</p>
                    <motion.p
                      className="mt-1 text-2xl font-bold"
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.6, delay: 0.4 }}
                    >
                      {giftFrequency.totalMonths}
                      <span className="text-xs text-muted-foreground"> 月</span>
                    </motion.p>
                  </div>
                  <div className="rounded-lg bg-background/50 p-3 text-center">
                    <p className="text-xs text-muted-foreground">总送礼数</p>
                    <motion.p
                      className="mt-1 text-2xl font-bold"
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.6, delay: 0.5 }}
                    >
                      {giftFrequency.totalGifts}
                      <span className="text-xs text-muted-foreground"> 笔</span>
                    </motion.p>
                  </div>
                </div>

                {/* 送礼趋势条形指示 */}
                <div>
                  <p className="text-xs text-muted-foreground mb-2">月度送礼趋势</p>
                  <div className="flex items-end gap-1 h-16">
                    {monthlyTrend.labels.length > 0 ? (
                      monthlyTrend.gift.map((val, i) => {
                        const maxVal = Math.max(...monthlyTrend.gift, 1);
                        const heightPct = (val / maxVal) * 100;
                        return (
                          <motion.div
                            key={i}
                            className="flex-1 rounded-t bg-gradient-to-t from-emerald-600 to-emerald-400 min-w-[4px]"
                            initial={{ height: 0 }}
                            animate={{ height: `${heightPct}%` }}
                            transition={{ duration: 0.5, delay: 0.1 * i }}
                            title={`${monthlyTrend.labels[i]}: ${currencySymbol}${val.toLocaleString()}`}
                          />
                        );
                      })
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                        暂无趋势数据
                      </div>
                    )}
                  </div>
                  {monthlyTrend.labels.length > 0 && (
                    <div className="flex gap-1 mt-1">
                      {monthlyTrend.labels.map((label, i) => (
                        <span key={i} className="flex-1 text-center text-[8px] text-muted-foreground min-w-[4px] truncate">
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* 平均送礼金额趋势 */}
                <div className="flex items-center justify-between rounded-lg bg-background/50 p-3">
                  <div>
                    <p className="text-xs text-muted-foreground">平均每次送礼</p>
                    <p className="text-lg font-semibold text-emerald-400">
                      {currencySymbol}
                      {giftFrequency.totalGifts > 0
                        ? (giftAllowance.sentGiftTotal / giftFrequency.totalGifts).toFixed(0)
                        : '0'}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/10">
                    <Gift size={18} className="text-emerald-400" />
                  </div>
                </div>
              </div>
            </div>
          </HoverCard>
        </div>
      </ScrollReveal>

      {/* ── 内购排行 + 送礼排行 ── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 游戏内购排行 */}
        <ScrollReveal delay={0.2}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gamepad2 size={18} className="text-chart-5" />
                游戏内购排行 TOP {Math.min(gameInGameStats.length, 15)}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {gameInGameStats.length > 0 ? (
                <div className="space-y-3">
                  {gameInGameStats.map((game, i) => {
                    const maxAmount = gameInGameStats[0]?.amount || 1;
                    return (
                      <div key={game.appId}>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={cn(
                                'flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                                i < 3
                                  ? 'bg-primary/15 text-primary'
                                  : 'bg-secondary text-muted-foreground',
                              )}
                            >
                              {i + 1}
                            </span>
                            <span className="truncate font-medium">{game.name}</span>
                          </div>
                          <div className="flex items-center gap-3 flex-shrink-0">
                            <span className="text-xs text-muted-foreground">{game.count} 次</span>
                            <span className="text-sm font-semibold text-primary">
                              {formatAmount(game.amount, primaryCurrency)}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                          <motion.div
                            className={cn('h-full rounded-full', GRADIENTS[i % GRADIENTS.length])}
                            initial={{ width: 0 }}
                            animate={{ width: `${(game.amount / maxAmount) * 100}%` }}
                            transition={{ duration: 0.7, delay: 0.05 * i }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Gamepad2 size={32} className="mb-3 opacity-30" />
                  <p className="text-sm">暂无游戏内购消费数据</p>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>

        {/* 送礼消费排行 */}
        <ScrollReveal delay={0.25}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gift size={18} className="text-chart-2" />
                送礼消费排行 TOP {Math.min(gameGiftStats.length, 10)}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {gameGiftStats.length > 0 ? (
                <div className="space-y-3">
                  {gameGiftStats.map((game, i) => {
                    const maxAmount = gameGiftStats[0]?.amount || 1;
                    return (
                      <div key={game.appId}>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={cn(
                                'flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                                i < 3
                                  ? 'bg-primary/15 text-primary'
                                  : 'bg-secondary text-muted-foreground',
                              )}
                            >
                              {i + 1}
                            </span>
                            <span className="truncate font-medium">{game.name}</span>
                          </div>
                          <div className="flex items-center gap-3 flex-shrink-0">
                            <span className="text-xs text-muted-foreground">{game.count} 份</span>
                            {giftTxs.some(tx => tx.relatedAppId === game.appId && tx.currency && tx.currency !== primaryCurrency) && (
                              <span className="text-[10px] text-muted-foreground">
                                {getCurrencyFlag(giftTxs.find(tx => tx.relatedAppId === game.appId && tx.currency)?.currency || primaryCurrency)}
                              </span>
                            )}
                            <span className="text-sm font-semibold text-success">
                              {formatAmount(game.amount, primaryCurrency)}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                          <motion.div
                            className="h-full rounded-full bg-gradient-emerald"
                            initial={{ width: 0 }}
                            animate={{ width: `${(game.amount / maxAmount) * 100}%` }}
                            transition={{ duration: 0.7, delay: 0.05 * i }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Gift size={32} className="mb-3 opacity-30" />
                  <p className="text-sm">暂无送礼消费数据</p>
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      </div>

      {/* ── 最近内购与送礼记录 ── */}
      {(inGameTxs.length > 0 || giftTxs.length > 0) && (
        <ScrollReveal delay={0.3}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign size={18} className="text-warning" />
                最近内购与送礼记录
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {[...inGameTxs, ...giftTxs]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 10)
                  .map((tx, i) => {
                    const txCurrency = tx.currency || primaryCurrency;
                    const txSymbol = getCurrencySymbol(txCurrency);
                    return (
                      <motion.div
                        key={tx.uid || `recent-${i}`}
                        className="card-hover flex items-center gap-3 rounded-lg border border-border bg-background/50 p-3"
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.3, delay: 0.05 * i }}
                      >
                        <div
                          className={cn(
                            'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg',
                            tx.category === 'in_game' ? 'bg-gradient-purple' : 'bg-gradient-rose',
                          )}
                        >
                          {tx.category === 'in_game' ? (
                            <Gamepad2 size={14} className="text-white" />
                          ) : (
                            <Gift size={14} className="text-white" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{tx.item}</p>
                          <p className="text-xs text-muted-foreground">{tx.date}</p>
                        </div>
                        <Badge
                          variant={tx.category === 'in_game' ? 'secondary' : 'outline'}
                          className="text-[10px]"
                        >
                          {tx.category === 'in_game' ? '内购' : '送礼'}
                        </Badge>
                        <span className="text-sm font-semibold">
                          {txSymbol}{Math.abs(parseAmount(tx.total)).toLocaleString()}
                        </span>
                      </motion.div>
                    );
                  })}
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}
