/**
 * 价值洞察标签页
 *
 * 参考 steam-family-game-analysis-v1.83.js 的价值洞察功能，
 * 在 hub 2.0 中以 React + ECharts 重新实现。
 *
 * 功能：
 * 1. KPI 卡片行（总价值 / 人均 / 近90天 / 性价比）
 * 2. 入库价值趋势图（月度增量柱状图 / 累积价值折线图 切换）
 * 3. 价格-时长散点图（对数X轴，踩雷区高亮）
 * 4. 价格档位热力图（近6个月 × 价格区间矩阵）
 * 5. 成员价值贡献列表（头像 + 价值/游戏/均时/折扣 + 占比条）
 */

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { STEAM_COLORS, STEAM_CHART_UI } from '@/lib/chart-theme';
import {
  TrendingUp,
  Coins,
  Users,
  Clock,
  RefreshCw,
  DollarSign,
  AlertTriangle,
  Grid3x3,
  Loader2,
} from 'lucide-react';
import type {
  FamilyInfo,
  FamilyGameList,
} from '@/services/family-service';
import {
  fetchValueInsightsData,
  computeValueInsights,
  fmtMoney,
  MEMBER_COLORS,
  type ValueInsightsData,
  type ValueInsightsResult,
} from '@/services/family-value-service';

// ═══ KPI 卡片 ═══

interface ValueKpiProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent: string;
}

function ValueKpiCard({ icon, label, value, sub, accent }: ValueKpiProps) {
  return (
    <div
      className="relative overflow-hidden rounded-lg border p-3 text-center"
      style={{
        background: `linear-gradient(135deg, ${accent}18 0%, ${accent}06 100%)`,
        borderColor: `${accent}30`,
      }}
    >
      <div
        className="absolute inset-x-0 top-0 h-0.5"
        style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }}
      />
      <div className="flex items-center justify-center gap-1.5" style={{ color: accent }}>
        {icon}
        <span className="text-xs">{label}</span>
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: accent }}>
        {value}
      </p>
      {sub && <p className="text-[10px] text-muted-foreground leading-tight">{sub}</p>}
    </div>
  );
}

// ═══ 价值趋势图（月度增量/累积价值切换） ═══

function ValueTrendChart({
  result,
  trendMode,
  onModeChange,
}: {
  result: ValueInsightsResult;
  trendMode: 'monthly' | 'cumulative';
  onModeChange: (mode: 'monthly' | 'cumulative') => void;
}) {
  const option = useMemo<EChartsOption>(() => {
    const months = result.monthlyTrend.map((p) => {
      const [, mon] = p.month.split('-');
      return `${mon}月`;
    });

    if (trendMode === 'monthly') {
      return {
        backgroundColor: 'transparent',
        tooltip: {
          trigger: 'axis',
          backgroundColor: STEAM_CHART_UI.bg,
          borderColor: STEAM_CHART_UI.border,
          textStyle: { color: STEAM_CHART_UI.text, fontSize: 12 },
          formatter: (params: unknown) => {
            const arr = params as Array<{ dataIndex: number; seriesName: string; value: number }>;
            if (!arr.length) return '';
            const idx = arr[0].dataIndex;
            const point = result.monthlyTrend[idx];
            return `${point.month}<br/>原价: ${result.currencySymbol}${Math.round(point.original)}<br/>实付: ${result.currencySymbol}${Math.round(point.actual)}<br/>入库: ${point.count} 款`;
          },
        },
        legend: {
          data: ['原价', '实付'],
          bottom: 0,
          textStyle: { color: STEAM_CHART_UI.textDim, fontSize: 11 },
        },
        grid: { left: 50, right: 20, top: 20, bottom: 50 },
        xAxis: {
          type: 'category',
          data: months,
          axisLine: { lineStyle: { color: STEAM_CHART_UI.axisLine } },
          axisLabel: { color: STEAM_CHART_UI.textDim, fontSize: 10 },
        },
        yAxis: {
          type: 'value',
          axisLabel: {
            color: STEAM_CHART_UI.textDim,
            fontSize: 10,
            formatter: (v: number) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v),
          },
          splitLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
        },
        series: [
          {
            name: '原价',
            type: 'bar',
            data: result.monthlyTrend.map((p) => Math.round(p.original)),
            itemStyle: { color: STEAM_COLORS.primary, opacity: 0.35, borderRadius: [2, 2, 0, 0] },
            barWidth: '60%',
          },
          {
            name: '实付',
            type: 'bar',
            data: result.monthlyTrend.map((p) => Math.round(p.actual)),
            itemStyle: { color: STEAM_COLORS.cyan, borderRadius: [2, 2, 0, 0] },
            barWidth: '60%',
          },
        ],
      };
    }

    // 累积模式
    const cumOrig = result.cumulativeTrend.map((p) => Math.round(p.cumulativeOriginal));
    const cumAct = result.cumulativeTrend.map((p) => Math.round(p.cumulativeActual));

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: STEAM_CHART_UI.bg,
        borderColor: STEAM_CHART_UI.border,
        textStyle: { color: STEAM_CHART_UI.text, fontSize: 12 },
      },
      legend: {
        data: ['原价累计', '实付累计'],
        bottom: 0,
        textStyle: { color: STEAM_CHART_UI.textDim, fontSize: 11 },
      },
      grid: { left: 50, right: 20, top: 20, bottom: 50 },
      xAxis: {
        type: 'category',
        data: months,
        axisLine: { lineStyle: { color: STEAM_CHART_UI.axisLine } },
        axisLabel: { color: STEAM_CHART_UI.textDim, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: STEAM_CHART_UI.textDim,
          fontSize: 10,
          formatter: (v: number) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v),
        },
        splitLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
      },
      series: [
        {
          name: '原价累计',
          type: 'line',
          data: cumOrig,
          smooth: true,
          lineStyle: { color: STEAM_COLORS.muted, type: 'dashed', width: 1.5 },
          itemStyle: { color: STEAM_COLORS.muted },
          symbol: 'none',
        },
        {
          name: '实付累计',
          type: 'line',
          data: cumAct,
          smooth: true,
          lineStyle: { color: STEAM_COLORS.cyan, width: 2 },
          itemStyle: { color: STEAM_COLORS.cyan },
          symbol: 'none',
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(6,214,160,0.15)' },
                { offset: 1, color: 'rgba(6,214,160,0)' },
              ],
            },
          },
        },
      ],
    };
  }, [result, trendMode]);

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            入库价值趋势
          </span>
          <div className="flex gap-1 rounded-lg border border-border/50 p-0.5">
            <button
              className={`rounded px-2.5 py-1 text-xs transition-colors ${
                trendMode === 'monthly'
                  ? 'bg-primary/20 text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              onClick={() => onModeChange('monthly')}
            >
              月度增量
            </button>
            <button
              className={`rounded px-2.5 py-1 text-xs transition-colors ${
                trendMode === 'cumulative'
                  ? 'bg-primary/20 text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              onClick={() => onModeChange('cumulative')}
            >
              累积价值
            </button>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ReactECharts option={option} style={{ height: '280px', width: '100%' }} opts={{ renderer: 'canvas' }} />
      </CardContent>
    </Card>
  );
}

// ═══ 价格-时长散点图 ═══

function PricePlaytimeScatter({ result }: { result: ValueInsightsResult }) {
  const option = useMemo<EChartsOption>(() => {
    const series = result.memberValueStats.map((_, mi) => {
      const color = MEMBER_COLORS[mi % MEMBER_COLORS.length];
      const memberPoints = result.scatterPoints.filter((p) => p.ownerIdx === mi);
      return {
        name: result.memberValueStats[mi]?.name || `成员${mi + 1}`,
        type: 'scatter',
        data: memberPoints.map((p) => ({
          value: [p.price, Number(p.playtimeHours.toFixed(1))],
          name: p.name,
          recent: p.recentHours,
          isRegret: p.isRegret,
        })),
        symbolSize: (val: unknown) => {
          const data = val as number[];
          // 气泡大小 = 近两周时长（最小4, 最大12）
          const point = result.scatterPoints.find((p) => p.price === data[0]);
          const recent = point?.recentHours || 0;
          return Math.max(4, Math.min(12, 4 + recent * 0.5));
        },
        itemStyle: {
          color: color,
          opacity: 0.6,
          borderColor: (params: { data: { isRegret: boolean } }) =>
            params.data?.isRegret ? STEAM_COLORS.red : color,
          borderWidth: (params: { data: { isRegret: boolean } }) =>
            params.data?.isRegret ? 1.5 : 0.5,
        },
      };
    });

    return {
      backgroundColor: 'transparent',
      tooltip: {
        backgroundColor: STEAM_CHART_UI.bg,
        borderColor: STEAM_CHART_UI.border,
        textStyle: { color: STEAM_CHART_UI.text, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data: { name: string; value: number[]; recent: number } };
          return `<b>${p.data.name}</b><br/>价格: ${result.currencySymbol}${p.data.value[0]}<br/>总时长: ${p.data.value[1]}h<br/>近两周: ${p.data.recent.toFixed(1)}h`;
        },
      },
      legend: {
        bottom: 0,
        textStyle: { color: STEAM_CHART_UI.textDim, fontSize: 10 },
      },
      grid: { left: 45, right: 15, top: 15, bottom: 60 },
      xAxis: {
        type: 'log',
        name: '价格',
        nameTextStyle: { color: STEAM_CHART_UI.textDim, fontSize: 10 },
        axisLabel: {
          color: STEAM_CHART_UI.textDim,
          fontSize: 9,
          formatter: (v: number) => `${result.currencySymbol}${v}`,
        },
        splitLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
      },
      yAxis: {
        type: 'value',
        name: '时长(h)',
        nameTextStyle: { color: STEAM_CHART_UI.textDim, fontSize: 10 },
        axisLabel: { color: STEAM_CHART_UI.textDim, fontSize: 9 },
        splitLine: { lineStyle: { color: STEAM_CHART_UI.gridLine } },
      },
      series,
      // 踩雷区标记（通过 markArea 在第一个 series 上）
      markArea: result.scatterPoints.some((p) => p.isRegret) ? {
        silent: true,
        itemStyle: { color: 'rgba(231,76,60,0.05)', borderColor: 'rgba(231,76,60,0.2)', borderWidth: 1, borderType: 'dashed' },
        data: [[
          { xAxis: 100, yAxis: 0 },
          { xAxis: 500, yAxis: 10 },
        ]],
      } : undefined,
    } as EChartsOption;
  }, [result]);

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <DollarSign className="h-4 w-4 text-blue-500" />
          价格-时长散点图
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          X轴: 价格(对数) · Y轴: 总时长 · 气泡: 近两周
          <span className="ml-1 text-red-400">红框=踩雷区({result.currencySymbol}100+ 且 &lt;10h)</span>
        </p>
      </CardHeader>
      <CardContent>
        <ReactECharts option={option} style={{ height: '250px', width: '100%' }} opts={{ renderer: 'canvas' }} />
      </CardContent>
    </Card>
  );
}

// ═══ 价格档位热力图 ═══

function PriceTierHeatmap({ result }: { result: ValueInsightsResult }) {
  const recentMonths = result.monthlyTrend.slice(-6);
  const maxVal = useMemo(() => {
    let max = 1;
    for (const m of recentMonths) {
      for (const t of m.tiers) {
        if (t > max) max = t;
      }
    }
    return max;
  }, [recentMonths]);

  function heatColor(v: number) {
    if (v === 0) return 'rgba(255,255,255,0.02)';
    const t = v / maxVal;
    if (t < 0.25) return `rgba(84,160,255,${(0.1 + t * 1.2).toFixed(2)})`;
    if (t < 0.5) return `rgba(6,207,190,${(0.15 + t * 0.8).toFixed(2)})`;
    if (t < 0.75) return `rgba(255,159,67,${(0.2 + t * 0.7).toFixed(2)})`;
    return `rgba(255,107,107,${(0.25 + t * 0.6).toFixed(2)})`;
  }

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Grid3x3 className="h-4 w-4 text-orange-500" />
          价格档位热力图（近6个月）
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th></th>
                {result.priceTiers.map((t) => (
                  <th key={t.name} className="whitespace-nowrap px-1 py-1 text-center text-[10px] font-medium text-muted-foreground">
                    {t.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recentMonths.map((point) => {
                return (
                  <tr key={point.month}>
                    <td className="pr-2 text-right text-[10px] font-medium text-muted-foreground">
                      {point.month}
                    </td>
                    {point.tiers.map((v, ti) => (
                      <td
                        key={ti}
                        className="rounded px-1 py-2 text-center font-semibold tabular-nums"
                        style={{
                          background: heatColor(v),
                          color: v === 0 ? '#475569' : v >= 1000 ? '#fff' : '#c6d4df',
                        }}
                        title={`${point.month} · ${result.currencySymbol}${Math.round(v)}`}
                      >
                        {v > 0 ? (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v) : '-'}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

// ═══ 成员价值贡献列表 ═══

function MemberValueContribution({ result }: { result: ValueInsightsResult }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="h-4 w-4 text-violet-500" />
          成员价值贡献
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {result.memberValueStats.map((m, mi) => {
            const color = MEMBER_COLORS[mi % MEMBER_COLORS.length];
            return (
              <div
                key={m.steamid}
                className="flex items-center gap-3 rounded-lg border border-border/50 bg-card/30 px-3 py-2.5 transition-colors hover:border-primary/30 hover:bg-primary/5"
              >
                <span
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                  style={{ backgroundColor: color }}
                >
                  {m.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{m.name}</p>
                  <div className="mt-0.5 flex flex-wrap gap-2 text-[10px] text-muted-foreground">
                    <span>游戏 <b className="text-foreground">{m.gameCount}</b></span>
                    <span>价值 <b className="text-foreground">{fmtMoney(m.originalTotal, result.currencySymbol)}</b></span>
                    <span>均时 <b className="text-foreground">
                      {m.costPerHour > 0 ? `${result.currencySymbol}${m.costPerHour}/h` : '-'}
                    </b></span>
                    <span>折扣 <b className="text-foreground">{m.avgDiscount}%</b></span>
                  </div>
                </div>
                <div className="flex-shrink-0">
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${m.contributionPct}%`, backgroundColor: color }}
                    />
                  </div>
                  <p className="mt-0.5 text-right text-xs font-bold tabular-nums" style={{ color }}>
                    {m.contributionPct}%
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ═══ 主组件 ═══

export interface ValueInsightsTabProps {
  familyInfo: FamilyInfo;
  gameList: FamilyGameList;
  memberProfiles: Map<string, { name: string; avatar: string }>;
  accessToken: string;
  /** 预加载的价值数据（可选，由父组件预热传入） */
  preloadedData?: ValueInsightsData | null;
}

export default function ValueInsightsTab({
  familyInfo,
  gameList,
  memberProfiles,
  accessToken,
  preloadedData,
}: ValueInsightsTabProps) {
  const [valueData, setValueData] = useState<ValueInsightsData | null>(preloadedData || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trendMode, setTrendMode] = useState<'monthly' | 'cumulative'>('monthly');
  const fetchedRef = useRef(false);

  const result = useMemo<ValueInsightsResult | null>(() => {
    if (!valueData) return null;
    return computeValueInsights(familyInfo, gameList, valueData, memberProfiles);
  }, [familyInfo, gameList, valueData, memberProfiles]);

  const loadData = useCallback(async (force = false) => {
    if (!accessToken) {
      setError('访问令牌不可用，请先在数据同步页面配置 Steam Access Token');
      return;
    }
    if (loading && !force) return;

    setLoading(true);
    setError(null);

    try {
      const data = await fetchValueInsightsData(accessToken, gameList, familyInfo.members);
      setValueData(data);
      fetchedRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : '价值洞察数据加载失败');
    } finally {
      setLoading(false);
    }
  }, [accessToken, gameList, familyInfo.members, loading]);

  // 自动加载（如果有预加载数据则跳过，state 已通过 useState 初始化）
  useEffect(() => {
    if (preloadedData) {
      return;
    }
    if (!fetchedRef.current && accessToken) {
      loadData();
    }
  }, [preloadedData, accessToken, loadData]);

  if (!accessToken && !valueData) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <AlertTriangle className="mb-4 h-12 w-12 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            访问令牌不可用，请先在数据同步页面配置 Steam Access Token
          </p>
        </CardContent>
      </Card>
    );
  }

  if (loading && !result) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <Loader2 className="mb-4 h-12 w-12 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">
            正在加载家庭库价值数据（价格 + 游玩时长，可能需要数秒）…
          </p>
        </CardContent>
      </Card>
    );
  }

  if (error && !result) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <AlertTriangle className="mb-4 h-12 w-12 text-red-500" />
          <p className="mb-4 text-sm text-muted-foreground">{error}</p>
          <Button onClick={() => loadData(true)} variant="outline" size="sm">
            <RefreshCw className="mr-1 h-3.5 w-3.5" />重试
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!result) return null;

  const sym = result.currencySymbol;

  return (
    <div className="space-y-4">
      {/* KPI 卡片行 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <ValueKpiCard
          icon={<Coins className="h-3.5 w-3.5" />}
          label="共享库总价值"
          value={fmtMoney(result.kpi.totalOriginal, sym)}
          sub={`实付 ${fmtMoney(result.kpi.totalActual, sym)}（省 ${result.kpi.savingsPct}%）`}
          accent="#06cfbe"
        />
        <ValueKpiCard
          icon={<Users className="h-3.5 w-3.5" />}
          label="人均贡献价值"
          value={fmtMoney(result.kpi.perCapita, sym)}
          sub={`按原价计算，共 ${result.kpi.memberCount} 人`}
          accent="#54a0ff"
        />
        <ValueKpiCard
          icon={<TrendingUp className="h-3.5 w-3.5" />}
          label="近90天新增价值"
          value={fmtMoney(result.kpi.new90Original, sym)}
          sub="最近 90 天入库原价合计"
          accent="#ff9f43"
        />
        <ValueKpiCard
          icon={<Clock className="h-3.5 w-3.5" />}
          label="平均性价比"
          value={`${sym}${result.kpi.costPerHour}/h`}
          sub={`实付 ÷ 总游玩 ${result.kpi.totalPlaytimeHours}h`}
          accent="#a78bfa"
        />
      </div>

      {/* 趋势图 + 散点图 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ScrollReveal>
          <ValueTrendChart result={result} trendMode={trendMode} onModeChange={setTrendMode} />
        </ScrollReveal>
        <ScrollReveal delay={0.1}>
          <PricePlaytimeScatter result={result} />
        </ScrollReveal>
      </div>

      {/* 热力图 + 成员贡献 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ScrollReveal delay={0.2}>
          <PriceTierHeatmap result={result} />
        </ScrollReveal>
        <ScrollReveal delay={0.3}>
          <MemberValueContribution result={result} />
        </ScrollReveal>
      </div>

      {/* 底部操作栏 */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {valueData && (
            <>
              数据更新于 {new Date(valueData.fetchedAt).toLocaleString('zh-CN')}
              {' · '}覆盖 {Object.keys(valueData.priceData).length} 款价格 / {Object.keys(valueData.playtimeData).length} 款时长
            </>
          )}
        </p>
        <Button onClick={() => loadData(true)} variant="outline" size="sm" disabled={loading}>
          {loading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
          刷新价值数据
        </Button>
      </div>
    </div>
  );
}
