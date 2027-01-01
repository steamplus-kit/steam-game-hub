/**
 * 年度大作页面
 */

import { useEffect, useMemo } from 'react';
import {
  Trophy, RefreshCw, Search, Calendar, LayoutGrid, List as ListIcon,
  Crown, Gamepad2, Building2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { useGotyStore, useFilteredGotyGames } from '@/store/gotyStore';

const YEAR_COLORS = [
  'bg-amber-500/15 text-amber-400',
  'bg-blue-500/15 text-blue-400',
  'bg-emerald-500/15 text-emerald-400',
  'bg-purple-500/15 text-purple-400',
  'bg-rose-500/15 text-rose-400',
  'bg-cyan-500/15 text-cyan-400',
  'bg-orange-500/15 text-orange-400',
];

function KpiCard({ icon: Icon, label, value, color, bg }: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string; value: number | string; color: string; bg: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3">
      <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg', bg)}>
        <Icon size={18} className={color} />
      </div>
      <div>
        <div className={cn('text-lg font-bold', color)}>{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}

function GameCard({ game }: { game: import('../../services/goty-service').GotyGame }) {
  return (
    <div className="group relative overflow-hidden rounded-xl border border-white/5 bg-white/[0.02] transition-all hover:border-white/10 hover:bg-white/[0.04]">
      <div className="relative aspect-[16/9] overflow-hidden bg-zinc-900">
        {game.headerImage ? (
          <img src={game.headerImage} alt={game.name} className="h-full w-full object-cover transition-transform group-hover:scale-105" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center"><Trophy size={32} className="text-zinc-600" /></div>
        )}
        <div className="absolute left-2 top-2">
          <Badge className="bg-amber-500/20 text-amber-400 text-[10px]">{game.year}</Badge>
        </div>
        {game.isOwned && (
          <div className="absolute right-2 top-2">
            <Badge className="bg-emerald-500/20 text-emerald-400 text-[10px]">已拥有</Badge>
          </div>
        )}
      </div>
      <div className="p-3 space-y-1">
        <h3 className="text-sm font-semibold line-clamp-1">{game.name}</h3>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {game.publisher && <span>{game.publisher}</span>}
          {game.releaseDate && <span>{game.releaseDate}</span>}
        </div>
        {game.genres.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {game.genres.slice(0, 3).map((g) => (
              <Badge key={g} variant="outline" className="text-[10px] py-0">{g}</Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function GotyPage() {
  const { stats, availableYears, hydrated, loading, refreshing, filters, lastSyncedAt, hydrate, refresh, setFilters } = useGotyStore();
  const filteredGames = useFilteredGotyGames();

  useEffect(() => { if (!hydrated) void hydrate(); }, [hydrated, hydrate]);

  const lastSyncText = useMemo(() => {
    if (!lastSyncedAt) return '未同步';
    return new Date(lastSyncedAt).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }, [lastSyncedAt]);

  return (
    <div className="space-y-6 p-6">
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-yellow-500/15">
              <Trophy size={20} className="text-yellow-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold">年度大作</h1>
              <p className="text-sm text-muted-foreground">各年度精选游戏展示 · 上次同步: {lastSyncText}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refresh(true)} disabled={refreshing}>
            <RefreshCw size={14} className={cn('mr-1', refreshing && 'animate-spin')} />
            刷新
          </Button>
        </div>
      </ScrollReveal>

      {stats && (
        <ScrollReveal>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard icon={Crown} label="年度大作" value={stats.total} color="text-amber-400" bg="bg-amber-500/15" />
            <KpiCard icon={Gamepad2} label="已拥有" value={stats.owned} color="text-emerald-400" bg="bg-emerald-500/15" />
            <KpiCard icon={Calendar} label="覆盖年份" value={Object.keys(stats.byYear).length} color="text-blue-400" bg="bg-blue-500/15" />
            <KpiCard icon={Building2} label="发行商" value={stats.publishers} color="text-purple-400" bg="bg-purple-500/15" />
          </div>
        </ScrollReveal>
      )}

      <ScrollReveal>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input type="text" placeholder="搜索游戏名称..." value={filters.search} onChange={(e) => setFilters({ search: e.target.value })} className="h-9 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" />
          </div>

          {/* 年份筛选 chips */}
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setFilters({ year: 'all' })} className={cn('rounded-full px-3 py-1 text-xs transition-all', filters.year === 'all' ? 'bg-primary/20 text-primary' : 'bg-white/5 text-muted-foreground hover:bg-white/10')}>
              全部
            </button>
            {availableYears.map((year, i) => (
              <button key={year} onClick={() => setFilters({ year })} className={cn('rounded-full px-3 py-1 text-xs transition-all', filters.year === year ? YEAR_COLORS[i % YEAR_COLORS.length] : 'bg-white/5 text-muted-foreground hover:bg-white/10')}>
                {year}
              </button>
            ))}
          </div>

          <div className="flex rounded-lg border">
            <button onClick={() => setFilters({ viewMode: 'grid' })} className={cn('flex h-9 w-9 items-center justify-center rounded-l-lg transition-colors', filters.viewMode === 'grid' ? 'bg-primary/20 text-primary' : 'text-muted-foreground hover:bg-muted')}>
              <LayoutGrid size={14} />
            </button>
            <button onClick={() => setFilters({ viewMode: 'list' })} className={cn('flex h-9 w-9 items-center justify-center rounded-r-lg transition-colors', filters.viewMode === 'list' ? 'bg-primary/20 text-primary' : 'text-muted-foreground hover:bg-muted')}>
              <ListIcon size={14} />
            </button>
          </div>

          <span className="text-sm text-muted-foreground">{filteredGames.length} 个游戏</span>
        </div>
      </ScrollReveal>

      {!loading || hydrated ? (
        filteredGames.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Trophy size={40} className="mb-4 opacity-20" />
            <p>暂无数据</p>
          </div>
        ) : filters.viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredGames.map((game) => <GameCard key={game.appId} game={game} />)}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredGames.map((game) => (
              <div key={game.appId} className="flex items-center gap-4 rounded-lg border border-white/5 bg-white/[0.02] px-4 py-3 transition-all hover:border-white/10">
                <div className="h-10 w-16 flex-shrink-0 overflow-hidden rounded bg-zinc-900">
                  {game.headerImage ? <img src={game.headerImage} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center"><Trophy size={14} className="text-zinc-600" /></div>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{game.name}</span>
                    <Badge className="bg-amber-500/20 text-amber-400 text-[10px]">{game.year}</Badge>
                    {game.isOwned && <Badge className="bg-emerald-500/20 text-emerald-400 text-[10px]">已拥有</Badge>}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{game.publisher} {game.releaseDate && `· ${game.releaseDate}`}</div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="flex items-center justify-center py-20"><RefreshCw size={24} className="animate-spin text-muted-foreground" /></div>
      )}
    </div>
  );
}
