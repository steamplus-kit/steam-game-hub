/**
 * 生涯事件过滤和搜索
 */

import React from 'react';
import { Button } from '@/components/ui/button';
import { RefreshCw, Search, X } from 'lucide-react';
import type { CareerEventType } from '@/db/types';

const EVENT_TYPE_OPTIONS: { type: CareerEventType | 'all'; label: string }[] = [
  { type: 'all', label: '全部' },
  { type: 'license', label: '入库' },
  { type: 'purchase', label: '购买' },
  { type: 'playtime', label: '游玩' },
  { type: 'friend', label: '好友' },
  { type: 'local_install', label: '本地安装' },
];

interface CareerFilterBarProps {
  filterType: CareerEventType | 'all';
  setFilterType: (type: CareerEventType | 'all') => void;
  search: string;
  setSearch: (search: string) => void;
  onRebuild: () => void;
  rebuilding: boolean;
}

export const CareerFilterBar: React.FC<CareerFilterBarProps> = ({
  filterType,
  setFilterType,
  search,
  setSearch,
  onRebuild,
  rebuilding
}) => {
  return (
    <div className="flex items-center gap-3 mb-4 flex-wrap">
      {/* 事件类型过滤 */}
      <div className="flex items-center gap-1.5 p-1 rounded-lg bg-muted/50">
        {EVENT_TYPE_OPTIONS.map(({ type, label }) => (
          <button
            key={type}
            onClick={() => setFilterType(type)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              filterType === type 
                ? 'bg-background text-foreground shadow-sm' 
                : 'text-muted-foreground hover:text-foreground hover:bg-background/50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 搜索框 */}
      <div className="relative flex-1 min-w-[200px] max-w-sm">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索事件..."
          className="w-full h-9 rounded-lg border border-input bg-background pl-9 pr-8 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-sm hover:bg-muted transition-colors"
          >
            <X size={14} className="text-muted-foreground" />
          </button>
        )}
      </div>

      {/* 重建按钮 */}
      <Button
        variant="outline"
        size="sm"
        onClick={onRebuild}
        disabled={rebuilding}
        className="gap-1.5"
      >
        <RefreshCw size={14} className={rebuilding ? 'animate-spin' : ''} />
        {rebuilding ? '重建中...' : '重建'}
      </Button>
    </div>
  );
};
