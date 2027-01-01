/**
 * 分页控件（共享）
 *
 * 设计要点：
 * - 左：当前范围 / 总数（如 "1-100 / 共 3657 款"）
 * - 中：首页/上一页/页码(±2 + 省略号)/下一页/末页
 * - 右：当前页 / 总页数
 */

import { useMemo } from 'react';
import { cn } from '@/lib/utils';

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (p: number) => void;
}

export function PaginationBar({ page, totalPages, total, pageSize, onPageChange }: PaginationBarProps) {
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  const pageNumbers = useMemo(() => {
    const set = new Set<number>([1, totalPages, page, page - 1, page + 1, page - 2, page + 2]);
    return Array.from(set)
      .filter((p) => p >= 1 && p <= totalPages)
      .sort((a, b) => a - b);
  }, [page, totalPages]);

  if (totalPages <= 1) return null;

  return (
    <div className="mt-2 flex-shrink-0 flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <span className="text-[10px] text-muted-foreground tabular-nums">
        显示 <span className="font-bold text-foreground">{start}-{end}</span> / 共{' '}
        <span className="font-bold text-foreground">{total}</span>
      </span>

      <div className="flex items-center gap-1">
        <PageBtn disabled={page <= 1} onClick={() => onPageChange(1)} title="首页">
          «
        </PageBtn>
        <PageBtn disabled={page <= 1} onClick={() => onPageChange(page - 1)} title="上一页">
          ‹
        </PageBtn>

        {pageNumbers.map((p, i) => {
          const prev = pageNumbers[i - 1];
          const showGap = prev !== undefined && p - prev > 1;
          return (
            <span key={p} className="inline-flex items-center gap-1">
              {showGap && <span className="px-1 text-[10px] text-muted-foreground">…</span>}
              <PageBtn active={p === page} onClick={() => onPageChange(p)}>
                {p}
              </PageBtn>
            </span>
          );
        })}

        <PageBtn disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} title="下一页">
          ›
        </PageBtn>
        <PageBtn disabled={page >= totalPages} onClick={() => onPageChange(totalPages)} title="末页">
          »
        </PageBtn>
      </div>

      <span className="text-[10px] text-muted-foreground tabular-nums">
        第 <span className="font-bold text-foreground">{page}</span> / {totalPages} 页
      </span>
    </div>
  );
}

function PageBtn({
  active,
  disabled,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded text-[11px] font-medium transition-colors',
        active
          ? 'bg-primary text-primary-foreground'
          : disabled
            ? 'text-muted-foreground/40 cursor-not-allowed'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
      )}
    >
      {children}
    </button>
  );
}
