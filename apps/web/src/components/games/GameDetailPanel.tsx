/**
 * 游戏详情面板
 *
 * 展示游戏完整信息：
 * - 封面头图 + 商店链接
 * - 基本信息（类型/开发商/发行商/发售日期）
 * - 游玩时长 + 成就进度
 * - 价格信息（当前价/史低/折扣）
 * - 标签列表
 * - 收藏/愿望单标记
 */

import {
  Star,
  Clock,
  Trophy,
  Tag,
  ExternalLink,
  Heart,
  Gamepad2,
  Users,
  Calendar,
  Building2,
  Globe,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePriceStore } from '@/store';
import type { GameRecord } from '@/db/types';

interface GameDetailPanelProps {
  game: GameRecord;
  onToggleFavorite?: (appId: number) => void;
}

export function GameDetailPanel({ game, onToggleFavorite }: GameDetailPanelProps) {
  const { prices } = usePriceStore();
  const price = prices.find((p) => p.appId === game.appId);

  const name = game.name?.cn || game.name?.en || `App ${game.appId}`;
  const coverUrl = game.metadata?.coverUrl;
  const storeUrl = game.metadata?.storeUrl || `https://store.steampowered.com/app/${game.appId}`;
  const genres = game.genres ?? game.metadata?.genres ?? [];
  const developers = game.metadata?.developers ?? [];
  const publishers = game.metadata?.publishers ?? [];
  const releaseDate = game.metadata?.releaseDate;
  const rating = game.rating ?? game.metadata?.rating ?? 0;
  const playtime = game.playtime ?? 0;
  const achievements = game.achievements;
  const type = game.type ?? game.metadata?.type ?? 'game';

  const playtimeHours = Math.round(playtime / 60);
  const playtimeMinutes = playtime % 60;

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      {/* 封面头图 */}
      <div className="relative aspect-[460/215] w-full overflow-hidden bg-muted">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gamepad2 className="h-16 w-16 text-muted-foreground/20" />
          </div>
        )}
        {/* 渐变遮罩 */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
        {/* 游戏名称 */}
        <div className="absolute bottom-0 left-0 right-0 p-4">
          <h2 className="text-lg font-bold text-white drop-shadow-lg">{name}</h2>
          <p className="text-xs text-white/70">App ID: {game.appId}</p>
        </div>
        {/* 收藏按钮 */}
        <button
          onClick={() => onToggleFavorite?.(game.appId)}
          className={cn(
            'absolute right-3 top-3 rounded-full p-2 backdrop-blur-sm transition-colors',
            game.isFavorite
              ? 'bg-red-500/20 text-red-400'
              : 'bg-black/30 text-white/60 hover:text-white',
          )}
        >
          <Heart size={16} className={game.isFavorite ? 'fill-red-400' : ''} />
        </button>
      </div>

      {/* 详细信息 */}
      <div className="space-y-4 p-4">
        {/* 基本统计 */}
        <div className="grid grid-cols-3 gap-2">
          <StatItem
            icon={<Star size={14} className="text-amber-400" />}
            label="评分"
            value={rating > 0 ? `${rating}%` : '—'}
          />
          <StatItem
            icon={<Clock size={14} className="text-teal-400" />}
            label="时长"
            value={
              playtime > 0
                ? playtimeHours > 0
                  ? `${playtimeHours}h ${playtimeMinutes}m`
                  : `${playtimeMinutes}m`
                : '—'
            }
          />
          <StatItem
            icon={<Trophy size={14} className="text-purple-400" />}
            label="成就"
            value={
              achievements
                ? `${achievements.unlocked}/${achievements.total}`
                : '—'
            }
          />
        </div>

        {/* 成就进度条 */}
        {achievements && achievements.total > 0 && (
          <div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>成就进度</span>
              <span>{achievements.percentage}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-purple-500 to-violet-500 transition-all"
                style={{ width: `${achievements.percentage}%` }}
              />
            </div>
          </div>
        )}

        {/* 价格信息 */}
        {price && price.currentPrice != null && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">当前价格</span>
              <div className="text-right">
                <span className="text-lg font-bold text-primary">
                  ¥{price.currentPrice.toFixed(2)}
                </span>
                {price.currentDiscount != null && price.currentDiscount > 0 && (
                  <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-xs font-medium text-emerald-400">
                    -{price.currentDiscount}%
                  </span>
                )}
              </div>
            </div>
            {price.historicalLow != null && (
              <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                <span>历史最低</span>
                <span className={price.currentPrice <= price.historicalLow ? 'text-emerald-400 font-medium' : ''}>
                  ¥{price.historicalLow.toFixed(2)}
                  {price.currentPrice <= price.historicalLow && ' (史低!)'}
                </span>
              </div>
            )}
          </div>
        )}

        {/* 信息列表 */}
        <div className="space-y-2 text-sm">
          {type && (
            <InfoRow icon={<Gamepad2 size={14} />} label="类型" value={type} />
          )}
          {developers.length > 0 && (
            <InfoRow icon={<Users size={14} />} label="开发商" value={developers.join(', ')} />
          )}
          {publishers.length > 0 && (
            <InfoRow icon={<Building2 size={14} />} label="发行商" value={publishers.join(', ')} />
          )}
          {releaseDate && (
            <InfoRow icon={<Calendar size={14} />} label="发售日期" value={releaseDate} />
          )}
          {game.isFamilyShared && (
            <InfoRow icon={<Globe size={14} />} label="来源" value="家庭组共享" />
          )}
        </div>

        {/* 标签 */}
        {genres.length > 0 && (
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Tag size={12} />
              标签
            </div>
            <div className="flex flex-wrap gap-1.5">
              {genres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary"
                >
                  {genre}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 商店链接 */}
        <a
          href={storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 rounded-lg border border-border bg-muted/30 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
        >
          <ExternalLink size={14} />
          在 Steam 商店查看
        </a>
      </div>
    </div>
  );
}

/* ─── 子组件 ─── */

function StatItem({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg bg-muted/30 p-2.5 text-center">
      <div className="mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-md bg-muted/50">
        {icon}
      </div>
      <p className="text-sm font-bold">{value}</p>
      <p className="text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex-shrink-0 text-muted-foreground">{icon}</span>
      <span className="flex-shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-foreground">{value}</span>
    </div>
  );
}
