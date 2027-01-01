/**
 * 游戏时长统计页面
 *
 * 使用统一时长数据：API历史时长 + 本地实时增量
 */

import { useEffect, useState, useCallback } from 'react';
import ReactECharts from 'echarts-for-react';
import { RefreshCw, Cloud, Monitor, Combine, Download } from 'lucide-react';
import { usePlaytimeStore, type TotalPlaytimeStats, type PlaytimeDataSource } from '../../store/playtimeStore';
import { useSettingsStore } from '../../store';
import { getSteamClient } from '../../services';
import { isTauri, getTauriInvoke } from '../../lib/tauri';
import {
  createDistributionPieOption,
  createDailyBarOption,
  createTrendLineOption,
  type DistributionItem,
  type DailyItem,
} from '../../components/charts/playtime-charts';

type TimeRange = '7d' | '30d' | 'all';

/** 数据源视图选项 */
const PLAYTIME_VIEW_OPTIONS: { value: PlaytimeDataSource; label: string; icon: typeof Monitor }[] = [
  { value: 'total', label: '总时长', icon: Combine },
  { value: 'api', label: '远端时长', icon: Cloud },
  { value: 'local', label: '本地时长', icon: Monitor },
];

export default function PlaytimeStatsPage() {
  const { hydrated, reload, getTopDistribution, getDailyStats, getTotalStats, loadingFromBackend } = usePlaytimeStore();
  const { settings } = useSettingsStore();
  const steamId = settings?.steam?.steamId || '';
  const [timeRange, setTimeRange] = useState<TimeRange>('30d');
  const [playtimeView, setPlaytimeView] = useState<PlaytimeDataSource>('total');
  const [distribution, setDistribution] = useState<DistributionItem[]>([]);
  const [dailyStats, setDailyStats] = useState<DailyItem[]>([]);
  const [totalStats, setTotalStats] = useState<TotalPlaytimeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingRemote, setSyncingRemote] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');

  /** 从 Steam API 拉取远端时长并批量写入后端 SQLite */
  const handleSyncRemotePlaytime = useCallback(async () => {
    if (!steamId || syncingRemote) return;
    setSyncingRemote(true);
    setSyncMsg('正在连接 Steam API...');
    try {
      // 0. 初始化 SteamClient（从 settingsStore 直接读取最新 apiKey，避免闭包过期）
      let client = getSteamClient();
      if (!client) {
        const { settings: currentSettings } = useSettingsStore.getState();
        const apiKey = currentSettings?.steam?.apiKey || '';
        if (apiKey && steamId) {
          client = getSteamClient({ apiKey, steamId });
        }
      }
      if (!client) {
        setSyncMsg('❌ 请在设置中配置 Steam API Key');
        return;
      }

      // 1. 通过 Steam Web API 获取拥有游戏列表（含 playtime_forever）
      const ownedGames = await client.getOwnedGames();
      console.info(`[PlaytimeStats] Steam API 返回 ${ownedGames.length} 款游戏`);

      const gamesWithPlaytime = ownedGames.filter(g => (g.playtime_forever ?? 0) > 0);
      setSyncMsg(`获取到 ${gamesWithPlaytime.length} 款有游玩时长的游戏，正在同步...`);

      if (gamesWithPlaytime.length === 0) {
        setSyncMsg('没有有游玩时长的游戏');
        return;
      }

      // 2. 构造批量同步 payload
      const batchPayload = gamesWithPlaytime.map(g => ({
        appId: g.appid,
        appName: g.name || `App ${g.appid}`,
        apiPlaytime: g.playtime_forever,
      }));

      // 3. 批量写入后端 SQLite
      if (isTauri()) {
        const invoke = await getTauriInvoke();
        if (invoke) {
          try {
            const syncedCount = await invoke('db_sync_api_playtime_batch', {
              steamId,
              games: batchPayload,
            }) as number;
            setSyncMsg(`✅ 已同步 ${syncedCount} 款游戏远端时长`);
          } catch (_) {
            // 降级：逐条同步
            let syncedCount = 0;
            for (const g of batchPayload) {
              try {
                await invoke('db_sync_api_playtime', { steamId, appId: g.appId, appName: g.appName, apiPlaytime: g.apiPlaytime });
                syncedCount++;
              } catch { /* skip individual failures */ }
            }
            setSyncMsg(`✅ 已同步 ${syncedCount} 款游戏远端时长（降级逐条模式）`);
          }
        }
      } else {
        // 非 Tauri 模式：直接写入 IndexedDB 的 playtime 表
        const { getDB } = await import('../../db/database');
        const db = getDB();
        for (const g of batchPayload) {
          await db.playtime.put({
            appId: g.appId,
            name: g.appName,
            foreverMinutes: g.apiPlaytime,
            twoWeeksMinutes: 0,
            foreverHours: (g.apiPlaytime / 60),
            twoWeeksHours: 0,
            lastPlayedTimestamp: Date.now(),
            lastPlayedDate: null,
            recordDate: new Date().toISOString().slice(0, 10),
            updatedAt: Date.now(),
            source: 'steam-api' as const,
          });
        }
        setSyncMsg(`✅ 已缓存 ${batchPayload.length} 款游戏远端时长`);
      }

      // 4. 重新从后端加载数据
      await reload(steamId);
    } catch (err) {
      console.error('[PlaytimeStats] 同步远端时长失败:', err);
      setSyncMsg(`❌ 同步失败: ${err instanceof Error ? err.message : '网络错误'}`);
    } finally {
      setSyncingRemote(false);
      // 3 秒后清除提示
      setTimeout(() => setSyncMsg(''), 3000);
    }
  }, [steamId, syncingRemote, reload]);

  // 每次进入页面强制从后端重新加载（清缓存 + 重新读取 + 同步到 gameStore）
  useEffect(() => {
    if (steamId) {
      reload(steamId);
    }
  }, [steamId, reload]);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const days = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 365;

        const [dist, daily, stats] = await Promise.all([
          getTopDistribution(10, playtimeView),
          getDailyStats(days),
          steamId ? getTotalStats(steamId) : Promise.resolve(null),
        ]);

        setDistribution(dist);
        setDailyStats(daily);
        setTotalStats(stats);
      } catch (err) {
        console.error('Failed to load playtime stats:', err);
      } finally {
        setLoading(false);
      }
    };

    if (hydrated || loadingFromBackend) {
      loadData();
    }
  }, [hydrated, loadingFromBackend, timeRange, playtimeView, steamId, getTopDistribution, getDailyStats, getTotalStats]);

  const timeRangeOptions: { value: TimeRange; label: string }[] = [
    { value: '7d', label: '最近 7 天' },
    { value: '30d', label: '最近 30 天' },
    { value: 'all', label: '全部' },
  ];

  // 格式化时长（分钟 → 小时）
  const formatHours = (minutes: number) => {
    const hours = minutes / 60;
    if (hours >= 1000) {
      return `${(hours / 1000).toFixed(1)}k`;
    }
    return `${Math.round(hours)}h`;
  };

  return (
    <div className="space-y-6 p-6">
      {/* 页面标题 */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">游戏时长统计</h1>
        <div className="flex items-center gap-3">
          {/* 数据源视图切换 */}
          <div className="flex gap-1 rounded-lg bg-secondary p-1">
            {PLAYTIME_VIEW_OPTIONS.map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.value}
                  onClick={() => setPlaytimeView(option.value)}
                  title={option.label}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors ${
                    playtimeView === option.value
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon size={14} />
                  <span className="hidden sm:inline">{option.label}</span>
                </button>
              );
            })}
          </div>
          <button
            onClick={handleSyncRemotePlaytime}
            disabled={syncingRemote || !steamId}
            title="从 Steam API 拉取远端游戏时长"
            className="flex items-center gap-1.5 rounded-lg border border-border bg-primary/10 px-3 py-1.5 text-sm text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
          >
            <Download size={14} className={syncingRemote ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">同步远端时长</span>
          </button>
          <button
            onClick={() => steamId && reload(steamId)}
            disabled={loading || loadingFromBackend}
            className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading || loadingFromBackend ? 'animate-spin' : ''} />
            刷新数据
          </button>
          <div className="flex gap-1 rounded-lg bg-secondary p-1">
            {timeRangeOptions.map((option) => (
              <button
                key={option.value}
                onClick={() => setTimeRange(option.value)}
                className={`rounded-md px-3 py-1.5 text-sm ${
                  timeRange === option.value
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 同步状态提示 */}
      {syncMsg && (
        <div className={`rounded-lg border px-4 py-2 text-sm ${
          syncMsg.startsWith('✅') 
            ? 'border-green-500/30 bg-green-500/10 text-green-600' 
            : syncMsg.startsWith('❌') 
              ? 'border-red-500/30 bg-red-500/10 text-red-600'
              : 'border-blue-500/30 bg-blue-500/10 text-blue-600'
        }`}>
          {syncMsg}
        </div>
      )}

      {loading || loadingFromBackend ? (
        <div className="flex h-64 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : (
        <>
          {/* 图表网格 */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* 游戏时长分布 */}
            <div className="rounded-lg border border-border bg-card p-4">
              <h2 className="mb-4 text-lg font-semibold text-foreground">游戏时长分布</h2>
              {distribution.length > 0 ? (
                <ReactECharts
                  option={createDistributionPieOption(distribution)}
                  style={{ height: 300 }}
                  opts={{ renderer: 'canvas' }}
                />
              ) : (
                <div className="flex h-64 items-center justify-center text-muted-foreground">
                  暂无数据
                </div>
              )}
            </div>

            {/* 每日游戏时长 */}
            <div className="rounded-lg border border-border bg-card p-4">
              <h2 className="mb-4 text-lg font-semibold text-foreground">每日游戏时长</h2>
              {dailyStats.length > 0 ? (
                <ReactECharts
                  option={createDailyBarOption(dailyStats)}
                  style={{ height: 300 }}
                  opts={{ renderer: 'canvas' }}
                />
              ) : (
                <div className="flex h-64 items-center justify-center text-muted-foreground">
                  暂无数据
                </div>
              )}
            </div>
          </div>

          {/* 游戏时长趋势 */}
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="mb-4 text-lg font-semibold text-foreground">游戏时长趋势</h2>
            {dailyStats.length > 0 ? (
              <ReactECharts
                option={createTrendLineOption(dailyStats)}
                style={{ height: 300 }}
                opts={{ renderer: 'canvas' }}
              />
            ) : (
              <div className="flex h-64 items-center justify-center text-muted-foreground">
                暂无数据
              </div>
            )}
          </div>

          {/* 统计摘要 */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {/* 主时长卡片 - 根据视图动态变化 */}
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">
                {playtimeView === 'api' ? '远端时长' : playtimeView === 'local' ? '本地时长' : '总时长'}
              </p>
              <p className="text-2xl font-bold text-foreground">
                {totalStats ? (
                  playtimeView === 'api'
                    ? formatHours(totalStats.total_api_playtime)
                    : playtimeView === 'local'
                    ? formatHours(totalStats.total_local_playtime)
                    : formatHours(totalStats.total_playtime)
                ) : (
                  `${Math.round(dailyStats.reduce((sum, d) => sum + d.duration, 0) / 3600)} 小时`
                )}
              </p>
              {totalStats && playtimeView === 'total' && (
                <p className="text-xs text-muted-foreground mt-1">
                  远端 {formatHours(totalStats.total_api_playtime)} + 本地 {formatHours(totalStats.total_local_playtime)}
                </p>
              )}
              {totalStats && playtimeView === 'api' && (
                <p className="text-xs text-muted-foreground mt-1">
                  来自 Steam API 同步
                </p>
              )}
              {totalStats && playtimeView === 'local' && (
                <p className="text-xs text-muted-foreground mt-1">
                  本地实时追踪累计
                </p>
              )}
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">已游玩游戏</p>
              <p className="text-2xl font-bold text-foreground">
                {totalStats?.games_played ?? distribution.length}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">本地会话数</p>
              <p className="text-2xl font-bold text-foreground">{dailyStats.length}</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">日均时长</p>
              <p className="text-2xl font-bold text-foreground">
                {dailyStats.length > 0
                  ? `${Math.round(dailyStats.reduce((sum, d) => sum + d.duration, 0) / dailyStats.length / 60)} 分钟`
                  : '—'}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}