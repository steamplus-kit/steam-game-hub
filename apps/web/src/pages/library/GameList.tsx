import { memo } from 'react';
import type { GameRecord } from '../../db/types';
import { cn } from '../../lib/utils';
import { Heart, Clock, Star } from 'lucide-react';
import { GameLandscapeCover } from '../../components/games/GameCover';
import { useGameChineseName, usePrefetchGameNames } from '../../hooks/useGameChineseName';

interface GameListProps {
  games: GameRecord[];
  onToggleFavorite?: (appId: number) => void;
  onGameClick?: (game: GameRecord) => void;
}

export const GameList = memo(function GameList({ games, onToggleFavorite, onGameClick }: GameListProps) {
  // 首屏批量预取缺失的中文名（并发数受限，自动回写 store+DB）
  usePrefetchGameNames(games);

  return (
    <div className="space-y-2">
      {games.map((game) => (
        <GameListRow
          key={game.appId}
          game={game}
          onToggleFavorite={onToggleFavorite}
          onGameClick={onGameClick}
        />
      ))}
    </div>
  );
});

/** 单行组件 — 独立使用 hook，避免整列表重渲染 */
const GameListRow = memo(function GameListRow({
  game,
  onToggleFavorite,
  onGameClick,
}: {
  game: GameRecord;
  onToggleFavorite?: (appId: number) => void;
  onGameClick?: (game: GameRecord) => void;
}) {
  const gameName = useGameChineseName(game.appId, game.name.cn, game.name.en);

  return (
    <div
      onClick={() => onGameClick?.(game)}
      className="card-hover flex cursor-pointer items-center gap-4 rounded-xl border border-border bg-card p-3"
    >
      <div className="h-14 w-24 flex-shrink-0 overflow-hidden rounded-md bg-muted">
        {/* 多 CDN 降级链 + Store API 兜底 + SVG 占位符 */}
        <GameLandscapeCover
          appId={game.appId}
          name={gameName}
          className="h-full w-full"
        />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-medium" title={gameName}>{gameName}</h3>
        <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
          {game.playtime !== undefined && game.playtime > 0 && <div className="flex items-center gap-1"><Clock size={12} /><span>{Math.round(game.playtime / 60)}h</span></div>}
          {game.rating !== undefined && game.rating > 0 && <div className="flex items-center gap-1"><Star size={12} className="text-amber" /><span>{game.rating}%</span></div>}
        </div>
      </div>
      {onToggleFavorite && (
        <button onClick={() => onToggleFavorite(game.appId)}
          className={cn('rounded-full p-2 transition-colors', game.isFavorite ? 'text-danger' : 'text-muted-foreground hover:text-danger')}>
          <Heart size={18} fill={game.isFavorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  );
});
