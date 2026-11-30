import { Tag } from '@arco-design/web-react';
import type { LedgerStatus } from '../types';

const STATUS_MAP: Record<LedgerStatus, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'gray' },
  pending: { label: '待审批', color: 'orange' },
  approved: { label: '已审批', color: 'green' },
  rejected: { label: '已驳回', color: 'red' },
  voided: { label: '已作废', color: 'gray' },
};

export default function StatusTag({ status }: { status: LedgerStatus }) {
  const item = STATUS_MAP[status] ?? { label: status, color: 'gray' };
  return (
    <Tag color={item.color} size="small">
      {item.label}
    </Tag>
  );
}

export function statusLabel(status: string): string {
  return (STATUS_MAP as Record<string, { label: string }>)[status]?.label ?? status;
}
