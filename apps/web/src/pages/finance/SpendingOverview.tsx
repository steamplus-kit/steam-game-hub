import { useTransactionStore } from '../../store';
import { useMemo } from 'react';
import { Wallet, CalendarDays, TrendingUp, TrendingDown, LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

const categoryGradients: Record<string, string> = {
  store: 'bg-gradient-blue', in_game: 'bg-gradient-purple', market: 'bg-gradient-emerald',
  wallet: 'bg-gradient-amber', refund: 'bg-gradient-rose', other: 'bg-gradient-cyan',
};
const categoryLabels: Record<string, string> = {
  store: '商店购买', in_game: '游戏内购买', market: '社区市场',
  wallet: '钱包充值', refund: '退款', other: '其他',
};

export function SpendingOverview() {
  const { transactions } = useTransactionStore();

  const stats = useMemo(() => {
    const now = new Date();
    const safeDate = (s: string) => { const d = new Date(s); return isNaN(d.getTime()) ? null : d; };
    const thisMonth = transactions.filter(tx => { const d = safeDate(tx.date); return d && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonth = transactions.filter(tx => { const d = safeDate(tx.date); return d && d.getMonth() === lm.getMonth() && d.getFullYear() === lm.getFullYear(); });
    const totalThisMonth = thisMonth.reduce((s, tx) => s + (parseFloat(tx.total) || 0), 0);
    const totalLastMonth = lastMonth.reduce((s, tx) => s + (parseFloat(tx.total) || 0), 0);
    const totalAll = transactions.reduce((s, tx) => s + (parseFloat(tx.total) || 0), 0);
    const categoryTotals = transactions.reduce((acc, tx) => { const c = tx.category || 'other'; acc[c] = (acc[c] || 0) + (parseFloat(tx.total) || 0); return acc; }, {} as Record<string, number>);
    return { totalThisMonth, totalLastMonth, totalAll, categoryTotals, monthlyChange: totalLastMonth > 0 ? ((totalThisMonth - totalLastMonth) / totalLastMonth) * 100 : 0 };
  }, [transactions]);

  const maxCat = Math.max(...Object.values(stats.categoryTotals), 1);
  const cards: { label: string; value: string; icon: LucideIcon; gradient: string; change?: string; isPositive?: boolean }[] = [
    { label: '本月消费', value: `¥${stats.totalThisMonth.toFixed(2)}`, icon: CalendarDays, gradient: 'bg-gradient-blue', change: `${stats.monthlyChange >= 0 ? '+' : ''}${stats.monthlyChange.toFixed(1)}%`, isPositive: stats.monthlyChange < 0 },
    { label: '上月消费', value: `¥${stats.totalLastMonth.toFixed(2)}`, icon: Wallet, gradient: 'bg-gradient-cyan' },
    { label: '总消费', value: `¥${stats.totalAll.toFixed(2)}`, icon: TrendingUp, gradient: 'bg-gradient-amber' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cards.map(c => (
          <div key={c.label} className="card-hover rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', c.gradient)}><c.icon size={18} className="text-white" /></div>
              {c.change && (
                <span className={cn('flex items-center gap-0.5 text-xs font-medium', c.isPositive ? 'text-success' : 'text-danger')}>
                  {c.isPositive ? <TrendingDown size={14} /> : <TrendingUp size={14} />}{c.change}
                </span>
              )}
            </div>
            <p className="mt-3 text-2xl font-bold">{c.value}</p>
            <p className="text-sm text-muted-foreground">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <h3 className="text-lg font-semibold">消费分类</h3>
        <div className="mt-4 space-y-4">
          {Object.entries(stats.categoryTotals).sort(([, a], [, b]) => b - a).map(([cat, total]) => (
            <div key={cat}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">{categoryLabels[cat] || cat}</span>
                <span className="font-semibold">¥{total.toFixed(2)}</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                <div className={cn('h-full rounded-full transition-all duration-700', categoryGradients[cat] || 'bg-gradient-cyan')} style={{ width: `${(total / maxCat) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
