import type { CurrentUser } from '../permission/roles';
import { canViewField } from '../permission/fieldPolicy';
import { dateOnly } from './http';

const FIELD_MAP: Record<string, string> = {
  ledgerNo: 'ledger_no',
  categoryId: 'category',
  categoryName: 'category',
  occurredDate: 'occurred_date',
  amount: 'amount',
  handlerId: 'handler',
  handlerName: 'handler',
  departmentId: 'department',
  departmentName: 'department',
  project: 'project',
  counterparty: 'counterparty',
  remark: 'remark',
  status: 'status',
  currentApproverId: 'approval',
  currentApproverName: 'approval',
  submittedAt: 'approval',
  approvedAt: 'approval',
  rejectedAt: 'approval',
  voidedAt: 'approval',
  createdBy: 'audit',
  createdAt: 'audit',
  updatedBy: 'audit',
  updatedAt: 'audit',
};

export function toLedgerDto(row: Record<string, any>, user: CurrentUser) {
  const dto: Record<string, any> = {
    id: row.id,
    ledgerNo: row.ledger_no,
    categoryId: row.category_id,
    categoryName: row.category_name,
    occurredDate: dateOnly(row.occurred_date),
    amount: row.amount,
    handlerId: row.handler_id,
    handlerName: row.handler_name,
    departmentId: row.department_id,
    departmentName: row.department_name,
    project: row.project,
    counterparty: row.counterparty,
    remark: row.remark,
    status: row.status,
    currentApproverId: row.current_approver_id,
    currentApproverName: row.current_approver_name,
    submittedAt: row.submitted_at,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    voidedAt: row.voided_at,
    version: row.version,
    createdBy: row.created_by,
    createdAt: row._created_at ?? row.created_at,
    updatedBy: row.updated_by,
    updatedAt: row._updated_at ?? row.updated_at,
    myAction: row.my_action,
    myComment: row.my_comment,
    processedAt: row.processed_at,
  };

  for (const key of Object.keys(FIELD_MAP)) {
    if (!canViewField(user, FIELD_MAP[key])) {
      delete dto[key];
    }
  }
  return dto;
}

export function toAttachmentDto(row: Record<string, any>) {
  return {
    id: row.id,
    ledgerId: row.ledger_id,
    fileName: row.file_name,
    fileSize: Number(row.file_size ?? 0),
    mimeType: row.mime_type,
    url: `/api/files/${row.id}/content`,
    uploadedBy: row.uploaded_by,
    createdAt: row._created_at,
  };
}

export function toApprovalDto(row: Record<string, any>) {
  return {
    id: row.id,
    action: row.action,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    operatorId: row.operator_id,
    operatorName: row.operator_name,
    comment: row.comment_text,
    createdAt: row._created_at,
  };
}

export function toChangeDto(row: Record<string, any>) {
  return {
    id: row.id,
    action: row.action,
    beforeData: row.before_data,
    afterData: row.after_data,
    operatorId: row.operator_id,
    operatorName: row.operator_name,
    createdAt: row._created_at,
  };
}

export function toUserDto(row: Record<string, any>) {
  return {
    openId: row.open_id ?? row.openId,
    name: row.name,
    email: row.email,
    departmentId: row.primary_department_id ?? row.departmentId,
    departmentName: row.primary_department_name ?? row.departmentName,
    departmentIds: row.department_ids ?? row.departmentIds ?? [],
  };
}
