import { useMemo } from 'react';
import { Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePriceAlertStore } from '../../store/priceAlertStore';

interface PriceAlertBadgeProps {
  className?: string;
  onClick?: () => void;
}

export function PriceAlertBadge({ className, onClick }: PriceAlertBadgeProps) {
  const priceAlerts = usePriceAlertStore((s) => s.priceAlerts);

  const activeCount = useMemo(() => {
    return priceAlerts.filter((a) => a.enabled && !a.triggered).length;
  }, [priceAlerts]);

  const hasTriggered = useMemo(() => {
    return priceAlerts.some((a) => a.triggered);
  }, [priceAlerts]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative inline-flex items-center justify-center rounded-full p-2 transition-colors',
        'text-muted-foreground hover:bg-white/[0.06] hover:text-foreground',
        className,
      )}
      aria-label="价格提醒"
    >
      <Bell className="h-5 w-5" />
      {activeCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white shadow-lg">
          {activeCount > 99 ? '99+' : activeCount}
        </span>
      )}
      {activeCount === 0 && hasTriggered && (
        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 shadow-lg" />
      )}
    </button>
  );
}
