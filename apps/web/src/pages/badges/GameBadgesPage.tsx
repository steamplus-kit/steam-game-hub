/**
 * 游戏徽章页面(重构版)
 *
 * 信息架构:统一 KPI → URL 同步标签页 → 每个数据只出现一次
 *   - 统一 KPI:总徽章 / 已满级 / 总 XP / 待掉落 / 最高稀有度
 *   - 标签页(深链接 ?tab=):
 *       overview  总览(等级进度 + 分布 + 分类 + 价值 Top + 稀有度)
 *       games     游戏勋章(按游戏分组,可折叠)
 *       events    活动与大奖(Steam 大奖 + 节日活动)
 *       community 社区勋章
 *       all       全部徽章(搜索 / 筛选 / 导入)
 *
 * 数据来源:useBadgeStore(由数据同步或导入写入 Dexie)
 */

import { useState, useMemo, useRef, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Award, Search, Upload, CheckCircle2, Clock, Coins, Layers,
  AlertCircle, Sparkles, Trophy, Calendar, Medal,
} from 'lucide-react';
import { useBadgeStore, usePlayerStore } from '@/store';
import { computeBadgeScores } from '@/services/badgeValueEngine';
import { classifyBadges, computeBadgeStats } from '@/lib/steamBadgeClassifier';
import { parseBadgeData } from '@steam/data-core';
import type { BadgeRecord } from '@/db/types';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { BadgeValueDashboard } from '@/components/badges/BadgeValueDashboard';
import { RarityBadge } from '@/components/badges/RarityBadge';
import {
  LevelProgressCard,
  LevelDistribution,
  CategoryOverview,
  AwardsShowcase,
  GameBadgeGroups,
  EventBadgeGroups,
  CommunityBadgesView,
} from '@/components/badges/SteamSpecialAwardsPanel';
import { ROUTES } from '@/router';

const numFmt = new Intl.NumberFormat('zh-CN');

// ═════ 类型 ═════

type BadgeTab = 'overview' | 'games' | 'events' | 'community' | 'all';
type BadgeFilter = 'all' | 'completed' | 'in_progress';

const VALID_TABS: BadgeTab[] = ['overview', 'games', 'events', 'community', 'all'];
const VALID_FILTERS: BadgeFilter[] = ['all', 'completed', 'in_progress'];

// ═════ 统一 KPI ═════

function KpiBar({ badges, topScore }: { badges: BadgeRecord[]; topScore: number }) {
  const stats = useMemo(() => ({
    total: badges.length,
    completed: badges.filter((b) => b.isCompleted).length,
    totalXp: badges.reduce((sum, b) => sum + b.xp, 0),
    pendingDrops: badges.reduce((sum, b) => sum + b.drops, 0),
  }), [badges]);

  const items = [
    { label: '总徽章', value: numFmt.format(stats.total), icon: Award, gradient: 'bg-gradient-cyan' },
    { label: '已满级', value: numFmt.format(stats.completed), icon: CheckCircle2, gradient: 'bg-gradient-amber' },
    { label: '总 XP', value: numFmt.format(stats.totalXp), icon: Coins, gradient: 'bg-gradient-emerald' },
    { label: '待掉落', value: numFmt.format(stats.pendingDrops), icon: Clock, gradient: 'bg-gradient-rose' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
      {items.map(({ label, value, icon: Icon, gradient }) => (
        <div key={label} className="card-hover flex items-center gap-3 rounded-xl border border-border bg-card p-3">
          <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', gradient)} aria-hidden="true">
            <Icon size={18} className="text-white" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold tabular-nums">{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        </div>
      ))}
      {/* 最高稀有度 */}
      <div className="card-hover col-span-2 flex items-center gap-3 rounded-xl border border-border bg-card p-3 md:col-span-2 lg:col-span-1">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500" aria-hidden="true">
          <Sparkles size={18} className="text-white" />
        </div>
        <div className="min-w-0">
          {topScore > 0 ? (
            <RarityBadge score={topScore} />
          ) : (
            <p className="text-sm font-medium text-muted-foreground">暂无</p>
          )}
          <p className="text-xs text-muted-foreground">最高稀有度</p>
        </div>
      </div>
    </div>
  );
}

// ═════ 徽章卡片 ═════

function BadgeCard({ badge }: { badge: BadgeRecord }) {
  return (
    <div className={cn(
      'card-hover rounded-xl border p-4 transition-[transform,box-shadow,border-color]',
      badge.isCompleted ? 'border-amber/30 bg-amber/5' : 'border-border bg-card',
    )}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
              badge.isCompleted ? 'bg-gradient-amber text-white' : 'bg-secondary text-muted-foreground',
            )} aria-hidden="true">
              {badge.level}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{badge.badgeName}</p>
              <p className="truncate text-xs text-muted-foreground">{badge.gameName}</p>
            </div>
          </div>
        </div>
        {badge.isCompleted && (
          <span className="flex shrink-0 items-center gap-1 rounded bg-amber/10 px-1.5 py-0.5 text-xs font-medium text-amber">
            <CheckCircle2 size={11} aria-hidden="true" />满级
          </span>
        )}
      </div>
      {badge.total > 0 && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><Layers size={11} aria-hidden="true" />卡牌 {badge.collected}/{badge.total}</span>
            <span className="tabular-nums">{badge.progress}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={badge.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${badge.badgeName} 卡牌进度`}>
            <div className={cn('h-full rounded-full transition-[width] duration-500', badge.isCompleted ? 'bg-gradient-amber' : 'bg-gradient-cyan')} style={{ width: `${badge.progress}%` }} />
          </div>
        </div>
      )}
      <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><Coins size={11} aria-hidden="true" /><span className="tabular-nums">{badge.xp}</span> XP</span>
        {badge.drops > 0 && <span className="flex items-center gap-1 text-primary"><Clock size={11} aria-hidden="true" /><span className="tabular-nums">{badge.drops}</span> 掉落</span>}
      </div>
    </div>
  );
}

// ═════ 全部徽章(搜索 / 筛选 / 导入) ═════

function AllBadgesTab({ badges }: { badges: BadgeRecord[] }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = (VALID_FILTERS.includes(searchParams.get('filter') as BadgeFilter) ? searchParams.get('filter') : 'all') as BadgeFilter;
  const searchQuery = searchParams.get('q') ?? '';
  const [importStatus, setImportStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [importMsg, setImportMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const { importBadges } = useBadgeStore();

  const filteredBadges = useMemo(() => {
    let result = badges;
    if (filter === 'completed') result = result.filter((b) => b.isCompleted);
    if (filter === 'in_progress') result = result.filter((b) => !b.isCompleted);
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (b) =>
          b.gameName.toLowerCase().includes(q) ||
          b.badgeName.toLowerCase().includes(q),
      );
    }
    return result;
  }, [badges, filter, searchQuery]);

  const updateParam = useCallback((key: string, value: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleImport = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus('loading');
    setImportMsg('');
    try {
      const text = await file.text();
      const parsed = parseBadgeData(text);
      if (parsed.success && parsed.data.length > 0) {
        await importBadges(parsed.data, 'import');
        setImportStatus('success');
        setImportMsg(`成功导入 ${numFmt.format(parsed.data.length)} 条徽章`);
      } else {
        setImportStatus('error');
        setImportMsg(parsed.errors.join('; ') || '解析失败');
      }
    } catch (err) {
      setImportStatus('error');
      setImportMsg(err instanceof Error ? err.message : '文件读取失败');
    }
    if (fileRef.current) fileRef.current.value = '';
  }, [importBadges]);

  return (
    <div className="space-y-4">
      {/* 搜索 + 筛选 */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <label htmlFor="badge-search" className="sr-only">搜索徽章</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            id="badge-search"
            name="badge-search"
            type="search"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => updateParam('q', e.target.value)}
            placeholder="搜索游戏或徽章名…"
            className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>
        <div className="flex gap-2" role="group" aria-label="徽章筛选">
          {(['all', 'completed', 'in_progress'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => updateParam('filter', f === 'all' ? '' : f)}
              aria-pressed={filter === f}
              className={cn(
                'rounded-lg px-4 py-2 text-sm font-medium transition-[background-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                filter === f
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border hover:bg-accent',
              )}
            >
              {f === 'all' ? '全部' : f === 'completed' ? '已满级' : '进行中'}
            </button>
          ))}
        </div>
      </div>

      {/* 计数 + 导入 */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">共 <span className="tabular-nums">{filteredBadges.length}</span> 个徽章</p>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-[background-color] hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <Upload size={16} aria-hidden="true" />导入徽章数据
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt"
          onChange={handleImport}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
      </div>

      {/* 导入状态消息 */}
      <div aria-live="polite">
        {importStatus === 'success' && (
          <div className="flex items-center gap-2 rounded-lg bg-green-500/10 p-3 text-sm text-green-600">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{importMsg}</span>
          </div>
        )}
        {importStatus === 'error' && (
          <div className="flex items-center gap-2 rounded-lg bg-red-500/10 p-3 text-sm text-red-600">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            <span>{importMsg}</span>
          </div>
        )}
      </div>

      {/* 列表 / 空状态 */}
      {filteredBadges.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border p-8 text-center">
          <Award className="mb-4 h-12 w-12 text-muted-foreground" aria-hidden="true" />
          <h3 className="mb-2 text-lg font-semibold">暂无徽章数据</h3>
          <p className="text-sm text-muted-foreground">
            点击上方按钮导入 Steam 徽章数据,或在「数据同步」页拉取你的徽章
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBadges.slice(0, 120).map((badge) => (
            <BadgeCard key={badge.id ?? badge.uid} badge={badge} />
          ))}
        </div>
      )}
      {filteredBadges.length > 120 && (
        <p className="text-center text-xs text-muted-foreground">
          仅显示前 120 个,共 {numFmt.format(filteredBadges.length)} 个,请使用搜索缩小范围
        </p>
      )}
    </div>
  );
}

// ═════ 主页面 ═════

export default function GameBadgesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { badges } = useBadgeStore();
  const { player } = usePlayerStore();

  const activeTab = (VALID_TABS.includes(searchParams.get('tab') as BadgeTab) ? searchParams.get('tab') : 'overview') as BadgeTab;

  const handleTabChange = useCallback((value: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', value);
      // 切换标签时清除搜索/筛选
      if (value !== 'all') {
        next.delete('q');
        next.delete('filter');
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  /* 徽章价值评分 */
  const badgeScores = useMemo(() => computeBadgeScores(badges, {}), [badges]);
  const topScore = badgeScores.length > 0 ? badgeScores[0].score : 0;

  /* 累计 XP */
  const totalXp = useMemo(() => badges.reduce((s, b) => s + (b.xp || 0), 0), [badges]);

  /* 分类 + 统计(总览页复用) */
  const classified = useMemo(() => classifyBadges(badges), [badges]);
  const stats = useMemo(() => computeBadgeStats(badges), [badges]);

  /* 空状态 */
  if (badges.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border p-12 text-center">
        <Award className="mb-4 h-16 w-16 text-muted-foreground" aria-hidden="true" />
        <h1 className="mb-2 text-2xl font-bold tracking-tight">游戏徽章</h1>
        <p className="mb-4 max-w-md text-sm text-muted-foreground">
          同步 Steam 徽章后即可查看等级进度、价值分析、Steam 大奖与全部徽章
        </p>
        <Link
          to={ROUTES.SYNC}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-[background-color] hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          前往数据同步
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 标题区 */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">游戏徽章</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Steam 等级进度、价值分析、大奖与勋章总览
          </p>
        </div>
      </div>

      {/* 统一 KPI */}
      <KpiBar badges={badges} topScore={topScore} />

      {/* 标签页 */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <div className="overflow-x-auto">
          <TabsList className="flex w-max rounded-xl border border-border bg-card p-1">
            <TabsTrigger value="overview" className="gap-1.5 rounded-lg">
              <Sparkles size={14} aria-hidden="true" />总览
            </TabsTrigger>
            <TabsTrigger value="games" className="gap-1.5 rounded-lg">
              <Trophy size={14} aria-hidden="true" />游戏勋章
              <span className="tabular-nums text-muted-foreground">({classified.gameBadges.length})</span>
            </TabsTrigger>
            <TabsTrigger value="events" className="gap-1.5 rounded-lg">
              <Calendar size={14} aria-hidden="true" />活动与大奖
              {(classified.eventBadges.length > 0) && (
                <span className="tabular-nums text-muted-foreground">({classified.eventBadges.length})</span>
              )}
            </TabsTrigger>
            <TabsTrigger value="community" className="gap-1.5 rounded-lg">
              <Medal size={14} aria-hidden="true" />社区勋章
              {(classified.communityBadges.length > 0) && (
                <span className="tabular-nums text-muted-foreground">({classified.communityBadges.length})</span>
              )}
            </TabsTrigger>
            <TabsTrigger value="all" className="gap-1.5 rounded-lg">
              <Layers size={14} aria-hidden="true" />全部徽章
              <span className="tabular-nums text-muted-foreground">({badges.length})</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 总览 */}
        <TabsContent value="overview" className="space-y-5">
          {/* 等级进度 + 最高稀有度 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <LevelProgressCard
                level={player?.level ?? 0}
                xp={totalXp}
                badgeCount={stats.total}
                completedCount={stats.completed}
              />
            </div>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Award size={16} className="text-violet-400" aria-hidden="true" />
                  最高稀有度
                </CardTitle>
              </CardHeader>
              <CardContent className="flex h-[calc(100%-3rem)] items-center justify-center">
                {topScore > 0 ? (
                  <div className="space-y-2 text-center">
                    <RarityBadge score={topScore} size="sm" />
                    <p className="text-xs text-muted-foreground">
                      基于徽章综合价值评分自动分级
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">暂无徽章数据</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* 等级分布 + 分类统计 */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Layers size={16} className="text-cyan-400" aria-hidden="true" />
                  等级分布
                </CardTitle>
              </CardHeader>
              <CardContent>
                <LevelDistribution levelDist={stats.levelDist} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Award size={16} className="text-amber-400" aria-hidden="true" />
                  分类统计
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CategoryOverview classified={classified} stats={stats} />
              </CardContent>
            </Card>
          </div>

          {/* 价值分析 Top */}
          <section className="space-y-2">
            <header className="flex items-center gap-2 text-sm font-semibold text-foreground/90">
              <Sparkles size={16} className="text-amber-400" aria-hidden="true" />
              价值分析
            </header>
            <BadgeValueDashboard
              badges={badges}
              scores={badgeScores}
              showDistribution={false}
            />
          </section>
        </TabsContent>

        {/* 游戏勋章 */}
        <TabsContent value="games">
          <GameBadgeGroups classified={classified} />
        </TabsContent>

        {/* 活动与大奖 */}
        <TabsContent value="events" className="space-y-5">
          <AwardsShowcase classified={classified} />
          <EventBadgeGroups classified={classified} />
        </TabsContent>

        {/* 社区勋章 */}
        <TabsContent value="community">
          <CommunityBadgesView classified={classified} />
        </TabsContent>

        {/* 全部徽章 */}
        <TabsContent value="all">
          <AllBadgesTab badges={badges} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
