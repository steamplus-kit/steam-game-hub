/**
 * 成就对比页面
 *
 * 提供两个用户之间的成就数据对比分析：
 * - 用户选择器（当前用户 vs 对比目标）
 * - 对比统计卡片（完成率、稀有成就、完美游戏等）
 * - 共同成就 vs 独有成就展示
 * - 成就重叠率可视化
 *
 * 使用 FeatureGate 包裹，需要开启 'achievement-compare' 功能开关。
 * 使用 Tailwind CSS dark 主题。
 */

import { useState, useMemo, useCallback } from 'react';
import {
  Users, Trophy, Target, CheckCircle2, Star, Shield,
  ArrowLeftRight, Crown, Equal, ChevronDown,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card, CardContent } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Progress } from '../../components/ui/progress';
import { useAchievementStore } from '../../store/achievementStore';
import { FeatureGate } from '../../components/FeatureGate';
import {
  compareAchievements,
  findUniqueAchievements,
  findCommonAchievements,
} from '../../services/achievement-compare';
import type { CompareResult, AchievementComparison, ComparisonStats } from '../../services/achievement-compare';
import type { AchievementRecord } from '../../db/types';

// ═══ 类型 ═══

/** 对比数据源 */
interface CompareSource {
  /** 数据标识 */
  id: string;
  /** 显示名称 */
  label: string;
  /** 成就记录 */
  records: AchievementRecord[];
}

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

/** 获取比较判定的中文标签 */
function getWinnerLabel(winner: 'A' | 'B' | 'tie', labelA: string, labelB: string): string {
  if (winner === 'tie') return '持平';
  return winner === 'A' ? labelA : labelB;
}

/** 获取比较判定的颜色 */
function getWinnerColor(winner: 'A' | 'B' | 'tie'): string {
  if (winner === 'tie') return 'text-muted-foreground';
  return 'text-amber-400';
}

// ═══ 子组件 ═══

/** 数据源选择器 */
function SourceSelector({
  label,
  sources,
  selectedId,
  onChange,
  accentColor,
}: {
  label: string;
  sources: CompareSource[];
  selectedId: string;
  onChange: (id: string) => void;
  accentColor: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="relative">
        <select
          value={selectedId}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            'h-10 w-full appearance-none rounded-lg border bg-background pl-3 pr-8 text-sm',
            'focus:outline-none focus:ring-2 focus:ring-primary',
            accentColor === 'blue' ? 'border-blue-500/30' : 'border-amber-500/30',
          )}
        >
          {sources.map((src) => (
            <option key={src.id} value={src.id}>
              {src.label} ({src.records.length} 款游戏)
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      </div>
    </div>
  );
}

/** 对比摘要卡片 */
function CompareSummaryCard({
  icon: Icon,
  label,
  valueA,
  valueB,
  winner,
  accent,
}: {
  icon: React.ElementType;
  label: string;
  valueA: string | number;
  valueB: string | number;
  winner: 'A' | 'B' | 'tie';
  accent: string;
}) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4">
        <div className="mb-2 flex items-center gap-2">
          <div className={cn('flex h-8 w-8 items-center justify-center rounded-lg', accent)}>
            <Icon size={16} />
          </div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
        </div>
        <div className="flex items-center justify-between">
          {/* 用户 A */}
          <div className="text-center">
            <p className={cn(
              'text-lg font-bold tabular-nums',
              winner === 'A' ? 'text-blue-400' : 'text-foreground',
            )}>
              {valueA}
            </p>
            <p className="text-[10px] text-muted-foreground">用户 A</p>
          </div>
          {/* VS */}
          <div className="flex flex-col items-center">
            {winner !== 'tie' ? (
              <Crown size={14} className={cn(winner === 'A' ? 'text-blue-400' : 'text-amber-400')} />
            ) : (
              <Equal size={14} className="text-muted-foreground" />
            )}
          </div>
          {/* 用户 B */}
          <div className="text-center">
            <p className={cn(
              'text-lg font-bold tabular-nums',
              winner === 'B' ? 'text-amber-400' : 'text-foreground',
            )}>
              {valueB}
            </p>
            <p className="text-[10px] text-muted-foreground">用户 B</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** 重叠率可视化条 */
function OverlapBar({ stats }: { stats: ComparisonStats }) {
  const total = stats.bothUnlockedCount + stats.onlyUserAUnlockedCount + stats.onlyUserBUnlockedCount + stats.neitherUnlockedCount;

  if (total === 0) return null;

  const pctBoth = (stats.bothUnlockedCount / total) * 100;
  const pctOnlyA = (stats.onlyUserAUnlockedCount / total) * 100;
  const pctOnlyB = (stats.onlyUserBUnlockedCount / total) * 100;
  const pctNeither = (stats.neitherUnlockedCount / total) * 100;

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Shield size={16} className="text-muted-foreground" />
          成就解锁分布
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            重叠率 {(stats.overlapRate * 100).toFixed(1)}%
          </span>
        </h3>
        {/* 分布条 */}
        <div className="mb-3 flex h-4 overflow-hidden rounded-full">
          {pctBoth > 0 && (
            <div
              className="bg-emerald-500 transition-all duration-500"
              style={{ width: `${pctBoth}%` }}
              title={`双方都解锁: ${stats.bothUnlockedCount}`}
            />
          )}
          {pctOnlyA > 0 && (
            <div
              className="bg-blue-500 transition-all duration-500"
              style={{ width: `${pctOnlyA}%` }}
              title={`仅 A 解锁: ${stats.onlyUserAUnlockedCount}`}
            />
          )}
          {pctOnlyB > 0 && (
            <div
              className="bg-amber-500 transition-all duration-500"
              style={{ width: `${pctOnlyB}%` }}
              title={`仅 B 解锁: ${stats.onlyUserBUnlockedCount}`}
            />
          )}
          {pctNeither > 0 && (
            <div
              className="bg-secondary transition-all duration-500"
              style={{ width: `${pctNeither}%` }}
              title={`双方都未解锁: ${stats.neitherUnlockedCount}`}
            />
          )}
        </div>
        {/* 图例 */}
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            双方都解锁 ({stats.bothUnlockedCount})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
            仅 A 解锁 ({stats.onlyUserAUnlockedCount})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            仅 B 解锁 ({stats.onlyUserBUnlockedCount})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-secondary" />
            都未解锁 ({stats.neitherUnlockedCount})
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/** 对比成就条目 */
function ComparisonItem({
  comparison,
  showBoth,
}: {
  comparison: AchievementComparison;
  showBoth?: boolean;
}) {
  const iconUrl = (comparison.userAUnlocked || comparison.userBUnlocked)
    ? comparison.icon
    : '';
  const hasIcon = iconUrl && iconUrl.length > 0;

  return (
    <div className="flex items-center gap-3 rounded-lg bg-muted/20 p-2">
      {/* 图标 */}
      <div className="relative h-9 w-9 shrink-0">
        {hasIcon ? (
          <img
            src={iconUrl}
            alt={comparison.displayName}
            className="h-full w-full rounded-md object-cover"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-md bg-muted">
            <Trophy size={14} className="text-muted-foreground" />
          </div>
        )}
      </div>

      {/* 信息 */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium">{comparison.displayName}</p>
        <p className="text-[11px] text-muted-foreground">{comparison.gameName}</p>
      </div>

      {/* 解锁状态 */}
      <div className="flex shrink-0 items-center gap-2">
        <span className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold',
          comparison.userAUnlocked
            ? 'bg-blue-500/20 text-blue-400'
            : 'bg-muted text-muted-foreground',
        )}>
          A
        </span>
        {showBoth && (
          <span className={cn(
            'flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold',
            comparison.userBUnlocked
              ? 'bg-amber-500/20 text-amber-400'
              : 'bg-muted text-muted-foreground',
          )}>
            B
          </span>
        )}
      </div>
    </div>
  );
}

/** 共同成就列表 */
function CommonAchievementsSection({
  achievements,
}: {
  achievements: AchievementComparison[];
}) {
  const [showAll, setShowAll] = useState(false);
  const displayItems = showAll ? achievements : achievements.slice(0, 10);

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 size={16} className="text-emerald-400" />
          共同解锁的成就
          <Badge variant="outline" className="ml-auto text-[10px]">
            {achievements.length} 个
          </Badge>
        </h3>
        {achievements.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无共同解锁的成就</p>
        ) : (
          <>
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {displayItems.map((ach) => (
                <ComparisonItem key={`${ach.appId}-${ach.apiname}`} comparison={ach} />
              ))}
            </div>
            {achievements.length > 10 && (
              <button
                onClick={() => setShowAll(!showAll)}
                className="mt-2 w-full text-center text-xs text-primary hover:underline"
              >
                {showAll ? '收起' : `查看全部 ${achievements.length} 个`}
              </button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** 独有成就列表 */
function UniqueAchievementsSection({
  title,
  achievements,
  accentColor,
}: {
  title: string;
  achievements: AchievementComparison[];
  accentColor: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const displayItems = showAll ? achievements : achievements.slice(0, 10);

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Star size={16} className={cn(accentColor === 'blue' ? 'text-blue-400' : 'text-amber-400')} />
          {title}
          <Badge variant="outline" className="ml-auto text-[10px]">
            {achievements.length} 个
          </Badge>
        </h3>
        {achievements.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无独有成就</p>
        ) : (
          <>
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {displayItems.map((ach) => (
                <ComparisonItem
                  key={`${ach.appId}-${ach.apiname}`}
                  comparison={ach}
                  showBoth
                />
              ))}
            </div>
            {achievements.length > 10 && (
              <button
                onClick={() => setShowAll(!showAll)}
                className="mt-2 w-full text-center text-xs text-primary hover:underline"
              >
                {showAll ? '收起' : `查看全部 ${achievements.length} 个`}
              </button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ═══ 主组件 ═══

/**
 * 成就对比页面
 *
 * 展示两个用户之间的成就对比分析视图。
 * 被 FeatureGate 包裹，需要 'achievement-compare' 功能开关启用。
 */
export default function AchievementCompare() {
  const currentRecords = useAchievementStore((state) => state.records);

  // 对比数据源状态
  const [sourceBRecords, setSourceBRecords] = useState<AchievementRecord[]>([]);
  const [hasImported, setHasImported] = useState(false);

  // 处理文件导入（JSON 格式的 AchievementRecord[]）
  const handleImport = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target?.result as string);
          if (Array.isArray(data)) {
            setSourceBRecords(data as AchievementRecord[]);
            setHasImported(true);
          }
        } catch {
          // 解析失败，忽略
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }, []);

  // ═══ 计算对比结果 ═══
  const compareResult: CompareResult | null = useMemo(() => {
    if (!hasImported || sourceBRecords.length === 0) return null;
    return compareAchievements(currentRecords, sourceBRecords);
  }, [currentRecords, sourceBRecords, hasImported]);

  const uniqueAchievements = useMemo(() => {
    if (!hasImported || sourceBRecords.length === 0) return null;
    return findUniqueAchievements(currentRecords, sourceBRecords);
  }, [currentRecords, sourceBRecords, hasImported]);

  const commonAchievements = useMemo(() => {
    if (!hasImported || sourceBRecords.length === 0) return [];
    return findCommonAchievements(currentRecords, sourceBRecords);
  }, [currentRecords, sourceBRecords, hasImported]);

  const hasCurrentData = currentRecords.length > 0;
  const isReadyToCompare = hasCurrentData && hasImported && sourceBRecords.length > 0;

  return (
    <FeatureGate
      feature="achievement-compare"
      fallback={
        <div className="flex h-64 items-center justify-center">
          <p className="text-sm text-muted-foreground">
            成就对比功能未启用，请在设置中开启。
          </p>
        </div>
      }
    >
      <div className="space-y-6">
        {/* ═══ 页面标题 ═══ */}
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <ArrowLeftRight size={24} className="text-primary" />
            成就对比
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            对比两个用户的 Steam 成就数据
          </p>
        </div>

        {/* ═══ 用户选择器 ═══ */}
        <Card>
          <CardContent className="p-5">
            <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-end">
              {/* 用户 A */}
              <SourceSelector
                label="用户 A（当前用户）"
                sources={[
                  {
                    id: 'current',
                    label: '当前用户',
                    records: currentRecords,
                  },
                ]}
                selectedId="current"
                onChange={() => {}}
                accentColor="blue"
              />

              {/* VS 图标 */}
              <div className="flex items-center justify-center py-2 md:pb-1">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                  <ArrowLeftRight size={18} className="text-muted-foreground" />
                </div>
              </div>

              {/* 用户 B */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">用户 B（对比目标）</p>
                {hasImported ? (
                  <div className="flex h-10 items-center gap-2 rounded-lg border border-amber-500/30 bg-background px-3">
                    <Users size={14} className="text-amber-400" />
                    <span className="text-sm">
                      已导入 ({sourceBRecords.length} 款游戏)
                    </span>
                    <button
                      onClick={() => {
                        setHasImported(false);
                        setSourceBRecords([]);
                      }}
                      className="ml-auto text-xs text-muted-foreground hover:text-foreground"
                    >
                      更换
                    </button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    className="w-full border-amber-500/30"
                    onClick={handleImport}
                    disabled={!hasCurrentData}
                  >
                    <Users size={14} className="mr-2" />
                    导入成就数据 (JSON)
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ═══ 无数据引导 ═══ */}
        {!hasCurrentData && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-4 py-12">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
                <ArrowLeftRight size={24} className="text-primary" />
              </div>
              <div className="text-center">
                <h3 className="text-base font-semibold">暂无成就数据</h3>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  请先在成就中心同步你的 Steam 成就数据。
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ═══ 未导入提示 ═══ */}
        {hasCurrentData && !hasImported && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-4 py-12">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10">
                <Users size={24} className="text-amber-400" />
              </div>
              <div className="text-center">
                <h3 className="text-base font-semibold">导入对比数据</h3>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  请在上方导入另一个用户的成就数据（JSON 格式的 AchievementRecord 数组），
                  即可开始对比分析。
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ═══ 对比结果 ═══ */}
        {isReadyToCompare && compareResult && (
          <>
            {/* 对比统计卡片 */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <CompareSummaryCard
                icon={Target}
                label="完成率"
                valueA={`${compareResult.stats.userA.completionRate.toFixed(1)}%`}
                valueB={`${compareResult.stats.userB.completionRate.toFixed(1)}%`}
                winner={compareResult.stats.higherCompletion}
                accent="bg-emerald-500/10"
              />
              <CompareSummaryCard
                icon={Trophy}
                label="已解锁成就"
                valueA={compareResult.stats.userA.totalUnlocked}
                valueB={compareResult.stats.userB.totalUnlocked}
                winner={
                  compareResult.stats.userA.totalUnlocked > compareResult.stats.userB.totalUnlocked
                    ? 'A'
                    : compareResult.stats.userA.totalUnlocked < compareResult.stats.userB.totalUnlocked
                      ? 'B'
                      : 'tie'
                }
                accent="bg-blue-500/10"
              />
              <CompareSummaryCard
                icon={Star}
                label="稀有成就"
                valueA={compareResult.stats.userA.rareCount}
                valueB={compareResult.stats.userB.rareCount}
                winner={compareResult.stats.moreRareAchievements}
                accent="bg-amber-500/10"
              />
              <CompareSummaryCard
                icon={CheckCircle2}
                label="完美游戏"
                valueA={compareResult.stats.userA.perfectGames}
                valueB={compareResult.stats.userB.perfectGames}
                winner={compareResult.stats.morePerfectGames}
                accent="bg-violet-500/10"
              />
            </div>

            {/* 游戏覆盖统计 */}
            <Card>
              <CardContent className="flex items-center gap-6 p-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  <span className="text-muted-foreground">共同游戏:</span>
                  <span className="font-bold tabular-nums">{compareResult.stats.sharedGamesCount}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                  <span className="text-muted-foreground">A 独有:</span>
                  <span className="font-bold tabular-nums">{compareResult.stats.userAOnlyGamesCount}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  <span className="text-muted-foreground">B 独有:</span>
                  <span className="font-bold tabular-nums">{compareResult.stats.userBOnlyGamesCount}</span>
                </div>
              </CardContent>
            </Card>

            {/* 成就解锁分布 */}
            <OverlapBar stats={compareResult.stats} />

            {/* 共同成就 */}
            <CommonAchievementsSection achievements={commonAchievements} />

            {/* 独有成就 */}
            <div className="grid gap-4 lg:grid-cols-2">
              {uniqueAchievements && (
                <>
                  <UniqueAchievementsSection
                    title="仅用户 A 解锁"
                    achievements={uniqueAchievements.userAUnique}
                    accentColor="blue"
                  />
                  <UniqueAchievementsSection
                    title="仅用户 B 解锁"
                    achievements={uniqueAchievements.userBUnique}
                    accentColor="amber"
                  />
                </>
              )}
            </div>
          </>
        )}
      </div>
    </FeatureGate>
  );
}
