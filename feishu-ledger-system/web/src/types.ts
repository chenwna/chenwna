export type Role = 'admin' | 'approver' | 'member';

export type LedgerStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'voided';

export interface FieldPermission {
  view: boolean;
  edit: boolean;
}

export interface UserInfo {
  openId: string;
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  departmentIds: string[];
  primaryDepartmentId?: string | null;
  primaryDepartmentName?: string | null;
  roles: Role[];
  fieldPermissions: Record<string, FieldPermission>;
}

export interface UserOption {
  openId: string;
  name: string;
  email?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  departmentIds?: string[];
}

export interface Department {
  id: string;
  name: string;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  prefix: string;
  enabled: boolean;
  sortOrder: number;
}

export interface Attachment {
  id: string;
  ledgerId?: string | null;
  fileName: string;
  fileSize: number;
  mimeType?: string | null;
  url: string;
  uploadedBy?: string | null;
  createdAt?: string;
}

export interface ApprovalRecord {
  id: string;
  action: 'submit' | 'approve' | 'reject' | 'void';
  fromStatus?: string | null;
  toStatus?: string | null;
  operatorId: string;
  operatorName: string;
  comment?: string | null;
  createdAt: string;
}

export interface ChangeRecord {
  id: string;
  action: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  operatorId: string;
  operatorName: string;
  createdAt: string;
}

export interface Ledger {
  id: string;
  ledgerNo: string;
  categoryId: string;
  categoryName: string;
  occurredDate: string;
  amount: string;
  handlerId: string;
  handlerName: string;
  departmentId?: string | null;
  departmentName?: string | null;
  project?: string | null;
  counterparty?: string | null;
  remark?: string | null;
  status: LedgerStatus;
  currentApproverId?: string | null;
  currentApproverName?: string | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  voidedAt?: string | null;
  version: number;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
  myAction?: string;
  myComment?: string | null;
  processedAt?: string;
  attachments?: Attachment[];
  approvals?: ApprovalRecord[];
  changes?: ChangeRecord[];
  changeTotal?: number;
}

export interface PageResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface CategoryStat {
  id: string;
  name: string;
  total: number;
  pending: number;
}

export interface DashboardData {
  todayNew: number;
  pendingCount: number;
  monthAmount: number;
  total: number;
  byCategory: CategoryStat[];
  recent: Ledger[];
}

export interface ApproverConfig {
  id?: string;
  categoryId?: string | null;
  categoryName?: string | null;
  approverOpenId: string;
  approverName: string;
  priority?: number;
  enabled?: boolean;
}

export interface RoleBinding {
  id: string;
  role: Role;
  subjectType: 'user' | 'department';
  subjectId: string;
  subjectName?: string | null;
  enabled: boolean;
  createdAt?: string;
}

export interface FieldPermissionItem {
  role: Role;
  fieldKey: string;
  canView: boolean;
  canEdit: boolean;
}
