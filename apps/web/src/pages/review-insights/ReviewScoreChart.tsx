import { useMemo } from 'react';
import type { ReviewRecord } from '../../db/types';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { PieChart } from 'lucide-react';

interface ReviewScoreChartProps {
  reviews: ReviewRecord[];
}

interface ScoreDistribution {
  label: string;
  count: number;
  color: string;
  barColor: string;
}

const SCORE_ORDER = [
  '好评如潮',
  '特别好评',
  '多半好评',
  '褒贬不一',
  '多半差评',
  '差评如潮',
  '无用户评测',
];

const SCORE_COLORS: Record<string, { color: string; barColor: string }> = {
  '好评如潮': { color: 'text-emerald-400', barColor: 'bg-emerald-500' },
  '特别好评': { color: 'text-emerald-300', barColor: 'bg-emerald-400' },
  '多半好评': { color: 'text-green-300', barColor: 'bg-green-400' },
  '褒贬不一': { color: 'text-amber-400', barColor: 'bg-amber-500' },
  '多半差评': { color: 'text-red-300', barColor: 'bg-red-400' },
  '差评如潮': { color: 'text-red-400', barColor: 'bg-red-500' },
  '无用户评测': { color: 'text-muted-foreground', barColor: 'bg-muted-foreground/30' },
};

export function ReviewScoreChart({ reviews }: ReviewScoreChartProps) {
  const distribution = useMemo<ScoreDistribution[]>(() => {
    const map = new Map<string, number>();

    for (const review of reviews) {
      const desc = review.reviewScoreDescCn || review.reviewScoreDesc || '无用户评测';
      map.set(desc, (map.get(desc) || 0) + 1);
    }

    const result: ScoreDistribution[] = [];
    for (const label of SCORE_ORDER) {
      if (map.has(label)) {
        const colors = SCORE_COLORS[label] || { color: 'text-muted-foreground', barColor: 'bg-muted-foreground/30' };
        result.push({
          label,
          count: map.get(label) || 0,
          color: colors.color,
          barColor: colors.barColor,
        });
      }
    }

    // Add any categories not in the standard order
    for (const [label, count] of map.entries()) {
      if (!SCORE_ORDER.includes(label)) {
        const colors = SCORE_COLORS[label] || { color: 'text-muted-foreground', barColor: 'bg-muted-foreground/30' };
        result.push({
          label,
          count,
          color: colors.color,
          barColor: colors.barColor,
        });
      }
    }

    return result;
  }, [reviews]);

  const maxCount = useMemo(() => {
    if (distribution.length === 0) return 0;
    return Math.max(...distribution.map((d) => d.count));
  }, [distribution]);

  const total = useMemo(() => distribution.reduce((sum, d) => sum + d.count, 0), [distribution]);

  if (reviews.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PieChart size={18} />
            评分分布
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
            暂无数据
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <PieChart size={18} />
          评分分布
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            共 {total} 款游戏
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {distribution.map((item) => {
          const percentage = total > 0 ? (item.count / total) * 100 : 0;
          const barWidth = maxCount > 0 ? (item.count / maxCount) * 100 : 0;

          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className={`font-medium ${item.color}`}>{item.label}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{item.count} 款</span>
                  <span className="w-12 text-right text-xs font-semibold tabular-nums">
                    {percentage.toFixed(1)}%
                  </span>
                </div>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-primary/10">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${item.barColor}`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
