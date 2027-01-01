/**
 * 成就中心页面
 *
 * 提供完整的游戏成就查看、同步和分析功能。
 *
 * 功能：
 * - 从 Steam API 批量同步成就数据（GetSchemaForGame + GetPlayerAchievements）
 * - 成就统计概览（KPI 卡片）
 * - 游戏成就列表（带进度条、筛选、排序）
 * - 单个游戏成就详情展开（图标、名称、描述、解锁时间）
 * - 全球完成率展示（可选）
 *
 * 数据流：
 * 1. 用户点击「同步成就」→ 调用 Steam API 批量获取
 * 2. 数据合并后存入 achievementStore → Dexie 持久化
 * 3. 页面从 achievementStore 读取并展示
 */

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  Trophy, RefreshCw, Search, Filter, ChevronDown, ChevronRight,
  CheckCircle2, Lock, Target, Clock, Award, Loader2,
  Eye, EyeOff, BarChart3, Trash2, Zap,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card, CardContent } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Progress } from '../../components/ui/progress';
import { useAchievementStore, useGameStore, useSettingsStore } from '../../store';
import { RainbowAchievementRing } from '../../components/achievements/RainbowAchievementRing';
import { SteamClient } from '../../services/steam-client';
import { createApiTransport } from '../../lib/api-transport';
import {
  batchSyncAchievements,
  buildSyncCandidates,
  buildIncrementalCandidates,
} from '../../services/achievement-sync';
import type { AchievementRecord, AchievementEntry } from '../../db/types';

// ═══ 类型 ═══

type StatusFilter = 'all' | 'completed' | 'in_progress' | 'not_started';
type SortKey = 'percentage' | 'total' | 'unlocked' | 'name' | 'recentUnlock';

/** achievement-core 的 onRecord 回调返回的结构（结构化类型，无需导入 @steam/achievement-core） */
interface SyncRecordLike {
  appId: number;
  name: string;
  unlocked: number;
  total: number;
  globalPercent: number;
  syncedAt: number;
  achievements: Array<{
    apiname: string;
    displayName: string;
    description: string;
    hidden: boolean;
    icon: string;
    icongray: string;
    achieved: boolean;
    unlocktime: number;
    globalPercent?: number;
  }>;
}

// ═══ 工具函数 ═══

/**
 * 将 achievement-core 的 SyncRecordLike 转换为 Dexie 持久化的 AchievementRecord
 *
 * 必须完整转换，否则 achievements 数组不会写入 Dexie，导致页面崩溃。
 */
function toAchievementRecord(
  like: SyncRecordLike,
  language: string = 'schinese',
): AchievementRecord {
  const achievements: AchievementEntry[] = like.achievements.map((a) => ({
    apiname: a.apiname,
    displayName: a.displayName,
    description: a.description,
    hidden: a.hidden,
    icon: a.icon,
    icongray: a.icongray,
    achieved: a.achieved,
    unlocktime: a.unlocktime,
    ...(a.globalPercent != null ? { globalPercent: a.globalPercent } : {}),
  }));

  return {
    appId: like.appId,
    gameName: like.name,
    achievements,
    total: like.total,
    unlocked: like.unlocked,
    percentage: like.globalPercent,
    updatedAt: like.syncedAt,
    source: 'steam-api',
    language,
  };
}

function formatUnlockTime(timestamp: number): string {
  if (!timestamp) return '';
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

// ═══ KPI 卡片 ═══

function KpiCard({ icon: Icon, label, value, sub, accent }: {
  icon: any; label: string; value: string | number; sub?: string; accent: string;
}) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="flex items-center gap-4 p-4">
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', accent)}>
          <Icon size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="text-xl font-bold tabular-nums">{value}</p>
          {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

// ═══ 单个成就条目 ═══

function AchievementItem({ achievement, showHidden }: { achievement: AchievementEntry; showHidden: boolean }) {
  if (achievement.hidden && !achievement.achieved && !showHidden) {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-muted/30 p-2 opacity-60">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted">
          <EyeOff size={16} className="text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-muted-foreground">隐藏成就</p>
          <p className="text-xs text-muted-foreground">完成此成就后解锁</p>
        </div>
      </div>
    );
  }

  const iconUrl = achievement.achieved ? achievement.icon : achievement.icongray;
  const hasIcon = iconUrl && iconUrl.length > 0;

  return (
    <div className={cn(
      'flex items-center gap-3 rounded-lg p-2 transition-colors',
      achievement.achieved ? 'bg-emerald-500/5' : 'bg-muted/20',
    )}>
      {/* 图标 */}
      <div className="relative h-10 w-10 shrink-0">
        {hasIcon ? (
          <img
            src={iconUrl}
            alt={achievement.displayName}
            className={cn(
              'h-full w-full rounded-md object-cover',
              !achievement.achieved && 'grayscale opacity-60',
            )}
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <div className={cn(
            'flex h-full w-full items-center justify-center rounded-md',
            achievement.achieved ? 'bg-emerald-500/20' : 'bg-muted',
          )}>
            {achievement.achieved ? <CheckCircle2 size={18} className="text-emerald-400" /> : <Lock size={18} className="text-muted-foreground" />}
          </div>
        )}
        {/* 已解锁标记 */}
        {achievement.achieved && (
          <div className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500">
            <CheckCircle2 size={10} className="text-white" />
          </div>
        )}
      </div>

      {/* 信息 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className={cn(
            'truncate text-sm font-medium',
            achievement.achieved ? 'text-foreground' : 'text-muted-foreground',
          )}>
            {achievement.displayName}
          </p>
          {achievement.hidden && (
            <Badge variant="outline" className="shrink-0 px-1 py-0 text-[9px]">
              <EyeOff size={8} className="mr-0.5" /> 隐藏
            </Badge>
          )}
        </div>
        {achievement.description && (
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{achievement.description}</p>
        )}
        <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground">
          {achievement.achieved && achievement.unlocktime > 0 && (
            <span className="flex items-center gap-0.5">
              <Clock size={9} /> {formatUnlockTime(achievement.unlocktime)}
            </span>
          )}
          {achievement.globalPercent !== undefined && achievement.globalPercent > 0 && (
            <span className="flex items-center gap-0.5">
              <BarChart3 size={9} /> 全球 {achievement.globalPercent.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* 状态 */}
      <div className="shrink-0">
        {achievement.achieved ? (
          <CheckCircle2 size={18} className="text-emerald-400" />
        ) : (
          <Lock size={18} className="text-muted-foreground/40" />
        )}
      </div>
    </div>
  );
}

// ═══ 游戏成就卡片 ═══

function GameAchievementCard({
  record,
  isExpanded,
  onToggle,
  showHidden,
}: {
  record: AchievementRecord;
  isExpanded: boolean;
  onToggle: () => void;
  showHidden: boolean;
}) {
  const progressColor = record.percentage >= 100
    ? 'bg-emerald-500'
    : record.percentage > 50
      ? 'bg-blue-500'
      : record.percentage > 0
        ? 'bg-amber-500'
        : 'bg-muted';

  const statusLabel = record.percentage >= 100
    ? '已全成就'
    : record.unlocked > 0
      ? '进行中'
      : '未开始';

  const statusColor = record.percentage >= 100
    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    : record.unlocked > 0
      ? 'text-blue-400 bg-blue-500/10 border-blue-500/20'
      : 'text-muted-foreground bg-muted/10 border-border';

  // 最近解锁的成就（guard: achievements 可能为 undefined，见于部分同步失败或旧数据）
  const achievements = record.achievements ?? [];
  const recentAch = achievements
    .filter((a) => a.achieved && a.unlocktime > 0)
    .sort((a, b) => b.unlocktime - a.unlocktime)[0];

  return (
    <div className="rounded-xl border border-border bg-card transition-all hover:border-primary/20">
      {/* 游戏头部 */}
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-4 p-4 text-left"
      >
        {/* 游戏封面 */}
        <img
          src={`https://cdn.akamai.steamstatic.com/steam/apps/${record.appId}/header.jpg`}
          alt={record.gameName}
          className="h-[42px] w-[80px] shrink-0 rounded-md object-cover"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 63"><rect fill="%231b2838" width="160" height="63"/><text x="80" y="35" text-anchor="middle" fill="%238f98a0" font-size="9">No Cover</text></svg>`;
          }}
        />

        {/* 游戏信息 */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold">{record.gameName}</p>
            <Badge variant="outline" className={cn('shrink-0 text-[10px]', statusColor)}>
              {statusLabel}
            </Badge>
          </div>
          <div className="mt-1.5 flex items-center gap-3">
            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-secondary">
              <div
                className={cn('h-full rounded-full transition-all duration-500', progressColor)}
                style={{ width: `${Math.min(record.percentage, 100)}%` }}
              />
            </div>
            <span className="shrink-0 text-xs font-bold tabular-nums">
              {record.percentage.toFixed(1)}%
            </span>
          </div>
          <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground">
            <span>{record.unlocked}/{record.total} 成就</span>
            {recentAch && (
              <span className="flex items-center gap-0.5">
                <Clock size={9} /> 最近: {recentAch.displayName}
              </span>
            )}
          </div>
        </div>

        {/* 展开箭头 */}
        <div className="shrink-0">
          {isExpanded ? (
            <ChevronDown size={18} className="text-muted-foreground" />
          ) : (
            <ChevronRight size={18} className="text-muted-foreground" />
          )}
        </div>
      </button>

      {/* 展开的成就列表 */}
      {isExpanded && (
        <div className="border-t border-border px-4 pb-4 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              成就详情 ({record.unlocked}/{record.total})
            </p>
            <p className="text-[11px] text-muted-foreground">
              同步于 {new Date(record.updatedAt).toLocaleString('zh-CN')}
            </p>
          </div>
          <div className="space-y-1">
            {achievements
              .sort((a, b) => {
                // 已解锁的排前面
                if (a.achieved !== b.achieved) return a.achieved ? -1 : 1;
                // 同状态按解锁时间降序
                return b.unlocktime - a.unlocktime;
              })
              .map((ach) => (
                <AchievementItem
                  key={ach.apiname}
                  achievement={ach}
                  showHidden={showHidden}
                />
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ═══ 主页面 ═══

export default function AchievementsPage() {
  const { records, syncing, syncProgress, syncError, setSyncing, setSyncProgress, setSyncError, upsertRecord, clearAll } = useAchievementStore();
  const { games } = useGameStore();
  const { settings } = useSettingsStore();

  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('percentage');
  const [expandedAppId, setExpandedAppId] = useState<number | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [syncLog, setSyncLog] = useState<string[]>([]);
  const [syncMode, setSyncMode] = useState<'full' | 'incremental' | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, []);

  // ═══ 同步逻辑（并发池 + 边获取边保存） ═══

  const runSync = useCallback(async (
    candidates: { appId: number; name: string }[],
    mode: 'full' | 'incremental',
  ) => {
    const { steam } = settings;
    if (!steam?.apiKey || !steam?.steamId) {
      setSyncError('请先在设置中配置 Steam API Key 和 Steam ID');
      return;
    }

    if (candidates.length === 0) {
      setSyncLog([mode === 'incremental' ? '没有需要增量同步的游戏（近期无游玩或已全成就且同步不久）' : '没有需要同步的游戏']);
      return;
    }

    setSyncing(true);
    setSyncMode(mode);
    setSyncError(null);
    setSyncLog([]);
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }

    try {
      const transport = createApiTransport();
      const client = new SteamClient({
        apiKey: steam.apiKey,
        steamId: steam.steamId,
        transport,
      });

      let successCount = 0;
      const startTime = Date.now();

      await batchSyncAchievements(client, candidates, {
        language: 'schinese',
        onProgress: (progress: { appId: number; gameName: string; current: number; total: number; stage: 'schema' | 'achievements' | 'merge' | 'done' | 'error'; error?: string }) => {
          if (!isMountedRef.current) return;
          setSyncProgress(progress);
          if (progress.stage === 'error') {
            setSyncLog((prev) => [...prev, `✗ ${progress.gameName}: ${progress.error}`]);
          }
        },
        onRecord: async (record: SyncRecordLike) => {
          if (!isMountedRef.current) return;
          successCount++;
          // 关键：将 AchievementRecordLike 转换为完整的 AchievementRecord（含 achievements 数组）
          // 否则 achievements 数组不会持久化到 Dexie，导致页面读取时 undefined
          const fullRecord = toAchievementRecord(record, 'schinese');
          await upsertRecord(fullRecord);
          setSyncLog((prev) => [...prev, `✓ ${fullRecord.gameName} — ${fullRecord.unlocked}/${fullRecord.total} 成就`]);
        },
      });

      if (isMountedRef.current) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
        const rate = successCount > 0 ? (successCount / ((Date.now() - startTime) / 60000)).toFixed(1) : '0';
        setSyncLog((prev) => [
          ...prev,
          `\n同步完成：${successCount} 个游戏有成就数据 | 耗时 ${elapsed}s | 速率 ~${rate} 游戏/分`,
        ]);
      }
    } catch (err) {
      if (isMountedRef.current) {
        setSyncError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (isMountedRef.current) {
        setSyncing(false);
        setSyncMode(null);
        setSyncProgress(null);
        dismissTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) setSyncLog([]);
        }, 5000);
      }
    }
  }, [settings, setSyncing, setSyncError, setSyncProgress, upsertRecord]);

  /** 全量同步 */
  const handleFullSync = useCallback(async () => {
    const candidates = buildSyncCandidates(
      games.map((g) => ({
        appid: g.appId,
        name: g.name.cn || g.name.en || `App ${g.appId}`,
        playtime_forever: g.playtime || 0,
        has_community_visible_stats: true,
      })),
      undefined,
      false,
    );
    await runSync(candidates, 'full');
  }, [games, runSync]);

  /** 增量同步（基于最近游玩记录） */
  const handleIncrementalSync = useCallback(async () => {
    const { steam } = settings;
    if (!steam?.apiKey || !steam?.steamId) {
      setSyncError('请先在设置中配置 Steam API Key 和 Steam ID');
      return;
    }

    setSyncing(true);
    setSyncMode('incremental');
    setSyncError(null);
    setSyncLog(['正在分析最近游玩记录...']);

    try {
      const transport = createApiTransport();
      const client = new SteamClient({
        apiKey: steam.apiKey,
        steamId: steam.steamId,
        transport,
      });

      const candidates = await buildIncrementalCandidates(
        client,
        games.map((g) => ({
          appid: g.appId,
          name: g.name.cn || g.name.en || `App ${g.appId}`,
          playtime_forever: g.playtime || 0,
        })),
        records,
      );

      if (isMountedRef.current) {
        setSyncLog([`增量分析完成：${candidates.length} 个游戏需要同步`]);
      }

      // 复用 runSync，但需要临时关闭 syncing 状态（runSync 内部会重新设置）
      setSyncing(false);
      await runSync(candidates, 'incremental');
    } catch (err) {
      if (isMountedRef.current) {
        setSyncError(err instanceof Error ? err.message : String(err));
        setSyncing(false);
        setSyncMode(null);
      }
    }
  }, [settings, games, records, setSyncing, setSyncError, runSync]);

  // ═══ 计算统计 ═══

  const summary = useMemo(() => {
    const withAch = records.filter((r) => r.total > 0);
    const totalAch = withAch.reduce((s, r) => s + r.total, 0);
    const totalUnlocked = withAch.reduce((s, r) => s + r.unlocked, 0);
    const overallPct = totalAch > 0 ? (totalUnlocked / totalAch) * 100 : 0;
    const completed = withAch.filter((r) => r.percentage >= 100).length;
    const inProgress = withAch.filter((r) => r.unlocked > 0 && r.percentage < 100).length;
    const notStarted = withAch.filter((r) => r.unlocked === 0).length;
    return { withAch, totalAch, totalUnlocked, overallPct, completed, inProgress, notStarted };
  }, [records]);

  // ═══ 过滤和排序 ═══

  const displayRecords = useMemo(() => {
    let list = records.filter((r) => r.total > 0);

    // 搜索
    if (searchText) {
      const q = searchText.toLowerCase();
      list = list.filter((r) => r.gameName.toLowerCase().includes(q));
    }

    // 状态过滤
    switch (statusFilter) {
      case 'completed': list = list.filter((r) => r.percentage >= 100); break;
      case 'in_progress': list = list.filter((r) => r.unlocked > 0 && r.percentage < 100); break;
      case 'not_started': list = list.filter((r) => r.unlocked === 0); break;
    }

    // 排序
    switch (sortBy) {
      case 'percentage': list.sort((a, b) => b.percentage - a.percentage); break;
      case 'total': list.sort((a, b) => b.total - a.total); break;
      case 'unlocked': list.sort((a, b) => b.unlocked - a.unlocked); break;
      case 'name': list.sort((a, b) => a.gameName.localeCompare(b.gameName)); break;
      case 'recentUnlock': {
        const getRecentTime = (r: AchievementRecord) =>
          Math.max(0, ...(r.achievements ?? []).filter((a) => a.achieved).map((a) => a.unlocktime));
        list.sort((a, b) => getRecentTime(b) - getRecentTime(a));
        break;
      }
    }

    return list;
  }, [records, searchText, statusFilter, sortBy]);

  // ═══ 筛选选项 ═══

  const filterOptions: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: summary.withAch.length },
    { key: 'completed', label: '已全成就', count: summary.completed },
    { key: 'in_progress', label: '进行中', count: summary.inProgress },
    { key: 'not_started', label: '未开始', count: summary.notStarted },
  ];

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: 'percentage', label: '完成率' },
    { key: 'total', label: '成就总数' },
    { key: 'unlocked', label: '已解锁' },
    { key: 'name', label: '名称' },
    { key: 'recentUnlock', label: '最近解锁' },
  ];

  const hasData = records.length > 0 && summary.totalAch > 0;

  return (
    <div className="space-y-6">
      {/* ═══ 页面标题 ═══ */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Trophy size={24} className="text-amber-400" />
            成就中心
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            查看和管理你的 Steam 游戏成就
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasData && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleIncrementalSync}
                disabled={syncing}
                title="基于最近游玩记录智能同步，只更新活跃游戏"
              >
                {syncing && syncMode === 'incremental' ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                增量同步
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground hover:text-destructive"
                onClick={async () => {
                  if (confirm('确定要清除所有成就数据吗？')) {
                    await clearAll();
                  }
                }}
              >
                <Trash2 size={14} />
              </Button>
            </>
          )}
          <Button
            size="sm"
            className="gap-1.5"
            onClick={handleFullSync}
            disabled={syncing}
          >
            {syncing && syncMode === 'full' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            {hasData ? '全量同步' : '同步成就'}
          </Button>
        </div>
      </div>

      {/* ═══ 同步进度 ═══ */}
      {syncing && syncProgress && (
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="flex items-center gap-4 py-3">
            <Loader2 size={18} className="animate-spin text-primary" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">
                  {syncMode === 'incremental' ? '增量同步' : '全量同步'} ({syncProgress.current}/{syncProgress.total})
                </p>
                <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                  并发×3
                </span>
              </div>
              <p className="truncate text-xs text-muted-foreground">{syncProgress.gameName}</p>
              <Progress value={(syncProgress.current / syncProgress.total) * 100} className="mt-1.5 h-1.5" />
            </div>
          </CardContent>
        </Card>
      )}

      {/* ═══ 同步错误 ═══ */}
      {syncError && (
        <Card className="border-destructive/20 bg-destructive/5">
          <CardContent className="py-3">
            <p className="text-sm text-destructive">{syncError}</p>
          </CardContent>
        </Card>
      )}

      {/* ═══ 同步日志 ═══ */}
      {syncLog.length > 0 && (
        <Card>
          <CardContent className="max-h-32 overflow-y-auto py-2">
            {syncLog.map((log, i) => (
              <p key={i} className={cn(
                'text-xs font-mono',
                log.startsWith('✓') ? 'text-emerald-400' : log.startsWith('✗') ? 'text-red-400' : 'text-muted-foreground',
              )}>
                {log}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      {/* ═══ 无数据引导 ═══ */}
      {!hasData && !syncing && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-4 py-16">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10">
              <Trophy size={28} className="text-amber-400" />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-semibold">同步你的 Steam 成就</h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                从 Steam API 获取你所有游戏的成就数据，包括图标、描述、解锁状态和全球完成率。
                需要先在设置中配置 Steam API Key 和 Steam ID。
              </p>
            </div>
            <Button className="gap-2" onClick={handleFullSync} disabled={syncing}>
              {syncing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              开始同步
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ═══ 有数据时的完整面板 ═══ */}
      {hasData && (
        <>
          {/* KPI 卡片 */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              icon={Gamepad2}
              label="有成就游戏"
              value={summary.withAch.length}
              sub="款"
              accent="bg-amber-500/10 text-amber-400"
            />
            <KpiCard
              icon={Award}
              label="成就总数"
              value={summary.totalAch.toLocaleString()}
              sub={`已解锁 ${summary.totalUnlocked.toLocaleString()}`}
              accent="bg-blue-500/10 text-blue-400"
            />
            <KpiCard
              icon={Target}
              label="总体完成率"
              value={`${summary.overallPct.toFixed(1)}%`}
              accent="bg-emerald-500/10 text-emerald-400"
            />
            <KpiCard
              icon={CheckCircle2}
              label="全成就达成"
              value={summary.completed}
              sub={`共 ${summary.withAch.length} 款`}
              accent="bg-violet-500/10 text-violet-400"
            />
          </div>

          {/* 彩虹成就环 */}
          <div className="flex justify-center">
            <RainbowAchievementRing
              percent={summary.overallPct}
              size={140}
              label={`${summary.overallPct.toFixed(1)}%`}
              subLabel={`${summary.totalUnlocked.toLocaleString()} / ${summary.totalAch.toLocaleString()}`}
            />
          </div>

          {/* 工具栏 */}
          <div className="flex flex-wrap items-center gap-3">
            {/* 搜索 */}
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="搜索游戏名称..."
                className="h-9 w-full rounded-lg border border-border bg-background pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {searchText && (
                <button onClick={() => setSearchText('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  ×
                </button>
              )}
            </div>

            {/* 排序 */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {sortOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>按{opt.label}排序</option>
              ))}
            </select>

            {/* 显示隐藏成就 */}
            <Button
              variant="outline"
              size="sm"
              className={cn('gap-1.5', showHidden && 'border-primary/40')}
              onClick={() => setShowHidden(!showHidden)}
            >
              {showHidden ? <Eye size={14} /> : <EyeOff size={14} />}
              隐藏成就
            </Button>
          </div>

          {/* 状态过滤标签 */}
          <div className="flex items-center gap-1.5">
            <Filter size={14} className="text-muted-foreground" />
            {filterOptions.map((opt) => (
              <button
                key={opt.key}
                onClick={() => setStatusFilter(opt.key)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  statusFilter === opt.key
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.label}
                <span className={cn(
                  'rounded px-1 text-[10px]',
                  statusFilter === opt.key ? 'bg-primary-foreground/20' : 'bg-secondary',
                )}>
                  {opt.count}
                </span>
              </button>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">
              显示 {displayRecords.length} / {summary.withAch.length}
            </span>
          </div>

          {/* 游戏成就列表 */}
          <div className="space-y-2">
            {displayRecords.map((record) => (
              <GameAchievementCard
                key={record.appId}
                record={record}
                isExpanded={expandedAppId === record.appId}
                onToggle={() => setExpandedAppId(expandedAppId === record.appId ? null : record.appId)}
                showHidden={showHidden}
              />
            ))}
          </div>

          {displayRecords.length === 0 && (
            <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-border">
              <p className="text-sm text-muted-foreground">没有匹配的游戏</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// 游戏手柄图标（用于 KPI 卡片）
function Gamepad2(props: React.SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={props.size || 24} height={props.size || 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <line x1="6" x2="10" y1="11" y2="11" /><line x1="8" x2="8" y1="9" y2="13" /><line x1="15" x2="15.01" y1="12" y2="12" /><line x1="18" x2="18.01" y1="10" y2="10" /><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
    </svg>
  );
}
