/**
 * 生涯统计卡片栏
 */

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  Calendar, 
  DollarSign, 
  Gamepad2, 
  Users, 
  Clock,
  ShoppingBag,
  TrendingUp
} from 'lucide-react';
import type { CareerStats } from '@/services/career-service';

interface CareerStatBarProps {
  stats: CareerStats | null;
}

export const CareerStatBar: React.FC<CareerStatBarProps> = ({ stats }) => {
  if (!stats) return null;

  const statCards = [
    {
      label: '总事件数',
      value: stats.total.toLocaleString(),
      icon: Calendar,
      color: 'from-blue-500 to-cyan-500',
      bgColor: 'bg-blue-500/10',
      iconColor: 'text-blue-500',
    },
    {
      label: '总消费额',
      value: stats.totalAmount != null ? `¥${stats.totalAmount.toLocaleString()}` : '—',
      icon: DollarSign,
      color: 'from-emerald-500 to-teal-500',
      bgColor: 'bg-emerald-500/10',
      iconColor: 'text-emerald-500',
    },
    {
      label: '入库游戏',
      value: (stats.byType['license'] ?? 0).toLocaleString(),
      icon: Gamepad2,
      color: 'from-violet-500 to-purple-500',
      bgColor: 'bg-violet-500/10',
      iconColor: 'text-violet-500',
    },
    {
      label: '好友数',
      value: (stats.byType['friend'] ?? 0).toLocaleString(),
      icon: Users,
      color: 'from-orange-500 to-amber-500',
      bgColor: 'bg-orange-500/10',
      iconColor: 'text-orange-500',
    },
    {
      label: '游戏购买',
      value: (stats.byType['purchase'] ?? 0).toLocaleString(),
      icon: ShoppingBag,
      color: 'from-pink-500 to-rose-500',
      bgColor: 'bg-pink-500/10',
      iconColor: 'text-pink-500',
    },
  ];

  // 最近活跃月份
  const recentMonths = stats.byYearMonth.slice(0, 3);

  return (
    <div className="space-y-4 mb-4">
      {/* 主统计卡片 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statCards.map((card) => (
          <Card key={card.label} className="border-border bg-card overflow-hidden group hover:shadow-md transition-shadow">
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${card.bgColor} group-hover:scale-110 transition-transform`}>
                  <card.icon size={18} className={card.iconColor} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">{card.label}</p>
                  <p className="text-lg font-bold tracking-tight truncate">{card.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 时间跨度和最近活跃 */}
      <div className="flex items-center gap-3 flex-wrap">
        {stats.firstEventDate && stats.lastEventDate && (
          <Badge variant="outline" className="gap-1.5 text-muted-foreground py-1">
            <Clock size={12} />
            {stats.firstEventDate} ~ {stats.lastEventDate}
          </Badge>
        )}
        
        {recentMonths.length > 0 && (
          <div className="flex items-center gap-1.5">
            <TrendingUp size={12} className="text-muted-foreground" />
            <span className="text-xs text-muted-foreground">最近活跃:</span>
            {recentMonths.map(({ ym, count }) => (
              <Badge key={ym} variant="secondary" className="text-xs py-0.5">
                {ym} <span className="text-muted-foreground ml-1">{count}</span>
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
