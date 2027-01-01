/**
 * 游戏分类页面 (/categories)
 *
 * 按 Genres（类型）和 Categories（分类标签）聚合浏览游戏库。
 *
 * 布局（三列）：
 * - 左侧：标签云列表（按游戏数量排序，支持 Genres / Categories 切换）
 * - 中间：选中标签下的游戏列表（支持搜索、视图切换）
 * - 右侧：游戏详情面板
 *
 * 数据来源：useGameStore().games → GameRecord.genres / metadata.categories
 */

import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Tag,
  Search,
  LayoutGrid,
  List,
  ChevronRight,
  Loader2,
  X,
  Gamepad2,
  Layers,
  Star,
  Clock,
  Heart,
} from 'lucide-react';
import { useGameStore } from '@/store';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter } from '@/components/ui-animations';
import { GameDetailPanel } from '@/components/games/GameDetailPanel';
import { cn } from '@/lib/utils';
import type { GameRecord } from '@/db/types';

type TagMode = 'genres' | 'categories';
type ViewMode = 'grid' | 'list';

interface TagEntry {
  name: string;
  games: GameRecord[];
  favoriteCount: number;
}

function CategoriesPage() {
  const { games, hydrated, toggleFavorite } = useGameStore();

  const [tagMode, setTagMode] = useState<TagMode>('genres');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedGameAppId, setSelectedGameAppId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [tagSearch, setTagSearch] = useState('');

  // ── 构建 tag → games 映射 ──
  const tagEntries = useMemo<TagEntry[]>(() => {
    const tagMap = new Map<string, GameRecord[]>();

    for (const game of games) {
      if (tagMode === 'genres') {
        const genres = game.genres ?? [];
        for (const genre of genres) {
          const trimmed = genre?.trim();
          if (!trimmed) continue;
          if (!tagMap.has(trimmed)) tagMap.set(trimmed, []);
          tagMap.get(trimmed)!.push(game);
        }
      } else {
        // categories: 从 metadata.categories 提取
        const cats = game.metadata?.categories ?? [];
        for (const cat of cats) {
          const desc = (typeof cat === 'string' ? cat : (cat as { description?: string })?.description)?.trim();
          if (!desc) continue;
          if (!tagMap.has(desc)) tagMap.set(desc, []);
          tagMap.get(desc)!.push(game);
        }
      }
    }

    const entries: TagEntry[] = [];
    for (const [name, games] of tagMap) {
      const favoriteCount = games.filter((g) => g.isFavorite).length;
      entries.push({ name, games, favoriteCount });
    }
    // 按游戏数量降序
    entries.sort((a, b) => b.games.length - a.games.length);
    return entries;
  }, [games, tagMode]);

  // ── 标签搜索过滤 ──
  const filteredTags = useMemo(() => {
    if (!tagSearch.trim()) return tagEntries;
    const q = tagSearch.toLowerCase();
    return tagEntries.filter((t) => t.name.toLowerCase().includes(q));
  }, [tagEntries, tagSearch]);

  // ── 当前激活的标签 ──
  const activeTag = useMemo(
    () => tagEntries.find((t) => t.name === selectedTag) || filteredTags[0] || null,
    [tagEntries, selectedTag, filteredTags],
  );

  // ── 切换模式时重置选中 ──
  useEffect(() => {
    setSelectedTag(null);
    setSelectedGameAppId(null);
  }, [tagMode]);

  // ── 自动选中第一个标签 ──
  useEffect(() => {
    if (activeTag && !selectedTag) {
      setSelectedTag(activeTag.name);
    }
  }, [activeTag, selectedTag]);

  // ── 选中标签下的游戏列表（含搜索过滤） ──
  const activeGames = useMemo(() => {
    if (!activeTag) return [];
    let list = activeTag.games;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((g) => {
        const name = g.name?.cn || g.name?.en || '';
        const publisher = g.publisher || '';
        return (
          name.toLowerCase().includes(q) ||
          publisher.toLowerCase().includes(q) ||
          g.appId.toString().includes(q)
        );
      });
    }
    return list;
  }, [activeTag, search]);

  // ── 当前选中游戏 ──
  const selectedGame = useMemo(
    () => games.find((g) => g.appId === selectedGameAppId) || null,
    [games, selectedGameAppId],
  );

  // ── 统计 ──
  const stats = useMemo(() => {
    const total = tagEntries.reduce((s, t) => s + t.games.length, 0);
    const taggedGames = new Set<number>();
    for (const t of tagEntries) {
      for (const g of t.games) taggedGames.add(g.appId);
    }
    return { totalTags: tagEntries.length, totalGames: total, taggedCount: taggedGames.size };
  }, [tagEntries]);

  const handleSelectTag = useCallback((name: string) => {
    setSelectedTag(name);
    setSelectedGameAppId(null);
  }, []);

  const handleSelectGame = useCallback((appId: number) => {
    setSelectedGameAppId((prev) => (prev === appId ? null : appId));
  }, []);

  const handleToggleFavorite = useCallback(
    (appId: number) => {
      toggleFavorite(appId);
    },
    [toggleFavorite],
  );

  if (!hydrated) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <ScrollReveal>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-cyan">
            <Layers size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">游戏分类</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              按类型和标签浏览游戏库
            </p>
          </div>
        </div>
      </ScrollReveal>

      {/* 统计卡片 */}
      <ScrollReveal delay={0.05}>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-border bg-card p-4 text-center">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-cyan">
              <Tag size={16} className="text-white" />
            </div>
            <p className="mt-2 text-xl font-bold">
              <AnimatedCounter to={stats.totalTags} duration={1} />
            </p>
            <p className="text-xs text-muted-foreground">标签总数</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 text-center">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-blue">
              <Gamepad2 size={16} className="text-white" />
            </div>
            <p className="mt-2 text-xl font-bold">
              <AnimatedCounter to={stats.taggedCount} duration={1} />
            </p>
            <p className="text-xs text-muted-foreground">已分类游戏</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 text-center">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-purple">
              <Star size={16} className="text-white" />
            </div>
            <p className="mt-2 text-xl font-bold">
              <AnimatedCounter to={stats.totalGames} duration={1} />
            </p>
            <p className="text-xs text-muted-foreground">标签关联总数</p>
          </div>
        </div>
      </ScrollReveal>

      {/* 模式切换 + 搜索 */}
      <ScrollReveal delay={0.08}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Genres / Categories 切换 */}
          <div className="flex rounded-xl border border-border bg-card p-1">
            {([
              { value: 'genres' as TagMode, label: '类型 (Genres)', icon: Gamepad2 },
              { value: 'categories' as TagMode, label: '标签 (Categories)', icon: Tag },
            ]).map((mode) => (
              <button
                key={mode.value}
                onClick={() => setTagMode(mode.value)}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  tagMode === mode.value
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50',
                )}
              >
                <mode.icon size={14} />
                {mode.label}
              </button>
            ))}
          </div>

          {/* 标签搜索 */}
          <div className="relative max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索标签..."
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              className="w-full rounded-lg border border-border bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary transition-colors"
            />
            {tagSearch && (
              <button
                onClick={() => setTagSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </ScrollReveal>

      {/* 三列主布局 */}
      <ScrollReveal delay={0.12}>
        <div className="grid grid-cols-12 gap-4" style={{ minHeight: '500px' }}>
          {/* 左列：标签云 */}
          <div className="col-span-12 lg:col-span-3">
            <div className="sticky top-4 max-h-[calc(100vh-220px)] overflow-y-auto rounded-xl border border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h3 className="text-sm font-semibold">
                  {tagMode === 'genres' ? '游戏类型' : '分类标签'}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    ({filteredTags.length})
                  </span>
                </h3>
              </div>
              <div className="p-2">
                {filteredTags.length === 0 ? (
                  <div className="py-8 text-center text-sm text-muted-foreground">
                    {games.length === 0
                      ? '游戏库为空，请先导入游戏数据'
                      : '未找到匹配的标签'}
                  </div>
                ) : (
                  filteredTags.map((tag) => (
                    <button
                      key={tag.name}
                      onClick={() => handleSelectTag(tag.name)}
                      className={cn(
                        'group flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors',
                        selectedTag === tag.name
                          ? 'bg-primary/10 text-primary font-medium'
                          : 'text-foreground/80 hover:bg-muted/50',
                      )}
                    >
                      <span className="truncate">{tag.name}</span>
                      <span className="ml-2 flex items-center gap-1 text-xs text-muted-foreground">
                        {tag.favoriteCount > 0 && (
                          <Heart size={10} className="text-red-400 fill-red-400" />
                        )}
                        <span>{tag.games.length}</span>
                        <ChevronRight
                          size={12}
                          className={cn(
                            'transition-transform',
                            selectedTag === tag.name ? 'rotate-90' : 'group-hover:translate-x-0.5',
                          )}
                        />
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* 中列：游戏列表 */}
          <div className="col-span-12 lg:col-span-5">
            <div className="rounded-xl border border-border bg-card">
              {/* 工具栏 */}
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h3 className="text-sm font-semibold">
                  {activeTag ? activeTag.name : '选择标签'}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    ({activeGames.length})
                  </span>
                </h3>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="搜索游戏..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-40 rounded-md border border-border bg-background py-1.5 pl-8 pr-3 text-xs outline-none focus:border-primary"
                    />
                  </div>
                  <div className="flex rounded-md border border-border">
                    <button
                      onClick={() => setViewMode('grid')}
                      className={cn(
                        'rounded-l-md px-2 py-1.5',
                        viewMode === 'grid'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <LayoutGrid size={14} />
                    </button>
                    <button
                      onClick={() => setViewMode('list')}
                      className={cn(
                        'rounded-r-md px-2 py-1.5',
                        viewMode === 'list'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <List size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* 游戏列表 */}
              <div className="max-h-[calc(100vh-280px)] overflow-y-auto p-3">
                {activeGames.length === 0 ? (
                  <div className="py-12 text-center text-sm text-muted-foreground">
                    {activeTag ? '该标签下没有匹配的游戏' : '请从左侧选择一个标签'}
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {activeGames.map((game) => (
                      <GameCardMini
                        key={game.appId}
                        game={game}
                        isSelected={selectedGameAppId === game.appId}
                        onSelect={handleSelectGame}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {activeGames.map((game) => (
                      <GameListRow
                        key={game.appId}
                        game={game}
                        isSelected={selectedGameAppId === game.appId}
                        onSelect={handleSelectGame}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 右列：游戏详情面板 */}
          <div className="col-span-12 lg:col-span-4">
            <div className="sticky top-4 max-h-[calc(100vh-220px)] overflow-y-auto">
              {selectedGame ? (
                <GameDetailPanel game={selectedGame} onToggleFavorite={handleToggleFavorite} />
              ) : (
                <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-border">
                  <div className="text-center text-sm text-muted-foreground">
                    <Gamepad2 className="mx-auto mb-2 h-8 w-8 opacity-30" />
                    点击游戏查看详情
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </ScrollReveal>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   子组件：迷你游戏卡片（网格模式）
   ══════════════════════════════════════════════════════════ */

function GameCardMini({
  game,
  isSelected,
  onSelect,
  onToggleFavorite,
}: {
  game: GameRecord;
  isSelected: boolean;
  onSelect: (appId: number) => void;
  onToggleFavorite: (appId: number) => void;
}) {
  const name = game.name?.cn || game.name?.en || `App ${game.appId}`;
  const coverUrl = game.metadata?.coverUrl;

  return (
    <button
      onClick={() => onSelect(game.appId)}
      className={cn(
        'group relative overflow-hidden rounded-lg border text-left transition-all',
        isSelected
          ? 'border-primary ring-1 ring-primary/30'
          : 'border-border hover:border-primary/30 hover:shadow-md',
      )}
    >
      {/* 封面 */}
      <div className="relative aspect-[460/215] w-full overflow-hidden bg-muted">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={name}
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gamepad2 className="h-8 w-8 text-muted-foreground/20" />
          </div>
        )}
        {/* 收藏标记 */}
        {game.isFavorite && (
          <div className="absolute right-1.5 top-1.5">
            <Heart size={12} className="text-red-400 fill-red-400 drop-shadow" />
          </div>
        )}
      </div>
      {/* 信息 */}
      <div className="p-2">
        <p className="truncate text-xs font-medium" title={name}>
          {name}
        </p>
        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
          {game.rating != null && game.rating > 0 && (
            <span className="flex items-center gap-0.5">
              <Star size={8} className="text-amber-400" />
              {game.rating}%
            </span>
          )}
          {game.playtime != null && game.playtime > 0 && (
            <span className="flex items-center gap-0.5">
              <Clock size={8} />
              {Math.round(game.playtime / 60)}h
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

/* ══════════════════════════════════════════════════════════
   子组件：游戏列表行（列表模式）
   ══════════════════════════════════════════════════════════ */

function GameListRow({
  game,
  isSelected,
  onSelect,
  onToggleFavorite,
}: {
  game: GameRecord;
  isSelected: boolean;
  onSelect: (appId: number) => void;
  onToggleFavorite: (appId: number) => void;
}) {
  const name = game.name?.cn || game.name?.en || `App ${game.appId}`;
  const coverUrl = game.metadata?.coverUrl;

  return (
    <button
      onClick={() => onSelect(game.appId)}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
        isSelected
          ? 'bg-primary/10 text-primary'
          : 'hover:bg-muted/50',
      )}
    >
      {/* 小封面 */}
      <div className="h-8 w-14 flex-shrink-0 overflow-hidden rounded bg-muted">
        {coverUrl ? (
          <img src={coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gamepad2 size={12} className="text-muted-foreground/20" />
          </div>
        )}
      </div>
      {/* 名称 + 信息 */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {game.rating != null && game.rating > 0 && (
            <span className="flex items-center gap-0.5">
              <Star size={10} className="text-amber-400" />
              {game.rating}%
            </span>
          )}
          {game.playtime != null && game.playtime > 0 && (
            <span className="flex items-center gap-0.5">
              <Clock size={10} />
              {Math.round(game.playtime / 60)}h
            </span>
          )}
          {game.publisher && <span className="truncate">{game.publisher}</span>}
        </div>
      </div>
      {/* 收藏 */}
      {game.isFavorite && (
        <Heart size={14} className="flex-shrink-0 text-red-400 fill-red-400" />
      )}
      <ChevronRight size={14} className="flex-shrink-0 text-muted-foreground" />
    </button>
  );
}

export default CategoriesPage;
