/**
 * 应用状态页面
 *
 * 展示 Steam 本地运行状态、库目录、统计信息、运行中/本地应用列表。
 * 数据来源：appStatusStore（监听 Rust 后端推送的运行应用事件）。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, HardDrive, FolderOpen, Gamepad2, Clock, RefreshCw,
  CheckCircle2, XCircle, Play, Search, ChevronDown, ChevronUp,
  Monitor, Database, Zap, TrendingUp, CalendarDays,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactECharts from 'echarts-for-react';
import { cn } from '../../lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { ScrollArea } from '../../components/ui/scroll-area';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../components/ui/collapsible';
import { TrendChartCard } from '../../components/charts/TrendChartCard';
import { useAppStatusStore } from '../../store/appStatusStore';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { ScrollReveal } from '../../components/animations';
import { isTauri, getTauriInvoke } from '../../lib/tauri';
import type { LocalGame } from '../../types/app-status';

// ═══ 工具函数 ═══

/** 格式化字节大小 */
function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i > 1 ? 1 : 0)} ${units[i]}`;
}

/** 格式化时长（秒 → 紧凑格式） */
function formatDurationCompact(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h`;
}

/** 格式化时间戳 */
function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ═══ 子组件 ═══

/** Steam 运行状态卡片 */
function SteamStatusCard() {
  const { localStatus, refreshStatus, lastSyncAt } = useAppStatusStore();
  const reducedMotion = useReducedMotion();

  const isRunning = localStatus?.isRunning ?? false;
  const pid = localStatus?.pid;
  const steamPath = localStatus?.steamPath;
  const activeUser = localStatus?.activeUser;
  const dllPath = localStatus?.steamClientDllPath;
  const dll64Path = localStatus?.steamClientDll64Path;

  return (
    <Card className="relative overflow-hidden">
      <div className={cn(
        'absolute inset-x-0 top-0 h-1',
        isRunning ? 'bg-gradient-to-r from-emerald-500 to-cyan-500' : 'bg-gradient-to-r from-slate-500 to-slate-600'
      )} />
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Monitor size={18} className={isRunning ? 'text-emerald-400' : 'text-slate-400'} />
            <CardTitle className="text-base">Steam 客户端</CardTitle>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refreshStatus()}
            className="h-8 px-2"
          >
            <RefreshCw size={14} className="mr-1" />
            刷新
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* 运行状态 */}
        <div className="flex items-center gap-3">
          <motion.div
            animate={reducedMotion ? undefined : { scale: isRunning ? [1, 1.1, 1] : 1 }}
            transition={{ duration: 0.3, repeat: isRunning ? Infinity : 0, repeatDelay: 2 }}
          >
            {isRunning ? (
              <Badge variant="default" className="bg-emerald-500/15 text-emerald-400 border-emerald-500/25">
                <CheckCircle2 size={12} className="mr-1" />
                运行中
              </Badge>
            ) : (
              <Badge variant="outline" className="text-slate-400">
                <XCircle size={12} className="mr-1" />
                未运行
              </Badge>
            )}
          </motion.div>
          {pid && (
            <span className="text-xs text-muted-foreground">PID: {pid}</span>
          )}
        </div>

        {/* 安装路径 */}
        {steamPath && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">安装路径</p>
            <p className="text-sm font-mono truncate">{steamPath}</p>
          </div>
        )}

        {/* DLL 路径 */}
        {(dllPath || dll64Path) && (
          <Collapsible>
            <CollapsibleTrigger className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <ChevronDown size={12} />
              DLL 路径
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-1 pt-2">
              {dllPath && (
                <p className="text-xs font-mono truncate text-muted-foreground">
                  32-bit: {dllPath}
                </p>
              )}
              {dll64Path && (
                <p className="text-xs font-mono truncate text-muted-foreground">
                  64-bit: {dll64Path}
                </p>
              )}
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* 当前用户 */}
        {activeUser && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">当前用户</p>
            <p className="text-sm font-mono">{activeUser}</p>
          </div>
        )}

        {/* 最后同步时间 */}
        {lastSyncAt && (
          <p className="text-xs text-muted-foreground/60 pt-2">
            最后更新: {formatTimestamp(lastSyncAt)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** 库文件夹卡片 */
function LibraryFoldersCard() {
  const { localStatus } = useAppStatusStore();
  const folders = localStatus?.libraryFolders ?? [];

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <FolderOpen size={18} className="text-cyan-400" />
          <CardTitle className="text-base">库文件夹</CardTitle>
          <Badge variant="outline" className="ml-auto">{folders.length}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <ScrollArea className="max-h-[200px]">
          <div className="space-y-2">
            {folders.map((folder, index) => (
              <div
                key={folder}
                className="flex items-center gap-2 p-2 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
              >
                <HardDrive size={14} className="text-muted-foreground" />
                <span className="text-sm font-mono truncate flex-1">{folder}</span>
                <Badge variant="outline" className="text-xs">#{index + 1}</Badge>
              </div>
            ))}
            {folders.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                {isTauri() ? '未检测到库文件夹' : '仅在 Tauri 环境下可用'}
              </p>
            )}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

// ═══ 统计趋势配置（类似消费分析的频率切换） ═══

type StatsTrendMode = 'week' | 'month' | 'quarter' | 'halfyear' | 'all';

const STATS_TREND_OPTIONS: { value: StatsTrendMode; label: string; days: number }[] = [
  { value: 'week', label: '周', days: 7 },
  { value: 'month', label: '月', days: 30 },
  { value: 'quarter', label: '季', days: 90 },
  { value: 'halfyear', label: '半年', days: 180 },
  // 全部:传一个大值(~273 年),后端 SQL 是 `event_time >= now - days * 86400`,
  // 99999 一定能覆盖所有历史;前端按月聚合后只显示有事件的月份
  { value: 'all', label: '全部', days: 99999 },
];

/** 趋势点（与后端 TrendPoint 对应） */
interface TrendPointLite {
  time: number;
  value: number;
}

/** 把日期(Unix 秒)按 mode 归桶为 YYYY-MM-DD / YYYY-Www / YYYY-MM */
function bucketKey(time: number, mode: StatsTrendMode): string {
  const d = new Date(time * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (mode === 'week') {
    const start = new Date(y, 0, 1);
    const dayOfYear = Math.floor((d.getTime() - start.getTime()) / 86_400_000);
    const week = Math.floor(dayOfYear / 7) + 1;
    return `${y}-W${String(week).padStart(2, '0')}`;
  }
  if (mode === 'month' || mode === 'quarter' || mode === 'halfyear' || mode === 'all') {
    return `${y}-${m}`;
  }
  return `${y}-${m}-${day}`;
}

/** 格式化桶 key 为可读标签 */
function formatBucketLabel(key: string, mode: StatsTrendMode): string {
  if (mode === 'week') return key;
  const [, m] = key.split('-');
  return `${parseInt(m)}月`;
}

/** 统计信息卡片(含累计已安装数趋势图) */
function StatsCard() {
  const { localStatus, localAppsSummary, scanning, scanLocalApps, getTodayPlaytime, getWeekPlaytime, lastSyncAt } = useAppStatusStore();
  const reducedMotion = useReducedMotion();

  // 获取今日/本周游玩时长（异步）
  const [todayPlaytime, setTodayPlaytime] = useState(0);
  const [weekPlaytime, setWeekPlaytime] = useState(0);

  useEffect(() => {
    getTodayPlaytime().then(setTodayPlaytime);
    getWeekPlaytime().then(setWeekPlaytime);
  }, [lastSyncAt]); // lastSyncAt 变化时重新获取（会话记录写入后会更新）

  // ── 趋势图状态 ──
  const [statsTrendMode, setStatsTrendMode] = useState<StatsTrendMode>('month');
  const [trendPoints, setTrendPoints] = useState<TrendPointLite[]>([]);
  const [trendLoading, setTrendLoading] = useState(false);

  const loadTrend = useCallback(async (days: number) => {
    if (!isTauri()) {
      setTrendPoints([]);
      return;
    }
    const invoke = await getTauriInvoke();
    if (!invoke) return;
    setTrendLoading(true);
    try {
      const data = (await invoke('db_get_install_trend', { days })) as TrendPointLite[];
      setTrendPoints(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('[StatsCard] 加载安装趋势失败:', err);
      setTrendPoints([]);
    } finally {
      setTrendLoading(false);
    }
  }, []);

  useEffect(() => {
    const opt = STATS_TREND_OPTIONS.find(o => o.value === statsTrendMode);
    if (opt) loadTrend(opt.days);
  }, [statsTrendMode, loadTrend, lastSyncAt]);

  // 累计求和(后端返回的是每日 delta,前端折算成"到今天为止的累计已安装数")
  const trendSeries = useMemo(() => {
    if (trendPoints.length === 0) {
      return { labels: [] as string[], values: [] as number[] };
    }
    // 按桶聚合 delta
    const buckets = new Map<string, number>();
    for (const p of trendPoints) {
      if (typeof p.time !== 'number' || typeof p.value !== 'number') continue;
      const k = bucketKey(p.time, statsTrendMode);
      buckets.set(k, (buckets.get(k) || 0) + p.value);
    }
    const sorted = Array.from(buckets.entries()).sort(([a], [b]) => a.localeCompare(b));
    // 累计求和
    let acc = 0;
    const labels: string[] = [];
    const values: number[] = [];
    for (const [k, v] of sorted) {
      acc += v;
      labels.push(formatBucketLabel(k, statsTrendMode));
      values.push(Math.round(acc * 100) / 100);
    }
    return { labels, values };
  }, [trendPoints, statsTrendMode]);

  // 当前累计已安装 = 最后一次累计值
  const cumulativeInstalled = trendSeries.values.length > 0
    ? trendSeries.values[trendSeries.values.length - 1]
    : 0;

  const trendOption = useMemo(() => {
    const hasData = trendSeries.values.length > 0;
    return {
      tooltip: {
        trigger: 'axis' as const,
        formatter: (params: any) => {
          if (!params || !Array.isArray(params) || params.length === 0) return '';
          const p = params[0];
          return `<div style="font-weight:600;margin-bottom:4px">${p.axisValue}</div>` +
            `<div>累计已安装: <b>${typeof p.value === 'number' ? p.value : 0}</b></div>`;
        },
        backgroundColor: 'rgba(15, 23, 42, 0.95)',
        borderColor: 'rgba(102, 192, 244, 0.3)',
        textStyle: { color: '#f8fafc', fontSize: 12 },
      },
      grid: { left: 8, right: 8, top: 8, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category' as const,
        data: trendSeries.labels,
        axisLine: { lineStyle: { color: '#374151' } },
        axisLabel: {
          color: '#9ca3af',
          fontSize: 10,
          interval: hasData && trendSeries.labels.length > 12 ? Math.floor(trendSeries.labels.length / 8) : 'auto',
        },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value' as const,
        axisLine: { show: false },
        axisLabel: { color: '#9ca3af', fontSize: 10 },
        splitLine: { lineStyle: { color: '#1f2937', type: 'dashed' as const } },
      },
      series: [
        {
          name: '累计已安装',
          type: 'line' as const,
          data: trendSeries.values,
          smooth: true,
          symbol: trendSeries.values.length > 30 ? 'none' : 'circle',
          symbolSize: 5,
          lineStyle: { color: '#06b6d4', width: 2 },
          itemStyle: { color: '#06b6d4' },
          areaStyle: {
            color: {
              type: 'linear' as const,
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(6, 182, 212, 0.3)' },
                { offset: 1, color: 'rgba(6, 182, 212, 0.02)' },
              ],
            },
          },
        },
      ],
    };
  }, [trendSeries]);

  const installedCount = localAppsSummary?.installedCount ?? localStatus?.installedCount ?? 0;
  const totalApps = localAppsSummary?.totalApps ?? localStatus?.totalApps ?? 0;
  const totalSize = localAppsSummary?.totalSizeOnDisk ?? localStatus?.totalSizeOnDisk ?? 0;

  // 当 trend 图加载出来时,用累计已安装数覆盖已安装数(KPI 显示和趋势图一致)
  // trendLoading 时不覆盖,避免闪烁
  const displayInstalled = trendSeries.values.length > 0
    ? Math.max(installedCount, Math.round(cumulativeInstalled))
    : installedCount;

  const stats = [
    {
      icon: Gamepad2,
      label: '已安装',
      value: displayInstalled > 0 ? displayInstalled : '—',
      color: 'text-cyan-400',
      bg: 'bg-cyan-500/15',
    },
    {
      icon: Database,
      label: '总应用',
      value: totalApps > 0 ? totalApps : '—',
      color: 'text-blue-400',
      bg: 'bg-blue-500/15',
    },
    {
      icon: HardDrive,
      label: '总大小',
      value: formatSize(totalSize),
      color: 'text-violet-400',
      bg: 'bg-violet-500/15',
    },
    {
      icon: Clock,
      label: '今日时长',
      value: formatDurationCompact(todayPlaytime),
      color: 'text-emerald-400',
      bg: 'bg-emerald-500/15',
    },
    {
      icon: CalendarDays,
      label: '本周时长',
      value: formatDurationCompact(weekPlaytime),
      color: 'text-teal-400',
      bg: 'bg-teal-500/15',
    },
  ];

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <TrendingUp size={18} className="text-amber-400 shrink-0" />
            <CardTitle className="text-base">统计信息</CardTitle>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => scanLocalApps()}
              disabled={scanning}
              className="h-7 px-2"
            >
              {scanning ? (
                <RefreshCw size={13} className="animate-spin" />
              ) : (
                <Search size={13} />
              )}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 flex flex-col gap-3">
        {/* KPI 卡片网格 */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {stats.map((stat, index) => (
            <motion.div
              key={stat.label}
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: reducedMotion ? 0 : index * 0.03 }}
              whileHover={reducedMotion ? undefined : { y: -2 }}
              className="flex flex-col items-center justify-center p-2 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors min-h-[68px]"
            >
              <div className={cn('flex h-7 w-7 items-center justify-center rounded-md', stat.bg)}>
                <stat.icon size={12} className={stat.color} />
              </div>
              <p className="text-base font-bold mt-1.5 tabular-nums">{stat.value}</p>
              <p className="text-[10px] text-muted-foreground">{stat.label}</p>
            </motion.div>
          ))}
        </div>

        {/* 累计已安装趋势图(参考消费分析的下拉切换) */}
        <div className="flex-1 min-h-0 flex flex-col rounded-lg border border-white/5 bg-white/[0.02] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/5">
            <div className="flex items-center gap-1.5 min-w-0">
              <TrendingUp size={12} className="text-cyan-400 shrink-0" />
              <span className="text-xs font-medium text-foreground/90 truncate">累计已安装趋势</span>
            </div>
            <div className="flex gap-0.5 shrink-0">
              {STATS_TREND_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatsTrendMode(opt.value)}
                  className={cn(
                    'h-6 px-2 rounded text-[10px] font-medium transition-colors',
                    statsTrendMode === opt.value
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-muted-foreground hover:bg-white/5 hover:text-foreground',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 min-h-0 p-2">
            {trendSeries.values.length > 0 ? (
              <ReactECharts
                key={statsTrendMode}
                option={trendOption}
                style={{ height: '100%', minHeight: 140 }}
                notMerge
                opts={{ renderer: 'svg' }}
              />
            ) : (
              <div className="h-full min-h-[140px] flex items-center justify-center text-xs text-muted-foreground">
                {trendLoading ? '加载中…' : '暂无趋势数据,点击"扫描"按钮获取'}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** 运行中的应用卡片 */
function RunningAppsCard() {
  const { runningApps, activeSessions } = useAppStatusStore();
  const reducedMotion = useReducedMotion();

  const hasRunningApps = runningApps.length > 0;

  // 每秒刷新一次以更新运行时长显示
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!hasRunningApps) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [hasRunningApps]);

  return (
    <Card className={cn(
      'transition-all duration-300',
      hasRunningApps && 'border-emerald-500/25 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
    )}>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <motion.div
            animate={reducedMotion ? undefined : hasRunningApps ? { scale: [1, 1.15, 1] } : undefined}
            transition={{ duration: 0.5, repeat: hasRunningApps ? Infinity : 0, repeatDelay: 1.5 }}
          >
            <Play size={18} className={hasRunningApps ? 'text-emerald-400' : 'text-slate-400'} />
          </motion.div>
          <CardTitle className="text-base">运行中的应用</CardTitle>
          <Badge variant={hasRunningApps ? 'default' : 'outline'} className={cn(
            'ml-auto',
            hasRunningApps && 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
          )}>
            {runningApps.length}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <AnimatePresence mode="popLayout">
          {runningApps.length > 0 ? (
            <div className="space-y-2">
              {runningApps.map((app) => {
                const session = activeSessions.get(app.appId);
                const elapsed = session ? Math.floor((Date.now() - session.startTime) / 1000) : 0;

                return (
                  <motion.div
                    key={app.appId}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="flex items-center gap-3 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/20">
                      <Gamepad2 size={16} className="text-emerald-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{app.name || `App ${app.appId}`}</p>
                      <p className="text-xs text-muted-foreground">AppID: {app.appId}</p>
                    </div>
                    {elapsed > 0 && (
                      <div className="text-right">
                        <p className="text-sm font-mono text-emerald-400">{formatDurationCompact(elapsed)}</p>
                        <p className="text-xs text-muted-foreground">运行时长</p>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center justify-center py-8 text-muted-foreground"
            >
              <Zap size={24} className="mb-2 opacity-50" />
              <p className="text-sm">当前没有运行中的应用</p>
            </motion.div>
          )}
        </AnimatePresence>
      </CardContent>
    </Card>
  );
}

/** 本地应用列表卡片 */
function LocalAppsCard() {
  const { localApps, scanning } = useAppStatusStore();
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');

  // 筛选后的应用列表
  const filteredApps = useMemo(() => {
    if (!search) return localApps.slice(0, expanded ? undefined : 10);
    const searchLower = search.toLowerCase();
    return localApps
      .filter((app) => app.name.toLowerCase().includes(searchLower))
      .slice(0, expanded ? undefined : 10);
  }, [localApps, search, expanded]);

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gamepad2 size={18} className="text-cyan-400" />
            <CardTitle className="text-base">本地应用</CardTitle>
            <Badge variant="outline" className="ml-2">{localApps.length}</Badge>
          </div>
          {localApps.length > 10 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setExpanded(!expanded)}
              className="h-8 px-2"
            >
              {expanded ? (
                <ChevronUp size={14} className="mr-1" />
              ) : (
                <ChevronDown size={14} className="mr-1" />
              )}
              {expanded ? '收起' : '展开全部'}
            </Button>
          )}
        </div>
        <CardDescription>
          {scanning ? '正在扫描...' : `共 ${localApps.length} 个应用`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 flex flex-col">
        {/* 搜索框 */}
        {localApps.length > 10 && (
          <div className="relative mb-3">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索应用..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-muted/50 border border-border/50 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
          </div>
        )}

        <ScrollArea className="flex-1 min-h-0">
          <div className="space-y-1 pr-3">
            {filteredApps.map((app) => (
              <LocalAppItem key={app.appId} app={app} />
            ))}
            {filteredApps.length === 0 && !scanning && (
              <p className="text-sm text-muted-foreground text-center py-4">
                {search ? '未找到匹配的应用' : '点击"扫描"按钮获取本地应用'}
              </p>
            )}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

/** 单个本地应用项 */
function LocalAppItem({ app }: { app: LocalGame }) {
  return (
    <div className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/30 transition-colors group">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted/50">
        <Gamepad2 size={14} className="text-muted-foreground group-hover:text-foreground transition-colors" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate">{app.name}</p>
        <p className="text-xs text-muted-foreground truncate">{app.installDir}</p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-xs font-mono text-muted-foreground">{formatSize(app.sizeOnDisk)}</p>
        {app.isInstalled && (
          <Badge variant="outline" className="text-xs mt-1">已安装</Badge>
        )}
      </div>
    </div>
  );
}

// ═══ 主组件 ═══

export default function AppStatusPage() {
  const { initialize, initialized } = useAppStatusStore();
  const reducedMotion = useReducedMotion();

  // 初始化 store（启动事件监听）
  useEffect(() => {
    if (!initialized) {
      initialize();
    }
    // 清理：组件卸载时销毁事件监听
    return () => {
      // 注意：通常不在这里销毁，因为其他页面可能也需要状态
      // destroy();
    };
  }, [initialize, initialized]);

  return (
    <div className="space-y-6 p-6">
      {/* 页面标题 */}
      <ScrollReveal>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 shadow-lg shadow-emerald-500/20">
            <Activity size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">应用状态</h1>
            <p className="text-sm text-muted-foreground">
              Steam 本地运行状态与游戏库监控
            </p>
          </div>
        </div>
      </ScrollReveal>

      {/* 主内容区 - 上部：Steam 状态 + 库文件夹 */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 左侧：Steam 状态 */}
        <ScrollReveal delay={reducedMotion ? 0 : 0.1}>
          <SteamStatusCard />
        </ScrollReveal>

        {/* 右侧：库文件夹 */}
        <ScrollReveal delay={reducedMotion ? 0 : 0.15}>
          <LibraryFoldersCard />
        </ScrollReveal>
      </div>

      {/* 统计信息 + 本地应用列表（左右分栏） */}
      <ScrollReveal delay={reducedMotion ? 0 : 0.2}>
        <div className="grid gap-6 lg:grid-cols-2 items-stretch">
          <StatsCard />
          <LocalAppsCard />
        </div>
      </ScrollReveal>

      {/* 趋势图表 */}
      <ScrollReveal delay={reducedMotion ? 0 : 0.25}>
        <TrendChartCard />
      </ScrollReveal>

      {/* 运行中的应用 */}
      <ScrollReveal delay={reducedMotion ? 0 : 0.3}>
        <RunningAppsCard />
      </ScrollReveal>

      {/* 非 Tauri 环境提示 */}
      {!isTauri() && (
        <Card className="border-amber-500/25 bg-amber-500/5">
          <CardContent className="flex items-center gap-3 py-4">
            <Zap size={18} className="text-amber-400" />
            <p className="text-sm text-amber-400">
              当前运行在浏览器环境，本地 Steam 状态监控功能仅在 Tauri 桌面应用中可用。
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}