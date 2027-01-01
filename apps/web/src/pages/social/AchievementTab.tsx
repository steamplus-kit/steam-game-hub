/**
 * 游戏成就标签页（社交扩展）
 *
 * 数据来源：achievementStore（由成就中心页面同步后持久化到 Dexie）
 * 展示所有已同步游戏的成就概览，支持筛选、排序、搜索。
 * 成就同步请前往「成就中心」页面操作。
 */

import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Trophy, Search, Filter, Target, CheckCircle2,
  ChevronRight, ChevronDown, Lock, EyeOff, BarChart3, ArrowRight,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card, CardContent } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { useAchievementStore } from '../../store';
import type { AchievementRecord, AchievementEntry } from '../../db/types';
import { ROUTES } from '../../router';

// ═══ 类型 ═══

type StatusFilter = 'all' | 'completed' | 'in_progress' | 'not_started';
type SortKey = 'percentage' | 'total' | 'unlocked' | 'name' | 'recentUnlock';

// ═══ 工具函数 ═══

function formatUnlockTime(timestamp: number): string {
  if (!timestamp) return '';
  return new Date(timestamp * 1000).toLocaleDateString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
  });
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

function AchievementItem({ achievement }: { achievement: AchievementEntry }) {
  if (achievement.hidden && !achievement.achieved) {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-muted/30 p-2 opacity-60">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted">
          <EyeOff size={14} className="text-muted-foreground" />
        </div>
        <p className="text-xs text-muted-foreground">隐藏成就 — 完成后解锁</p>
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
      <div className="relative h-9 w-9 shrink-0">
        {hasIcon ? (
          <img
            src={iconUrl}
            alt={achievement.displayName}
            className={cn('h-full w-full rounded-md object-cover', !achievement.achieved && 'grayscale opacity-60')}
            loading="lazy"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        ) : (
          <div className={cn(
            'flex h-full w-full items-center justify-center rounded-md',
            achievement.achieved ? 'bg-emerald-500/20' : 'bg-muted',
          )}>
            {achievement.achieved ? <CheckCircle2 size={16} className="text-emerald-400" /> : <Lock size={16} className="text-muted-foreground" />}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-sm', achievement.achieved ? 'font-medium' : 'text-muted-foreground')}>
          {achievement.displayName}
        </p>
        {achievement.description && (
          <p className="truncate text-xs text-muted-foreground">{achievement.description}</p>
        )}
      </div>
      <div className="shrink-0 text-[11px] text-muted-foreground">
        {achievement.achieved && achievement.unlocktime > 0
          ? formatUnlockTime(achievement.unlocktime)
          : achievement.globalPercent
            ? <span className="flex items-center gap-0.5"><BarChart3 size={9} /> {achievement.globalPercent.toFixed(1)}%</span>
            : null}
      </div>
      <div className="shrink-0">
        {achievement.achieved
          ? <CheckCircle2 size={16} className="text-emerald-400" />
          : <Lock size={16} className="text-muted-foreground/40" />}
      </div>
    </div>
  );
}

// ═══ 游戏成就卡片 ═══

function GameCard({ record, isExpanded, onToggle }: {
  record: AchievementRecord; isExpanded: boolean; onToggle: () => void;
}) {
  const statusLabel = record.percentage >= 100 ? '已全成就' : record.unlocked > 0 ? '进行中' : '未开始';
  const statusColor = record.percentage >= 100
    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    : record.unlocked > 0
      ? 'text-blue-400 bg-blue-500/10 border-blue-500/20'
      : 'text-muted-foreground bg-muted/10 border-border';
  const progressColor = record.percentage >= 100 ? 'bg-emerald-500' : record.percentage > 50 ? 'bg-blue-500' : 'bg-amber-500';

  const recentAch = record.achievements
    .filter((a) => a.achieved && a.unlocktime > 0)
    .sort((a, b) => b.unlocktime - a.unlocktime)[0];

  return (
    <div className="rounded-xl border border-border bg-card transition-all hover:border-primary/20">
      <button onClick={onToggle} className="flex w-full items-center gap-4 p-3 text-left">
        <img
          src={`https://cdn.akamai.steamstatic.com/steam/apps/${record.appId}/header.jpg`}
          alt={record.gameName}
          className="h-[38px] w-[72px] shrink-0 rounded-md object-cover"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 63"><rect fill="%231b2838" width="160" height="63"/><text x="80" y="35" text-anchor="middle" fill="%238f98a0" font-size="9">No Cover</text></svg>`;
          }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold">{record.gameName}</p>
            <Badge variant="outline" className={cn('shrink-0 text-[10px]', statusColor)}>{statusLabel}</Badge>
          </div>
          <div className="mt-1 flex items-center gap-3">
            <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
              <div className={cn('h-full rounded-full transition-all', progressColor)} style={{ width: `${Math.min(record.percentage, 100)}%` }} />
            </div>
            <span className="shrink-0 text-xs font-bold tabular-nums">{record.percentage.toFixed(1)}%</span>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {record.unlocked}/{record.total} 成就
            {recentAch && <span className="ml-2">· 最近: {recentAch.displayName}</span>}
          </p>
        </div>
        {isExpanded ? <ChevronDown size={16} className="shrink-0 text-muted-foreground" /> : <ChevronRight size={16} className="shrink-0 text-muted-foreground" />}
      </button>

      {isExpanded && (
        <div className="border-t border-border px-3 pb-3 pt-2">
          <div className="space-y-0.5">
            {record.achievements
              .sort((a, b) => (a.achieved !== b.achieved ? (a.achieved ? -1 : 1) : b.unlocktime - a.unlocktime))
              .map((ach) => <AchievementItem key={ach.apiname} achievement={ach} />)}
          </div>
        </div>
      )}
    </div>
  );
}

// ═══ 主组件 ═══

export function AchievementTab() {
  const { records } = useAchievementStore();
  const navigate = useNavigate();

  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('percentage');
  const [expandedAppId, setExpandedAppId] = useState<number | null>(null);

  // ═══ 统计 ═══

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

  // ═══ 过滤排序 ═══

  const displayRecords = useMemo(() => {
    let list = records.filter((r) => r.total > 0);
    if (searchText) {
      const q = searchText.toLowerCase();
      list = list.filter((r) => r.gameName.toLowerCase().includes(q));
    }
    switch (statusFilter) {
      case 'completed': list = list.filter((r) => r.percentage >= 100); break;
      case 'in_progress': list = list.filter((r) => r.unlocked > 0 && r.percentage < 100); break;
      case 'not_started': list = list.filter((r) => r.unlocked === 0); break;
    }
    switch (sortBy) {
      case 'percentage': list.sort((a, b) => b.percentage - a.percentage); break;
      case 'total': list.sort((a, b) => b.total - a.total); break;
      case 'unlocked': list.sort((a, b) => b.unlocked - a.unlocked); break;
      case 'name': list.sort((a, b) => a.gameName.localeCompare(b.gameName)); break;
      case 'recentUnlock': {
        const t = (r: AchievementRecord) => Math.max(0, ...r.achievements.filter((a) => a.achieved).map((a) => a.unlocktime));
        list.sort((a, b) => t(b) - t(a));
        break;
      }
    }
    return list;
  }, [records, searchText, statusFilter, sortBy]);

  const filterOptions: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: summary.withAch.length },
    { key: 'completed', label: '已全成就', count: summary.completed },
    { key: 'in_progress', label: '进行中', count: summary.inProgress },
    { key: 'not_started', label: '未开始', count: summary.notStarted },
  ];

  const hasData = summary.totalAch > 0;

  return (
    <div className="space-y-5">
      {/* ═══ 无数据引导 ═══ */}
      {!hasData && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-4 py-12">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10">
              <Trophy size={24} className="text-amber-400" />
            </div>
            <div className="text-center">
              <h3 className="text-base font-semibold">暂无成就数据</h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                前往「成就中心」页面同步你的 Steam 游戏成就数据
              </p>
            </div>
            <Button className="gap-2" onClick={() => navigate(ROUTES.ACHIEVEMENTS)}>
              前往同步 <ArrowRight size={14} />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ═══ 有数据 ═══ */}
      {hasData && (
        <>
          {/* KPI */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard icon={Gamepad2} label="有成就游戏" value={summary.withAch.length} sub="款" accent="bg-amber-500/10 text-amber-400" />
            <KpiCard icon={Trophy} label="成就总数" value={summary.totalAch.toLocaleString()} sub={`已解锁 ${summary.totalUnlocked.toLocaleString()}`} accent="bg-blue-500/10 text-blue-400" />
            <KpiCard icon={Target} label="总体完成率" value={`${summary.overallPct.toFixed(1)}%`} accent="bg-emerald-500/10 text-emerald-400" />
            <KpiCard icon={CheckCircle2} label="全成就达成" value={summary.completed} sub={`共 ${summary.withAch.length} 款`} accent="bg-violet-500/10 text-violet-400" />
          </div>

          {/* 工具栏 */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[180px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text" value={searchText} onChange={(e) => setSearchText(e.target.value)}
                placeholder="搜索游戏名称..."
                className="h-9 w-full rounded-lg border border-border bg-background pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none">
              <option value="percentage">按完成率</option>
              <option value="total">按成就总数</option>
              <option value="unlocked">按已解锁</option>
              <option value="name">按名称</option>
              <option value="recentUnlock">按最近解锁</option>
            </select>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate(ROUTES.ACHIEVEMENTS)}>
              <Trophy size={14} /> 成就中心
            </Button>
          </div>

          {/* 状态过滤 */}
          <div className="flex items-center gap-1.5">
            <Filter size={14} className="text-muted-foreground" />
            {filterOptions.map((opt) => (
              <button key={opt.key} onClick={() => setStatusFilter(opt.key)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  statusFilter === opt.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}>
                {opt.label}
                <span className={cn('rounded px-1 text-[10px]', statusFilter === opt.key ? 'bg-primary-foreground/20' : 'bg-secondary')}>
                  {opt.count}
                </span>
              </button>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">
              显示 {displayRecords.length} / {summary.withAch.length}
            </span>
          </div>

          {/* 游戏列表 */}
          <div className="space-y-2">
            {displayRecords.map((record) => (
              <GameCard
                key={record.appId}
                record={record}
                isExpanded={expandedAppId === record.appId}
                onToggle={() => setExpandedAppId(expandedAppId === record.appId ? null : record.appId)}
              />
            ))}
          </div>

          {displayRecords.length === 0 && (
            <div className="flex h-24 items-center justify-center rounded-xl border border-dashed">
              <p className="text-sm text-muted-foreground">没有匹配的游戏</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// 游戏手柄图标
function Gamepad2(props: React.SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={props.size || 24} height={props.size || 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <line x1="6" x2="10" y1="11" y2="11" /><line x1="8" x2="8" y1="9" y2="13" /><line x1="15" x2="15.01" y1="12" y2="12" /><line x1="18" x2="18.01" y1="10" y2="10" /><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
    </svg>
  );
}
