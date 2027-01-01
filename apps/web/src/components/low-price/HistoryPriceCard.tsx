/**
 * 历史价格卡片
 *
 * 包含:
 *   - 史低价格卡片
 *   - 折扣摘要徽章带"距发行 N 天"
 *   - 完整价格历史时间线
 *   - 数据源标识(ITAD / AugmentedSteam)
 */

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { TrendingDown, Database, Calendar, Store } from 'lucide-react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import {
  fetchHistoryPrices,
  type HistoryPriceData,
} from '../../services/itadHistoryPrice';
import { cn } from '../../lib/utils';

interface HistoryPriceCardProps {
  appId: number;
  gameName?: string;
  className?: string;
}

export function HistoryPriceCard({ appId, className }: HistoryPriceCardProps) {
  const [data, setData] = useState<HistoryPriceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(force = false) {
    if (data && !force) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchHistoryPrices(appId);
      setData(result);
      if (result.error) {
        setError(result.error);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [appId]);

  if (loading && !data) {
    return (
      <Card className={cn('p-4', className)}>
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />
          获取历史价格中...
        </div>
      </Card>
    );
  }

  if (!data || (!data.history?.length && !data.lowest && !data.discounts?.length)) {
    return (
      <Card className={cn('p-4', className)}>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <TrendingDown size={14} className="text-emerald-300" />
            历史价格走势
          </div>
          <Button variant="ghost" size="sm" onClick={() => load(true)} className="h-6 text-[10px]">
            重试
          </Button>
        </div>
        <div className="py-6 text-center text-xs text-muted-foreground">
          暂无历史价格数据
          {error && <div className="mt-1 text-[10px] text-amber-400">({error})</div>}
        </div>
      </Card>
    );
  }

  const lowest = data.lowest;
  const discounts = data.discounts || [];
  const releaseDate = data.releaseDate;

  return (
    <Card className={cn('p-4', className)}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <TrendingDown size={14} className="text-emerald-300" />
          历史价格走势
        </div>
        <Button variant="ghost" size="sm" onClick={() => load(true)} disabled={loading} className="h-6 text-[10px]">
          刷新
        </Button>
      </div>

      {/* 史低卡片 */}
      {lowest && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="mb-3 rounded-lg border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.08] to-emerald-700/[0.04] p-3"
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-emerald-300">
                史低价格 {lowest.cut ? `(-${lowest.cut}%)` : ''}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-white">
                {lowest.currency || '$'}
                {lowest.price?.toFixed(2) || '—'}
              </div>
              {lowest.date && (
                <div className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Calendar size={9} />
                  {new Date(lowest.date).toLocaleDateString('zh-CN')}
                </div>
              )}
            </div>
            {lowest.store && (
              <div className="flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[10px] text-muted-foreground">
                <Store size={9} />
                {lowest.store}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* 折扣摘要(seen_cuts 模式) */}
      {discounts.length > 0 && (
        <div className="mb-3">
          <div className="mb-1.5 text-[10px] font-medium text-muted-foreground">
            折扣记录(每个百分比首次出现)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {discounts.map((d, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-md border border-amber-500/20 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
              >
                -{d.cut}%
                {d.daysFromRelease != null && d.daysFromRelease >= 0 && (
                  <span className="text-[9px] text-amber-300/70">
                    +{d.daysFromRelease}d
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 完整价格历史 */}
      {data.history && data.history.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] font-medium text-muted-foreground">完整价格历史</div>
          {data.history.slice(0, 10).map((h, i) => {
            const dateStr = h.date
              ? new Date(h.date).toLocaleDateString('zh-CN', {
                  year: '2-digit',
                  month: '2-digit',
                  day: '2-digit',
                })
              : '—';
            let daysStr = '';
            if (releaseDate && h.date) {
              try {
                const days = Math.floor(
                  (new Date(h.date).getTime() - new Date(releaseDate).getTime()) / 86400000,
                );
                if (days >= 0) daysStr = `+${days}天`;
              } catch {
                /* ignore */
              }
            }
            return (
              <div
                key={i}
                className="flex items-center justify-between rounded-md bg-white/[0.02] px-2 py-1 text-[10px]"
              >
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground tabular-nums">{dateStr}</span>
                  {h.cut > 0 && (
                    <span className="rounded bg-amber-500/15 px-1 text-[9px] font-semibold text-amber-300">
                      -{h.cut}%
                    </span>
                  )}
                  {daysStr && (
                    <span className="text-[9px] text-muted-foreground/70">{daysStr}</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {h.cut > 0 && h.regular > 0 && (
                    <span className="text-[9px] text-muted-foreground/60 line-through">
                      {h.currency}
                      {h.regular.toFixed(2)}
                    </span>
                  )}
                  <span className="font-bold text-white tabular-nums">
                    {h.currency}
                    {h.price.toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground">
        <div className="flex items-center gap-1">
          <Database size={9} />
          数据源: {data.source === 'itad' ? 'ITAD' : data.source === 'aug' ? 'AugmentedSteam' : data.source}
          {discounts.length > 0 && ` · ${discounts.length} 个折扣记录`}
        </div>
        {releaseDate && <div>发行: {new Date(releaseDate).toLocaleDateString('zh-CN')}</div>}
      </div>
    </Card>
  );
}
