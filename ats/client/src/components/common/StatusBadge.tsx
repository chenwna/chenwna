import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const GREEN = new Set([
  'screening_passed', 'first_interview_passed', 'offer_confirmed', 'hired',
  'approved', 'sent', 'candidate_confirmed', 'done', 'passed', 'success',
]);
const RED = new Set([
  'screening_failed', 'first_interview_failed', 'not_hired', 'rejected',
  'failed', 'candidate_declined', 'expired', 'disabled',
]);
const AMBER = new Set([
  'screening', 'interview_mode_pending', 'interview_scheduling',
  'pending_approval', 'draft', 'pending', 'pending_hire', 'scheduled',
]);
const BLUE = new Set(['submitted', 'offer_sent', 'archived', 'active', 'open']);
const GRAY = new Set(['closed', 'candidate_withdrawn', 'cancelled', 'deleted', 'paused']);

export function StatusBadge({ value, label, className }: { value?: string | null; label?: string; className?: string }) {
  const status = String(value || '');
  const tone = GREEN.has(status)
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : RED.has(status)
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : AMBER.has(status)
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : BLUE.has(status)
          ? 'bg-blue-50 text-blue-700 border-blue-200'
          : GRAY.has(status)
            ? 'bg-slate-100 text-slate-600 border-slate-200'
            : 'bg-slate-100 text-slate-600 border-slate-200';
  return (
    <Badge variant="outline" className={cn('font-normal whitespace-nowrap', tone, className)}>
      {label || value || '-'}
    </Badge>
  );
}
