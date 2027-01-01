import React from 'react';
import type { GameRecord, ReviewRecord } from '../../db/types';
import { Card, CardContent } from '../../components/ui/card';
import { ThumbsUp, MessageSquare, TrendingUp } from 'lucide-react';

interface ReviewFilterCardProps {
  game: GameRecord;
  review: ReviewRecord;
}

function getScoreColor(rate: number): string {
  if (rate >= 80) return 'text-emerald-400';
  if (rate >= 60) return 'text-amber-400';
  return 'text-red-400';
}

function getScoreBgColor(rate: number): string {
  if (rate >= 80) return 'bg-emerald-500';
  if (rate >= 60) return 'bg-amber-500';
  return 'bg-red-500';
}

function getScoreBarColor(rate: number): string {
  if (rate >= 80) return 'bg-emerald-500';
  if (rate >= 60) return 'bg-amber-500';
  return 'bg-red-500';
}

export function ReviewFilterCard({ game, review }: ReviewFilterCardProps) {
  const gameName = game.name?.cn || game.name?.en || `App ${game.appId}`;
  const coverUrl =
    game.metadata?.coverUrl ||
    (game.appId > 0
      ? `https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`
      : '');
  const positiveRate = review.positiveRate ?? 0;
  const totalReviews = review.totalReviews ?? 0;
  const scoreDesc = review.reviewScoreDescCn || review.reviewScoreDesc || '未知';
  const scoreColorClass = getScoreColor(positiveRate);
  const barColorClass = getScoreBarColor(positiveRate);
  const scoreBgClass = getScoreBgColor(positiveRate);

  return (
    <Card className="group overflow-hidden border-border bg-card transition-all duration-300 hover:shadow-lg hover:shadow-primary/5 hover:-translate-y-0.5">
      {/* Cover Image */}
      <div className="relative aspect-[460/215] overflow-hidden bg-muted">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={gameName}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm">
            无封面
          </div>
        )}
        {/* Score badge overlay */}
        <div className="absolute top-2 right-2">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold text-white ${scoreBgClass} shadow-md`}
          >
            {positiveRate.toFixed(1)}%
          </span>
        </div>
      </div>

      <CardContent className="space-y-3 p-4">
        {/* Game Name */}
        <h3 className="line-clamp-1 text-sm font-semibold text-foreground" title={gameName}>
          {gameName}
        </h3>

        {/* Review Score Description */}
        <div className="flex items-center gap-1.5">
          <TrendingUp size={14} className={scoreColorClass} />
          <span className={`text-xs font-medium ${scoreColorClass}`}>{scoreDesc}</span>
        </div>

        {/* Positive Rate Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <ThumbsUp size={12} />
              好评率
            </span>
            <span className={`font-semibold ${scoreColorClass}`}>{positiveRate.toFixed(1)}%</span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-primary/10">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColorClass}`}
              style={{ width: `${Math.min(100, Math.max(0, positiveRate))}%` }}
            />
          </div>
        </div>

        {/* Total Reviews */}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <MessageSquare size={12} />
            总评论
          </span>
          <span className="font-semibold text-foreground">
            {totalReviews.toLocaleString('zh-CN')}
          </span>
        </div>

        {/* Positive / Negative breakdown */}
        <div className="flex items-center gap-2 pt-1">
          <div className="flex flex-1 items-center gap-1.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-emerald-500/20">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{
                  width: `${totalReviews > 0 ? (review.totalPositive / totalReviews) * 100 : 0}%`,
                }}
              />
            </div>
            <span className="text-[10px] text-emerald-400 font-medium">
              {(review.totalPositive ?? 0).toLocaleString('zh-CN')}
            </span>
          </div>
          <div className="flex flex-1 items-center gap-1.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-red-500/20">
              <div
                className="h-full rounded-full bg-red-500 transition-all duration-500"
                style={{
                  width: `${totalReviews > 0 ? (review.totalNegative / totalReviews) * 100 : 0}%`,
                }}
              />
            </div>
            <span className="text-[10px] text-red-400 font-medium">
              {(review.totalNegative ?? 0).toLocaleString('zh-CN')}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
