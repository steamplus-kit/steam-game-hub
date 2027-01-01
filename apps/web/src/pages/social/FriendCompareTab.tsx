/**
 * 好友游戏库对比标签页
 *
 * 功能：
 * 1. 选择好友进行游戏库对比
 * 2. 多维度对比分析（游戏重叠度、价值对比、时长对比）
 * 3. 可视化图表展示（饼图、柱状图、分布图）
 * 4. 共同/独有游戏列表展示
 */

import { useState, useCallback, useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useGameStore, usePriceStore, useFriendsStore, useSettingsStore, usePlaytimeStore } from '@/store';
import { getSteamClient } from '@/services';
import type { SteamClient } from '@/services';
import { cn } from '@/lib/utils';
import {
  Users,
  Search,
  Gamepad2,
  Clock,
  DollarSign,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowLeftRight,
  Layers,
  BarChart3,
  ExternalLink,
} from 'lucide-react';
import {
  fetchFriendGameLibrary,
  compareGameLibraries,
  formatPrice,
  formatPlaytime,
  formatPercent,
  clearCompareCache,
  type CompareResult,
  type ComparedGame,
} from '@/services/friend-compare-service';

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════商店链接 ═══════════════════════════

function buildGameUrl(appid: number): string {
  return `https://store.steampowered.com/app/${appid}`;
}

function buildHeaderImage(appid: number): string {
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`;
}

// ═══════════════════════════════════════════════════════
// 子组件：好友选择器
// ═══════════════════════════════════════════════════════

interface FriendSelectorProps {
  onSelect: (steamid: string, displayName: string) => void;
  selectedSteamid: string | null;
  disabled: boolean;
}

function FriendSelector({ onSelect, selectedSteamid, disabled }: FriendSelectorProps) {
  const { friends } = useFriendsStore();
  const [searchQuery, setSearchQuery] = useState('');

  const filteredFriends = useMemo(() => {
    if (!searchQuery.trim()) return friends;
    const q = searchQuery.toLowerCase();
    return friends.filter(
      (f) =>
        f.name?.toLowerCase().includes(q) ||
        f.steamid?.includes(q),
    );
  }, [friends, searchQuery]);

  return (
    <div className="flex flex-col flex-1 min-h-0 space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="搜索好友昵称或 Steam ID..."
          className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      {friends.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
          <Users className="mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">暂无好友数据，请先同步好友列表</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto min-h-0 max-h-[50vh] md:max-h-none rounded-lg border border-border">
          {filteredFriends.length === 0 ? (
            <div className="p-4 text-center text-sm text-muted-foreground">没有匹配的好友</div>
          ) : (
            <div className="divide-y divide-border">
              {filteredFriends.slice(0, 50).map((friend) => (
                <button
                  key={friend.steamid}
                  onClick={() => onSelect(friend.steamid, friend.name || `玩家 ${friend.steamid.slice(-6)}`)}
                  disabled={disabled}
                  className={cn(
                    'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent',
                    selectedSteamid === friend.steamid && 'bg-primary/10 border-l-2 border-primary',
                    disabled && 'opacity-50 cursor-not-allowed',
                  )}
                >
                  <img
                    src={friend.avatar}
                    alt=""
                    className="h-8 w-8 rounded-full"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '';
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {friend.name || `玩家 ${friend.steamid.slice(-6)}`}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{friend.steamid}</p>
                  </div>
                  {selectedSteamid === friend.steamid && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 子组件：对比统计卡片
// ═══════════════════════════════════════════════════════

function StatCard({
  label,
  value,
  icon: Icon,
  color,
  subValue,
}: {
  label: string;
  value: string | number;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;
  subValue?: string;
}) {
  return (
    <div className="card-hover flex items-center gap-3 rounded-xl border border-border bg-card p-3">
      <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', color)}>
        <Icon size={18} />
      </div>
      <div>
        <p className="text-lg font-bold">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
        {subValue && <p className="text-xs text-muted-foreground">{subValue}</p>}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 子组件：游戏列表
// ═══════════════════════════════════════════════════════

type GameListType = 'shared' | 'myOnly' | 'friendOnly';

function GameList({
  games,
  type,
  myName,
  friendName,
}: {
  games: ComparedGame[];
  type: GameListType;
  myName: string;
  friendName: string;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'playtime' | 'price'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const pageSize = 20;
  const [page, setPage] = useState(1);

  const filteredGames = useMemo(() => {
    let result = [...games];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((g) => g.name.toLowerCase().includes(q));
    }
    result.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortBy === 'playtime') cmp = a.myPlaytime - b.myPlaytime;
      else if (sortBy === 'price') cmp = a.price - b.price;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return result;
  }, [games, searchQuery, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredGames.length / pageSize));
  const pagedGames = filteredGames.slice((page - 1) * pageSize, page * pageSize);

  const borderColor =
    type === 'shared' ? 'border-emerald-500' : type === 'myOnly' ? 'border-blue-500' : 'border-amber-500';
  const bgColor =
    type === 'shared' ? 'bg-emerald-500/5' : type === 'myOnly' ? 'bg-blue-500/5' : 'bg-amber-500/5';

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="搜索游戏..."
            className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'name' | 'playtime' | 'price')}
          className="h-9 rounded-lg border border-border bg-background px-2 text-sm"
        >
          <option value="name">按名称</option>
          <option value="playtime">按时长</option>
          <option value="price">按价格</option>
        </select>
        <button
          onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-border hover:bg-accent"
        >
          {sortDir === 'asc' ? '↑' : '↓'}
        </button>
      </div>

      <p className="text-xs text-muted-foreground">共 {filteredGames.length} 款游戏</p>

      {filteredGames.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
          <Gamepad2 className="mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {searchQuery ? '没有匹配的游戏' : '暂无游戏'}
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {pagedGames.map((game) => (
              <div
                key={game.appid}
                className={cn(
                  'flex items-center gap-3 rounded-lg border-l-[3px] p-2.5 transition-colors hover:bg-accent',
                  borderColor,
                  bgColor,
                )}
              >
                <img
                  src={buildHeaderImage(game.appid)}
                  alt=""
                  className="h-10 w-16 rounded object-cover"
                  loading="lazy"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                />
                <div className="min-w-0 flex-1">
                  <a
                    href={buildGameUrl(game.appid)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 truncate text-sm font-medium hover:text-primary"
                  >
                    {game.name}
                    <ExternalLink size={11} className="shrink-0 opacity-50" />
                  </a>
                  <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
                    {type === 'shared' && (
                      <>
                        <span>
                          我: {formatPlaytime(game.myPlaytime)}
                        </span>
                        <span className="text-border">|</span>
                        <span>
                          {friendName}: {formatPlaytime(game.friendPlaytime)}
                        </span>
                        {game.playtimeDiff !== 0 && (
                          <span
                            className={cn(
                              'font-medium',
                              game.playtimeDiff > 0 ? 'text-emerald-500' : 'text-amber-500',
                            )}
                          >
                            {game.playtimeDiff > 0 ? '+' : ''}
                            {formatPlaytime(Math.abs(game.playtimeDiff))}
                          </span>
                        )}
                      </>
                    )}
                    {type === 'myOnly' && <span>时长: {formatPlaytime(game.myPlaytime)}</span>}
                    {type === 'friendOnly' && <span>时长: {formatPlaytime(game.friendPlaytime)}</span>}
                  </div>
                </div>
                {game.price > 0 && (
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">
                    {formatPrice(game.price)}
                  </span>
                )}
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page <= 1}
                className="rounded-lg border border-border px-3 py-1 text-xs hover:bg-accent disabled:opacity-50"
              >
                上一页
              </button>
              <span className="text-xs text-muted-foreground">
                {page} / {totalPages}
              </span>
              <button
                onClick={() => setPage(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages}
                className="rounded-lg border border-border px-3 py-1 text-xs hover:bg-accent disabled:opacity-50"
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 子组件：ECharts 图表配置
// ═══════════════════════════════════════════════════════

function buildPieOption(title: string, data: Array<{ name: string; value: number }>): EChartsOption {
  return {
    title: {
      text: title,
      left: 'center',
      textStyle: { fontSize: 13, color: '#94a3b8' },
    },
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c} ({d}%)',
    },
    series: [
      {
        type: 'pie',
        radius: ['40%', '65%'],
        center: ['50%', '55%'],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 6, borderColor: '#1e293b', borderWidth: 2 },
        label: { show: true, fontSize: 11, color: '#94a3b8' },
        data,
      },
    ],
  };
}

function buildBarOption(
  title: string,
  categories: string[],
  series1: number[],
  series2: number[],
  name1: string,
  name2: string,
): EChartsOption {
  return {
    title: {
      text: title,
      left: 'center',
      textStyle: { fontSize: 13, color: '#94a3b8' },
    },
    tooltip: { trigger: 'axis' },
    legend: {
      data: [name1, name2],
      bottom: 0,
      textStyle: { fontSize: 11, color: '#94a3b8' },
    },
    grid: { left: 50, right: 20, top: 40, bottom: 40 },
    xAxis: {
      type: 'category',
      data: categories,
      axisLabel: { fontSize: 10, color: '#64748b', rotate: categories.length > 4 ? 15 : 0 },
    },
    yAxis: {
      type: 'value',
      axisLabel: { fontSize: 10, color: '#64748b' },
      splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)' } },
    },
    series: [
      {
        name: name1,
        type: 'bar',
        data: series1,
        itemStyle: { color: '#6366f1', borderRadius: [4, 4, 0, 0] },
        barMaxWidth: 24,
      },
      {
        name: name2,
        type: 'bar',
        data: series2,
        itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] },
        barMaxWidth: 24,
      },
    ],
  };
}

// ═══════════════════════════════════════════════════════
// 主组件
// ═══════════════════════════════════════════════════════

export default function FriendCompareTab() {
  const { games } = useGameStore();
  const { prices } = usePriceStore();
  const { settings } = useSettingsStore();
  const { summaryRecords } = usePlaytimeStore();

  const [selectedSteamid, setSelectedSteamid] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [activeTab, setActiveTab] = useState<GameListType>('shared');

  // 构建价格 Map
  const priceMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of prices) {
      if (p.currentPrice != null && p.currentPrice > 0) map.set(p.appId, p.currentPrice);
    }
    return map;
  }, [prices]);

  // 构建时长 Map
  const playtimeMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const g of games) {
      if (g.playtime != null && g.playtime > 0) map.set(g.appId, g.playtime);
    }
    // 用后端汇总数据补充
    for (const s of summaryRecords) {
      if (s.total_playtime > 0) map.set(s.app_id, s.total_playtime);
    }
    return map;
  }, [games, summaryRecords]);

  // 执行对比
  const runCompare = useCallback(async (targetSteamid: string, targetName: string) => {
    let steamClient: SteamClient | null = null;
    try {
      steamClient = getSteamClient();
    } catch {
      steamClient = null;
    }

    // 尝试从设置自动初始化 SteamClient
    if (!steamClient) {
      const { apiKey, steamId } = settings.steam;
      if (apiKey && steamId) {
        try {
          steamClient = getSteamClient({ apiKey, steamId });
        } catch (err) {
          console.error('[FriendCompare] 初始化 SteamClient 失败:', err);
        }
      }
    }

    if (!steamClient) {
      setError('Steam 客户端未初始化，请先配置 Steam API Key 并同步游戏库');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 获取好友游戏库（通过 SteamClient，支持三级降级）
      const friendLibrary = await fetchFriendGameLibrary(targetSteamid, steamClient, targetName);

      if (friendLibrary.isPrivate) {
        if (friendLibrary.fetchError) {
          setError(`获取 ${targetName} 的游戏库失败: ${friendLibrary.fetchError}`);
        } else {
          setError(`${targetName} 的游戏库为私密状态，无法获取数据`);
        }
        setLoading(false);
        return;
      }

      // 构建我的游戏列表
      const myGames = games.map((g) => ({
        appid: g.appId,
        name: g.name?.en || g.name?.cn || `App ${g.appId}`,
        playtimeForever: g.playtime || 0,
        iconUrl: '',
      }));

      // 执行对比分析
      const compareResult = compareGameLibraries(myGames, playtimeMap, priceMap, friendLibrary);
      setResult(compareResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : '对比分析失败');
    } finally {
      setLoading(false);
    }
  }, [settings, games, playtimeMap, priceMap]);

  // 选择好友（自动触发对比）
  const handleSelectFriend = useCallback(async (steamid: string, displayName: string) => {
    if (loading) return;
    setSelectedSteamid(steamid);
    setSelectedName(displayName);
    setResult(null);
    setError(null);
    await runCompare(steamid, displayName);
  }, [loading, runCompare]);

  const handleCompare = useCallback(() => {
    if (!selectedSteamid || !selectedName) return;
    runCompare(selectedSteamid, selectedName);
  }, [selectedSteamid, selectedName, runCompare]);

  // 清除缓存
  const handleClearCache = useCallback(() => {
    clearCompareCache();
    setResult(null);
  }, []);

  // 图表配置
  const pieOption = useMemo(() => {
    if (!result) return {};
    return buildPieOption('游戏库重叠分析', [
      { name: '共同游戏', value: result.stats.sharedCount },
      { name: '我独有', value: result.stats.myOnlyCount },
      { name: `${result.friend.displayName}独有`, value: result.stats.friendOnlyCount },
    ]);
  }, [result]);

  const valueBarOption = useMemo(() => {
    if (!result) return {};
    return buildBarOption(
      '游戏价值分布对比',
      result.valueDistribution.ranges,
      result.valueDistribution.myCounts,
      result.valueDistribution.friendCounts,
      '我',
      result.friend.displayName,
    );
  }, [result]);

  const playtimeBarOption = useMemo(() => {
    if (!result) return {};
    return buildBarOption(
      '游戏时长分布对比',
      result.playtimeDistribution.ranges,
      result.playtimeDistribution.myCounts,
      result.playtimeDistribution.friendCounts,
      '我',
      result.friend.displayName,
    );
  }, [result]);

  // 当前显示的游戏列表
  const currentGames = useMemo(() => {
    if (!result) return [];
    if (activeTab === 'shared') return result.sharedGames;
    if (activeTab === 'myOnly') return result.myOnlyGames;
    return result.friendOnlyGames;
  }, [result, activeTab]);

  return (
    <div className="flex flex-col gap-6 min-h-[calc(100vh-280px)]">
      {/* 好友选择 + 操作按钮 */}
      <div className="grid gap-4 md:grid-cols-2 md:grid-rows-1 md:flex-1 md:min-h-[200px]">
        <div className="flex flex-col min-h-0 space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">选择对比好友</h3>
          <FriendSelector
            onSelect={handleSelectFriend}
            selectedSteamid={selectedSteamid}
            disabled={loading}
          />
        </div>

        <div className="flex flex-col min-h-0 space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">操作</h3>
          <div className="space-y-2">
            <button
              onClick={handleCompare}
              disabled={!selectedSteamid || loading}
              className={cn(
                'flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors',
                !selectedSteamid || loading
                  ? 'bg-muted text-muted-foreground cursor-not-allowed'
                  : 'bg-primary text-primary-foreground hover:bg-primary/90',
              )}
            >
              <ArrowLeftRight size={16} className={cn(loading && 'animate-pulse')} />
              {loading ? '正在获取数据...' : '开始对比分析'}
            </button>

            {result && (
              <button
                onClick={handleClearCache}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent"
              >
                <RefreshCw size={14} />
                清除缓存
              </button>
            )}
          </div>

          {/* 提示信息 */}
          {!settings.steam?.steamId && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-600">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>需要先在设置中配置 Steam ID 并同步游戏库才能使用此功能</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-red-500/10 p-3 text-xs text-red-600">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>

      {/* 对比结果 */}
      {result && (
        <div className="space-y-6">
          {/* 标题 */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <Users size={20} className="text-primary" />
            </div>
            <div>
              <h2 className="text-lg font-bold">
                我 vs {result.friend.displayName}
              </h2>
              <p className="text-xs text-muted-foreground">
                游戏库对比分析 · 重叠度 {formatPercent(result.stats.overlapRate)}
              </p>
            </div>
          </div>

          {/* 统计卡片 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard
              label="共同游戏"
              value={result.stats.sharedCount}
              icon={Layers}
              color="bg-emerald-500/10 text-emerald-500"
            />
            <StatCard
              label="我独有"
              value={result.stats.myOnlyCount}
              icon={Gamepad2}
              color="bg-blue-500/10 text-blue-500"
            />
            <StatCard
              label={`${result.friend.displayName}独有`}
              value={result.stats.friendOnlyCount}
              icon={Gamepad2}
              color="bg-amber-500/10 text-amber-500"
            />
            <StatCard
              label="重叠度"
              value={formatPercent(result.stats.overlapRate)}
              icon={BarChart3}
              color="bg-purple-500/10 text-purple-500"
            />
            <StatCard
              label="价值差异"
              value={formatPrice(Math.abs(result.stats.valueDiff))}
              icon={DollarSign}
              color={result.stats.valueDiff >= 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'}
              subValue={result.stats.valueDiff >= 0 ? '我更贵' : `${result.friend.displayName}更贵`}
            />
            <StatCard
              label="时长差异"
              value={formatPlaytime(Math.abs(result.stats.playtimeDiff))}
              icon={Clock}
              color={result.stats.playtimeDiff >= 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'}
              subValue={result.stats.playtimeDiff >= 0 ? '我玩得多' : `${result.friend.displayName}玩得多`}
            />
          </div>

          {/* 详细对比数据 */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-4">
              <h4 className="mb-3 text-sm font-semibold">我的游戏库</h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">游戏数量</span>
                  <span className="font-medium">{result.myLibrary.totalGames} 款</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">总价值</span>
                  <span className="font-medium">{formatPrice(result.myLibrary.totalValue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">总时长</span>
                  <span className="font-medium">{formatPlaytime(result.myLibrary.totalPlaytime)}</span>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <h4 className="mb-3 text-sm font-semibold">{result.friend.displayName} 的游戏库</h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">游戏数量</span>
                  <span className="font-medium">{result.friendLibrary.totalGames} 款</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">总价值</span>
                  <span className="font-medium">{formatPrice(result.friendLibrary.totalValue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">总时长</span>
                  <span className="font-medium">{formatPlaytime(result.friendLibrary.totalPlaytime)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 图表区域 */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <ReactECharts
                option={pieOption}
                style={{ height: 260 }}
                opts={{ renderer: 'canvas' }}
                theme="dark"
              />
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <ReactECharts
                option={valueBarOption}
                style={{ height: 260 }}
                opts={{ renderer: 'canvas' }}
                theme="dark"
              />
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <ReactECharts
                option={playtimeBarOption}
                style={{ height: 260 }}
                opts={{ renderer: 'canvas' }}
                theme="dark"
              />
            </div>
          </div>

          {/* 游戏列表 */}
          <div className="space-y-4">
            <div className="flex rounded-xl border border-border bg-card p-1">
              {(
                [
                  { key: 'shared', label: `共同游戏 (${result.stats.sharedCount})`, color: 'text-emerald-500' },
                  { key: 'myOnly', label: `我独有 (${result.stats.myOnlyCount})`, color: 'text-blue-500' },
                  { key: 'friendOnly', label: `${result.friend.displayName}独有 (${result.stats.friendOnlyCount})`, color: 'text-amber-500' },
                ] as const
              ).map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors',
                    activeTab === key ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <GameList
              games={currentGames}
              type={activeTab}
              myName="我"
              friendName={result.friend.displayName}
            />
          </div>
        </div>
      )}
    </div>
  );
}
