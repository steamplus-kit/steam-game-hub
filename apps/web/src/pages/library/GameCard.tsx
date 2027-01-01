import type { GameRecord } from '../../db/types';
import { cn } from '../../lib/utils';
import { Heart, Clock, Star } from 'lucide-react';
import { GameLandscapeCover } from '../../components/games/GameCover';
import { useGameChineseName } from '../../hooks/useGameChineseName';

interface GameCardProps {
  game: GameRecord;
  onToggleFavorite?: (appId: number) => void;
  onGameClick?: (game: GameRecord) => void;
}

export function GameCard({ game, onToggleFavorite, onGameClick }: GameCardProps) {
  // 异步补全中文名：优先缓存 > cn > en > 占位符，后台获取后自动重渲染
  const gameName = useGameChineseName(game.appId, game.name.cn, game.name.en);

  return (
    <div
      onClick={() => onGameClick?.(game)}
      className="card-hover group relative cursor-pointer overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="aspect-video overflow-hidden bg-muted">
        {/* 多 CDN 降级链 + Store API 兜底 + SVG 占位符 */}
        <GameLandscapeCover
          appId={game.appId}
          name={gameName}
          className="h-full w-full transition-transform duration-300 group-hover:scale-105"
        />
      </div>

      <div className="p-3">
        <h3 className="line-clamp-1 text-sm font-semibold" title={gameName}>{gameName}</h3>
        <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
          {game.playtime !== undefined && game.playtime > 0 && (
            <div className="flex items-center gap-1"><Clock size={12} /><span>{Math.round(game.playtime / 60)}h</span></div>
          )}
          {game.rating !== undefined && game.rating > 0 && (
            <div className="flex items-center gap-1"><Star size={12} className="text-amber" /><span>{game.rating}%</span></div>
          )}
        </div>
      </div>

      {onToggleFavorite && (
        <button
          onClick={(e) => { e.stopPropagation(); onToggleFavorite(game.appId); }}
          className={cn(
            'absolute right-2 top-2 rounded-full p-2 backdrop-blur transition-all',
            game.isFavorite ? 'bg-danger text-white opacity-100' : 'bg-black/50 text-white opacity-0 group-hover:opacity-100'
          )}
        >
          <Heart size={14} fill={game.isFavorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  );
}
