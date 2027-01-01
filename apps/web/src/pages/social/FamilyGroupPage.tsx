/**
 * 家庭组页面
 *
 * 功能：
 * 1. 家庭组信息展示（含活跃度概览）
 * 2. 成员列表和角色标识
 * 3. 共享游戏列表（多维筛选）
 * 4. 入库热力图（年度月份 × 成员 / 日历视图）
 * 5. 数据洞察（成员雷达 / 所有权矩阵 / 活跃度）
 * 6. 价值洞察（游戏总价值 / 人均价值 / 价格-时长散点 / 价值热力图）
 * 7. 我的贡献（个人 KPI / 成员排名 / 最近贡献 / 最近游玩）
 * 8. 成员贡献统计（增长曲线 + 排行）
 * 9. 入库动态时间线
 * 10. JSON/CSV 导入导出
 */

import { useState, useCallback, useRef, useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useSettingsStore, useFamilyStore } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter } from '@/components/ui-animations';
import { Sparkline } from '@/components/ui-animations/Sparkline';
import { STEAM_SERIES_PALETTE } from '@/lib/chart-theme';
import {
  Users,
  Gamepad2,
  Trophy,
  Upload,
  Download,
  RefreshCw,
  Crown,
  Shield,
  User,
  TrendingUp,
  BarChart3,
  Calendar,
  FileJson,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  Search,
  LineChart,
  PieChart,
  Activity,
  Hash,
  Clock,
  Filter,
  Grid3x3,
  Heart,
  Sparkles,
  Zap,
  Eye,
  Radar,
  Flame,
  Layers,
  Coins,
  Award,
} from 'lucide-react';
import {
  fetchFullFamilyData,
  fetchFamilyGroup,
  computeFamilyStats,
  computeMonthlyTrend,
  computeMemberGrowthTrend,
  computeYearlyTrend,
  parseFamilyJson,
  parseFamilyCsv,
  mergeImportedData,
  computeFamilyDailyHeatmap,
  computeMemberHeatmap,
  computeMemberOverlapMatrix,
  computeMemberRadar,
  computeMemberActivity,
  type FamilyStats,
  type FamilyGrowthTrend,
  type FamilyDailyHeatmap,
  type MemberHeatmap,
  type MemberOverlapMatrix,
  type MemberRadarMetric,
  type FamilyActivitySummary,
} from '@/services/family-service';
import type { ValueInsightsData } from '@/services/family-value-service';
import ValueInsightsTab from './ValueInsightsTab';
import MyContributionTab from './MyContributionTab';

// ═══ 工具函数 ═══

function formatAcquiredTime(timestamp: number): string {
  if (!timestamp) return '未知时间';
  return new Date(timestamp * 1000).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return '';
  const now = Date.now() / 1000;
  const diff = now - timestamp;
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)} 天前`;
  return formatAcquiredTime(timestamp);
}

function getRoleBadge(role: string) {
  switch (role) {
    case 'Owner':
      return <Badge variant="warning" className="gap-1"><Crown className="h-3 w-3" />管理员</Badge>;
    case 'Adult':
      return <Badge variant="default" className="gap-1"><Shield className="h-3 w-3" />成人</Badge>;
    case 'Child':
      return <Badge variant="outline" className="gap-1"><User className="h-3 w-3" />儿童</Badge>;
    default:
      return <Badge variant="outline">{role}</Badge>;
  }
}

// ═══ KPI 小卡片 ═══

const KPI_ACCENTS: Record<string, { bg: string; text: string }> = {
  primary: { bg: 'bg-primary/10', text: 'text-primary' },
  green: { bg: 'bg-emerald-500/10', text: 'text-emerald-500' },
  blue: { bg: 'bg-blue-500/10', text: 'text-blue-500' },
  orange: { bg: 'bg-orange-500/10', text: 'text-orange-500' },
  purple: { bg: 'bg-violet-500/10', text: 'text-violet-500' },
  red: { bg: 'bg-red-500/10', text: 'text-red-500' },
  muted: { bg: 'bg-muted', text: 'text-muted-foreground' },
};

function KpiCard({
  icon,
  label,
  value,
  sub,
  accent = 'primary',
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  sub?: string;
  accent?: keyof typeof KPI_ACCENTS;
}) {
  const a = KPI_ACCENTS[accent];
  return (
    <div className={`relative overflow-hidden rounded-lg ${a.bg} p-3`}>
      <div className={`flex items-center gap-1 text-xs ${a.text}`}>
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums">
        <AnimatedCounter to={typeof value === 'number' ? value : 0} />
        {typeof value === 'string' && value}
      </p>
      {sub && <p className="text-[10px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

// ═══ 成员专属热力图小卡 ═══

const MONTH_LABELS = ['12', '11', '10', '9', '8', '7', '6', '5', '4', '3', '2', '1'];

function MemberHeatmapRow({ heatmap, color }: { heatmap: MemberHeatmap; color: string }) {
  const max = Math.max(1, ...heatmap.matrix.flat());

  // 颜色透明度梯度（5 档）
  function cellBg(v: number) {
    if (v === 0) return 'rgba(102, 192, 244, 0.04)';
    const ratio = v / max;
    if (ratio < 0.2) return `${color}33`;
    if (ratio < 0.4) return `${color}66`;
    if (ratio < 0.6) return `${color}99`;
    if (ratio < 0.8) return `${color}cc`;
    return color;
  }

  // 响应式网格：单元格撑满容器宽度，列越多单格越窄
  const yearCount = heatmap.years.length;
  const cellGap = 2;
  const cellH = 16;
  const labelGap = 4;
  const yearLabelH = 14;
  const headerPad = 4;
  const minCellW = 10;
  const fullGridCols = `auto repeat(${yearCount}, minmax(${minCellW}px, 1fr))`;

  return (
    <div className="h-full rounded-lg border border-border/40 bg-card/40 p-3">
      {/* 头部：名字 + 总数 + 峰值 */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="inline-block h-2 w-2 flex-shrink-0 rounded" style={{ backgroundColor: color }} />
          <span className="truncate text-xs font-medium">{heatmap.name}</span>
          <Badge variant="outline" className="flex-shrink-0 px-1.5 py-0 text-[10px]">
            {heatmap.total}
          </Badge>
        </div>
        {heatmap.peak && (
          <span className="flex-shrink-0 text-[9px] text-muted-foreground">
            峰 <b className="text-foreground">{heatmap.peak.year.slice(-2)}/{heatmap.peak.month}</b>
            <span className="ml-1">({heatmap.peak.count})</span>
          </span>
        )}
      </div>

      {/* 热力图主体：响应式 CSS Grid 撑满容器宽度 */}
      <div className="overflow-x-auto" style={{ scrollbarWidth: 'thin' }}>
        {/* 年份标签行 */}
        <div
          className="grid text-[8px] text-muted-foreground"
          style={{ gridTemplateColumns: fullGridCols, columnGap: `${labelGap}px`, marginBottom: `${headerPad}px` }}
        >
          <div style={{ width: '18px' }} />
          {heatmap.years.map((y) => (
            <div key={y} className="text-center" style={{ lineHeight: `${yearLabelH}px` }}>
              {y.slice(-2)}
            </div>
          ))}
        </div>

        {/* 矩阵行：月份标签 + 单元格 */}
        <div className="grid" style={{ rowGap: `${cellGap}px` }}>
          {heatmap.matrix.map((row, ri) => (
            <div
              key={ri}
              className="grid items-center"
              style={{ gridTemplateColumns: fullGridCols, columnGap: `${labelGap}px` }}
            >
              <div className="text-[8px] leading-none text-muted-foreground" style={{ width: '18px' }}>
                {MONTH_LABELS[ri]}
              </div>
              {row.map((v, ci) => (
                <div
                  key={ci}
                  title={`${heatmap.years[ci]}-${MONTH_LABELS[ri]}月: ${v} 款`}
                  className="rounded-sm transition-transform hover:scale-110 hover:z-10 hover:shadow-sm"
                  style={{
                    height: `${cellH}px`,
                    backgroundColor: cellBg(v),
                  }}
                />
              ))}
            </div>
          ))}
        </div>

        {/* 底部：年度汇总柱 */}
        <div
          className="mt-2 grid items-end"
          style={{ gridTemplateColumns: fullGridCols, columnGap: `${labelGap}px` }}
        >
          <div style={{ width: '18px' }} />
          {heatmap.yearTotals.map((t, i) => {
            const peak = Math.max(...heatmap.yearTotals, 1);
            const h = peak > 0 ? Math.max(2, (t / peak) * 24) : 0;
            return (
              <div
                key={i}
                title={`${heatmap.years[i]}: ${t} 款`}
                className="rounded-sm transition-opacity hover:opacity-100"
                style={{
                  height: `${h}px`,
                  backgroundColor: color,
                  opacity: 0.6,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ═══ 时间线范围按钮 + 列表 ═══

function TimelineRangeButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
        active
          ? 'bg-primary text-primary-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      {label}
    </button>
  );
}

function TimelineList({
  games,
  members,
  memberProfiles,
}: {
  games: { appid: number; name: string; owners: string[]; acquiredAt: number; iconHash: string }[];
  members: { steamid: string; name: string }[];
  memberProfiles: Map<string, { name: string; avatar: string }>;
}) {
  // 按日期分组
  const groups = new Map<string, typeof games>();
  for (const g of games) {
    const d = new Date(g.acquiredAt * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(g);
  }
  const sortedKeys = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));

  const resolveName = (sid: string) =>
    memberProfiles.get(sid)?.name ||
    members.find((m) => m.steamid === sid)?.name ||
    '未知成员';

  return (
    <div className="space-y-5">
      {sortedKeys.map((dateKey) => {
        const items = groups.get(dateKey)!;
        const d = new Date(dateKey);
        const label = d.toLocaleDateString('zh-CN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: 'short',
        });
        return (
          <div key={dateKey} className="relative pl-5">
            {/* 时间轴竖线 */}
            <span className="absolute left-1.5 top-1.5 h-full w-px bg-border" />
            {/* 圆点 */}
            <span className="absolute left-0 top-1.5 h-3 w-3 rounded-full border-2 border-primary bg-background" />
            <div className="mb-2 flex items-center gap-2">
              <span className="text-sm font-semibold">{label}</span>
              <Badge variant="outline" className="text-[10px]">
                {items.length} 款
              </Badge>
            </div>
            <div className="space-y-2">
              {items.map((game) => {
                const ownerNames = game.owners.map(resolveName).join('、');
                return (
                  <div
                    key={game.appid}
                    className="flex items-start gap-3 rounded-lg border border-border/60 p-2.5 transition-colors hover:bg-muted/30"
                  >
                    {game.iconHash ? (
                      <img
                        src={`https://media.steampowered.com/steamcommunity/public/images/apps/${game.appid}/${game.iconHash}.jpg`}
                        alt={game.name}
                        className="h-8 w-8 rounded object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded bg-muted">
                        <Gamepad2 className="h-4 w-4 text-muted-foreground" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-medium">{game.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span className="text-primary">{ownerNames}</span> 添加
                        {game.owners.length > 1 && (
                          <span className="ml-1 text-muted-foreground">· {game.owners.length} 人共享</span>
                        )}
                      </p>
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {formatRelativeTime(game.acquiredAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ═══ 主页面 ═══

export default function FamilyGroupPage() {
  const { settings } = useSettingsStore();
  const { familyInfo, gameList, memberProfiles, saveFamilyData, lastSyncTime } = useFamilyStore();

  // ─── 派生值：访问令牌 & 当前用户 Steam ID ───
  const accessToken = useMemo(
    () => (settings as unknown as Record<string, unknown>).steamAccessToken as string | undefined,
    [settings],
  );
  const mySteamId = settings.steam?.steamId ?? '';

  // ─── 共享价值数据（两个新标签页共用，避免重复请求） ───
  const [sharedValueData] = useState<ValueInsightsData | null>(null);

  // ─── 状态 ───
  const stats: FamilyStats | null = useMemo(() => {
    if (!familyInfo || !gameList) return null;
    return computeFamilyStats(familyInfo, gameList, memberProfiles);
  }, [familyInfo, gameList, memberProfiles]);
  const [loading, setLoading] = useState(false);


  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [importMode, setImportMode] = useState<'json' | 'csv'>('json');

  // ─── 文件引用 ───
  const jsonFileRef = useRef<HTMLInputElement>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);

  // ─── 从 API 加载数据 ───
  const handleFetchFromApi = useCallback(async () => {
    const accessToken = (settings as unknown as Record<string, unknown>).steamAccessToken as string | undefined;
    const apiKey = settings.steam.apiKey;

    if (!accessToken) {
      setError('请先在数据同步页面配置 Steam Access Token');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const data = await fetchFullFamilyData(accessToken, apiKey || '');
      await saveFamilyData(data.familyInfo, data.gameList, data.memberProfiles);
      setSuccess(`成功加载家庭组数据：${data.familyInfo.members.length} 位成员，${data.gameList.totalGames} 款共享游戏`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载家庭组数据失败');
    } finally {
      setLoading(false);
    }
  }, [settings, saveFamilyData]);

  // ─── 仅加载家庭组信息 ───
  const handleFetchGroupOnly = useCallback(async () => {
    const accessToken = (settings as unknown as Record<string, unknown>).steamAccessToken as string | undefined;
    if (!accessToken) {
      setError('请先配置 Steam Access Token');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const info = await fetchFamilyGroup(accessToken);
      // 保留现有的游戏列表（如果有）
      const existingGameList = gameList || { games: [], totalGames: 0 };
      await saveFamilyData(info, existingGameList, memberProfiles);
      setSuccess(`已获取家庭组信息：${info.familyName}，${info.members.length} 位成员`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '获取家庭组信息失败');
    } finally {
      setLoading(false);
    }
  }, [settings, saveFamilyData, gameList, memberProfiles]);

  // ─── 导入 JSON ───
  const handleImportJson = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setLoading(true);
      setError(null);

      try {
        const text = await file.text();
        const imported = parseFamilyJson(text);
        const result = mergeImportedData(imported, familyInfo, gameList);
        await saveFamilyData(result.familyInfo, result.gameList, result.memberProfiles);
        setSuccess(`JSON 导入成功：${result.gameList.totalGames} 款游戏，${result.familyInfo.members.length} 位成员`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'JSON 文件解析失败');
      } finally {
        setLoading(false);
        if (jsonFileRef.current) jsonFileRef.current.value = '';
      }
    },
    [familyInfo, gameList, saveFamilyData],
  );

  // ─── 导入 CSV ───
  const handleImportCsv = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setLoading(true);
      setError(null);

      try {
        const text = await file.text();
        const imported = parseFamilyCsv(text);
        const result = mergeImportedData(imported, familyInfo, gameList);
        await saveFamilyData(result.familyInfo, result.gameList, result.memberProfiles);
        setSuccess(`CSV 导入成功：${result.gameList.totalGames} 款游戏，${result.familyInfo.members.length} 位成员`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'CSV 文件解析失败');
      } finally {
        setLoading(false);
        if (csvFileRef.current) csvFileRef.current.value = '';
      }
    },
    [familyInfo, gameList, saveFamilyData],
  );

  // ─── 导出数据 ───
  const handleExportJson = useCallback(() => {
    if (!familyInfo || !gameList) {
      setError('暂无数据可导出');
      return;
    }

    const exportData = {
      export_time: new Date().toISOString(),
      family_groupid: familyInfo.familyGroupId,
      family_name: familyInfo.familyName,
      member_count: familyInfo.members.length,
      total_games: gameList.totalGames,
      family_members: familyInfo.members.map((m) => ({
        steamid: m.steamid,
        userName: m.name,
        role: m.role,
      })),
      games: gameList.games.map((g) => ({
        appid: g.appid,
        name: g.name,
        owners: g.owners,
        time_acquired: g.acquiredAt,
        time_readable: formatAcquiredTime(g.acquiredAt),
        icon_hash: g.iconHash,
      })),
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `family-group-${familyInfo.familyGroupId}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSuccess('数据已导出为 JSON');
  }, [familyInfo, gameList]);

  // ─── 月度趋势 ───
  const monthlyTrend = useMemo(() => {
    if (!gameList) return [];
    return computeMonthlyTrend(gameList.games).monthly;
  }, [gameList]);

  // ─── 成员增长趋势 ───
  const growthTrend = useMemo<FamilyGrowthTrend | null>(() => {
    if (!familyInfo || !gameList) return null;
    return computeMemberGrowthTrend(gameList.games, familyInfo.members, memberProfiles);
  }, [familyInfo, gameList, memberProfiles]);

  // ─── 年度趋势 ───
  const yearlyTrend = useMemo(() => {
    if (!gameList) return [];
    return computeYearlyTrend(gameList.games);
  }, [gameList]);

  // ─── 日历热力图数据（家庭聚合）───
  const dailyHeatmap = useMemo<FamilyDailyHeatmap | null>(() => {
    if (!gameList) return null;
    return computeFamilyDailyHeatmap(gameList.games);
  }, [gameList]);

  // ─── 成员月×年热力图 ───
  const memberHeatmaps = useMemo<MemberHeatmap[]>(() => {
    if (!familyInfo || !gameList) return [];
    return computeMemberHeatmap(gameList.games, familyInfo.members, memberProfiles);
  }, [familyInfo, gameList, memberProfiles]);

  // ─── 成员×成员 共同游戏矩阵 ───
  const overlapMatrix = useMemo<MemberOverlapMatrix | null>(() => {
    if (!familyInfo || !gameList || familyInfo.members.length === 0) return null;
    return computeMemberOverlapMatrix(gameList.games, familyInfo.members, memberProfiles);
  }, [familyInfo, gameList, memberProfiles]);

  // ─── 成员对比雷达 ───
  const memberRadar = useMemo<MemberRadarMetric[]>(() => {
    if (!familyInfo || !gameList) return [];
    return computeMemberRadar(gameList.games, familyInfo.members, memberProfiles);
  }, [familyInfo, gameList, memberProfiles]);

  // ─── 成员活跃度 ───
  const activitySummary = useMemo<FamilyActivitySummary | null>(() => {
    if (!familyInfo || !gameList) return null;
    return computeMemberActivity(familyInfo, gameList.games, memberProfiles);
  }, [familyInfo, gameList, memberProfiles]);

  // ─── 派生指标 ───
  const soloRate = useMemo(() => {
    if (!stats || stats.totalGames === 0) return 0;
    return Math.round((stats.soloOwnedGames / stats.totalGames) * 100);
  }, [stats]);

  const sharedRate = useMemo(() => {
    if (!stats || stats.totalGames === 0) return 0;
    return Math.round((stats.sharedByMultiple / stats.totalGames) * 100);
  }, [stats]);

  const peakMonth = useMemo(() => {
    if (!monthlyTrend || monthlyTrend.length === 0) return null;
    return monthlyTrend.reduce((max, m) => (m.count > max.count ? m : max), monthlyTrend[0]);
  }, [monthlyTrend]);

  const spanDays = useMemo(() => {
    if (!dailyHeatmap) return 0;
    return Math.max(
      1,
      Math.ceil(
        (new Date(dailyHeatmap.lastDate).getTime() - new Date(dailyHeatmap.firstDate).getTime()) /
          86400000,
      ) + 1,
    );
  }, [dailyHeatmap]);

  // 游戏筛选状态
  const [gameFilter, setGameFilter] = useState<'all' | 'solo' | 'shared' | 'recent'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'owners'>('recent');

  // 时间线范围
  const [timelineRange, setTimelineRange] = useState<number>(30);

  // 时间线数据：根据范围过滤
  const timelineGames = useMemo(() => {
    if (!gameList) return [];
    // eslint-disable-next-line react-hooks/purity -- 时间窗口由 timelineRange 触发重算
    const cutoff = Date.now() / 1000 - timelineRange * 86400;
    return gameList.games
      .filter((g) => g.acquiredAt > 0 && g.acquiredAt >= cutoff)
      .sort((a, b) => b.acquiredAt - a.acquiredAt);
  }, [gameList, timelineRange]);

  const filteredGames = useMemo(() => {
    if (!gameList) return [];
    let list = gameList.games;

    // 文本搜索
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((g) => g.name.toLowerCase().includes(q));
    }
    // 所有权筛选
    if (gameFilter === 'solo') list = list.filter((g) => g.owners.length === 1);
    else if (gameFilter === 'shared') list = list.filter((g) => g.owners.length > 1);
    else if (gameFilter === 'recent') {
      // eslint-disable-next-line react-hooks/purity -- 90 天窗口由 gameFilter 触发重算
      const cutoff = Date.now() / 1000 - 90 * 86400;
      list = list.filter((g) => g.acquiredAt >= cutoff);
    }
    // 成员筛选
    if (ownerFilter !== 'all') {
      list = list.filter((g) => g.owners.includes(ownerFilter));
    }
    // 排序
    if (sortBy === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh'));
    } else if (sortBy === 'owners') {
      list = [...list].sort((a, b) => b.owners.length - a.owners.length);
    } else {
      list = [...list].sort((a, b) => b.acquiredAt - a.acquiredAt);
    }
    return list;
  }, [gameList, searchQuery, gameFilter, ownerFilter, sortBy]);

  // ─── 增长曲线图表配置 ───
  const growthChartOption = useMemo<EChartsOption | null>(() => {
    if (!growthTrend || growthTrend.months.length === 0) return null;

    const memberColors = ['#58a6ff', '#f0883e', '#3fb950', '#bc8cff', '#f778ba', '#79c0ff', '#ffa657'];

    const series: EChartsOption['series'] = [];

    // 总计线（虚线白色）
    series.push({
      name: '总计',
      type: 'line',
      data: growthTrend.total.map((p) => p.count),
      lineStyle: { width: 2, type: 'dashed', color: '#e6edf3' },
      itemStyle: { color: '#e6edf3' },
      symbol: 'none',
      smooth: false,
      z: 10,
    });

    // 每个成员的线
    growthTrend.members.forEach((member, idx) => {
      const color = memberColors[idx % memberColors.length];
      series.push({
        name: member.name,
        type: 'line',
        data: member.data.map((p) => p.count),
        lineStyle: { width: idx === 0 ? 2.5 : 1.5, color },
        itemStyle: { color },
        symbol: 'circle',
        symbolSize: 4,
        smooth: true,
        emphasis: { focus: 'series' },
      });
    });

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(13, 17, 23, 0.95)',
        borderColor: '#30363d',
        textStyle: { color: '#e6edf3', fontSize: 12 },
        axisPointer: { type: 'cross', label: { backgroundColor: '#1f6feb' } },
      },
      legend: {
        data: ['总计', ...growthTrend.members.map((m) => m.name)],
        textStyle: { color: '#8b949e', fontSize: 11 },
        top: 0,
        type: 'scroll',
      },
      grid: {
        left: '3%',
        right: '4%',
        bottom: '15%',
        top: '15%',
        containLabel: true,
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: growthTrend.months,
        axisLabel: {
          color: '#8b949e',
          fontSize: 10,
          rotate: 45,
          interval: Math.max(0, Math.floor(growthTrend.monthCount / 12) - 1),
        },
        axisLine: { lineStyle: { color: '#30363d' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#8b949e', fontSize: 11 },
        splitLine: { lineStyle: { color: '#21262d', type: 'dashed' } },
        axisLine: { lineStyle: { color: '#30363d' } },
      },
      dataZoom: [
        { type: 'inside', start: 0, end: 100 },
        {
          type: 'slider',
          bottom: '2%',
          height: 20,
          start: 0,
          end: 100,
          borderColor: '#30363d',
          backgroundColor: '#0d1117',
          fillerColor: 'rgba(31, 111, 235, 0.15)',
          handleStyle: { color: '#1f6feb' },
          textStyle: { color: '#8b949e', fontSize: 10 },
        },
      ],
      series,
    };
  }, [growthTrend]);

  // ─── 贡献分布饼图配置 ───
  const contributionPieOption = useMemo<EChartsOption | null>(() => {
    if (!stats || stats.memberStats.length === 0) return null;

    const pieColors = ['#58a6ff', '#f0883e', '#3fb950', '#bc8cff', '#f778ba', '#79c0ff', '#ffa657'];

    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(13, 17, 23, 0.95)',
        borderColor: '#30363d',
        textStyle: { color: '#e6edf3', fontSize: 12 },
        formatter: '{b}: {c} 款 ({d}%)',
      },
      legend: {
        orient: 'vertical',
        right: '5%',
        top: 'center',
        textStyle: { color: '#8b949e', fontSize: 12 },
      },
      color: pieColors,
      series: [
        {
          name: '成员贡献',
          type: 'pie',
          radius: ['40%', '70%'],
          center: ['40%', '50%'],
          avoidLabelOverlap: false,
          itemStyle: {
            borderRadius: 6,
            borderColor: '#0d1117',
            borderWidth: 2,
          },
          label: {
            show: true,
            color: '#e6edf3',
            fontSize: 11,
            formatter: '{b}\n{d}%',
          },
          emphasis: {
            label: { show: true, fontSize: 14, fontWeight: 'bold' },
            itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: 'rgba(0,0,0,0.5)' },
          },
          data: stats.memberStats.map((m) => ({
            value: m.ownedCount,
            name: m.name,
          })),
        },
      ],
    };
  }, [stats]);

  // ─── 年度入库柱状图配置 ───
  const yearlyChartOption = useMemo<EChartsOption | null>(() => {
    if (yearlyTrend.length === 0) return null;

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(13, 17, 23, 0.95)',
        borderColor: '#30363d',
        textStyle: { color: '#e6edf3', fontSize: 12 },
      },
      grid: { left: '3%', right: '4%', bottom: '10%', top: '15%', containLabel: true },
      xAxis: {
        type: 'category',
        data: yearlyTrend.map((y) => y.year),
        axisLabel: { color: '#8b949e', fontSize: 11 },
        axisLine: { lineStyle: { color: '#30363d' } },
      },
      yAxis: [
        {
          type: 'value',
          name: '年度新增',
          axisLabel: { color: '#8b949e', fontSize: 11 },
          splitLine: { lineStyle: { color: '#21262d', type: 'dashed' } },
          axisLine: { lineStyle: { color: '#30363d' } },
        },
        {
          type: 'value',
          name: '累计',
          axisLabel: { color: '#8b949e', fontSize: 11 },
          splitLine: { show: false },
          axisLine: { lineStyle: { color: '#30363d' } },
        },
      ],
      series: [
        {
          name: '年度新增',
          type: 'bar',
          data: yearlyTrend.map((y) => y.count),
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: '#1f6feb' },
                { offset: 1, color: '#0d419d' },
              ],
            },
          },
          barMaxWidth: 40,
        },
        {
          name: '累计',
          type: 'line',
          yAxisIndex: 1,
          data: yearlyTrend.map((y) => y.cumulative),
          lineStyle: { width: 2, color: '#3fb950' },
          itemStyle: { color: '#3fb950' },
          symbol: 'circle',
          symbolSize: 6,
          smooth: true,
        },
      ],
    };
  }, [yearlyTrend]);

  // ═══ 热力图 / 雷达 / 矩阵 / 活跃度 图表配置 ═══

  // ─── 日历热力图（GitHub Contributions 风格）───
  // 日历尺寸（cell 大小 + 总宽度），由日期跨度计算
  const calendarDims = useMemo(() => {
    if (!dailyHeatmap || dailyHeatmap.cells.length === 0) {
      return { yearCount: 0, cell: 12, chartWidth: 800 };
    }
    const yearCount = Math.max(
      1,
      Math.ceil(
        (new Date(dailyHeatmap.lastDate).getTime() -
          new Date(dailyHeatmap.firstDate).getTime()) /
          (365 * 86400 * 1000),
      ) + 1,
    );
    const weekCount = yearCount * 53;
    const cell = weekCount > 500 ? 10 : weekCount > 300 ? 12 : 14;
    const cellGap = 2;
    const chartWidth = 40 + weekCount * (cell + cellGap) + 20;
    return { yearCount, cell, chartWidth };
  }, [dailyHeatmap]);

  const calendarHeatmapOption = useMemo<EChartsOption | null>(() => {
    if (!dailyHeatmap || dailyHeatmap.cells.length === 0) return null;
    const max = Math.max(2, dailyHeatmap.maxDaily);
    const { cell } = calendarDims;

    return {
      tooltip: {
        formatter: (params: { value: [string, number] }) => {
          const [date, count] = params.value;
          return `<div style="font-size:12px"><b>${date}</b><br/>入库 <b style="color:#66c0f4">${count}</b> 款</div>`;
        },
        backgroundColor: 'rgba(13, 17, 23, 0.95)',
        borderColor: '#30363d',
        textStyle: { color: '#e6edf3' },
      },
      visualMap: {
        min: 0,
        max,
        calculable: true,
        orient: 'horizontal',
        left: 'center',
        bottom: 8,
        itemWidth: 12,
        itemHeight: 100,
        textStyle: { color: '#8b949e', fontSize: 10 },
        inRange: {
          color: ['#0d1117', '#0d3b66', '#1f6feb', '#3fb950', '#ffd33d', '#f0883e', '#f85149'],
        },
        text: ['多', '少'],
      },
      calendar: {
        top: 30,
        left: 40,
        right: 20,
        bottom: 60,
        range: [dailyHeatmap.firstDate, dailyHeatmap.lastDate],
        cellSize: [cell, cell],
        itemStyle: { color: '#161b22', borderColor: '#0d1117', borderWidth: 1 },
        splitLine: { show: false },
        yearLabel: { color: '#c9d1d9', fontSize: 11 },
        monthLabel: { color: '#8b949e', fontSize: 10 },
        dayLabel: { color: '#6e7681', fontSize: 9, firstDay: 1, nameMap: ['日', '一', '二', '三', '四', '五', '六'] },
      },
      series: [
        {
          type: 'heatmap',
          coordinateSystem: 'calendar',
          data: dailyHeatmap.cells.map((c) => [c.date, c.count]),
        },
      ],
    };
  }, [dailyHeatmap, calendarDims]);

  // ─── 成员对比雷达图 ───
  const radarChartOption = useMemo<EChartsOption | null>(() => {
    if (memberRadar.length === 0) return null;
    const colors = STEAM_SERIES_PALETTE;
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(13, 17, 23, 0.95)',
        borderColor: '#30363d',
        textStyle: { color: '#e6edf3', fontSize: 12 },
        formatter: (params: { name: string; value: number[] }) => {
          const idx = memberRadar.findIndex((m) => m.name === params.name);
          if (idx < 0) return params.name;
          const r = memberRadar[idx].raw;
          return `<div style="font-size:12px"><b>${params.name}</b></div>
            <div style="margin-top:4px;color:#8b949e">游戏总数 <b style="color:#66c0f4">${r.total}</b> · 独占 <b style="color:#3fb950">${r.solo}</b> · 共享 <b style="color:#f0ad4e">${r.shared}</b></div>
            <div style="color:#8b949e">月均 <b style="color:#a855f7">${r.monthlyAvg}</b> · 库龄 <b style="color:#06d6a0">${r.libraryAgeMonths}</b> 月 · 共享率 <b style="color:#58a6ff">${(r.shareRate * 100).toFixed(0)}%</b></div>`;
        },
      },
      legend: {
        data: memberRadar.map((m) => m.name),
        textStyle: { color: '#8b949e', fontSize: 11 },
        top: 0,
        type: 'scroll',
      },
      radar: {
        indicator: [
          { name: '游戏总数', max: 1 },
          { name: '独占数', max: 1 },
          { name: '共享数', max: 1 },
          { name: '月均入库', max: 1 },
          { name: '共享率', max: 1 },
          { name: '库龄', max: 1 },
        ],
        center: ['50%', '55%'],
        radius: '65%',
        axisName: { color: '#c9d1d9', fontSize: 12 },
        splitLine: { lineStyle: { color: 'rgba(102, 192, 244, 0.15)' } },
        splitArea: { areaStyle: { color: ['rgba(22, 32, 44, 0.4)', 'rgba(22, 32, 44, 0.2)'] } },
        axisLine: { lineStyle: { color: 'rgba(102, 192, 244, 0.1)' } },
      },
      series: [
        {
          type: 'radar',
          emphasis: { lineStyle: { width: 3 } },
          data: memberRadar.map((m, i) => ({
            name: m.name,
            value: [m.totalGames, m.soloCount, m.sharedCount, m.monthlyAvg, m.shareRate, m.libraryAge],
            itemStyle: { color: colors[i % colors.length] },
            lineStyle: { color: colors[i % colors.length], width: 2 },
            areaStyle: { color: colors[i % colors.length], opacity: 0.15 },
          })),
        },
      ],
    };
  }, [memberRadar]);

  // ─── 成员×成员 共同游戏矩阵热力图 ───
  const overlapMatrixOption = useMemo<EChartsOption | null>(() => {
    if (!overlapMatrix || overlapMatrix.members.length === 0) return null;
    const data: [number, number, number][] = [];
    for (let i = 0; i < overlapMatrix.matrix.length; i++) {
      for (let j = 0; j < overlapMatrix.matrix[i].length; j++) {
        if (i === j) continue;
        data.push([j, i, overlapMatrix.matrix[i][j]]);
      }
    }
    const names = overlapMatrix.members.map((m) => m.name);
    const max = Math.max(1, ...data.map((d) => d[2]));
    return {
      tooltip: {
        position: 'top',
        backgroundColor: 'rgba(13, 17, 23, 0.95)',
        borderColor: '#30363d',
        textStyle: { color: '#e6edf3', fontSize: 12 },
        formatter: (params: { value: [number, number, number] }) => {
          const [x, y, v] = params.value;
          return `<div style="font-size:12px"><b>${names[y]}</b> ∩ <b>${names[x]}</b><br/>共同入库 <b style="color:#66c0f4">${v}</b> 款</div>`;
        },
      },
      grid: { top: '15%', left: '3%', right: '8%', bottom: '12%', containLabel: true },
      xAxis: {
        type: 'category',
        data: names,
        splitArea: { show: true, areaStyle: { color: ['transparent'] } },
        axisLabel: { color: '#c9d1d9', fontSize: 11, interval: 0, rotate: 30 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'category',
        data: names,
        splitArea: { show: true, areaStyle: { color: ['transparent'] } },
        axisLabel: { color: '#c9d1d9', fontSize: 11 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      visualMap: {
        min: 0,
        max,
        calculable: true,
        orient: 'vertical',
        right: 0,
        top: 'center',
        textStyle: { color: '#8b949e', fontSize: 10 },
        inRange: { color: ['#0d1117', '#1f6feb', '#3fb950', '#ffd33d', '#f85149'] },
      },
      series: [
        {
          name: '共同游戏',
          type: 'heatmap',
          data,
          label: {
            show: true,
            color: '#e6edf3',
            fontSize: 11,
            formatter: (p: { value: [number, number, number] }) => (p.value[2] > 0 ? String(p.value[2]) : ''),
          },
          itemStyle: { borderColor: '#0d1117', borderWidth: 1 },
        },
      ],
    };
  }, [overlapMatrix]);

  // ─── 成员活跃度仪表盘 ───
  const activityGaugeOption = useMemo<EChartsOption | null>(() => {
    if (!activitySummary) return null;
    const score = activitySummary.healthScore;
    const color = score >= 70 ? '#10b981' : score >= 40 ? '#f59e0b' : '#ef4444';
    return {
      series: [
        {
          type: 'gauge',
          startAngle: 200,
          endAngle: -20,
          min: 0,
          max: 100,
          radius: '90%',
          center: ['50%', '60%'],
          progress: { show: true, width: 18, itemStyle: { color } },
          axisLine: { lineStyle: { width: 18, color: [[1, 'rgba(102, 192, 244, 0.12)']] } },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          pointer: { show: false },
          anchor: { show: false },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, '5%'],
            fontSize: 36,
            fontWeight: 'bold',
            color,
            formatter: (v: number) => `${Math.round(v)}`,
          },
          title: {
            offsetCenter: [0, '40%'],
            fontSize: 12,
            color: '#8b949e',
          },
          data: [{ value: score, name: '家庭组健康分' }],
        },
      ],
    };
  }, [activitySummary]);

  // ─── 成员入库月份分布（柱状图）───
  const monthDistOption = useMemo<EChartsOption | null>(() => {
    if (memberHeatmaps.length === 0) return null;
    const monthLabels = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
    const totalByMonth = new Array(12).fill(0);
    for (const m of memberHeatmaps) {
      for (let i = 0; i < 12; i++) totalByMonth[i] += m.monthTotals[i];
    }
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(13, 17, 23, 0.95)',
        borderColor: '#30363d',
        textStyle: { color: '#e6edf3', fontSize: 12 },
      },
      grid: { left: '3%', right: '4%', bottom: '8%', top: '12%', containLabel: true },
      xAxis: {
        type: 'category',
        data: monthLabels,
        axisLabel: { color: '#8b949e', fontSize: 11 },
        axisLine: { lineStyle: { color: '#30363d' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#8b949e', fontSize: 11 },
        splitLine: { lineStyle: { color: '#21262d', type: 'dashed' } },
        axisLine: { lineStyle: { color: '#30363d' } },
      },
      series: [
        {
          name: '入库数',
          type: 'bar',
          data: totalByMonth,
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: (p: { value: number; dataIndex: number }) => {
              // 节日季高亮
              if ([10, 11, 5].includes(p.dataIndex)) return '#f0883e'; // 圣诞/夏促
              if ([6, 7].includes(p.dataIndex)) return '#10b981'; // 夏促
              return '#66c0f4';
            },
          },
          barMaxWidth: 26,
          label: {
            show: true,
            position: 'top',
            color: '#8b949e',
            fontSize: 10,
            formatter: (p: { value: number }) => (p.value > 0 ? String(p.value) : ''),
          },
        },
      ],
    };
  }, [memberHeatmaps]);

  return (
    <div className="space-y-6">
      {/* 标题 */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">家庭组</h1>
          <p className="mt-1 text-sm text-muted-foreground">管理您的 Steam 家庭共享组</p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={handleExportJson} variant="outline" size="sm" disabled={!familyInfo}>
            <Download className="mr-2 h-4 w-4" />
            导出
          </Button>
          <Button onClick={handleFetchGroupOnly} disabled={loading} variant="outline" size="sm">
            {loading ? (
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Users className="mr-2 h-4 w-4" />
            )}
            仅加载组信息
          </Button>
          <Button onClick={handleFetchFromApi} disabled={loading} size="sm">
            {loading ? (
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            从 API 加载
          </Button>
        </div>
      </div>

      {/* 消息提示 */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-red-500/10 p-3 text-sm text-red-600">
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-lg bg-green-500/10 p-3 text-sm text-green-600">
          <CheckCircle2 className="h-4 w-4" />
          <span>{success}</span>
        </div>
      )}

      {/* 无数据时的导入界面 */}
      {!familyInfo && !loading && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Users className="mb-4 h-16 w-16 text-muted-foreground" />
            <h3 className="mb-2 text-lg font-semibold">加载家庭组数据</h3>
            <p className="mb-6 max-w-md text-center text-sm text-muted-foreground">
              您可以从 Steam API 获取数据，也可以导入之前导出的 JSON 或 CSV 文件
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleFetchFromApi} disabled={loading}>
                <RefreshCw className="mr-2 h-4 w-4" />
                从 API 加载
              </Button>
              <label className="cursor-pointer">
                <input
                  ref={jsonFileRef}
                  type="file"
                  accept=".json"
                  onChange={handleImportJson}
                  className="hidden"
                />
                <Button variant="outline" asChild>
                  <span>
                    <FileJson className="mr-2 h-4 w-4" />
                    导入 JSON
                  </span>
                </Button>
              </label>
              <label className="cursor-pointer">
                <input
                  ref={csvFileRef}
                  type="file"
                  accept=".csv"
                  onChange={handleImportCsv}
                  className="hidden"
                />
                <Button variant="outline" asChild>
                  <span>
                    <FileSpreadsheet className="mr-2 h-4 w-4" />
                    导入 CSV
                  </span>
                </Button>
              </label>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 家庭组信息概览 */}
      {familyInfo && stats && (
        <>
          {/* 基本信息卡片 */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  {familyInfo.familyName}
                </div>
                {lastSyncTime && (
                  <span className="text-xs font-normal text-muted-foreground">
                    上次同步：{new Date(lastSyncTime).toLocaleString('zh-CN', { hour12: false })}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-6">
                <KpiCard
                  icon={<Users className="h-3.5 w-3.5" />}
                  label="家庭成员"
                  value={stats.totalMembers}
                  accent="primary"
                />
                <KpiCard
                  icon={<Gamepad2 className="h-3.5 w-3.5" />}
                  label="共享游戏"
                  value={stats.totalGames}
                  accent="green"
                />
                <KpiCard
                  icon={<Sparkles className="h-3.5 w-3.5" />}
                  label="独占贡献"
                  value={stats.soloOwnedGames}
                  sub={`${soloRate}% 独占率`}
                  accent="blue"
                />
                <KpiCard
                  icon={<Flame className="h-3.5 w-3.5" />}
                  label="近30天新增"
                  value={stats.recentAcquisitions}
                  accent="orange"
                />
                <KpiCard
                  icon={<Zap className="h-3.5 w-3.5" />}
                  label="人均游戏"
                  value={stats.avgGamesPerMember}
                  accent="purple"
                />
                <KpiCard
                  icon={<Heart className="h-3.5 w-3.5" />}
                  label="健康分"
                  value={activitySummary?.healthScore ?? 0}
                  sub={
                    activitySummary
                      ? `活跃 ${activitySummary.activeCount} · 沉睡 ${activitySummary.dormantCount}`
                      : '—'
                  }
                  accent={
                    !activitySummary
                      ? 'muted'
                      : activitySummary.healthScore >= 70
                      ? 'green'
                      : activitySummary.healthScore >= 40
                      ? 'orange'
                      : 'red'
                  }
                />
              </div>

              {/* 次级指标条 */}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {peakMonth && (
                  <span className="flex items-center gap-1">
                    <TrendingUp className="h-3 w-3" />
                    入库高峰：<b className="text-foreground">{peakMonth.month}</b>（{peakMonth.count} 款）
                  </span>
                )}
                {dailyHeatmap && (
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    跨 {spanDays} 天，日均 <b className="text-foreground">{dailyHeatmap.avgDaily.toFixed(2)}</b> 款
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <Hash className="h-3 w-3" />
                  共享率 <b className="text-foreground">{sharedRate}%</b>（{stats.sharedByMultiple} 款多人共享）
                </span>
                {memberRadar.length > 0 && (() => {
                  const top = [...memberRadar].sort((a, b) => b.raw.total - a.raw.total)[0];
                  return (
                    <span className="flex items-center gap-1">
                      <Trophy className="h-3 w-3" />
                      头号贡献者：<b className="text-foreground">{top.name}</b>（{top.raw.total} 款）
                    </span>
                  );
                })()}
              </div>
            </CardContent>
          </Card>

          {/* 主要功能标签页 */}
          <Tabs defaultValue="members" className="w-full">
            <TabsList className="grid h-auto w-full grid-cols-5 gap-1 md:grid-cols-10">
              <TabsTrigger value="members" className="flex items-center gap-1 px-2 py-1.5">
                <Users className="h-4 w-4" />
                <span className="hidden sm:inline">成员</span>
              </TabsTrigger>
              <TabsTrigger value="games" className="flex items-center gap-1 px-2 py-1.5">
                <Gamepad2 className="h-4 w-4" />
                <span className="hidden sm:inline">游戏</span>
              </TabsTrigger>
              <TabsTrigger value="heatmap" className="flex items-center gap-1 px-2 py-1.5">
                <Grid3x3 className="h-4 w-4" />
                <span className="hidden sm:inline">热力图</span>
              </TabsTrigger>
              <TabsTrigger value="growth" className="flex items-center gap-1 px-2 py-1.5">
                <LineChart className="h-4 w-4" />
                <span className="hidden sm:inline">增长曲线</span>
              </TabsTrigger>
              <TabsTrigger value="insights" className="flex items-center gap-1 px-2 py-1.5">
                <Radar className="h-4 w-4" />
                <span className="hidden sm:inline">数据洞察</span>
              </TabsTrigger>
              <TabsTrigger value="value" className="flex items-center gap-1 px-2 py-1.5">
                <Coins className="h-4 w-4" />
                <span className="hidden sm:inline">价值洞察</span>
              </TabsTrigger>
              <TabsTrigger value="contribution" className="flex items-center gap-1 px-2 py-1.5">
                <Award className="h-4 w-4" />
                <span className="hidden sm:inline">我的贡献</span>
              </TabsTrigger>
              <TabsTrigger value="stats" className="flex items-center gap-1 px-2 py-1.5">
                <BarChart3 className="h-4 w-4" />
                <span className="hidden sm:inline">统计</span>
              </TabsTrigger>
              <TabsTrigger value="timeline" className="flex items-center gap-1 px-2 py-1.5">
                <Calendar className="h-4 w-4" />
                <span className="hidden sm:inline">时间线</span>
              </TabsTrigger>
              <TabsTrigger value="import" className="flex items-center gap-1 px-2 py-1.5">
                <Upload className="h-4 w-4" />
                <span className="hidden sm:inline">导入</span>
              </TabsTrigger>
            </TabsList>

            {/* ═══ 成员列表 ═══ */}
            <TabsContent value="members" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Users className="h-4 w-4" />
                    家庭成员
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {familyInfo.members.map((member) => {
                      const profile = memberProfiles.get(member.steamid);
                      const memberStat = stats.memberStats.find((s) => s.steamid === member.steamid);
                      return (
                        <div
                          key={member.steamid}
                          className="flex items-center gap-3 rounded-lg border border-border p-3"
                        >
                          {/* 头像 */}
                          {profile?.avatar ? (
                            <img
                              src={profile.avatar}
                              alt={member.name}
                              className="h-10 w-10 rounded-full"
                            />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                              <User className="h-5 w-5 text-muted-foreground" />
                            </div>
                          )}

                          {/* 信息 */}
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              {/* 活跃度状态灯 */}
                              {activitySummary && (() => {
                                const act = activitySummary.members.find((m) => m.steamid === member.steamid);
                                if (!act) return null;
                                return (
                                  <span
                                    className="h-2 w-2 flex-shrink-0 rounded-full"
                                    style={{ backgroundColor: act.color }}
                                    title={`${act.statusLabel} · ${act.daysSinceLatest >= 0 ? `${act.daysSinceLatest}天前入库` : '从未入库'}`}
                                  />
                                );
                              })()}
                              <span className="font-medium">{profile?.name || member.name}</span>
                              {getRoleBadge(member.role)}
                              {activitySummary && (() => {
                                const act = activitySummary.members.find((m) => m.steamid === member.steamid);
                                if (!act) return null;
                                return (
                                  <Badge variant="outline" className="text-[10px]" style={{ borderColor: act.color, color: act.color }}>
                                    {act.statusLabel}
                                  </Badge>
                                );
                              })()}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {member.steamid}
                              {activitySummary && (() => {
                                const act = activitySummary.members.find((m) => m.steamid === member.steamid);
                                if (!act || act.daysSinceLatest < 0) return '';
                                return ` · ${act.daysSinceLatest}天前入库`;
                              })()}
                            </p>
                          </div>

                          {/* 贡献统计 */}
                          {memberStat && (
                            <div className="flex items-center gap-4 text-sm">
                              <div className="text-center">
                                <p className="font-bold">{memberStat.ownedCount}</p>
                                <p className="text-xs text-muted-foreground">拥有</p>
                              </div>
                              <div className="text-center">
                                <p className="font-bold text-green-600">{memberStat.soloCount}</p>
                                <p className="text-xs text-muted-foreground">独占</p>
                              </div>
                              <div className="text-center">
                                <p className="font-bold text-blue-600">{memberStat.sharedCount}</p>
                                <p className="text-xs text-muted-foreground">共享</p>
                              </div>
                              <div className="w-20">
                                <Progress value={memberStat.percentage} className="h-1.5" />
                                <p className="mt-1 text-center text-xs text-muted-foreground">
                                  {memberStat.percentage}%
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ═══ 游戏列表 ═══ */}
            <TabsContent value="games" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-center gap-2 text-base">
                      <Gamepad2 className="h-4 w-4" />
                      共享游戏库
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {/* 所有权筛选 */}
                      <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
                        {[
                          { key: 'all', label: '全部' },
                          { key: 'solo', label: '独占' },
                          { key: 'shared', label: '共享' },
                          { key: 'recent', label: '近90天' },
                        ].map((opt) => (
                          <button
                            key={opt.key}
                            onClick={() => setGameFilter(opt.key as typeof gameFilter)}
                            className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                              gameFilter === opt.key
                                ? 'bg-primary text-primary-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      {/* 排序 */}
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                        className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                      >
                        <option value="recent">按入库时间</option>
                        <option value="name">按名称</option>
                        <option value="owners">按共享人数</option>
                      </select>
                      {/* 成员筛选 */}
                      <select
                        value={ownerFilter}
                        onChange={(e) => setOwnerFilter(e.target.value)}
                        className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                      >
                        <option value="all">所有成员</option>
                        {familyInfo.members.map((m) => (
                          <option key={m.steamid} value={m.steamid}>
                            {memberProfiles.get(m.steamid)?.name || m.name}
                          </option>
                        ))}
                      </select>
                      {/* 搜索 */}
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <input
                          type="text"
                          placeholder="搜索游戏…"
                          aria-label="搜索游戏"
                          autoComplete="off"
                          spellCheck={false}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="h-8 w-40 rounded-lg border border-border bg-background pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                      <Badge variant="outline">{filteredGames.length} 款</Badge>
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {filteredGames.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                      <Filter className="mb-2 h-8 w-8" />
                      <p className="text-sm">没有符合条件的游戏</p>
                    </div>
                  ) : (
                    <div className="max-h-[500px] space-y-2 overflow-y-auto pr-1">
                      {filteredGames.slice(0, 200).map((game) => {
                        const ownerNames = game.owners
                          .map(
                            (sid) =>
                              memberProfiles.get(sid)?.name ||
                              familyInfo.members.find((m) => m.steamid === sid)?.name ||
                              sid.slice(-6),
                          )
                          .join('、');
                        return (
                          <div
                            key={game.appid}
                            className="group flex items-center gap-3 rounded-lg border border-border p-2 transition-colors hover:bg-muted/40"
                          >
                            {/* 游戏图标 */}
                            {game.iconHash ? (
                              <img
                                src={`https://media.steampowered.com/steamcommunity/public/images/apps/${game.appid}/${game.iconHash}.jpg`}
                                alt={game.name}
                                className="h-10 w-10 rounded object-cover"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).style.display = 'none';
                                }}
                              />
                            ) : (
                              <div className="flex h-10 w-10 items-center justify-center rounded bg-muted">
                                <Gamepad2 className="h-5 w-5 text-muted-foreground" />
                              </div>
                            )}

                            {/* 游戏信息 */}
                            <div className="flex-1 min-w-0">
                              <p className="truncate font-medium" title={game.name}>
                                {game.name}
                              </p>
                              <p className="truncate text-xs text-muted-foreground" title={ownerNames}>
                                {game.acquiredAt > 0
                                  ? `入库于 ${formatAcquiredTime(game.acquiredAt)} · ${ownerNames || '未知成员'}`
                                  : `入库时间未知 · ${ownerNames || '未知成员'}`}
                              </p>
                            </div>

                            {/* 拥有者 */}
                            <div className="flex flex-shrink-0 items-center gap-1">
                              {game.owners.length === 1 ? (
                                <Badge variant="success" className="text-xs">独占</Badge>
                              ) : (
                                <Badge variant="default" className="text-xs">
                                  {game.owners.length} 人共享
                                </Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {filteredGames.length > 200 && (
                        <p className="py-2 text-center text-xs text-muted-foreground">
                          仅显示前 200 条，请缩小筛选范围查看更多
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ═══ 入库热力图 ═══ */}
            <TabsContent value="heatmap" className="space-y-4">
              {/* 概览小卡 */}
              <ScrollReveal>
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="rounded-lg bg-primary/10 p-3">
                    <div className="flex items-center gap-1 text-xs text-primary">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>时间跨度</span>
                    </div>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {dailyHeatmap ? `${spanDays} 天` : '—'}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {dailyHeatmap ? `${dailyHeatmap.firstDate} → ${dailyHeatmap.lastDate}` : '无数据'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-emerald-500/10 p-3">
                    <div className="flex items-center gap-1 text-xs text-emerald-500">
                      <Activity className="h-3.5 w-3.5" />
                      <span>累计入库</span>
                    </div>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      <AnimatedCounter to={dailyHeatmap?.total ?? 0} />
                    </p>
                    <p className="text-[10px] text-muted-foreground">含时间戳的全部游戏</p>
                  </div>
                  <div className="rounded-lg bg-orange-500/10 p-3">
                    <div className="flex items-center gap-1 text-xs text-orange-500">
                      <Flame className="h-3.5 w-3.5" />
                      <span>单日峰值</span>
                    </div>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      <AnimatedCounter to={dailyHeatmap?.maxDaily ?? 0} />
                    </p>
                    <p className="text-[10px] text-muted-foreground">单日最高入库</p>
                  </div>
                  <div className="rounded-lg bg-blue-500/10 p-3">
                    <div className="flex items-center gap-1 text-xs text-blue-500">
                      <Hash className="h-3.5 w-3.5" />
                      <span>入库月份</span>
                    </div>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      <AnimatedCounter to={dailyHeatmap?.cells.length ?? 0} />
                    </p>
                    <p className="text-[10px] text-muted-foreground">有入库记录的天数</p>
                  </div>
                </div>
              </ScrollReveal>

              {/* 日历热力图 */}
              {calendarHeatmapOption ? (
                <ScrollReveal delay={0.1}>
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2 text-base">
                          <Grid3x3 className="h-4 w-4" />
                          家庭组入库日历热力图
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>共 <b className="text-foreground">{calendarDims.yearCount}</b> 年</span>
                          <span>·</span>
                          <span>横向滚动查看更多</span>
                        </div>
                      </CardTitle>
                      <p className="text-xs text-muted-foreground">
                        仿 GitHub Contributions 风格，颜色越深代表当日入库越多
                      </p>
                    </CardHeader>
                    <CardContent>
                      <div
                        className="family-calendar-scroll overflow-x-auto rounded-md border border-border/40 bg-background/30 p-2"
                        style={{ scrollbarWidth: 'thin' }}
                      >
                        <ReactECharts
                          option={calendarHeatmapOption}
                          style={{ height: '340px', width: `${calendarDims.chartWidth}px`, minWidth: `${calendarDims.chartWidth}px` }}
                          opts={{ renderer: 'canvas' }}
                          notMerge
                        />
                      </div>
                    </CardContent>
                  </Card>
                </ScrollReveal>
              ) : (
                <Card>
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <Calendar className="mb-4 h-16 w-16 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">暂无入库时间数据，无法生成热力图</p>
                  </CardContent>
                </Card>
              )}

              {/* 月份分布 + 成员专属热力图 */}
              <div className="grid gap-4 lg:grid-cols-3">
                {monthDistOption && (
                  <ScrollReveal delay={0.15}>
                    <Card className="lg:col-span-1">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <BarChart3 className="h-4 w-4" />
                          月份分布
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          节日季（5/6/7/10/11 月）颜色高亮
                        </p>
                      </CardHeader>
                      <CardContent>
                        <ReactECharts
                          option={monthDistOption}
                          style={{ height: '260px', width: '100%' }}
                          opts={{ renderer: 'canvas' }}
                        />
                      </CardContent>
                    </Card>
                  </ScrollReveal>
                )}

                {/* 成员热力图列表 — 两列网格布局 */}
                {memberHeatmaps.length > 0 && (
                  <ScrollReveal delay={0.2}>
                    <Card className="lg:col-span-2">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Eye className="h-4 w-4" />
                          成员热力图一览
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          每位成员的年×月入库分布，颜色越深表示该年该月入库越多 · 自适应撑满容器宽度
                        </p>
                      </CardHeader>
                      <CardContent className="grid gap-4 md:grid-cols-2">
                        {memberHeatmaps.map((m, idx) => (
                          <MemberHeatmapRow
                            key={m.steamid}
                            heatmap={m}
                            color={STEAM_SERIES_PALETTE[idx % STEAM_SERIES_PALETTE.length]}
                          />
                        ))}
                      </CardContent>
                    </Card>
                  </ScrollReveal>
                )}
              </div>
            </TabsContent>

            {/* ═══ 增长曲线 ═══ */}
            <TabsContent value="growth" className="space-y-4">
              {growthChartOption ? (
                <>
                  {/* 增长趋势概览卡片 */}
                  <ScrollReveal>
                    <div className="grid gap-4 md:grid-cols-4">
                      <Card className="border-border bg-card">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Calendar className="h-3 w-3" />
                            首条日期
                          </div>
                          <p className="mt-1 text-lg font-bold">{growthTrend!.firstDate || '—'}</p>
                        </CardContent>
                      </Card>
                      <Card className="border-border bg-card">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            最新日期
                          </div>
                          <p className="mt-1 text-lg font-bold">{growthTrend!.lastDate || '—'}</p>
                        </CardContent>
                      </Card>
                      <Card className="border-border bg-card">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Hash className="h-3 w-3" />
                            月份数
                          </div>
                          <p className="mt-1 text-lg font-bold text-blue-500">
                            <AnimatedCounter to={growthTrend!.monthCount} />
                          </p>
                        </CardContent>
                      </Card>
                      <Card className="border-border bg-card">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Gamepad2 className="h-3 w-3" />
                            总计游戏
                          </div>
                          <p className="mt-1 text-lg font-bold text-green-500">
                            <AnimatedCounter to={growthTrend!.grandTotal} />
                          </p>
                        </CardContent>
                      </Card>
                    </div>
                  </ScrollReveal>

                  {/* 多线增长曲线图 */}
                  <ScrollReveal delay={0.1}>
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <TrendingUp className="h-4 w-4" />
                          成员游戏库增长趋势
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          展示每位家庭成员的游戏库数量随时间的累计增长曲线
                        </p>
                      </CardHeader>
                      <CardContent>
                        <ReactECharts
                          option={growthChartOption}
                          style={{ height: '450px', width: '100%' }}
                          opts={{ renderer: 'canvas' }}
                        />
                      </CardContent>
                    </Card>
                  </ScrollReveal>

                  {/* 年度入库统计 */}
                  {yearlyChartOption && (
                    <ScrollReveal delay={0.2}>
                      <Card>
                        <CardHeader>
                          <CardTitle className="flex items-center gap-2 text-base">
                            <BarChart3 className="h-4 w-4" />
                            年度入库统计
                          </CardTitle>
                          <p className="text-xs text-muted-foreground">
                            按年度统计的新增游戏数量及累计趋势
                          </p>
                        </CardHeader>
                        <CardContent>
                          <ReactECharts
                            option={yearlyChartOption}
                            style={{ height: '300px', width: '100%' }}
                            opts={{ renderer: 'canvas' }}
                          />
                        </CardContent>
                      </Card>
                    </ScrollReveal>
                  )}

                  {/* 成员增长明细表 */}
                  <ScrollReveal delay={0.3}>
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Activity className="h-4 w-4" />
                          成员增长明细
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
                            <thead>
                              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                                <th className="pb-2 pr-4">成员</th>
                                <th className="pb-2 pr-4 text-right">当前游戏数</th>
                                <th className="pb-2 pr-4 text-right">月均增长</th>
                                <th className="pb-2 pr-4 text-right">贡献占比</th>
                                <th className="pb-2 text-right">趋势</th>
                              </tr>
                            </thead>
                            <tbody>
                              {growthTrend!.members
                                .sort((a, b) => b.total - a.total)
                                .map((member) => {
                                  const avgMonthly = growthTrend!.monthCount > 0
                                    ? (member.total / growthTrend!.monthCount).toFixed(1)
                                    : '0';
                                  const percentage = growthTrend!.grandTotal > 0
                                    ? ((member.total / growthTrend!.grandTotal) * 100).toFixed(1)
                                    : '0';
                                  return (
                                    <tr key={member.steamid} className="border-b border-border/50">
                                      <td className="py-2 pr-4 font-medium">{member.name}</td>
                                      <td className="py-2 pr-4 text-right font-bold tabular-nums text-blue-500">{member.total}</td>
                                      <td className="py-2 pr-4 text-right tabular-nums text-muted-foreground">{avgMonthly} /月</td>
                                      <td className="py-2 pr-4 text-right">
                                        <Badge variant="outline" className="tabular-nums">{percentage}%</Badge>
                                      </td>
                                      <td className="py-2 text-right">
                                        <div className="inline-flex h-8 w-24 items-end gap-0.5">
                                          {member.data.slice(-12).map((p, i) => {
                                            const maxVal = Math.max(...member.data.slice(-12).map((d) => d.count), 1);
                                            const height = maxVal > 0 ? (p.count / maxVal) * 100 : 0;
                                            return (
                                              <div
                                                key={i}
                                                className="flex-1 rounded-t bg-primary/60"
                                                style={{ height: `${Math.max(height, 4)}%` }}
                                              />
                                            );
                                          })}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                            </tbody>
                          </table>
                        </div>
                      </CardContent>
                    </Card>
                  </ScrollReveal>
                </>
              ) : (
                <Card>
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <LineChart className="mb-4 h-16 w-16 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">暂无入库时间数据，无法生成增长曲线</p>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ═══ 数据洞察（雷达 / 矩阵 / 活跃度） ═══ */}
            <TabsContent value="insights" className="space-y-4">
              {/* 顶部三列：健康度 / 活跃度排行 / 成员雷达 */}
              <div className="grid gap-4 lg:grid-cols-3">
                {/* 家庭组健康度 */}
                {activitySummary && (
                  <ScrollReveal>
                    <Card className="h-full">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Heart className="h-4 w-4" />
                          家庭组健康度
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          基于各成员最近入库时间综合评分
                        </p>
                      </CardHeader>
                      <CardContent>
                        {activityGaugeOption && (
                          <ReactECharts
                            option={activityGaugeOption}
                            style={{ height: '180px', width: '100%' }}
                            opts={{ renderer: 'canvas' }}
                          />
                        )}
                        <div className="mt-1 grid grid-cols-2 gap-1.5 text-xs">
                          <div className="flex items-center justify-between rounded bg-emerald-500/10 px-2 py-1">
                            <span className="flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              活跃
                            </span>
                            <b>{activitySummary.activeCount}</b>
                          </div>
                          <div className="flex items-center justify-between rounded bg-blue-500/10 px-2 py-1">
                            <span className="flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                              温热
                            </span>
                            <b>{activitySummary.warmCount}</b>
                          </div>
                          <div className="flex items-center justify-between rounded bg-orange-500/10 px-2 py-1">
                            <span className="flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                              冷淡
                            </span>
                            <b>{activitySummary.coldCount}</b>
                          </div>
                          <div className="flex items-center justify-between rounded bg-red-500/10 px-2 py-1">
                            <span className="flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                              沉睡
                            </span>
                            <b>{activitySummary.dormantCount}</b>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </ScrollReveal>
                )}

                {/* 成员活跃度排行 */}
                {activitySummary && (
                  <ScrollReveal delay={0.1}>
                    <Card className="h-full">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Activity className="h-4 w-4" />
                          成员活跃度排行
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          状态灯基于最近入库时间，越绿越活跃
                        </p>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-2.5">
                          {activitySummary.members.map((m) => {
                            return (
                              <div key={m.steamid} className="flex items-center gap-2">
                                <span
                                  className="h-2 w-2 flex-shrink-0 rounded-full"
                                  style={{ backgroundColor: m.color }}
                                  title={m.statusLabel}
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate text-xs font-medium">{m.name}</span>
                                    <span className="flex items-center gap-1.5 text-[10px]">
                                      <Badge variant="outline" className="px-1 py-0 text-[9px]">
                                        {m.statusLabel}
                                      </Badge>
                                      <span className="font-bold tabular-nums">{m.total}</span>
                                    </span>
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-1.5">
                                    <Progress
                                      value={
                                        activitySummary.members.reduce((s, x) => Math.max(s, x.total), 0) > 0
                                          ? (m.total / activitySummary.members.reduce((s, x) => Math.max(s, x.total), 0)) * 100
                                          : 0
                                      }
                                      className="h-1 flex-1"
                                    />
                                    <span className="w-12 flex-shrink-0 text-right text-[9px] text-muted-foreground tabular-nums">
                                      {m.daysSinceLatest >= 0
                                        ? `${m.daysSinceLatest}d`
                                        : '无'}
                                    </span>
                                  </div>
                                </div>
                                {m.monthlyAvg > 0 && (
                                  <Sparkline
                                    data={(() => {
                                      // 用 monthTotals 的子集反推近似
                                      const monthData = memberHeatmaps.find((h) => h.steamid === m.steamid);
                                      return monthData?.monthTotals ?? [];
                                    })()}
                                    width={40}
                                    height={16}
                                    color={m.color}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  </ScrollReveal>
                )}

                {/* 成员能力雷达 */}
                {radarChartOption && memberRadar.length >= 2 && (
                  <ScrollReveal delay={0.15}>
                    <Card className="h-full">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Radar className="h-4 w-4" />
                          成员能力雷达
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          6 维度对比（值归一化）
                        </p>
                      </CardHeader>
                      <CardContent>
                        <ReactECharts
                          option={radarChartOption}
                          style={{ height: '320px', width: '100%' }}
                          opts={{ renderer: 'canvas' }}
                        />
                      </CardContent>
                    </Card>
                  </ScrollReveal>
                )}
              </div>

              {/* 成员共同游戏矩阵 */}
              {overlapMatrixOption && overlapMatrix && overlapMatrix.members.length >= 2 && (
                <ScrollReveal delay={0.2}>
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Layers className="h-4 w-4" />
                        成员×成员 共同游戏矩阵
                      </CardTitle>
                      <p className="text-xs text-muted-foreground">
                        行/列均为家庭成员，格内数值为双方都入库的游戏数
                      </p>
                    </CardHeader>
                    <CardContent>
                      <ReactECharts
                        option={overlapMatrixOption}
                        style={{ height: `${Math.max(280, overlapMatrix.members.length * 50 + 100)}px`, width: '100%' }}
                        opts={{ renderer: 'canvas' }}
                      />

                      {/* 共同游戏 Top 榜 */}
                      {overlapMatrix.pairs.length > 0 && (
                        <div className="mt-4">
                          <h4 className="mb-2 flex items-center gap-1 text-sm font-medium text-muted-foreground">
                            <Heart className="h-3.5 w-3.5" />
                            共同游戏最多的成员对 TOP {Math.min(5, overlapMatrix.pairs.length)}
                          </h4>
                          <div className="space-y-1.5">
                            {overlapMatrix.pairs.slice(0, 5).map((p, i) => (
                              <div
                                key={`${p.a}-${p.b}`}
                                className="flex items-center gap-3 rounded border border-border/50 px-3 py-1.5"
                              >
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                                  {i + 1}
                                </span>
                                <span className="flex-1 text-sm">
                                  <b>{p.aName}</b>
                                  <span className="mx-1 text-muted-foreground">∩</span>
                                  <b>{p.bName}</b>
                                </span>
                                <Badge variant="default" className="tabular-nums">
                                  {p.sharedGames} 款
                                </Badge>
                                <span className="w-32 text-right text-[10px] text-muted-foreground">
                                  占 A {Math.round(p.ratioA * 100)}% · 占 B {Math.round(p.ratioB * 100)}%
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </ScrollReveal>
              )}

              {!activitySummary && !radarChartOption && !overlapMatrixOption && (
                <Card>
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <Radar className="mb-4 h-16 w-16 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">暂无足够数据生成数据洞察</p>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ═══ 价值洞察 ═══ */}
            <TabsContent value="value" className="space-y-4">
              {familyInfo && gameList ? (
                <ValueInsightsTab
                  familyInfo={familyInfo}
                  gameList={gameList}
                  memberProfiles={memberProfiles}
                  accessToken={accessToken ?? ''}
                  preloadedData={sharedValueData}
                />
              ) : (
                <Card>
                  <CardContent className="flex items-center justify-center py-12 text-muted-foreground">
                    请先加载家庭组数据
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ═══ 我的贡献 ═══ */}
            <TabsContent value="contribution" className="space-y-4">
              {familyInfo && gameList ? (
                <MyContributionTab
                  mySteamId={mySteamId}
                  familyInfo={familyInfo}
                  gameList={gameList}
                  memberProfiles={memberProfiles}
                  accessToken={accessToken ?? ''}
                  preloadedData={sharedValueData}
                />
              ) : (
                <Card>
                  <CardContent className="flex items-center justify-center py-12 text-muted-foreground">
                    请先加载家庭组数据
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ═══ 统计分析 ═══ */}
            <TabsContent value="stats" className="space-y-4">
              {/* 贡献分布饼图 + 成员排行 */}
              <div className="grid gap-4 lg:grid-cols-2">
                {contributionPieOption && (
                  <ScrollReveal>
                    <Card className="h-full">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <PieChart className="h-4 w-4" />
                          贡献分布
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">各成员游戏库贡献占比</p>
                      </CardHeader>
                      <CardContent>
                        <ReactECharts
                          option={contributionPieOption}
                          style={{ height: '300px', width: '100%' }}
                          opts={{ renderer: 'canvas' }}
                        />
                      </CardContent>
                    </Card>
                  </ScrollReveal>
                )}

                <ScrollReveal delay={0.1}>
                  <Card className="h-full">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Trophy className="h-4 w-4" />
                        成员贡献排行
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {stats.topContributors.map((contributor, index) => (
                          <div
                            key={contributor.steamid}
                            className="flex items-center gap-3"
                          >
                            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${
                              index === 0 ? 'bg-yellow-500/20 text-yellow-600' :
                              index === 1 ? 'bg-gray-500/20 text-gray-600' :
                              index === 2 ? 'bg-orange-500/20 text-orange-600' :
                              'bg-muted text-muted-foreground'
                            }`}>
                              {index + 1}
                            </span>
                            <div className="flex-1">
                              <p className="font-medium">{contributor.name}</p>
                              <div className="flex items-center gap-2">
                                <Progress
                                  value={stats.totalGames > 0 ? (contributor.ownedCount / stats.totalGames) * 100 : 0}
                                  className="h-1.5 flex-1"
                                />
                                <span className="text-sm text-muted-foreground">
                                  {contributor.ownedCount} 款
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </ScrollReveal>
              </div>

              {/* 所有权分布 */}
              <ScrollReveal delay={0.2}>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BarChart3 className="h-4 w-4" />
                      所有权分布
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {stats.ownershipDistribution.map((dist) => (
                        <div key={dist.owners} className="flex items-center gap-3">
                          <span className="w-20 text-sm font-medium">{dist.label}</span>
                          <div className="flex-1">
                            <Progress
                              value={stats.totalGames > 0 ? (dist.count / stats.totalGames) * 100 : 0}
                              className="h-2"
                            />
                          </div>
                          <span className="w-16 text-right text-sm text-muted-foreground">
                            {dist.count} 款
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </ScrollReveal>

              {/* 月度入库趋势 */}
              {monthlyTrend.length > 0 && (
                <ScrollReveal delay={0.3}>
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <TrendingUp className="h-4 w-4" />
                        月度入库趋势（近24个月）
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="max-h-[300px] overflow-y-auto">
                        <div className="space-y-2">
                          {monthlyTrend.map((item) => {
                            const maxCount = Math.max(...monthlyTrend.map((m) => m.count));
                            return (
                              <div key={item.month} className="flex items-center gap-2">
                                <span className="w-16 text-xs text-muted-foreground">{item.month}</span>
                                <div className="flex-1">
                                  <div
                                    className="h-4 rounded bg-primary/20"
                                    style={{
                                      width: `${maxCount > 0 ? (item.count / maxCount) * 100 : 0}%`,
                                      minWidth: '4px',
                                    }}
                                  />
                                </div>
                                <span className="w-8 text-right text-xs font-medium">{item.count}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </ScrollReveal>
              )}
            </TabsContent>

            {/* ═══ 入库时间线 ═══ */}
            <TabsContent value="timeline" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-center gap-2 text-base">
                      <Calendar className="h-4 w-4" />
                      入库动态时间线
                    </div>
                    <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
                      {[
                        { key: 30, label: '近 30 天' },
                        { key: 90, label: '近 90 天' },
                        { key: 180, label: '近半年' },
                        { key: 365, label: '近一年' },
                      ].map((opt) => (
                        <TimelineRangeButton
                          key={opt.key}
                          label={opt.label}
                          active={timelineRange === opt.key}
                          onClick={() => setTimelineRange(opt.key)}
                        />
                      ))}
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {timelineGames.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      所选时间范围内暂无入库记录
                    </p>
                  ) : (
                    <TimelineList
                      games={timelineGames}
                      members={familyInfo.members}
                      memberProfiles={memberProfiles}
                    />
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ═══ 数据导入 ═══ */}
            <TabsContent value="import" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Upload className="h-4 w-4" />
                    数据导入
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* 导入模式切换 */}
                  <div className="flex items-center gap-2">
                    <Button
                      variant={importMode === 'json' ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setImportMode('json')}
                    >
                      <FileJson className="mr-2 h-4 w-4" />
                      JSON 格式
                    </Button>
                    <Button
                      variant={importMode === 'csv' ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setImportMode('csv')}
                    >
                      <FileSpreadsheet className="mr-2 h-4 w-4" />
                      CSV 格式
                    </Button>
                  </div>

                  {/* 导入说明 */}
                  <div className="rounded-lg bg-muted/50 p-4 text-sm">
                    {importMode === 'json' ? (
                      <div className="space-y-2">
                        <p className="font-medium">JSON 格式说明：</p>
                        <ul className="list-inside list-disc space-y-1 text-muted-foreground">
                          <li>支持 Steam 家庭组导出工具生成的标准 JSON 格式</li>
                          <li>包含 family_members 数组和 games 数组</li>
                          <li>支持与已有数据智能合并</li>
                        </ul>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="font-medium">CSV 格式说明：</p>
                        <ul className="list-inside list-disc space-y-1 text-muted-foreground">
                          <li>文件头部以 # 开头的行包含元数据</li>
                          <li>数据列：游戏名称,AppID,入库时间,购买者,拥有者数,拥有者列表</li>
                          <li>拥有者列表用分号分隔</li>
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* 文件选择 */}
                  <div className="flex flex-wrap gap-3">
                    <label className="cursor-pointer">
                      <input
                        ref={jsonFileRef}
                        type="file"
                        accept=".json"
                        onChange={handleImportJson}
                        className="hidden"
                      />
                      <Button variant="outline" asChild>
                        <span>
                          <FileJson className="mr-2 h-4 w-4" />
                          选择 JSON 文件
                        </span>
                      </Button>
                    </label>
                    <label className="cursor-pointer">
                      <input
                        ref={csvFileRef}
                        type="file"
                        accept=".csv"
                        onChange={handleImportCsv}
                        className="hidden"
                      />
                      <Button variant="outline" asChild>
                        <span>
                          <FileSpreadsheet className="mr-2 h-4 w-4" />
                          选择 CSV 文件
                        </span>
                      </Button>
                    </label>
                  </div>
                </CardContent>
              </Card>

              {/* 导出数据 */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Download className="h-4 w-4" />
                    数据导出
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="mb-4 text-sm text-muted-foreground">
                    导出当前家庭组数据为 JSON 格式，可用于备份或导入到其他设备
                  </p>
                  <Button
                    onClick={handleExportJson}
                    variant="outline"
                    disabled={!familyInfo}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    导出 JSON
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
