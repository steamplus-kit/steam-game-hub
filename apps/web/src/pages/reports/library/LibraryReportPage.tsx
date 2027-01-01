import { useEffect, useMemo, useState, useCallback } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@radix-ui/react-tabs';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useTransactionStore, useGameStore } from '@/store';
import { useDelistedStore } from '@/store/delistedStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { Package, Search, BarChart3, Calendar, Gift, Tag, Gamepad2, TrendingUp, Database, Wrench, Trash2, ShieldAlert, TrendingDown, Award } from 'lucide-react';
import { STEAM_COLORS, STEAM_CHART_UI } from '../../../lib/chart-theme';
import {
  getLibraryReport,
  clearReportCache,
  getReportCacheStats,
  computeLibraryReport,
  type LibraryReportResult,
} from '@/services/report-cache';
import { DELIST_TYPE_LABELS } from '@steam/data-core';
import type { DelistType } from '@steam/data-core';

// ── 常量 ──

const SOURCE_LABELS: Record<string, string> = {
  store: '商店购买',
  retail: '零售 CDK',
  gift: '礼物赠送',
  free: '免费获取',
  other: '其他',
};

const SOURCE_COLORS: Record<string, string> = {
  store: '#66c0f4',
  retail: '#1db954',
  gift: '#a855f7',
  free: '#f0ad4e',
  other: '#55606d',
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

// ── 主组件 ──

export default function LibraryReportPage() {
  const licenses = useTransactionStore((s) => s.licenses);
  const dedupeAll = useTransactionStore((s) => s.dedupeAll);
  const games = useGameStore((s) => s.games);
  const delistedHydrated = useDelistedStore((s) => s.hydrated);
  const userCollection = useDelistedStore((s) => s.userCollection);
  const delistedGames = useDelistedStore((s) => s.delistedGames);
  const delistedStats = useDelistedStore((s) => s.stats);
  const hydrateDelisted = useDelistedStore((s) => s.hydrate);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDevTools, setShowDevTools] = useState(false);
  const [cacheInfo, setCacheInfo] = useState<string>('');

  // ── 缓存计算结果 ──
  const [computed, setComputed] = useState<LibraryReportResult>(() =>
    computeLibraryReport(licenses, games.length),
  );
  const [cacheHit, setCacheHit] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { result, cached } = await getLibraryReport(licenses, games.length);
      if (!cancelled) {
        setComputed(result);
        setCacheHit(cached);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [licenses, games.length]);

  // ── 调试工具 ──
  const refreshCacheInfo = useCallback(async () => {
    const stats = await getReportCacheStats();
    setCacheInfo(`${stats.count} 条（${stats.entries.map(e => e.reportId).join(', ') || '空'}）`);
  }, []);

  const handleClearCache = useCallback(async () => {
    const removed = await clearReportCache();
    setCacheInfo(`已清空 ${removed} 条缓存`);
    setComputed(computeLibraryReport(licenses, games.length));
    setCacheHit(false);
  }, [licenses, games.length]);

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
  }, []);

  useEffect(() => {
    refreshCacheInfo();
  }, [refreshCacheInfo, licenses]);

  // ── 初始化绝版数据 ──
  useEffect(() => {
    if (!delistedHydrated) {
      hydrateDelisted();
    }
  }, [delistedHydrated, hydrateDelisted]);

  // ── 统计数据（来自缓存） ──
  const stats = useMemo(
    () => ({
      totalGames: computed.totalGames,
      totalLicenses: computed.totalLicenses,
      cdkCount: computed.cdkCount,
      giftCount: computed.giftCount,
      storeCount: computed.storeCount,
      freeCount: computed.freeCount,
      sourceCounts: computed.sourceCounts,
    }),
    [computed],
  );

  // ── 过滤后的入库记录 ──

  const filteredLicenses = useMemo(() => {
    let result = licenses;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(l => l.name.toLowerCase().includes(q));
    }
    return result.sort((a, b) => b.date.localeCompare(a.date));
  }, [licenses, searchQuery]);

  // ── 月度入库趋势（来自缓存） ──
  const monthlyTrend = useMemo(
    () => computed.monthlyTrend,
    [computed.monthlyTrend],
  );

  // ── 来源统计 ──
  const sourceStats = useMemo(
    () =>
      Object.entries(computed.sourceCounts)
        .map(([name, value]) => ({
          name: SOURCE_LABELS[name] || name,
          value,
          itemStyle: { color: SOURCE_COLORS[name] || '#6b7280' },
        }))
        .sort((a, b) => b.value - a.value),
    [computed.sourceCounts],
  );

  // ── 按月分组的入库记录（来自缓存） ──
  const monthGroups = useMemo(
    () => computed.monthGroups,
    [computed.monthGroups],
  );

  // ── ECharts 选项 ──

  const trendOption: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(22, 32, 44, 0.95)',
      borderColor: 'rgba(102, 192, 244, 0.2)',
      textStyle: { color: '#c7d5e0', fontSize: 12 },
    },
    grid: { left: 50, right: 20, top: 20, bottom: 30 },
    xAxis: {
      type: 'category',
      data: monthlyTrend.months,
      axisLabel: { color: STEAM_CHART_UI.textDim, fontSize: 11 },
      axisLine: { lineStyle: { color: '#334155' } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: STEAM_CHART_UI.textDim, fontSize: 11 },
      splitLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
    },
    series: [{
      data: monthlyTrend.values,
      type: 'bar',
      barMaxWidth: 24,
      itemStyle: {
        color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: STEAM_COLORS.green }, { offset: 1, color: '#15803d' }] },
        borderRadius: [4, 4, 0, 0],
      },
    }],
  };

  const sourceOption: EChartsOption = {
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(22, 32, 44, 0.95)',
      borderColor: 'rgba(102, 192, 244, 0.2)',
      textStyle: { color: '#c7d5e0', fontSize: 12 },
      formatter: '{b}: {c} 个 ({d}%)',
    },
    legend: {
      orient: 'vertical',
      right: 10,
      top: 'center',
      textStyle: { color: '#94a3b8', fontSize: 11 },
    },
    color: ['#66c0f4', '#06d6a0', '#1db954', '#f0ad4e', '#a855f7', '#e74c3c', '#5ba8d4', '#0db886'],
    series: [{
      type: 'pie',
      radius: ['40%', '70%'],
      center: ['35%', '50%'],
      avoidLabelOverlap: true,
      padAngle: 2,
      itemStyle: { borderRadius: 6, borderColor: '#0f172a', borderWidth: 2 },
      label: { show: false },
      emphasis: {
        label: { show: true, fontSize: 14, fontWeight: 'bold' },
      },
      animationType: 'scale',
      animationEasing: 'elasticOut',
      animationDelay: (idx: number) => idx * 100,
      data: sourceStats,
    }],
  };

  return (
    <div className="space-y-6">
      {/* 标题 */}
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-emerald">
              <Package size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">入库报告</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                游戏入库记录、CDK 激活统计与来源分析
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDevTools(s => !s)}
            title="调试工具"
          >
            <Wrench size={16} />
            调试
          </Button>
        </div>
      </ScrollReveal>

      {/* 调试工具面板 */}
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
                「清空报表缓存」清除 IndexedDB 的计算结果缓存；
                「去重历史数据」按归一化 uid（同一天+同游戏+同分类）合并重复入库记录；
                「清空所有消费/入库数据」彻底删除 transactions + licenses 表全部数据。
              </p>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* 统计卡片 */}
      <ScrollReveal delay={0.1}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard icon={Gamepad2} label="游戏总数" value={stats.totalGames} color="bg-gradient-blue" />
          <StatCard icon={Database} label="许可证总数" value={stats.totalLicenses} color="bg-gradient-purple" />
          <StatCard icon={Tag} label="零售 CDK" value={stats.cdkCount} color="bg-gradient-emerald" />
          <StatCard icon={Gift} label="礼物入库" value={stats.giftCount} color="bg-gradient-rose" />
          <StatCard icon={Package} label="商店购买" value={stats.storeCount} color="bg-gradient-amber" />
          <StatCard icon={TrendingUp} label="免费获取" value={stats.freeCount} color="bg-gradient-cyan" />
        </div>
      </ScrollReveal>

      {/* Tab 切换 */}
      <ScrollReveal delay={0.2}>
        <Tabs defaultValue="records" className="space-y-6">
          <TabsList className="flex rounded-xl border border-border bg-card p-1">
            <TabsTrigger
              value="records"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <Calendar size={16} />
              入库记录 ({filteredLicenses.length})
            </TabsTrigger>
            <TabsTrigger
              value="trend"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <BarChart3 size={16} />
              入库趋势
            </TabsTrigger>
            <TabsTrigger
              value="source"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <Database size={16} />
              来源统计
            </TabsTrigger>
            <TabsTrigger
              value="delisted"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <ShieldAlert size={16} />
              绝版对比
              {userCollection && userCollection.ownedCount > 0 && (
                <Badge variant="danger" className="ml-1 text-[10px]">{userCollection.ownedCount}</Badge>
              )}
            </TabsTrigger>
          </TabsList>

          {/* 入库记录 Tab */}
          <TabsContent value="records">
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
                {filteredLicenses.length === 0 ? (
                  <div className="flex items-center justify-center py-16 text-muted-foreground">
                    暂无入库记录
                  </div>
                ) : (
                  <div className="max-h-[600px] overflow-y-auto">
                    {monthGroups.map((group) => (
                      <div key={group.month}>
                        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-white/[0.06] bg-card/95 px-4 py-2 backdrop-blur">
                          <span className="text-sm font-semibold">{group.month}</span>
                          <Badge variant="secondary" className="text-[10px]">{group.items.length} 个</Badge>
                        </div>
                        {group.items.map((lic, i) => {
                          const catColor = SOURCE_COLORS[lic.category] || '#6b7280';
                          return (
                            <div
                              key={`${group.month}-${lic.id ?? i}`}
                              className="flex items-center gap-3 border-b border-white/[0.04] px-4 py-2.5 last:border-0 transition-colors hover:bg-white/[0.03]"
                            >
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: catColor }}
                              />
                              <span className="min-w-0 flex-1 truncate text-sm">{lic.name}</span>
                              <Badge
                                className="border-0 text-[10px]"
                                style={{ backgroundColor: `${catColor}20`, color: catColor }}
                              >
                                {SOURCE_LABELS[lic.category] || lic.categoryLabel || lic.category}
                              </Badge>
                              <span className="w-24 shrink-0 text-right font-mono text-xs text-muted-foreground">
                                {lic.date}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 入库趋势 Tab */}
          <TabsContent value="trend">
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-base">月度入库趋势</CardTitle>
              </CardHeader>
              <CardContent>
                {monthlyTrend.months.length > 0 ? (
                  <div role="img" aria-label="入库趋势图">
                    <ReactECharts option={trendOption} style={{ height: 400 }} />
                  </div>
                ) : (
                  <div className="flex h-64 items-center justify-center text-muted-foreground">
                    暂无入库数据
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 来源统计 Tab */}
          <TabsContent value="source">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card className="border-border bg-card">
                <CardHeader>
                  <CardTitle className="text-base">入库来源分布</CardTitle>
                </CardHeader>
                <CardContent>
                  {sourceStats.length > 0 ? (
                    <div role="img" aria-label="入库来源占比">
                      <ReactECharts option={sourceOption} style={{ height: 360 }} />
                    </div>
                  ) : (
                    <div className="flex h-64 items-center justify-center text-muted-foreground">
                      暂无数据
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader>
                  <CardTitle className="text-base">来源明细</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {sourceStats.map((source) => {
                      const pct = stats.totalLicenses > 0
                        ? ((source.value / stats.totalLicenses) * 100).toFixed(1)
                        : '0';
                      return (
                        <div key={source.name}>
                          <div className="flex items-center justify-between text-sm">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: source.itemStyle.color }}
                              />
                              <span className="font-medium">{source.name}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{source.value}</span>
                              <span className="text-xs text-muted-foreground">({pct}%)</span>
                            </div>
                          </div>
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                            <div
                              className="h-full rounded-full transition-all duration-700"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: source.itemStyle.color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* 绝版对比 Tab */}
          <TabsContent value="delisted">
            {!delistedHydrated || delistedGames.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="flex flex-col items-center justify-center py-16">
                  <ShieldAlert size={48} className="mb-4 text-muted-foreground/50" />
                  <p className="text-sm text-muted-foreground">暂无绝版游戏数据</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    请先前往 <a href="/delisted" className="text-primary underline">绝版游戏</a> 页面同步数据
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-6">
                {/* 绝版概览卡片 */}
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <StatCard
                    icon={TrendingDown}
                    label="绝版游戏总数"
                    value={delistedStats?.totalCount ?? 0}
                    color="bg-gradient-to-br from-red-500 to-red-600"
                  />
                  <StatCard
                    icon={Gamepad2}
                    label="我拥有的绝版游戏"
                    value={userCollection?.ownedCount ?? 0}
                    color="bg-gradient-blue"
                  />
                  <StatCard
                    icon={Award}
                    label="绝版占游戏库"
                    value={`${(userCollection?.percentageOfLibrary ?? 0).toFixed(1)}%`}
                    color="bg-gradient-amber"
                  />
                  <StatCard
                    icon={ShieldAlert}
                    label="完全下架"
                    value={delistedStats?.byType.delisted ?? 0}
                    color="bg-gradient-rose"
                  />
                </div>

                {/* 类型分布 + 用户收藏 */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {/* 类型分布 */}
                  <Card className="border-border bg-card">
                    <CardHeader>
                      <CardTitle className="text-base">绝版类型分布</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {delistedStats ? (
                        <div className="space-y-3">
                          {(Object.entries(delistedStats.byType) as [DelistType, number][])
                            .filter(([, count]) => count > 0)
                            .sort((a, b) => b[1] - a[1])
                            .map(([type, count]) => {
                              const total = delistedStats.totalCount;
                              const pct = total > 0 ? (count / total) * 100 : 0;
                              const owned = userCollection?.ownedDelistedGames.filter(g => g.delistType === type).length ?? 0;
                              return (
                                <div key={type} className="space-y-1">
                                  <div className="flex items-center justify-between text-sm">
                                    <span className="font-medium">{DELIST_TYPE_LABELS[type]}</span>
                                    <div className="flex items-center gap-2">
                                      {owned > 0 && (
                                        <Badge variant="success" className="text-[10px]">拥有 {owned}</Badge>
                                      )}
                                      <span className="text-muted-foreground">{count} ({pct.toFixed(1)}%)</span>
                                    </div>
                                  </div>
                                  <div className="h-2 overflow-hidden rounded-full bg-secondary">
                                    <div
                                      className="h-full rounded-full transition-all duration-700"
                                      style={{
                                        width: `${pct}%`,
                                        backgroundColor: type === 'delisted' ? '#ef4444'
                                          : type === 'purchase_disabled' ? '#f97316'
                                          : type === 'retail_only' ? '#3b82f6'
                                          : type === 'f2p_unavailable' ? '#eab308'
                                          : '#a855f7',
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      ) : (
                        <div className="flex h-32 items-center justify-center text-muted-foreground">
                          暂无数据
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* 我的绝版收藏 */}
                  <Card className="border-primary/30 bg-primary/5">
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Package size={16} className="text-primary" />
                        我的绝版收藏
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      {userCollection && userCollection.ownedCount > 0 ? (
                        <div className="space-y-4">
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <p className="text-3xl font-bold text-primary">{userCollection.ownedCount}</p>
                              <p className="text-xs text-muted-foreground">拥有绝版游戏</p>
                            </div>
                            <div>
                              <p className="text-3xl font-bold">{userCollection.percentageOfLibrary.toFixed(1)}%</p>
                              <p className="text-xs text-muted-foreground">占游戏库比例</p>
                            </div>
                          </div>

                          {userCollection.topScarcest.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-xs font-medium text-muted-foreground">最稀缺的绝版游戏</p>
                              {userCollection.topScarcest.slice(0, 5).map((game) => (
                                <div
                                  key={game.appId}
                                  className="flex items-center justify-between rounded-lg border border-border/50 bg-background/50 px-3 py-2"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">{game.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {game.delistedAt} · {game.ownerPercentage.toFixed(2)}% 拥有率
                                    </p>
                                  </div>
                                  <Badge variant="outline" className="ml-2 shrink-0 text-[10px]">
                                    {DELIST_TYPE_LABELS[game.delistType]}
                                  </Badge>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center py-8">
                          <Gamepad2 size={32} className="mb-2 text-muted-foreground/50" />
                          <p className="text-sm text-muted-foreground">你没有已拥有的绝版游戏</p>
                          <p className="text-xs text-muted-foreground">绝版游戏数据已加载，但未匹配到你的游戏库</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </ScrollReveal>
    </div>
  );
}
