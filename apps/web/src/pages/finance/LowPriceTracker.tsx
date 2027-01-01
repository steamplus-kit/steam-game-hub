import { usePriceStore, useGameStore } from '../../store';
import { TrendingDown, MapPin } from 'lucide-react';

export function LowPriceTracker() {
  const { prices } = usePriceStore();
  const { games } = useGameStore();

  const lowPriceGames = games
    .filter((g) => prices[g.appId]?.currentDiscount && prices[g.appId].currentDiscount > 0)
    .sort((a, b) => (prices[b.appId]?.currentDiscount || 0) - (prices[a.appId]?.currentDiscount || 0))
    .slice(0, 10);

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-emerald">
          <TrendingDown size={18} className="text-white" />
        </div>
        低价追踪
      </h3>
      <div className="mt-4 space-y-3">
        {lowPriceGames.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">暂无低价游戏</p>
        ) : (
          lowPriceGames.map((game) => {
            const price = prices[game.appId];
            return (
              <div key={game.appId} className="card-hover flex items-center gap-4 rounded-lg border border-border bg-background/50 p-3">
                <img src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`} alt={game.name.cn || game.name.en} className="h-14 w-24 rounded-md object-cover" loading="lazy" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{game.name.cn || game.name.en}</p>
                  <div className="mt-1 flex items-center gap-2 text-sm">
                    <span className="rounded bg-success/10 px-1.5 py-0.5 text-xs font-medium text-success">-{price.currentDiscount}%</span>
                    {price.historicalLowRegion && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin size={12} />{price.historicalLowRegion}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold">¥{price.currentPrice?.toFixed(2)}</p>
                  {price.historicalLow && <p className="text-xs text-muted-foreground">史低 ¥{price.historicalLow.toFixed(2)}</p>}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
