/**
 * 趋势图表组件
 *
 * 展示应用安装和使用趋势的折线统计图。
 *
 * 数据加载策略（按优先级）：
 * 1. Tauri 后端 `db_get_combined_trend`（原生 SQLite，权威）
 * 2. Web 端 `usePlaytimeStore` + `useAppStatusStore`（本地 IndexedDB 兜底）
 * 3. 全部为空 → 显示 "—" / "暂无数据"
 */

import { useEffect, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import { TrendingUp, BarChart3, Clock } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { isTauri, getTauriInvoke } from '../../lib/tauri';
import { usePlaytimeStore } from '../../store/playtimeStore';
import { useAppStatusStore } from '../../store/appStatusStore';

// ═══ 类型定义 ═══

interface TrendPoint {
  time: number;
  value: number;
  eventType?: string;
}

interface CombinedTrend {
  installTrend: TrendPoint[];
  usageTrend: TrendPoint[];
  currentInstalled: number;
  totalPlaytime: number;
}

// ═══ 工具函数 ═══

/** 格式化为安全数字（NaN/null/undefined → 0） */
function safeNumber(n: unknown, fallback = 0): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

/** 格式化时长（秒 → 可读格式），对 NaN/null 安全 */
function formatDuration(seconds: unknown): string {
  const s = safeNumber(seconds, NaN);
  if (!Number.isFinite(s) || s < 0) return '—';
  if (s < 60) return `${Math.round(s)}秒`;
  if (s < 3600) return `${Math.floor(s / 60)}分钟`;
  const hours = Math.floor(s / 3600);
  return `${hours}小时`;
}

/** 格式化日期 */
function formatDate(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
  });
}

/** 格式化日期（完整） */
function formatDateFull(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
  });
}

/** 把 YYYY-MM-DD 字符串转成当日 0 点的 Unix 秒 */
function dateStrToUnixSec(dateStr: string): number {
  // dateStr 形如 '2026-07-11'
  const t = Date.parse(`${dateStr}T00:00:00Z`);
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

// ═══ 子组件 ═══

/** 安装趋势图表 */
function InstallTrendChart({ data }: { data: TrendPoint[] }) {
  useReducedMotion();

  // 计算累计安装数
  const cumulativeData = data.reduce((acc, point, index) => {
    const prevValue = index > 0 ? acc[index - 1].value : 0;
    acc.push({ time: point.time, value: prevValue + point.value });
    return acc;
  }, [] as TrendPoint[]);

  const option = {
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const point = params[0];
        return `${formatDateFull(point.data[0])}<br/>变化: ${point.data[1]} 个`;
      },
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '3%',
      top: '10%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      data: cumulativeData.map(p => formatDate(p.time)),
      axisLine: { lineStyle: { color: '#374151' } },
      axisLabel: { color: '#9ca3af', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisLabel: { color: '#9ca3af', fontSize: 11 },
      splitLine: { lineStyle: { color: '#1f2937' } },
    },
    series: [
      {
        type: 'line',
        data: cumulativeData.map(p => [formatDate(p.time), p.value]),
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { color: '#06b6d4', width: 2 },
        itemStyle: { color: '#06b6d4' },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(6, 182, 212, 0.3)' },
              { offset: 1, color: 'rgba(6, 182, 212, 0.05)' },
            ],
          },
        },
      },
    ],
  };

  return (
    <ReactECharts
      option={option}
      style={{ height: '200px' }}
      opts={{ renderer: 'svg' }}
      notMerge={true}
      lazyUpdate={true}
    />
  );
}

/** 使用趋势图表（游玩时长） */
function UsageTrendChart({ data }: { data: TrendPoint[] }) {
  useReducedMotion();

  // 转换为小时
  const hoursData = data.map(p => ({ time: p.time, value: Math.round(p.value / 3600) }));

  const option = {
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const point = params[0];
        return `${formatDateFull(point.data[0])}<br/>游玩: ${point.data[1]} 小时`;
      },
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '3%',
      top: '10%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      data: hoursData.map(p => formatDate(p.time)),
      axisLine: { lineStyle: { color: '#374151' } },
      axisLabel: { color: '#9ca3af', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '小时',
      nameTextStyle: { color: '#9ca3af', fontSize: 11 },
      axisLine: { show: false },
      axisLabel: { color: '#9ca3af', fontSize: 11 },
      splitLine: { lineStyle: { color: '#1f2937' } },
    },
    series: [
      {
        type: 'bar',
        data: hoursData.map(p => [formatDate(p.time), p.value]),
        barWidth: '60%',
        itemStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: '#10b981' },
              { offset: 1, color: '#059669' },
            ],
          },
          borderRadius: [4, 4, 0, 0],
        },
      },
    ],
  };

  return (
    <ReactECharts
      option={option}
      style={{ height: '200px' }}
      opts={{ renderer: 'svg' }}
      notMerge={true}
      lazyUpdate={true}
    />
  );
}

// ═══ 主组件 ═══

export function TrendChartCard() {
  const [trendData, setTrendData] = useState<CombinedTrend | null>(null);
  const [loading, setLoading] = useState(false);
  const [days, setDays] = useState(30);
  useReducedMotion();

  // 订阅本地 store（web 兜底数据源）
  const getPlaytimeDailyStats = usePlaytimeStore(s => s.getDailyStats);
  const installedCount = useAppStatusStore(s => s.localStatus?.installedCount ?? 0);

  /** 从 web 端 store 构造趋势数据（兜底） */
  const buildFromWebStore = async (): Promise<CombinedTrend> => {
    const dailyStats = await getPlaytimeDailyStats(days).catch(() => [] as { date: string; duration: number }[]);

    // 游玩时长趋势：dailyStats 转 TrendPoint
    const usageTrend: TrendPoint[] = dailyStats.map(d => ({
      time: dateStrToUnixSec(d.date),
      value: safeNumber(d.duration),
    }));

    // 总游玩时长
    const totalPlaytime = dailyStats.reduce((s, d) => s + safeNumber(d.duration), 0);

    // 安装趋势：web 端没有完整历史，用 installedCount 单点占位（前端可识别为常量）
    // 这样至少能展示「当前已安装」KPI 卡片
    const installTrend: TrendPoint[] = installedCount > 0
      ? [{ time: Math.floor(Date.now() / 1000), value: installedCount, eventType: 'current' }]
      : [];

    return {
      installTrend,
      usageTrend,
      currentInstalled: installedCount,
      totalPlaytime,
    };
  };

  const fetchTrendData = async () => {
    setLoading(true);
    try {
      // 1) 优先 Tauri 后端（权威数据）
      if (isTauri()) {
        const invoke = await getTauriInvoke();
        if (invoke) {
          try {
            const data = await invoke('db_get_combined_trend', { days }) as CombinedTrend;
            // 后端可能返回的字段做 NaN 防御
            setTrendData({
              installTrend: Array.isArray(data?.installTrend) ? data.installTrend : [],
              usageTrend: Array.isArray(data?.usageTrend) ? data.usageTrend : [],
              currentInstalled: safeNumber(data?.currentInstalled, 0),
              totalPlaytime: safeNumber(data?.totalPlaytime, 0),
            });
            return;
          } catch (err) {
            console.warn('[TrendChartCard] Tauri 后端获取失败,降级到 web store:', err);
          }
        }
      }

      // 2) Web 端 store 兜底
      const data = await buildFromWebStore();
      setTrendData(data);
    } catch (err) {
      console.error('[TrendChartCard] 获取趋势数据失败:', err);
      // 失败时给一个空对象,避免 null 引用
      setTrendData({ installTrend: [], usageTrend: [], currentInstalled: 0, totalPlaytime: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrendData();
  }, [days]);

  // 如果没有数据，显示空状态
  const hasInstallData = trendData?.installTrend && trendData.installTrend.length > 0;
  const hasUsageData = trendData?.usageTrend && trendData.usageTrend.length > 0;
  // 安全取数字,避免 NaN/null 显示
  const currentInstalledDisplay = trendData ? safeNumber(trendData.currentInstalled, 0) : 0;
  const totalPlaytimeDisplay = trendData ? safeNumber(trendData.totalPlaytime, NaN) : NaN;
  const hasAnyData = trendData !== null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 size={18} className="text-violet-400" />
            <CardTitle className="text-base">趋势统计</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            {/* 时间范围选择 */}
            <div className="flex gap-1">
              {[7, 14, 30].map((d) => (
                <Button
                  key={d}
                  variant={days === d ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setDays(d)}
                  className="h-7 px-2 text-xs"
                >
                  {d === 7 ? '7天' : d === 14 ? '14天' : '30天'}
                </Button>
              ))}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={fetchTrendData}
              disabled={loading}
              className="h-7 px-2"
            >
              {loading ? '...' : '刷新'}
            </Button>
          </div>
        </div>
        <CardDescription>
          应用安装变化与游玩时长趋势
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* 汇总数据 */}
        {hasAnyData && (
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="flex items-center gap-2 p-2 rounded-lg bg-cyan-500/10">
              <TrendingUp size={14} className="text-cyan-400" />
              <div>
                <p className="text-xs text-muted-foreground">当前已安装</p>
                <p className="text-lg font-bold text-cyan-400 tabular-nums">
                  {currentInstalledDisplay > 0 ? currentInstalledDisplay : '—'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 p-2 rounded-lg bg-emerald-500/10">
              <Clock size={14} className="text-emerald-400" />
              <div>
                <p className="text-xs text-muted-foreground">总游玩时长</p>
                <p className="text-lg font-bold text-emerald-400 tabular-nums">
                  {formatDuration(totalPlaytimeDisplay)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 图表区域 */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* 安装趋势 */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-cyan-400 border-cyan-400/25">
                安装趋势
              </Badge>
              {hasInstallData && (
                <span className="text-xs text-muted-foreground">
                  {trendData!.installTrend.length} 个数据点
                </span>
              )}
            </div>
            {hasInstallData ? (
              <InstallTrendChart data={trendData!.installTrend} />
            ) : (
              <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm bg-muted/20 rounded-lg">
                暂无安装历史数据
              </div>
            )}
          </div>

          {/* 使用趋势 */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-emerald-400 border-emerald-400/25">
                游玩时长
              </Badge>
              {hasUsageData && (
                <span className="text-xs text-muted-foreground">
                  {trendData!.usageTrend.length} 个数据点
                </span>
              )}
            </div>
            {hasUsageData ? (
              <UsageTrendChart data={trendData!.usageTrend} />
            ) : (
              <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm bg-muted/20 rounded-lg">
                暂无游玩时长数据
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default TrendChartCard;