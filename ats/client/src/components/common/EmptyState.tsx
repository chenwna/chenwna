import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

export interface EmptyStateProps {
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  title = '暂无数据',
  description,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center',
        className,
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        {icon ?? <Inbox className="size-6" />}
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description ? (
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export interface LoadingBlockProps {
  rows?: number;
  label?: ReactNode;
  className?: string;
}

export function LoadingBlock({ rows = 4, label, className }: LoadingBlockProps) {
  return (
    <div className={cn('space-y-3 rounded-xl border border-border bg-card p-4', className)} role="status">
      {label ? <p className="text-xs text-muted-foreground">{label}</p> : null}
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className={cn('h-4 w-full', index === rows - 1 ? 'w-2/3' : '')} />
      ))}
    </div>
  );
}

export default EmptyState;
