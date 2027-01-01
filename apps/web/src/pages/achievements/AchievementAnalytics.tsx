/**
 * 成就统计分析页面
 *
 * 展示用户成就数据的多维度统计分析：
 * - 总览卡片（总成就数、已解锁、完成率、完美游戏数）
 * - 完成度分布图表（纯 div 条形图）
 * - 稀有成就列表
 * - 成就解锁时间线
 * - 成就获取速度指标
 *
 * 使用 FeatureGate 包裹，需要开启 'achievement-analytics' 功能开关。
 * 使用 Tailwind CSS dark 主题，从 achievementStore 读取数据。
 */

import { useMemo } from 'react';
import {
  Trophy, Target, CheckCircle2, Sparkles, Clock,
  TrendingUp, BarChart3, Zap, Star,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card, CardContent } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Progress } from '../../components/ui/progress';
import { useAchievementStore } from '../../store/achievementStore';
import { FeatureGate } from '../../components/FeatureGate';
import {
  calculateAchievementStats,
  calculateCompletionDistribution,
  findRareAchievements,
  calculateAchievementTimeline,
  calculatePerfectGames,
  calculateAchievementVelocity,
} from '../../services/achievement-analytics';
import type {
  CompletionDistribution,
  TimelinePoint,
  PerfectGame,
  AchievementVelocity,
} from '../../services/achievement-analytics';
import type { AchievementEntry } from '../../db/types';

// ═══ 工具函数 ═══

/** 格式化 Unix 时间戳（秒）为本地日期字符串 */
function formatTimestamp(timestamp: number): string {
  if (!timestamp) return '';
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

/** 格式化月份标签为中文短格式 */
function formatMonth(month: string): string {
  const [year, m] = month.split('-');
  return `${year}年${parseInt(m)}月`;
}

// ═══ 子组件 ═══

/** 概览统计卡片 */
function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  accent: string;
}) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="flex items-center gap-4 p-4">
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', accent)}>
          <Icon size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {label}
          </p>
          <p className="text-xl font-bold tabular-nums">{value}</p>
          {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

/** 完成度分布条形图 */
function DistributionChart({ data }: { data: CompletionDistribution[] }) {
  // 找出最大值用于计算条形宽度
  const maxCount = Math.max(...data.map((d) => d.count), 1);

  // 各区间的颜色
  const colors = [
    'bg-red-500',      // 0-25%
    'bg-orange-500',   // 25-50%
    'bg-amber-500',    // 50-75%
    'bg-blue-500',     // 75-99%
    'bg-emerald-500',  // 100%
  ];

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <BarChart3 size={16} className="text-muted-foreground" />
          完成度分布
        </h3>
        <div className="space-y-3">
          {data.map((item, index) => (
            <div key={item.range} className="flex items-center gap-3">
              {/* 区间标签 */}
              <span className="w-16 shrink-0 text-xs font-medium text-muted-foreground">
                {item.range}
              </span>
              {/* 条形图 */}
              <div className="relative h-6 flex-1 overflow-hidden rounded bg-secondary">
                <div
                  className={cn(
                    'flex h-full items-center rounded transition-all duration-500',
                    colors[index] ?? 'bg-primary',
                  )}
                  style={{ width: `${(item.count / maxCount) * 100}%` }}
                >
                  {item.count > 0 && (
                    <span className="pl-2 text-[11px] font-bold text-white tabular-nums">
                      {item.count}
                    </span>
                  )}
                </div>
              </div>
              {/* 百分比 */}
              <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                {item.percentage.toFixed(0)}%
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/** 成就解锁时间线（简化条形图） */
function TimelineChart({ data }: { data: TimelinePoint[] }) {
  // 只展示最近 12 个月
  const recentData = data.slice(-12);
  if (recentData.length === 0) {
    return (
      <Card>
        <CardContent className="p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
            <Clock size={16} className="text-muted-foreground" />
            解锁时间线
          </h3>
          <p className="text-sm text-muted-foreground">暂无数据</p>
        </CardContent>
      </Card>
    );
  }

  const maxCount = Math.max(...recentData.map((d) => d.count), 1);

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <Clock size={16} className="text-muted-foreground" />
          解锁时间线（最近 {recentData.length} 个月）
        </h3>
        <div className="flex items-end gap-1.5" style={{ height: 120 }}>
          {recentData.map((point) => {
            const heightPct = (point.count / maxCount) * 100;
            return (
              <div
                key={point.month}
                className="group relative flex flex-1 flex-col items-center"
                style={{ height: '100%' }}
              >
                {/* 悬浮提示 */}
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded bg-popover px-2 py-1 text-[11px] text-foreground shadow-md group-hover:block">
                  {formatMonth(point.month)}: {point.count} 个
                </div>
                {/* 柱状条 */}
                <div className="flex w-full items-end justify-center" style={{ height: '100%' }}>
                  <div
                    className={cn(
                      'w-full max-w-[24px] rounded-t transition-all duration-300',
                      point.count > 0 ? 'bg-primary/80' : 'bg-transparent',
                    )}
                    style={{ height: `${Math.max(heightPct, point.count > 0 ? 4 : 0)}%` }}
                  />
                </div>
                {/* 月份标签 */}
                <span className="mt-1 w-full truncate text-center text-[9px] text-muted-foreground">
                  {point.month.slice(5)}
                </span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

/** 成就速度指标卡片 */
function VelocityCard({ velocity }: { velocity: AchievementVelocity }) {
  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <Zap size={16} className="text-muted-foreground" />
          获取速度（近 {velocity.spanDays} 天）
        </h3>
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center">
            <p className="text-2xl font-bold tabular-nums">{velocity.perDay}</p>
            <p className="text-[11px] text-muted-foreground">每天</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold tabular-nums">{velocity.perWeek}</p>
            <p className="text-[11px] text-muted-foreground">每周</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold tabular-nums">{velocity.perMonth}</p>
            <p className="text-[11px] text-muted-foreground">每月</p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
          <span>
            最活跃: <span className="font-medium text-foreground">{velocity.mostActiveDayName}</span>
          </span>
          <span>
            高峰时段: <span className="font-medium text-foreground">{velocity.mostActiveHour}:00</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/** 稀有成就列表 */
function RareAchievementsList({
  achievements,
}: {
  achievements: Array<AchievementEntry & { gameName: string; appId: number }>;
}) {
  if (achievements.length === 0) {
    return (
      <Card>
        <CardContent className="p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
            <Star size={16} className="text-amber-400" />
            稀有成就（全球完成率 &lt; 5%）
          </h3>
          <p className="text-sm text-muted-foreground">暂无稀有成就数据</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <Star size={16} className="text-amber-400" />
          稀有成就（全球完成率 &lt; 5%）
          <Badge variant="outline" className="ml-auto text-[10px]">
            {achievements.length} 个
          </Badge>
        </h3>
        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {achievements.slice(0, 20).map((ach) => {
            const iconUrl = ach.achieved ? ach.icon : ach.icongray;
            const hasIcon = iconUrl && iconUrl.length > 0;

            return (
              <div
                key={`${ach.appId}-${ach.apiname}`}
                className={cn(
                  'flex items-center gap-3 rounded-lg p-2 transition-colors',
                  ach.achieved ? 'bg-amber-500/5' : 'bg-muted/20',
                )}
              >
                {/* 图标 */}
                <div className="relative h-9 w-9 shrink-0">
                  {hasIcon ? (
                    <img
                      src={iconUrl}
                      alt={ach.displayName}
                      className={cn(
                        'h-full w-full rounded-md object-cover',
                        !ach.achieved && 'grayscale opacity-60',
                      )}
                      loading="lazy"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center rounded-md bg-muted">
                      <Star size={14} className="text-muted-foreground" />
                    </div>
                  )}
                </div>

                {/* 信息 */}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{ach.displayName}</p>
                  <p className="text-[11px] text-muted-foreground">{ach.gameName}</p>
                </div>

                {/* 全球完成率 */}
                <div className="shrink-0 text-right">
                  <p className="text-xs font-bold text-amber-400 tabular-nums">
                    {ach.globalPercent?.toFixed(1)}%
                  </p>
                  <p className="text-[10px] text-muted-foreground">全球</p>
                </div>
              </div>
            );
          })}
        </div>
        {achievements.length > 20 && (
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            还有 {achievements.length - 20} 个稀有成就...
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** 完美游戏列表 */
function PerfectGamesList({ games }: { games: PerfectGame[] }) {
  if (games.length === 0) {
    return (
      <Card>
        <CardContent className="p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 size={16} className="text-emerald-400" />
            完美游戏
          </h3>
          <p className="text-sm text-muted-foreground">还没有完成 100% 的游戏</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 size={16} className="text-emerald-400" />
          完美游戏
          <Badge variant="outline" className="ml-auto text-[10px]">
            {games.length} 款
          </Badge>
        </h3>
        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
          {games.map((game) => (
            <div
              key={game.appId}
              className="flex items-center gap-3 rounded-lg bg-emerald-500/5 p-2"
            >
              {/* 游戏封面 */}
              <img
                src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`}
                alt={game.gameName}
                className="h-[30px] w-[56px] shrink-0 rounded object-cover"
                loading="lazy"
                onError={(e) => {
                  (e.target as HTMLImageElement).src =
                    "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 30'><rect fill='%231b2838' width='56' height='30'/></svg>";
                }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{game.gameName}</p>
                <p className="text-[11px] text-muted-foreground">{game.total} 个成就</p>
              </div>
              <div className="shrink-0">
                {game.completedAt > 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    {formatTimestamp(game.completedAt)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// ═══ 主组件 ═══

/**
 * 成就统计分析页面
 *
 * 展示成就数据的多维度统计分析视图。
 * 被 FeatureGate 包裹，需要 'achievement-analytics' 功能开关启用。
 */
export default function AchievementAnalytics() {
  const records = useAchievementStore((state) => state.records);

  // ═══ 计算统计数据 ═══
  const stats = useMemo(() => calculateAchievementStats(records), [records]);
  const distribution = useMemo(() => calculateCompletionDistribution(records), [records]);
  const rareAchievements = useMemo(() => findRareAchievements(records), [records]);
  const timeline = useMemo(() => calculateAchievementTimeline(records), [records]);
  const perfectGames = useMemo(() => calculatePerfectGames(records), [records]);
  const velocity = useMemo(() => calculateAchievementVelocity(records), [records]);

  const hasData = records.length > 0 && stats.totalAchievements > 0;

  return (
    <FeatureGate
      feature="achievement-analytics"
      fallback={
        <div className="flex h-64 items-center justify-center">
          <p className="text-sm text-muted-foreground">
            成就统计分析功能未启用，请在设置中开启。
          </p>
        </div>
      }
    >
      <div className="space-y-6">
        {/* ═══ 页面标题 ═══ */}
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <TrendingUp size={24} className="text-primary" />
            成就统计分析
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            深入了解你的 Steam 成就数据
          </p>
        </div>

        {/* ═══ 无数据引导 ═══ */}
        {!hasData && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-4 py-16">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
                <TrendingUp size={28} className="text-primary" />
              </div>
              <div className="text-center">
                <h3 className="text-lg font-semibold">暂无成就数据</h3>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  请先在成就中心同步你的 Steam 成就数据，即可查看统计分析。
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ═══ 有数据时展示 ═══ */}
        {hasData && (
          <>
            {/* 总览卡片 */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                icon={Trophy}
                label="总成就数"
                value={stats.totalAchievements.toLocaleString()}
                sub={`已解锁 ${stats.totalUnlocked.toLocaleString()}`}
                accent="bg-blue-500/10 text-blue-400"
              />
              <StatCard
                icon={Target}
                label="完成率"
                value={`${stats.completionRate.toFixed(1)}%`}
                sub={`${stats.gamesWithAchievements} 款游戏`}
                accent="bg-emerald-500/10 text-emerald-400"
              />
              <StatCard
                icon={CheckCircle2}
                label="完美游戏"
                value={stats.perfectGames}
                sub={`进行中 ${stats.inProgressGames}`}
                accent="bg-violet-500/10 text-violet-400"
              />
              <StatCard
                icon={Sparkles}
                label="稀有成就"
                value={stats.rareCount}
                sub="全球完成率 < 5%"
                accent="bg-amber-500/10 text-amber-400"
              />
            </div>

            {/* 最稀有成就提醒 */}
            {stats.rarestAchievement && (
              <Card className="border-amber-500/20 bg-amber-500/5">
                <CardContent className="flex items-center gap-4 py-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/20">
                    <Star size={18} className="text-amber-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-amber-400">最稀有的成就</p>
                    <p className="truncate text-sm font-semibold">
                      {stats.rarestAchievement.displayName}
                    </p>
                    {stats.rarestAchievement.description && (
                      <p className="truncate text-xs text-muted-foreground">
                        {stats.rarestAchievement.description}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-lg font-bold text-amber-400 tabular-nums">
                      {stats.rarestAchievement.globalPercent?.toFixed(1)}%
                    </p>
                    <p className="text-[10px] text-muted-foreground">全球完成率</p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* 完成度分布 + 获取速度 */}
            <div className="grid gap-4 lg:grid-cols-2">
              <DistributionChart data={distribution} />
              <VelocityCard velocity={velocity} />
            </div>

            {/* 解锁时间线 */}
            <TimelineChart data={timeline} />

            {/* 稀有成就列表 + 完美游戏列表 */}
            <div className="grid gap-4 lg:grid-cols-2">
              <RareAchievementsList achievements={rareAchievements} />
              <PerfectGamesList games={perfectGames} />
            </div>
          </>
        )}
      </div>
    </FeatureGate>
  );
}
