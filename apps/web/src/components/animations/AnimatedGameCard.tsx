import { memo } from 'react';
import { motion } from 'motion/react';
import type { GameRecord } from '../../db/types';
import { cn } from '../../lib/utils';
import { Heart, Clock, Star } from 'lucide-react';

interface AnimatedGameCardProps {
  game: GameRecord;
  index?: number;
  onToggleFavorite?: (appId: number) => void;
  onGameClick?: (game: GameRecord) => void;
}

export const AnimatedGameCard = memo(function AnimatedGameCard({ game, index = 0, onToggleFavorite, onGameClick }: AnimatedGameCardProps) {
  const imageUrl = game.appId > 0
    ? `https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`
    : '';
  const gameName = game.name.cn || game.name.en || (game.appId > 0 ? `App ${game.appId}` : '未知游戏');

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.4,
        delay: index * 0.05,
        ease: [0.25, 0.46, 0.45, 0.94],
      }}
      whileHover={{ 
        y: -4,
        transition: { duration: 0.2 }
      }}
      onClick={() => onGameClick?.(game)}
      className="group relative cursor-pointer overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="aspect-video overflow-hidden bg-muted">
        {imageUrl ? (
          <motion.img
            src={imageUrl}
            alt={gameName}
            className="h-full w-full object-cover"
            loading="lazy"
            whileHover={{ scale: 1.05 }}
            transition={{ duration: 0.3 }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground text-xs">无封面</div>
        )}
      </div>

      <div className="p-3">
        <h3 className="line-clamp-1 text-sm font-semibold">{gameName}</h3>
        <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
          {game.playtime !== undefined && game.playtime > 0 && (
            <div className="flex items-center gap-1">
              <Clock size={12} />
              <span>{Math.round(game.playtime / 60)}h</span>
            </div>
          )}
          {game.rating !== undefined && game.rating > 0 && (
            <div className="flex items-center gap-1">
              <Star size={12} className="text-amber" />
              <span>{game.rating}%</span>
            </div>
          )}
        </div>
      </div>

      {onToggleFavorite && (
        <motion.button
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(game.appId);
          }}
          className={cn(
            'absolute right-2 top-2 rounded-full p-2 backdrop-blur',
            game.isFavorite
              ? 'bg-danger text-white'
              : 'bg-black/50 text-white opacity-0 group-hover:opacity-100'
          )}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          animate={game.isFavorite ? { scale: [1, 1.2, 1] } : {}}
          transition={{ duration: 0.3 }}
        >
          <Heart size={14} fill={game.isFavorite ? 'currentColor' : 'none'} />
        </motion.button>
      )}
    </motion.div>
  );
});