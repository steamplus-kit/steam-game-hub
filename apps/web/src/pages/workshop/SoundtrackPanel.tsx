/**
 * 游戏音乐面板
 *
 * 展示游戏原声带（soundtrack）列表。
 * 支持搜索、收藏切换、同步。
 */

import { useState, useMemo, useCallback } from 'react';
import {
  Search, Music, RefreshCw, Heart, Check, X, Disc3, AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from '@/components/animations';
import { useDLCStore, useGameStore } from '@/store';
import type { DLCRecord } from '@/db/types';

/* ── 工具函数 ── */

function headerImage(appId: number): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`;
}

function formatPrice(price: number | null): string {
  if (price === null || price === 0) return '免费';
  return `¥${(price / 100).toFixed(2)}`;
}

/* ── 原声带卡片 ── */

interface SoundtrackItem extends DLCRecord {
  gameName: string;
}

function SoundtrackCard({ item }: { item: SoundtrackItem }) {
  const { toggleFavorite } = useDLCStore();

  // 开发商/发行商去重合并
  const creators = useMemo(() => {
    const set = new Set<string>();
    (item.developers || []).forEach((d) => set.add(d));
    (item.publishers || []).forEach((p) => set.add(p));
    return Array.from(set).slice(0, 2);
  }, [item.developers, item.publishers]);
  // 年龄限制
  const showAgeRating = item.requiredAge != null && item.requiredAge > 0;
  // 支持平台
  const platformLabels = useMemo(() => {
    if (!item.platforms) return [] as string[];
    const arr: string[] = [];
    if (item.platforms.windows) arr.push('Win');
    if (item.platforms.mac) arr.push('Mac');
    if (item.platforms.linux) arr.push('Linux');
    return arr;
  }, [item.platforms]);

  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-card/50 transition-all hover:border-emerald-500/30 hover:shadow-[0_0_24px_rgba(16,185,129,0.08)]">
      {/* 头图 */}
      <div className="relative h-[120px] w-full overflow-hidden">
        <img
          src={item.headerImage || headerImage(item.appId)}
          alt={item.name}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src = headerImage(item.appId);
          }}
        />
        {/* 渐变遮罩 */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

        {/* 音乐装饰图标 */}
        <div className="absolute left-3 top-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 backdrop-blur-sm">
            <Disc3 size={14} className="text-emerald-400" />
          </div>
        </div>

        {/* 年龄限制标签 */}
        {showAgeRating && (
          <div className="absolute left-14 top-3">
            <Badge variant="destructive" className="bg-red-500/80 text-[10px]">
              {item.requiredAge}+
            </Badge>
          </div>
        )}

        {/* 收藏按钮 */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleFavorite(item.appId);
          }}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm transition-colors hover:bg-black/50"
        >
          <Heart
            size={14}
            className={cn(
              'transition-colors',
              item.isFavorite
                ? 'fill-rose-400 text-rose-400'
                : 'text-white/60 hover:text-white',
            )}
          />
        </button>

        {/* 拥有状态 */}
        <div className="absolute bottom-3 right-3">
          {item.isOwned ? (
            <Badge variant="success" className="text-[10px]">
              <Check size={10} className="mr-0.5" /> 已拥有
            </Badge>
          ) : (
            <Badge variant="secondary" className="bg-white/10 text-[10px] text-white/70">
              未拥有
            </Badge>
          )}
        </div>
      </div>

      {/* 信息区域 */}
      <div className="p-3">
        <p className="line-clamp-1 text-sm font-medium">{item.name}</p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Music size={10} className="flex-shrink-0" />
          <span className="truncate">{item.gameName}</span>
        </p>

        {/* 开发商/发行商 */}
        {creators.length > 0 && (
          <p className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground/70">
            {creators.join(' · ')}
          </p>
        )}

        {/* 类型标签 chips（genres） */}
        {item.genres && item.genres.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {item.genres.slice(0, 3).map((g) => (
              <span
                key={g}
                className="rounded bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground"
              >
                {g}
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 flex items-center justify-between">
          {/* 折扣 */}
          <div>
            {item.discountPercent > 0 && (
              <span className="mr-1.5 rounded-md bg-danger/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                -{item.discountPercent}%
              </span>
            )}
            {platformLabels.length > 0 && (
              <span className="text-[10px] text-muted-foreground/60">
                {platformLabels.join(' / ')}
              </span>
            )}
          </div>

          {/* 价格 */}
          <div className="text-right">
            {item.discountPercent > 0 && item.originalPrice !== null && (
              <span className="block text-[10px] text-muted-foreground/60 line-through">
                {formatPrice(item.originalPrice)}
              </span>
            )}
            <span className="text-sm font-semibold tabular-nums">
              {formatPrice(item.currentPrice)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 主组件 ── */

export function SoundtrackPanel() {
  const { dlcs, isSyncing, syncDLCsForGames } = useDLCStore();
  const { games } = useGameStore();
  const [search, setSearch] = useState('');
  const [syncWarning, setSyncWarning] = useState(false);

  /* ── 筛选原声带 ── */
  const soundtracks = useMemo(() => {
    const gameMap = new Map(games.map((g) => [g.appId, g]));

    return dlcs
      .filter((d) => d.type === 'soundtrack')
      .map((d) => {
        const game = gameMap.get(d.baseGameAppId);
        return {
          ...d,
          gameName: game?.name?.cn || game?.name?.en || `App ${d.baseGameAppId}`,
        };
      })
      .sort((a, b) => {
        // 收藏优先，然后按名称
        if (a.isFavorite && !b.isFavorite) return -1;
        if (!a.isFavorite && b.isFavorite) return 1;
        return a.name.localeCompare(b.name);
      });
  }, [dlcs, games]);

  /* ── 搜索筛选 ── */
  const filteredSoundtracks = useMemo(() => {
    if (!search) return soundtracks;
    const q = search.toLowerCase();
    return soundtracks.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.gameName.toLowerCase().includes(q),
    );
  }, [soundtracks, search]);

  /* ── 统计 ── */
  const stats = useMemo(() => ({
    total: soundtracks.length,
    owned: soundtracks.filter((s) => s.isOwned).length,
    favorites: soundtracks.filter((s) => s.isFavorite).length,
    games: new Set(soundtracks.map((s) => s.baseGameAppId)).size,
  }), [soundtracks]);

  /* ── 同步处理 ── */
  const handleSync = useCallback(async () => {
    setSyncWarning(false);
    try {
      const gameIds = games.map((g) => g.appId);
      if (gameIds.length > 0) {
        await syncDLCsForGames(gameIds);
      }
    } catch {
      setSyncWarning(true);
    }
  }, [games, syncDLCsForGames]);

  const isEmpty = soundtracks.length === 0 && !isSyncing;

  return (
    <div className="space-y-4">
      {/* 工具栏 */}
      <ScrollReveal>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20">
              <Music size={18} className="text-emerald-400" />
            </div>
            <div>
              <p className="text-sm font-medium">
                {stats.total} 个原声带 · {stats.owned} 已拥有
              </p>
              <p className="text-xs text-muted-foreground">
                来自 {stats.games} 款游戏
                {stats.favorites > 0 && ` · ${stats.favorites} 个收藏`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* 搜索框 */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="搜索原声带或游戏..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-56 rounded-lg border border-border bg-card pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary/40 focus:outline-none focus:ring-1 focus:ring-primary/20"
              />
            </div>

            {/* 同步按钮 */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleSync}
              disabled={isSyncing}
            >
              <RefreshCw size={14} className={cn(isSyncing && 'animate-spin')} />
              {isSyncing ? '同步中...' : '同步数据'}
            </Button>
          </div>
        </div>
      </ScrollReveal>

      {/* 同步失败警告 */}
      {syncWarning && (
        <ScrollReveal>
          <div className="flex items-center gap-3 rounded-lg border border-warning/30 bg-warning/5 px-4 py-3">
            <AlertTriangle size={16} className="flex-shrink-0 text-warning" />
            <p className="text-sm text-warning">
              同步失败，已保留现有数据。请稍后重试。
            </p>
            <button onClick={() => setSyncWarning(false)} className="ml-auto text-warning/60 hover:text-warning">
              <X size={14} />
            </button>
          </div>
        </ScrollReveal>
      )}

      {/* 空数据提示 */}
      {isEmpty && (
        <ScrollReveal delay={0.1}>
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-16">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20">
                <Music size={32} className="text-emerald-400/60" />
              </div>
              <p className="text-lg font-medium text-muted-foreground">暂无游戏原声带</p>
              <p className="mt-1 text-sm text-muted-foreground/70">
                同步 DLC 数据后，游戏原声带将显示在这里
              </p>
              <Button
                variant="accent"
                className="mt-4"
                onClick={handleSync}
                disabled={isSyncing}
              >
                <RefreshCw size={16} className={cn(isSyncing && 'animate-spin')} />
                {isSyncing ? '同步中...' : '同步数据'}
              </Button>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* 原声带网格 */}
      {!isEmpty && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredSoundtracks.map((item, idx) => (
            <ScrollReveal key={item.appId} delay={idx * 0.03}>
              <SoundtrackCard item={item} />
            </ScrollReveal>
          ))}
        </div>
      )}

      {/* 搜索无结果 */}
      {!isEmpty && search && filteredSoundtracks.length === 0 && (
        <ScrollReveal>
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <Search size={32} className="mb-3 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">未找到匹配的原声带</p>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}
