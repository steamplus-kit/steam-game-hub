/**
 * 单个生涯事件卡片
 */

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  Gamepad2, 
  ShoppingBag, 
  Users, 
  Clock, 
  Download,
  RefreshCw,
  DollarSign,
  Wifi
} from 'lucide-react';
import type { CareerEvent, CareerEventType } from '@/db/types';

interface CareerEventCardProps {
  event: CareerEvent;
}

const EVENT_TYPE_CONFIG: Record<CareerEventType, { label: string; icon: React.ElementType; color: string; bgColor: string }> = {
  license: { label: '入库', icon: Gamepad2, color: 'text-emerald-500', bgColor: 'bg-emerald-500/10' },
  purchase: { label: '购买', icon: ShoppingBag, color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
  refund: { label: '退款', icon: RefreshCw, color: 'text-red-500', bgColor: 'bg-red-500/10' },
  topup: { label: '充值', icon: DollarSign, color: 'text-amber-500', bgColor: 'bg-amber-500/10' },
  playtime: { label: '游玩', icon: Clock, color: 'text-violet-500', bgColor: 'bg-violet-500/10' },
  friend: { label: '好友', icon: Users, color: 'text-orange-500', bgColor: 'bg-orange-500/10' },
  local_install: { label: '本地安装', icon: Download, color: 'text-cyan-500', bgColor: 'bg-cyan-500/10' },
};

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}分钟`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours < 24) return mins > 0 ? `${hours}小时${mins}分钟` : `${hours}小时`;
  const days = Math.floor(hours / 24);
  const remainHours = hours % 24;
  return remainHours > 0 ? `${days}天${remainHours}小时` : `${days}天`;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function renderEventDetails(event: CareerEvent): React.ReactNode {
  try {
    const payload = JSON.parse(event.payload);
    
    switch (event.eventType) {
      case 'license':
        return (
          <div className="flex items-center gap-2 flex-wrap">
            {payload.category && (
              <Badge variant="secondary" className="text-xs">
                {payload.category_label || payload.category}
              </Badge>
            )}
            {payload.packageid && (
              <span className="text-xs text-muted-foreground">套餐 #{payload.packageid}</span>
            )}
          </div>
        );
        
      case 'purchase':
      case 'refund':
        return (
          <div className="flex items-center gap-2 flex-wrap">
            {payload.total && (
              <Badge variant="outline" className="text-xs gap-1">
                <DollarSign size={10} />
                {payload.total}
              </Badge>
            )}
            {payload.gift_to && (
              <Badge variant="secondary" className="text-xs">
                礼物 → {payload.gift_to}
              </Badge>
            )}
          </div>
        );
        
      case 'topup':
        return (
          <div className="flex items-center gap-2">
            {payload.total && (
              <Badge variant="outline" className="text-xs gap-1">
                <DollarSign size={10} />
                {payload.total}
              </Badge>
            )}
          </div>
        );
        
      case 'playtime':
        return (
          <div className="flex items-center gap-2 flex-wrap">
            {payload.total_playtime > 0 && (
              <Badge variant="secondary" className="text-xs gap-1">
                <Clock size={10} />
                {formatDuration(payload.total_playtime)}
              </Badge>
            )}
            {payload.has_community_unlocks && (
              <Badge variant="outline" className="text-xs">
                已解锁社区
              </Badge>
            )}
          </div>
        );
        
      case 'friend':
        return (
          <div className="flex items-center gap-2 flex-wrap">
            {payload.isOnline !== undefined && (
              <Badge 
                variant={payload.isOnline ? "default" : "secondary"} 
                className={`text-xs gap-1 ${payload.isOnline ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' : ''}`}
              >
                <Wifi size={10} />
                {payload.isOnline ? '在线' : '离线'}
              </Badge>
            )}
            {payload.country_code && (
              <span className="text-xs text-muted-foreground">{payload.country_code}</span>
            )}
          </div>
        );
        
      case 'local_install':
        return (
          <div className="flex items-center gap-2 flex-wrap">
            {payload.size_bytes > 0 && (
              <Badge variant="secondary" className="text-xs">
                {formatBytes(payload.size_bytes)}
              </Badge>
            )}
            {payload.installdir && (
              <span className="text-xs text-muted-foreground truncate max-w-[200px]">{payload.installdir}</span>
            )}
          </div>
        );
        
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export const CareerEventCard: React.FC<CareerEventCardProps> = ({ event }) => {
  const config = EVENT_TYPE_CONFIG[event.eventType as CareerEventType] || EVENT_TYPE_CONFIG.license;
  const IconComponent = config.icon;

  return (
    <Card className="border-border bg-card hover:shadow-md transition-all group">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          {/* 事件类型图标 */}
          <div className={`flex-shrink-0 w-10 h-10 rounded-lg ${config.bgColor} flex items-center justify-center group-hover:scale-110 transition-transform`}>
            <IconComponent size={18} className={config.color} />
          </div>
          
          {/* 事件内容 */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="secondary" className="text-xs">
                {config.label}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {event.eventDate}
              </span>
            </div>
            
            {/* 游戏名称 */}
            {event.gameName && (
              <h4 className="text-sm font-medium text-foreground truncate mb-1.5">
                {event.gameName}
              </h4>
            )}
            
            {/* 事件详情 */}
            {renderEventDetails(event)}
            
            {/* App ID 标签 */}
            {event.appId && (
              <div className="mt-2">
                <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                  App #{event.appId}
                </span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
