/**
 * 可挂卡游戏卡片组件
 *
 * 展示游戏封面、名称、时长、卡牌进度和操作按钮。
 * 显示挂卡状态：挂卡中、队列中、已完成。
 * 显示卡牌市场价格：预估到手收益、求购价合计（参考 steam-store-card-prices 方案）。
 */

import { memo, useCallback, useMemo } from 'react';
import { Play, Square, Check, Clock, ListPlus, ListCheck, Loader2, TrendingUp, ExternalLink, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useIdleStore } from '../../store/idleStore';
import { useCardPriceStore } from '../../store/cardPriceStore';
import { formatPrice } from '../../services/card-market-service';
import type { FarmableGame } from '@steam/steamkit';

interface FarmableGameCardProps {
  game: FarmableGame;
  isIdling: boolean;
  isInQueue: boolean;
  onStart: (appid: number) => void;
  onStop: (appid: number) => void;
  /** 同步单个游戏的卡牌价格 */
  onSyncCardPrice?: (appid: number) => void;
  /** 全局卡牌价格同步中 */
  cardPriceSyncing?: boolean;
  disabled?: boolean;
}

function formatPlaytime(minutes: number): string {
  if (minutes < 60) return `${minutes}分钟`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}小时${mins}分钟` : `${hours}小时`;
}

function getSteamImageUrl(appid: number): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/header.jpg`;
}

export const FarmableGameCard = memo(function FarmableGameCard({
  game,
  isIdling,
  isInQueue,
  onStart,
  onStop,
  onSyncCardPrice,
  cardPriceSyncing,
  disabled,
}: FarmableGameCardProps) {
  const { addToQueue, removeFromQueue } = useIdleStore();
  const getCardValueSummary = useCardPriceStore((s) => s.getCardValueSummary);

  const handleStart = useCallback(() => onStart(game.appid), [game.appid, onStart]);
  const handleStop = useCallback(() => onStop(game.appid), [game.appid, onStop]);

  const handleToggleQueue = useCallback(() => {
    if (isInQueue) {
      removeFromQueue(game.appid);
    } else {
      addToQueue({
        appid: game.appid,
        name: game.name,
        cardDropRemaining: game.card_drop_remaining,
        addedAt: Date.now(),
      });
    }
  }, [game.appid, game.name, game.card_drop_remaining, isInQueue, addToQueue, removeFromQueue]);

  const progressPercent = game.card_drop_total > 0
    ? Math.round(((game.card_drop_total - game.card_drop_remaining) / game.card_drop_total) * 100)
    : 0;

  const isCompleted = !game.is_farmable;
  const isFarming = isIdling;

  // 卡牌市场价格汇总
  const cardValue = useMemo(() => getCardValueSummary(game.appid), [getCardValueSummary, game.appid]);

  // 预估收益 = 剩余掉落数 × 单卡到手价（取普通卡和闪卡中较低的单卡到手价作为保守估计）
  const estimatedEarnings = useMemo(() => {
    if (!cardValue || !cardValue.regularQueried) return null;
    const remainingDrops = game.card_drop_remaining;
    if (remainingDrops <= 0) return null;

    // 使用普通卡组的手续费平均到手价
    const regularNetTotal = cardValue.regularNetTotal;
    const regularCardCount = cardValue.regularCardCount;
    if (regularNetTotal == null || regularCardCount <= 0) return null;

    const avgNetPerCard = regularNetTotal / regularCardCount;
    return Math.round(avgNetPerCard * remainingDrops);
  }, [cardValue, game.card_drop_remaining]);

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-xl border transition-all duration-200',
        isFarming
          ? 'border-emerald-500/50 bg-emerald-500/5 shadow-lg shadow-emerald-500/10'
          : isCompleted
            ? 'border-border/50 bg-muted/30 opacity-75'
            : isInQueue
              ? 'border-blue-500/50 bg-blue-500/5'
              : 'border-border bg-card hover:border-emerald-500/30 hover:shadow-md',
      )}
    >
      {/* 游戏封面 */}
      <div className="relative aspect-[460/215] overflow-hidden bg-muted">
        <img
          src={getSteamImageUrl(game.appid)}
          alt={game.name}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.src = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NjAiIGhlaWdodD0iMjE1IiB2aWV3Qm94PSIwIDAgNDYwIDIxNSI+PHJlY3Qgd2lkdGg9IjQ2MCIgaGVpZ2h0PSIyMTUiIGZpbGw9IiMxYTFhMWEiLz48dGV4dCB4PSI1MCUiIHk9IjUwJSIgZm9udC1mYW1pbHk9InNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTQiIGZpbGw9IiM2NjYiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGRvbWluYW50LWJhc2VsaW5lPSJtaWRkbGUiPk5vIEltYWdlPC90ZXh0Pjwvc3ZnPg==';
            target.onerror = null;
          }}
        />

        {/* 状态角标 */}
        {isFarming && (
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-medium text-white shadow-lg">
            <Loader2 size={10} className="animate-spin" />
            挂卡中
          </div>
        )}
        {isCompleted && (
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-muted-foreground/50 px-2 py-0.5 text-xs font-medium text-white">
            <Check size={10} />
            已完成
          </div>
        )}
        {!isFarming && !isCompleted && isInQueue && (
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-blue-500 px-2 py-0.5 text-xs font-medium text-white shadow-lg">
            <ListCheck size={10} />
            队列中
          </div>
        )}
      </div>

      {/* 游戏信息 */}
      <div className="p-3">
        <h3 className="truncate text-sm font-medium">{game.name}</h3>

        {/* 游玩时长 */}
        <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Clock size={12} />
          <span>{formatPlaytime(game.playtime_forever)}</span>
        </div>

        {/* 卡牌进度条 */}
        <div className="mt-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              卡牌进度
            </span>
            <span className={cn(
              'font-medium',
              isCompleted ? 'text-emerald-400' : 'text-foreground',
            )}>
              {game.card_drop_total - game.card_drop_remaining}/{game.card_drop_total}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                isCompleted ? 'bg-emerald-500' : isFarming ? 'bg-emerald-400 animate-pulse' : 'bg-emerald-500/60',
              )}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* 预计剩余时长 */}
        {!isCompleted && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            预计剩余：{game.estimated_time_remaining > 60
              ? `${Math.ceil(game.estimated_time_remaining / 60)} 小时`
              : `${game.estimated_time_remaining} 分钟`
            }
          </p>
        )}

        {/* 徽章等级 */}
        {game.badge_level > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            徽章等级：{game.badge_level}/5
          </p>
        )}

        {/* 卡牌市场价格 */}
        {cardValue && (cardValue.regularQueried || cardValue.foilQueried) && (
          <div className="mt-2 space-y-1 rounded-lg border border-border/50 bg-muted/20 p-2">
            {/* 预估收益（剩余掉落 × 单卡到手价） */}
            {estimatedEarnings != null && estimatedEarnings > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <TrendingUp size={11} className="text-amber-400" />
                  预估收益
                </span>
                <span className="font-semibold text-amber-400">
                  ≈{formatPrice(estimatedEarnings)}
                </span>
              </div>
            )}

            {/* 普通卡价格 */}
            {cardValue.regularQueried && cardValue.regularCardCount > 0 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>普通卡 {cardValue.regularCardCount} 张</span>
                <span className="flex gap-2">
                  {cardValue.regularNetTotal != null && (
                    <span className="text-emerald-400">到手{formatPrice(cardValue.regularNetTotal)}</span>
                  )}
                  {cardValue.regularBuyTotal != null && cardValue.regularBuyTotal > 0 && (
                    <span className="text-blue-400">求购{formatPrice(cardValue.regularBuyTotal)}</span>
                  )}
                </span>
              </div>
            )}

            {/* 闪卡价格 */}
            {cardValue.foilQueried && cardValue.foilCardCount > 0 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>闪卡 {cardValue.foilCardCount} 张</span>
                <span className="flex gap-2">
                  {cardValue.foilNetTotal != null && (
                    <span className="text-emerald-400">到手{formatPrice(cardValue.foilNetTotal)}</span>
                  )}
                  {cardValue.foilBuyTotal != null && cardValue.foilBuyTotal > 0 && (
                    <span className="text-blue-400">求购{formatPrice(cardValue.foilBuyTotal)}</span>
                  )}
                </span>
              </div>
            )}

            {/* 市场链接 + 刷新按钮 */}
            <div className="flex items-center justify-between">
              <a
                href={`https://steamcommunity.com/market/search?appid=753&category_753_Game[]=tag_app_${game.appid}&category_753_item_class[]=tag_item_class_2`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-xs text-muted-foreground/60 hover:text-foreground transition-colors"
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink size={10} />
                查看市场
              </a>
              {onSyncCardPrice && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSyncCardPrice(game.appid);
                  }}
                  disabled={cardPriceSyncing || disabled}
                  className="flex items-center gap-1 text-xs text-muted-foreground/60 hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  title="刷新卡牌价格"
                >
                  <RefreshCw size={10} className={cardPriceSyncing ? 'animate-spin' : ''} />
                  刷新价格
                </button>
              )}
            </div>
          </div>
        )}

        {/* 操作按钮 */}
        <div className="mt-3 space-y-2">
          {/* 加入队列按钮 */}
          {!isCompleted && !isFarming && (
            <button
              onClick={handleToggleQueue}
              disabled={disabled}
              className={cn(
                'flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50',
                isInQueue
                  ? 'bg-blue-500/10 text-blue-400 hover:bg-blue-500/20'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground',
              )}
            >
              {isInQueue ? (
                <>
                  <ListCheck size={14} />
                  已在队列
                </>
              ) : (
                <>
                  <ListPlus size={14} />
                  加入队列
                </>
              )}
            </button>
          )}

          {/* 挂卡/停止按钮 */}
          {isFarming ? (
            <button
              onClick={handleStop}
              disabled={disabled}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-2 text-sm font-medium text-red-400 transition-colors hover:bg-red-500/20 disabled:opacity-50"
            >
              <Square size={14} />
              停止挂卡
            </button>
          ) : isCompleted ? (
            <div className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              <Check size={14} />
              卡牌已满
            </div>
          ) : (
            <button
              onClick={handleStart}
              disabled={disabled}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <Play size={14} />
              开始挂卡
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
