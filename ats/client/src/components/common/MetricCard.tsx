import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function MetricCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: 'primary' | 'amber' | 'emerald' | 'rose';
}) {
  const iconTone =
    tone === 'amber'
      ? 'bg-amber-50 text-amber-600'
      : tone === 'emerald'
        ? 'bg-emerald-50 text-emerald-600'
        : tone === 'rose'
          ? 'bg-rose-50 text-rose-600'
          : 'bg-blue-50 text-blue-600';
  return (
    <Card className="border-border/80 shadow-none">
      <CardContent className="flex items-start justify-between p-4">
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</div>
          {hint ? <div className="mt-1 text-xs text-muted-foreground">{hint}</div> : null}
        </div>
        {icon ? <div className={cn('rounded-lg p-2', iconTone)}>{icon}</div> : null}
      </CardContent>
    </Card>
  );
}
