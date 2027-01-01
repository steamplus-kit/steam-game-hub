import { useGameStore } from '../../store';
import { useMemo } from 'react';
import { Building2 } from 'lucide-react';
import { cn } from '../../lib/utils';

const gradients = ['bg-gradient-blue', 'bg-gradient-purple', 'bg-gradient-emerald', 'bg-gradient-amber', 'bg-gradient-rose', 'bg-gradient-cyan'];

export function PublisherAnalysis() {
  const { games } = useGameStore();

  const publisherStats = useMemo(() => {
    const stats = new Map<string, { count: number; totalPlaytime: number }>();
    games.forEach((game) => {
      const publisher = game.publisher || '未知';
      const existing = stats.get(publisher) || { count: 0, totalPlaytime: 0 };
      stats.set(publisher, { count: existing.count + 1, totalPlaytime: existing.totalPlaytime + (game.playtime || 0) });
    });
    return Array.from(stats.entries()).sort(([, a], [, b]) => b.count - a.count).slice(0, 10);
  }, [games]);

  const maxCount = Math.max(...publisherStats.map(([, s]) => s.count), 1);

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-blue">
          <Building2 size={18} className="text-white" />
        </div>
        发行商分析
      </h3>
      <div className="mt-4 space-y-4">
        {publisherStats.map(([publisher, stats], i) => (
          <div key={publisher}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{publisher}</span>
              <div className="flex items-center gap-3 text-muted-foreground">
                <span>{stats.count} 款</span>
                <span>{Math.round(stats.totalPlaytime / 60)}h</span>
              </div>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
              <div className={cn('h-full rounded-full transition-all duration-700', gradients[i % gradients.length])} style={{ width: `${(stats.count / maxCount) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
