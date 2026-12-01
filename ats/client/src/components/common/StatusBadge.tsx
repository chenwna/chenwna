import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  APPLICATION_STATUS_LABELS,
  INTERVIEW_RESULT_LABELS,
  INTERVIEW_STATUS_LABELS,
  JOB_STATUS_LABELS,
  NOTIFICATION_STATUS_LABELS,
  OFFER_APPROVAL_STATUS_LABELS,
  OFFER_FLOW_STATUS_LABELS,
  PRIVACY_REQUEST_STATUS_LABELS,
} from '../../../../shared/api.interface';

export type StatusBadgeType =
  | 'auto'
  | 'application'
  | 'offer'
  | 'offerApproval'
  | 'interview'
  | 'interviewResult'
  | 'notification'
  | 'job'
  | 'privacy';

const GREEN = new Set([
  'screening_passed',
  'first_interview_passed',
  'further_evaluation',
  'pending_hire',
  'offer_confirmed',
  'hired',
  'sent',
  'approved',
  'passed',
  'confirmed',
  'done',
  'open',
  'completed',
]);

const RED = new Set([
  'screening_failed',
  'first_interview_failed',
  'not_hired',
  'candidate_withdrawn',
  'closed',
  'rejected',
  'failed',
  'cancelled',
  'expired',
  'declined',
  'candidate_declined',
]);

const AMBER = new Set([
  'draft',
  'submitted',
  'screening',
  'interview_mode_pending',
  'interview_scheduling',
  'offer_sent',
  'pending_approval',
  'pending',
  'scheduled',
  'tbd',
  'next',
  'channel_unconfigured',
  'paused',
]);

const BLUE = new Set(['applied', 'interview', 'interviewing']);

function toneClass(status: string): string {
  if (GREEN.has(status)) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (RED.has(status)) return 'border-red-200 bg-red-50 text-red-700';
  if (AMBER.has(status)) return 'border-amber-200 bg-amber-50 text-amber-700';
  if (BLUE.has(status)) return 'border-blue-200 bg-blue-50 text-blue-700';
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

const MAPS: Array<{ type: Exclude<StatusBadgeType, 'auto'>; map: Record<string, string> }> = [
  { type: 'application', map: APPLICATION_STATUS_LABELS },
  { type: 'offer', map: OFFER_FLOW_STATUS_LABELS },
  { type: 'offerApproval', map: OFFER_APPROVAL_STATUS_LABELS },
  { type: 'interview', map: INTERVIEW_STATUS_LABELS },
  { type: 'interviewResult', map: INTERVIEW_RESULT_LABELS },
  { type: 'notification', map: NOTIFICATION_STATUS_LABELS },
  { type: 'job', map: JOB_STATUS_LABELS },
  { type: 'privacy', map: PRIVACY_REQUEST_STATUS_LABELS },
];

/** 取状态中文文案；auto 模式按各枚举依次匹配 */
export function statusLabel(status?: string | null, type: StatusBadgeType = 'auto'): string {
  if (status === undefined || status === null || status === '') return '—';
  if (type !== 'auto') {
    const found = MAPS.find((item) => item.type === type);
    return found?.map[status] ?? status;
  }
  for (const item of MAPS) {
    const label = item.map[status];
    if (label) return label;
  }
  return status;
}

export interface StatusBadgeProps {
  status?: string | null;
  type?: StatusBadgeType;
  className?: string;
  label?: string;
}

export function StatusBadge({ status, type = 'auto', className, label }: StatusBadgeProps) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  return (
    <Badge
      variant="outline"
      className={cn('rounded-md px-2 py-0.5 font-medium', toneClass(status), className)}
    >
      {label ?? statusLabel(status, type)}
    </Badge>
  );
}

export default StatusBadge;
