import type { ReactNode } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';

export interface MetricCardProps {
  title?: ReactNode;
  label?: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  trend?: { value: ReactNode; positive?: boolean } | ReactNode;
  tone?: 'primary' | 'amber' | 'success' | 'neutral';
  className?: string;
}

const TONE_BAR: Record<NonNullable<MetricCardProps['tone']>, string> = {
  primary: 'bg-primary',
  amber: 'bg-gold',
  success: 'bg-success',
  neutral: 'bg-muted-foreground/40',
};

const TONE_ICON: Record<NonNullable<MetricCardProps['tone']>, string> = {
  primary: 'bg-primary/10 text-primary',
  amber: 'bg-gold/15 text-gold',
  success: 'bg-success/10 text-success',
  neutral: 'bg-muted text-muted-foreground',
};

export function MetricCard({
  title,
  label,
  value,
  hint,
  description,
  icon,
  trend,
  tone = 'primary',
  className,
}: MetricCardProps) {
  let trendValue: ReactNode;
  let trendPositive: boolean | undefined;
  if (trend !== null && typeof trend === 'object' && 'value' in trend) {
    const trendObject = trend as { value: ReactNode; positive?: boolean };
    trendValue = trendObject.value;
    trendPositive = trendObject.positive;
  } else {
    trendValue = trend as ReactNode;
  }

  return (
    <Card className={cn('relative overflow-hidden p-5', className)}>
      <span className={cn('absolute inset-x-0 top-0 h-1', TONE_BAR[tone])} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="truncate text-xs font-medium text-muted-foreground">{title ?? label}</p>
          <p className="text-2xl font-semibold tracking-tight text-foreground">{value}</p>
          {hint ?? description ? (
            <p className="text-xs text-muted-foreground">{hint ?? description}</p>
          ) : null}
        </div>
        {icon ? (
          <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', TONE_ICON[tone])}>
            {icon}
          </div>
        ) : null}
      </div>
      {trendValue !== undefined && trendValue !== null ? (
        <p
          className={cn(
            'mt-3 inline-flex items-center gap-1 text-xs font-medium',
            trendPositive === false ? 'text-destructive' : 'text-success',
          )}
        >
          {trendPositive === false ? <TrendingDown className="size-3.5" /> : <TrendingUp className="size-3.5" />}
          {trendValue}
        </p>
      ) : null}
    </Card>
  );
}

export default MetricCard;
