import { memo, useState, useRef, useCallback } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { REGION_CODE_NAME, REGION_FLAGS } from '@/lib/regionMapping';
import {
  Star,
  ExternalLink,
  Heart,
  Globe,
  TrendingDown,
  MapPin,
  ImageOff,
  RotateCw,
  Activity,
  Zap,
} from 'lucide-react';
import type { MarketStatus, DealStatus } from '@steam/data-core/analysis';

export interface RegionPriceEntry {
  code: string;
  price_cny: number | null;
}

export interface EnhancedGameCardData {
  appId: number;
  name: string;
  currentPrice: number | null;
  discount: number;
  historicalLow: number | null;
  historicalLowRegion: string;
  rating: number;
  publisher: string;
  isFavorite: boolean;
  cheapestRegionCode: string;
  cheapestRegionPrice: number | null;
  isProxyPurchasable: boolean;
  isAtHistoricalLow: boolean;
  /** 前三低价区域（含旗帜展示用） */
  topRegionPrices?: RegionPriceEntry[];
  /** 市场状态（来自量化分析） */
  marketStatus?: MarketStatus;
  /** 交易状态（来自量化分析） */
  dealStatus?: DealStatus;
}

interface EnhancedGameCardProps {
  game: EnhancedGameCardData;
  onToggleFavorite: (appId: number) => void;
}

export const EnhancedGameCard = memo(function EnhancedGameCard({
  game,
  onToggleFavorite,
}: EnhancedGameCardProps) {
  const {
    appId,
    name,
    currentPrice,
    discount,
    historicalLow,
    historicalLowRegion,
    rating,
    publisher,
    isFavorite,
    cheapestRegionCode,
    cheapestRegionPrice,
    isProxyPurchasable,
    isAtHistoricalLow,
    topRegionPrices,
    marketStatus,
    dealStatus,
  } = game;

  const cheapestFlag = REGION_FLAGS[cheapestRegionCode] || '';
  const cheapestName = REGION_CODE_NAME[cheapestRegionCode] || cheapestRegionCode;

  /* ── 封面图片异步刷新 ── */
  const [imgError, setImgError] = useState(false);
  const [imgRetries, setImgRetries] = useState(0);
  const [imgLoading, setImgLoading] = useState(true);
  const imgTimestampRef = useRef(Date.now());
  const MAX_RETRIES = 3;
  const COVER_BASE = `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`;

  const getCoverUrl = useCallback(() => {
    return `${COVER_BASE}?t=${imgTimestampRef.current}`;
  }, [appId]);

  const handleRetry = useCallback(() => {
    if (imgRetries >= MAX_RETRIES) return;
    setImgError(false);
    setImgLoading(true);
    setImgRetries((r) => r + 1);
    imgTimestampRef.current = Date.now();
  }, [imgRetries]);

  const handleImgError = useCallback(() => {
    setImgError(true);
    setImgLoading(false);
  }, []);

  const handleImgLoad = useCallback(() => {
    setImgLoading(false);
    setImgError(false);
  }, []);

  return (
    <div className="card-hover group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-all duration-200 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5">
      {/* Cover Image Container */}
      <div className="relative aspect-[460/215] overflow-hidden bg-muted">
        {imgError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted">
            <ImageOff size={24} className="text-muted-foreground/40" />
            {imgRetries < MAX_RETRIES ? (
              <button
                onClick={handleRetry}
                className="flex items-center gap-1 rounded-md bg-secondary/80 px-2 py-1 text-[10px] text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              >
                <RotateCw size={10} />
                重试
              </button>
            ) : (
              <span className="text-[10px] text-muted-foreground/50">暂无封面</span>
            )}
          </div>
        ) : (
          <>
            {imgLoading && (
              <div className="absolute inset-0 animate-pulse bg-muted" />
            )}
            <img
              src={getCoverUrl()}
              alt={name}
              className={cn(
                'h-full w-full object-cover transition-all duration-300 group-hover:scale-105',
                imgLoading && 'opacity-0',
              )}
              loading="lazy"
              decoding="async"
              onError={handleImgError}
              onLoad={handleImgLoad}
            />
          </>
        )}

        {/* Discount Badge - Top Right */}
        {discount > 0 && (
          <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
            <div className="rounded-md bg-danger/90 px-2 py-1 text-xs font-bold text-white shadow-md backdrop-blur-sm">
              -{discount}%
            </div>
            {/* 交易状态徽章 */}
            {dealStatus === 'NEW_LOW' && (
              <div className="flex items-center gap-0.5 rounded bg-orange-500/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm">
                <Zap size={8} />
                新史低
              </div>
            )}
            {dealStatus === 'MATCH_LOW' && (
              <div className="rounded bg-amber-500/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm">
                平史低
              </div>
            )}
          </div>
        )}

        {/* 史低 Badge - Top Left */}
        {isAtHistoricalLow && (
          <div className="absolute left-2 top-2">
            <div className="flex items-center gap-1 rounded-md bg-success/90 px-2 py-1 text-[10px] font-bold text-white shadow-md backdrop-blur-sm">
              <TrendingDown size={10} />
              史低
            </div>
          </div>
        )}

        {/* 市场状态 Badge - Bottom Left of cover */}
        {marketStatus && marketStatus !== 'UNKNOWN' && (
          <div className="absolute bottom-2 left-2">
            {(() => {
              const config: Record<MarketStatus, { label: string; color: string }> = {
                STABLE: { label: '稳定', color: 'bg-emerald-500/90' },
                RISING: { label: '上涨', color: 'bg-red-500/90' },
                FALLING: { label: '下跌', color: 'bg-blue-500/90' },
                CHAOS: { label: '震荡', color: 'bg-purple-500/90' },
                UNKNOWN: { label: '', color: '' },
              };
              const cfg = config[marketStatus];
              if (!cfg.label) return null;
              return (
                <div className={cn('flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm', cfg.color)}>
                  <Activity size={8} />
                  {cfg.label}
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-3">
        {/* Game Name */}
        <h3 className="truncate text-sm font-semibold leading-tight text-foreground" title={name}>
          {name}
        </h3>

        {/* Rating + Publisher */}
        <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
          {rating > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <Star size={10} className="fill-warning text-warning" />
              {rating}%
            </span>
          )}
          {publisher && (
            <span className="truncate max-w-[120px]" title={publisher}>
              {publisher}
            </span>
          )}
        </div>

        {/* Price Info */}
        <div className="mt-auto pt-3">
          {/* Current Price + Cheapest Region */}
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">最低价格</p>
              <p className="text-lg font-bold text-primary leading-tight">
                {currentPrice !== null ? (
                  <>
                    <span className="text-xs">¥</span>
                    {currentPrice.toFixed(currentPrice % 1 === 0 ? 0 : 1)}
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">暂无</span>
                )}
              </p>
            </div>

            {/* Cheapest Region */}
            {cheapestRegionCode && (
              <div className="text-right">
                <p className="text-[10px] text-muted-foreground">最低价区</p>
                <p className="text-xs font-medium">
                  {cheapestFlag} {cheapestName}
                </p>
              </div>
            )}
          </div>

          {/* Historical Low (if different from current) */}
          {historicalLow !== null && !isAtHistoricalLow && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <MapPin size={10} />
              <span>
                史低 ¥{historicalLow.toFixed(historicalLow % 1 === 0 ? 0 : 1)}
                {historicalLowRegion && ` (${REGION_FLAGS[historicalLowRegion] || ''} ${REGION_CODE_NAME[historicalLowRegion] || historicalLowRegion})`}
              </span>
            </div>
          )}

          {/* Multi-Region Flag Bar */}
          {topRegionPrices && topRegionPrices.length > 1 && (
            <div className="mt-2 flex items-center gap-1.5 border-t border-border/30 pt-2">
              <Globe size={10} className="text-muted-foreground flex-shrink-0" />
              <div className="flex items-center gap-1 flex-wrap">
                {topRegionPrices.slice(0, 5).map((rp) => {
                  const flag = REGION_FLAGS[rp.code];
                  if (!flag) return null;
                  return (
                    <span
                      key={rp.code}
                      className="inline-flex items-center gap-0.5 rounded bg-secondary/50 px-1.5 py-0.5 text-[10px] leading-none"
                      title={`${REGION_CODE_NAME[rp.code] || rp.code}: ¥${rp.price_cny?.toFixed(rp.price_cny % 1 === 0 ? 0 : 1) ?? '--'}`}
                    >
                      {flag}
                      {rp.price_cny !== null && (
                        <span className="text-muted-foreground">
                          {rp.price_cny % 1 === 0 ? `¥${rp.price_cny}` : `¥${rp.price_cny.toFixed(1)}`}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Tags */}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {isProxyPurchasable && (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
              <Globe size={9} />
              可代购
            </span>
          )}
          {isAtHistoricalLow && (
            <Badge variant="success" className="text-[10px] px-1.5 py-0">
              当前史低
            </Badge>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-2.5 flex items-center gap-1.5 border-t border-border/50 pt-2.5">
          <a
            href={`https://store.steampowered.com/app/${appId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 rounded-md bg-secondary/60 px-2 py-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            title="在 Steam 商店查看"
          >
            <ExternalLink size={10} />
            Steam
          </a>
          <a
            href={`https://isthereanydeal.com/search/?q=${encodeURIComponent(name)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 rounded-md bg-secondary/60 px-2 py-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            title="在 ITAD 查看价格历史"
          >
            <Globe size={10} />
            ITAD
          </a>
          <div className="flex-1" />
          <button
            onClick={(e) => {
              e.preventDefault();
              onToggleFavorite(appId);
            }}
            className={cn(
              'flex items-center justify-center rounded-md p-1.5 transition-colors',
              isFavorite
                ? 'bg-danger/10 text-danger hover:bg-danger/20'
                : 'bg-secondary/60 text-muted-foreground hover:bg-secondary hover:text-foreground',
            )}
            title={isFavorite ? '取消收藏' : '添加收藏'}
          >
            <Heart size={12} className={cn(isFavorite && 'fill-current')} />
          </button>
        </div>
      </div>
    </div>
  );
});
