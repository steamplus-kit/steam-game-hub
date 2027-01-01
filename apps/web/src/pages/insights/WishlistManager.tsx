import { useGameStore } from '../../store';
import { useMemo, useState } from 'react';
import { Heart, ShoppingCart, Star, Search, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { getPinyinInitials, matchChineseSearch } from '../../lib/pinyin';

export function WishlistManager() {
  const { games } = useGameStore();
  const [searchQuery, setSearchQuery] = useState('');

  const wishlistGames = useMemo(() => {
    return games
      .filter((g) => g.isWishlist)
      .sort((a, b) => (a.wishlistPriority || 999) - (b.wishlistPriority || 999));
  }, [games]);

  const filteredGames = useMemo(() => {
    if (!searchQuery.trim()) return wishlistGames;
    const s = searchQuery.toLowerCase().trim();
    return wishlistGames.filter((g) => {
      const nameText = (g.name.cn || g.name.en || '').toLowerCase();
      const initials = getPinyinInitials(g.name.cn || g.name.en || '');
      return matchChineseSearch(s, nameText, initials);
    });
  }, [wishlistGames, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">愿望单</h3>
          <p className="text-sm text-muted-foreground">共 {filteredGames.length} 款游戏</p>
        </div>
        <div className="relative min-w-[200px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索游戏名或拼音首字母..."
            className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-8 text-sm transition-colors focus:border-primary focus:outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {filteredGames.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-border">
          <Heart size={40} className="text-muted-foreground/40" />
          <p className="mt-3 text-sm text-muted-foreground">愿望单为空</p>
          <p className="mt-1 text-xs text-muted-foreground/60">在 Steam 上添加愿望单游戏后导入</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGames.map((game) => (
            <div key={game.appId} className="card-hover flex items-center gap-4 rounded-xl border border-border bg-card p-4">
              <img src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`} alt={game.name.cn || game.name.en} className="h-14 w-24 rounded-md object-cover" loading="lazy" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{game.name.cn || game.name.en}</p>
                {game.wishlistPriority && (
                  <div className="mt-1 flex items-center gap-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} size={12} className={cn(i < game.wishlistPriority! ? 'text-amber fill-amber' : 'text-muted-foreground/30')} />
                    ))}
                    <span className="ml-1 text-xs text-muted-foreground">优先级 {game.wishlistPriority}</span>
                  </div>
                )}
              </div>
              <button className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                <ShoppingCart size={14} />
                Steam
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
