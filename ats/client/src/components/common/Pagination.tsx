import { ChevronLeft, ChevronRight } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onChange?: (page: number) => void;
  onPageChange?: (page: number) => void;
  showTotal?: boolean;
  className?: string;
}

type PageItem = number | 'ellipsis-left' | 'ellipsis-right';

function buildItems(page: number, totalPages: number): PageItem[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (page <= 4) return [1, 2, 3, 4, 5, 'ellipsis-right', totalPages];
  if (page >= totalPages - 3) {
    return [1, 'ellipsis-left', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, 'ellipsis-left', page - 1, page, page + 1, 'ellipsis-right', totalPages];
}

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
  onPageChange,
  showTotal = true,
  className,
}: PaginationProps) {
  const change = onChange ?? onPageChange ?? (() => undefined);
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const current = Math.min(Math.max(1, page), totalPages);
  const items = buildItems(current, totalPages);

  return (
    <div className={cn('flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between', className)}>
      {showTotal ? (
        <p className="text-xs text-muted-foreground">
          共 <span className="font-medium text-foreground">{total}</span> 条 · 第 {current}/{totalPages} 页
        </p>
      ) : (
        <span />
      )}
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 min-w-10 px-2"
          disabled={current <= 1}
          onClick={() => change(current - 1)}
          aria-label="上一页"
        >
          <ChevronLeft className="size-4" />
        </Button>
        {items.map((item) =>
          typeof item === 'number' ? (
            <Button
              key={item}
              type="button"
              variant={item === current ? 'default' : 'ghost'}
              size="sm"
              className="h-10 min-w-10 px-2"
              onClick={() => change(item)}
            >
              {item}
            </Button>
          ) : (
            <span key={item} className="px-1 text-muted-foreground">
              …
            </span>
          ),
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 min-w-10 px-2"
          disabled={current >= totalPages}
          onClick={() => change(current + 1)}
          aria-label="下一页"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export default Pagination;
