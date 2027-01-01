/**
 * 家庭共享支持指示器
 *
 * 数据源:DOM 抓取 + appdetails API
 */

import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { fetchFamilyShareSupport, type FamilyShareResult } from '../../services/familyShareService';
import { cn } from '../../lib/utils';

interface FamilyShareIndicatorProps {
  appId: number | string;
  className?: string;
}

export function FamilyShareIndicator({ appId, className }: FamilyShareIndicatorProps) {
  const [result, setResult] = useState<FamilyShareResult | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchFamilyShareSupport(appId).then((r) => {
      if (mounted) setResult(r);
    });
    return () => {
      mounted = false;
    };
  }, [appId]);

  if (!result || result.supported === null) return null;

  if (result.supported) {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300',
          className,
        )}
        title={`支持家庭组共享(来源:${result.source})`}
      >
        <Check size={10} />
        <span>家庭共享</span>
      </div>
    );
  }
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-slate-500/25 bg-slate-500/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-300',
        className,
      )}
      title="不支持家庭组共享"
    >
      <X size={10} />
      <span>不支持共享</span>
    </div>
  );
}
