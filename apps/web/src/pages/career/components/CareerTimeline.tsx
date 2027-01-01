/**
 * 生涯时间线（虚拟滚动 + 无限加载）
 */

import React, { useEffect, useRef, useMemo } from 'react';
import { useVirtualWindow } from '../lib/virtualWindow';
import { CareerEventCard } from './CareerEventCard';
import { CareerYearMonthHeader } from './CareerYearMonthHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2, Sparkles, Calendar } from 'lucide-react';
import type { CareerEvent } from '@/db/types';

interface TimelineItem {
  type: 'header' | 'event';
  key: string;
  ym?: string;
  count?: number;
  event?: CareerEvent;
}

interface CareerTimelineProps {
  groups: { ym: string; events: CareerEvent[] }[];
  onLoadMore: () => void;
  hasMore: boolean;
  loading: boolean;
}

export const CareerTimeline: React.FC<CareerTimelineProps> = ({
  groups,
  onLoadMore,
  hasMore,
  loading
}) => {
  // 打平分组数据为虚拟列表项
  const items = useMemo<TimelineItem[]>(() => {
    return groups.flatMap(({ ym, events }) => [
      { type: 'header' as const, key: `header-${ym}`, ym, count: events.length },
      ...events.map((e) => ({ type: 'event' as const, key: e.uid, event: e }))
    ]);
  }, [groups]);

  const { ref, start, totalHeight, offsetY } = useVirtualWindow(items.length, 120);
  
  // 触底加载更多
  const sentinelRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    if (!sentinelRef.current || !hasMore || loading) return;
    
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          onLoadMore();
        }
      },
      { threshold: 0.1 }
    );
    
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, loading, onLoadMore]);

  // 空状态
  if (items.length === 0 && !loading) {
    return (
      <Card className="border-dashed border-2 border-border bg-muted/30">
        <CardContent className="p-12 text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
            <Sparkles size={28} className="text-indigo-500" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-2">还没有生涯数据</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            点击上方"重建"按钮，从你的 Steam 数据中生成生涯事件。系统会分析你的交易记录、入库游戏、好友列表和游玩时长。
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div 
      ref={ref}
      className="flex-1 min-h-0 overflow-auto"
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div style={{ transform: `translateY(${offsetY}px)` }}>
          {items.slice(start, start + 20).map((item, i) => {
            const globalIndex = start + i;
            
            if (item.type === 'header') {
              return (
                <div 
                  key={item.key} 
                  data-index={globalIndex} 
                  data-type="header"
                  className="mb-2"
                >
                  <CareerYearMonthHeader ym={item.ym!} count={item.count!} />
                </div>
              );
            }
            
            return (
              <div 
                key={item.key} 
                data-index={globalIndex} 
                data-type="event"
                className="mb-2"
              >
                <CareerEventCard event={item.event!} />
              </div>
            );
          })}
        </div>
      </div>
      
      {/* 加载更多触发器 */}
      <div ref={sentinelRef} className="h-10 flex items-center justify-center">
        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 size={16} className="animate-spin" />
            <span>加载中...</span>
          </div>
        )}
        {!hasMore && items.length > 0 && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Calendar size={14} />
            <span>已加载全部 {items.filter(i => i.type === 'event').length} 条事件</span>
          </div>
        )}
      </div>
    </div>
  );
};
