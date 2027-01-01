/**
 * 锁区游戏页面
 */

import { useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert, RefreshCw, Search, LayoutGrid, List as ListIcon,
  Lock, Globe, ShoppingCart, Upload, Package, Users, Ban,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ScrollReveal } from '@/components/animations';
import { useBlockedStore, useFilteredBlockedGames, BLOCK_TYPE_LABELS } from '@/store/blockedGamesStore';
import type { BlockType } from '@/services/blocked-games-service';

const BLOCK_TYPE_CONFIG: Record<BlockType, { icon: typeof ShieldAlert; color: string; bg: string }> = {
  banned: { icon: Ban, color: 'text-red-400', bg: 'bg-red-500/15' },
  purchase_disabled: { icon: Lock, color: 'text-orange-400', bg: 'bg-orange-500/15' },
  regional: { icon: Globe, color: 'text-blue-400', bg: 'bg-blue-500/15' },
  manual: { icon: ShoppingCart, color: 'text-zinc-400', bg: 'bg-zinc-500/15' },
};

function KpiCard({ icon: Icon, label, value, color, bg, onClick, active }: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string; value: number; color: string; bg: string; onClick?: () => void; active?: boolean;
}) {
  return (
    <button onClick={onClick} className={cn('flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all', 'border-white/5 bg-white/[0.02] hover:border-white/10', active && 'ring-1 ring-primary/40 border-primary/30 bg-primary/5')}>
      <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg', bg)}><Icon size={18} className={color} /></div>
      <div><div className={cn('text-lg font-bold', color)}>{value}</div><div className="text-xs text-muted-foreground">{label}</div></div>
    </button>
  );
}

function GameCard({ game }: { game: import('../../services/blocked-games-service').BlockedGame }) {
  const cfg = BLOCK_TYPE_CONFIG[game.blockType];
  const Icon = cfg.icon;
  return (
    <div className="group relative overflow-hidden rounded-xl border border-white/5 bg-white/[0.02] transition-all hover:border-white/10">
      <div className="relative aspect-[16/9] overflow-hidden bg-zinc-900">
        {game.headerImage ? (
          <img src={game.headerImage} alt={game.name} className="h-full w-full object-cover transition-transform group-hover:scale-105" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center"><Icon size={32} className="text-zinc-600" /></div>
        )}
        <div className="absolute left-2 top-2">
          <Badge className={cn('text-[10px]', cfg.bg, cfg.color)}>{BLOCK_TYPE_LABELS[game.blockType]}</Badge>
        </div>
        {game.isOwned && <div className="absolute right-2 top-2"><Badge className="bg-emerald-500/20 text-emerald-400 text-[10px]">已拥有</Badge></div>}
      </div>
      <div className="p-3 space-y-1">
        <h3 className="text-sm font-semibold line-clamp-1">{game.name}</h3>
        <div className="text-xs text-muted-foreground">AppID: {game.appId}</div>
        {game.reason && <div className="text-xs text-muted-foreground line-clamp-1">{game.reason}</div>}
        <div className="flex items-center gap-2">
          <Users size={10} className="text-muted-foreground" />
          <span className="text-xs text-muted-foreground">拥有率 {game.ownerPercentage.toFixed(1)}%</span>
        </div>
      </div>
    </div>
  );
}

export default function BlockedGamesPage() {
  const { stats, hydrated, loading, refreshing, filters, lastSyncedAt, hydrate, refresh, setFilters, importJson } = useBlockedStore();
  const filteredGames = useFilteredBlockedGames();
  const [showImport, setShowImport] = useState(false);

  useEffect(() => { if (!hydrated) void hydrate(); }, [hydrated, hydrate]);

  const lastSyncText = useMemo(() => {
    if (!lastSyncedAt) return '未同步';
    return new Date(lastSyncedAt).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }, [lastSyncedAt]);

  const handleImport = async () => {
    const el = document.querySelector<HTMLTextAreaElement>('#blocked-import-textarea');
    const text = el?.value?.trim();
    if (!text) return;
    try { await importJson(text); setShowImport(false); if (el) el.value = ''; } catch { /* noop */ }
  };

  return (
    <div className="space-y-6 p-6">
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/15">
              <ShieldAlert size={20} className="text-orange-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold">锁区游戏</h1>
              <p className="text-sm text-muted-foreground">追踪 Steam 区域限制/封禁游戏 · 上次同步: {lastSyncText}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowImport(!showImport)}><Upload size={14} className="mr-1" />导入</Button>
            <Button variant="outline" size="sm" onClick={() => void refresh(true)} disabled={refreshing}>
              <RefreshCw size={14} className={cn('mr-1', refreshing && 'animate-spin')} />刷新
            </Button>
          </div>
        </div>
      </ScrollReveal>

      {showImport && (
        <ScrollReveal>
          <Card><CardContent className="p-4 space-y-3">
            <p className="text-sm text-muted-foreground">粘贴锁区游戏 JSON 数据</p>
            <textarea id="blocked-import-textarea" className="h-32 w-full rounded-lg border bg-background p-3 text-sm font-mono" placeholder='[{"appid": 123, "name": "Game", "blockType": "banned"}]' />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void handleImport()}>导入</Button>
              <Button variant="ghost" size="sm" onClick={() => setShowImport(false)}>取消</Button>
            </div>
          </CardContent></Card>
        </ScrollReveal>
      )}

      {stats && (
        <ScrollReveal>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            <KpiCard icon={Package} label="总数" value={stats.total} color="text-zinc-300" bg="bg-zinc-500/15" onClick={() => setFilters({ blockType: 'all' })} active={filters.blockType === 'all'} />
            {(Object.keys(BLOCK_TYPE_CONFIG) as BlockType[]).map((type) => {
              const cfg = BLOCK_TYPE_CONFIG[type];
              return <KpiCard key={type} icon={cfg.icon} label={BLOCK_TYPE_LABELS[type]} value={stats.byType[type]} color={cfg.color} bg={cfg.bg} onClick={() => setFilters({ blockType: type })} active={filters.blockType === type} />;
            })}
            <KpiCard icon={Users} label="已拥有" value={stats.owned} color="text-emerald-400" bg="bg-emerald-500/15" />
          </div>
        </ScrollReveal>
      )}

      <ScrollReveal>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input type="text" placeholder="搜索游戏名称或 AppID..." value={filters.search} onChange={(e) => setFilters({ search: e.target.value })} className="h-9 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" />
          </div>
          <select value={filters.sortBy} onChange={(e) => setFilters({ sortBy: e.target.value as (typeof filters)['sortBy'] })} className="h-9 rounded-lg border bg-background px-3 text-sm">
            <option value="ownerPercentage">按拥有率</option>
            <option value="name">按名称</option>
            <option value="blockType">按类型</option>
          </select>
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
            <ShieldAlert size={40} className="mb-4 opacity-20" /><p>暂无数据</p>
          </div>
        ) : filters.viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredGames.map((game) => <GameCard key={game.appId} game={game} />)}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredGames.map((game) => {
              const cfg = BLOCK_TYPE_CONFIG[game.blockType];
              const Icon = cfg.icon;
              return (
                <div key={game.appId} className="flex items-center gap-4 rounded-lg border border-white/5 bg-white/[0.02] px-4 py-3 transition-all hover:border-white/10">
                  <div className="h-10 w-16 flex-shrink-0 overflow-hidden rounded bg-zinc-900">
                    {game.headerImage ? <img src={game.headerImage} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center"><Icon size={14} className="text-zinc-600" /></div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{game.name}</span>
                      <Badge className={cn('text-[10px]', cfg.bg, cfg.color)}>{BLOCK_TYPE_LABELS[game.blockType]}</Badge>
                      {game.isOwned && <Badge className="bg-emerald-500/20 text-emerald-400 text-[10px]">已拥有</Badge>}
                    </div>
                    <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
                      <span>AppID: {game.appId}</span>
                      <span>拥有率 {game.ownerPercentage.toFixed(1)}%</span>
                      {game.reason && <span className="line-clamp-1">{game.reason}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="flex items-center justify-center py-20"><RefreshCw size={24} className="animate-spin text-muted-foreground" /></div>
      )}
    </div>
  );
}
