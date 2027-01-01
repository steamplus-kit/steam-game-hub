/**
 * Steam 官方动态流
 *
 * 数据源:fetchSteamOfficialNews
 * 分类:促销(绿) / 更新(蓝) / 活动(橙) / 新闻(紫)
 */

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Megaphone, RefreshCw, ExternalLink } from 'lucide-react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import {
  fetchSteamOfficialNews,
  NEWS_TYPE_CONFIG,
  type SteamNewsItem,
} from '../../services/steamNewsService';
import { cn } from '../../lib/utils';

function formatDate(ts: number) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function SteamOfficialActivity({ className }: { className?: string }) {
  const [items, setItems] = useState<SteamNewsItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(force = false) {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSteamOfficialNews(force);
      setItems(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // 类型计数
  const typeCount = items.reduce<Record<string, number>>((acc, n) => {
    acc[n.type] = (acc[n.type] || 0) + 1;
    return acc;
  }, {});

  return (
    <Card className={cn('p-4', className)}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <Megaphone size={14} className="text-violet-300" />
          Steam 官方动态
          {items.length > 0 && (
            <span className="text-[10px] font-normal text-muted-foreground">
              · 共 {items.length} 条
            </span>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 text-[10px]"
          onClick={() => load(true)}
          disabled={loading}
        >
          <RefreshCw size={11} className={cn(loading && 'animate-spin')} />
          刷新
        </Button>
      </div>

      {/* 类型标签条 */}
      {items.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {Object.entries(typeCount).map(([type, count]) => {
            const cfg = NEWS_TYPE_CONFIG[type as keyof typeof NEWS_TYPE_CONFIG];
            if (!cfg) return null;
            return (
              <span
                key={type}
                className={cn(
                  'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium',
                  cfg.color,
                  cfg.bg,
                )}
              >
                {cfg.label} {count}
              </span>
            );
          })}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />
          加载中...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-300">
          {error}
        </div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">暂无官方动态</div>
      ) : (
        <div className="space-y-1.5">
          {items.map((n, i) => {
            const cfg = NEWS_TYPE_CONFIG[n.type];
            return (
              <motion.a
                key={`${n.url}-${i}`}
                href={n.url}
                target="_blank"
                rel="noopener noreferrer"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: i * 0.04 }}
                className="group block rounded-lg border-l-[3px] border-l-sky-400/50 bg-white/[0.03] p-2.5 transition-all hover:bg-white/[0.06]"
              >
                <div className="mb-1 flex items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-semibold',
                      cfg.color,
                      cfg.bg,
                    )}
                  >
                    {cfg.label}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{formatDate(n.date)}</span>
                  <ExternalLink
                    size={9}
                    className="ml-auto opacity-0 transition-opacity group-hover:opacity-60"
                  />
                </div>
                <div className="line-clamp-1 text-xs font-semibold text-white">{n.title}</div>
                {n.contents && (
                  <div className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-muted-foreground">
                    {n.contents}
                  </div>
                )}
              </motion.a>
            );
          })}
        </div>
      )}

      <div className="mt-2 text-center text-[10px] text-muted-foreground">
        数据来自 Steam News API · 缓存 30 分钟
      </div>
    </Card>
  );
}
