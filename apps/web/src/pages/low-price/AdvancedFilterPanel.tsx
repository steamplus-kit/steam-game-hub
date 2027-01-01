/**
 * 高级筛选面板
 *
 * 支持按以下维度筛选：
 *   - 市场状态 (STABLE / RISING / FALLING / CHAOS / UNKNOWN)
 *   - 交易状态 (新史低 / 平史低 / 普通折扣)
 *   - 折扣范围 (滑块)
 *   - 价格范围 (滑块)
 *   - 评测分数门槛
 */

import { useState, useCallback } from 'react';
import { cn } from '@/lib/utils';
import {
  Filter,
  ChevronDown,
  ChevronUp,
  Activity,
  Zap,
  Target,
  Percent,
  DollarSign,
  Star,
  RotateCcw,
} from 'lucide-react';
import type { DealStatus, MarketStatus } from '@steam/data-core';

export interface AdvancedFilters {
  marketStatuses: Set<MarketStatus>;
  dealStatuses: Set<DealStatus>;
  minDiscount: number;
  maxPrice: number;
  minReviewScore: number;
  onlyNewLow: boolean;
  onlyStable: boolean;
}

export const DEFAULT_FILTERS: AdvancedFilters = {
  marketStatuses: new Set(),
  dealStatuses: new Set(),
  minDiscount: 0,
  maxPrice: 1000,
  minReviewScore: 0,
  onlyNewLow: false,
  onlyStable: false,
};

interface AdvancedFilterPanelProps {
  filters: AdvancedFilters;
  onChange: (filters: AdvancedFilters) => void;
  resultCount: number;
  totalCount: number;
}

const MARKET_STATUS_OPTIONS: { value: MarketStatus; label: string; color: string }[] = [
  { value: 'STABLE', label: '稳定', color: 'text-emerald-400' },
  { value: 'FALLING', label: '下行', color: 'text-sky-400' },
  { value: 'RISING', label: '上行', color: 'text-amber-400' },
  { value: 'CHAOS', label: '混乱', color: 'text-rose-400' },
  { value: 'UNKNOWN', label: '数据不足', color: 'text-muted-foreground' },
];

const DEAL_STATUS_OPTIONS: { value: DealStatus; label: string; color: string; icon: typeof Zap }[] = [
  { value: 'NEW_LOW', label: '新史低', color: 'text-emerald-400', icon: Zap },
  { value: 'MATCH_LOW', label: '平史低', color: 'text-sky-400', icon: Target },
  { value: 'REGULAR', label: '普通折扣', color: 'text-muted-foreground', icon: Percent },
];

export function AdvancedFilterPanel({
  filters,
  onChange,
  resultCount,
  totalCount,
}: AdvancedFilterPanelProps) {
  const [expanded, setExpanded] = useState(false);

  const toggleMarketStatus = useCallback((status: MarketStatus) => {
    const next = new Set(filters.marketStatuses);
    if (next.has(status)) next.delete(status);
    else next.add(status);
    onChange({ ...filters, marketStatuses: next });
  }, [filters, onChange]);

  const toggleDealStatus = useCallback((status: DealStatus) => {
    const next = new Set(filters.dealStatuses);
    if (next.has(status)) next.delete(status);
    else next.add(status);
    onChange({ ...filters, dealStatuses: next });
  }, [filters, onChange]);

  const reset = useCallback(() => {
    onChange({
      ...DEFAULT_FILTERS,
      marketStatuses: new Set(),
      dealStatuses: new Set(),
    });
  }, [onChange]);

  const activeCount =
    filters.marketStatuses.size +
    filters.dealStatuses.size +
    (filters.minDiscount > 0 ? 1 : 0) +
    (filters.maxPrice < 1000 ? 1 : 0) +
    (filters.minReviewScore > 0 ? 1 : 0) +
    (filters.onlyNewLow ? 1 : 0) +
    (filters.onlyStable ? 1 : 0);

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      {/* 标题栏 */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-4 py-3 transition-colors hover:bg-muted/20"
      >
        <div className="flex items-center gap-2">
          <Filter size={16} className="text-primary" />
          <span className="text-sm font-bold">高级筛选</span>
          {activeCount > 0 && (
            <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-white">
              {activeCount}
            </span>
          )}
          <span className="text-xs text-muted-foreground">
            ({resultCount}/{totalCount})
          </span>
        </div>
        {expanded ? <ChevronUp size={16} className="text-muted-foreground" /> : <ChevronDown size={16} className="text-muted-foreground" />}
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-border px-4 py-4">
          {/* 快捷开关 */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onChange({ ...filters, onlyNewLow: !filters.onlyNewLow })}
              className={cn(
                'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                filters.onlyNewLow
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40',
              )}
            >
              <Zap size={12} />
              仅看新史低
            </button>
            <button
              onClick={() => onChange({ ...filters, onlyStable: !filters.onlyStable })}
              className={cn(
                'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                filters.onlyStable
                  ? 'border-teal-500/30 bg-teal-500/10 text-teal-400'
                  : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40',
              )}
            >
              <Activity size={12} />
              仅看稳定可入
            </button>
            {activeCount > 0 && (
              <button
                onClick={reset}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/20 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40"
              >
                <RotateCcw size={12} />
                重置
              </button>
            )}
          </div>

          {/* 市场状态 */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">市场状态</p>
            <div className="flex flex-wrap gap-1.5">
              {MARKET_STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => toggleMarketStatus(opt.value)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                    filters.marketStatuses.has(opt.value)
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 交易状态 */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">交易状态</p>
            <div className="flex flex-wrap gap-1.5">
              {DEAL_STATUS_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.value}
                    onClick={() => toggleDealStatus(opt.value)}
                    className={cn(
                      'flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                      filters.dealStatuses.has(opt.value)
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40',
                    )}
                  >
                    <Icon size={10} />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 折扣范围 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <Percent size={12} />
                最低折扣
              </p>
              <span className="text-xs font-bold text-primary">{filters.minDiscount}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={filters.minDiscount}
              onChange={(e) => onChange({ ...filters, minDiscount: Number(e.target.value) })}
              className="w-full accent-primary"
            />
          </div>

          {/* 价格上限 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <DollarSign size={12} />
                价格上限
              </p>
              <span className="text-xs font-bold text-primary">¥{filters.maxPrice}</span>
            </div>
            <input
              type="range"
              min={5}
              max={1000}
              step={5}
              value={filters.maxPrice}
              onChange={(e) => onChange({ ...filters, maxPrice: Number(e.target.value) })}
              className="w-full accent-primary"
            />
          </div>

          {/* 评测门槛 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <Star size={12} />
                好评率门槛
              </p>
              <span className="text-xs font-bold text-primary">{filters.minReviewScore}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={filters.minReviewScore}
              onChange={(e) => onChange({ ...filters, minReviewScore: Number(e.target.value) })}
              className="w-full accent-primary"
            />
          </div>
        </div>
      )}
    </div>
  );
}
