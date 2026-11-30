import type {
  ApproverConfig,
  Category,
  DashboardData,
  Department,
  FieldPermissionItem,
  Ledger,
  PageResult,
  RoleBinding,
  UserInfo,
  UserOption,
} from '../types';

const DEV_USER_KEY = 'ledger.devUser';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: number,
    message: string,
  ) {
    super(message);
  }
}

export function getDevUser(): string {
  return localStorage.getItem(DEV_USER_KEY) || 'ou_member';
}

export function setDevUser(openId: string) {
  localStorage.setItem(DEV_USER_KEY, openId);
}

function buildQuery(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      params.set(key, value.join(','));
    } else {
      params.set(key, String(value));
    }
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'x-user-open-id': getDevUser(),
      ...(init?.headers ?? {}),
    },
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.code !== 0) {
    throw new ApiError(
      res.status,
      Number(body.code ?? res.status),
      body.message || '请求失败，请稍后重试',
    );
  }
  return body.data as T;
}

async function upload<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'x-user-open-id': getDevUser() },
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.code !== 0) {
    throw new ApiError(
      res.status,
      Number(body.code ?? res.status),
      body.message || '上传失败',
    );
  }
  return body.data as T;
}

async function download(path: string, payload: unknown): Promise<Blob> {
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'x-user-open-id': getDevUser(),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      Number(body.code ?? res.status),
      body.message || '导出失败',
    );
  }
  return res.blob();
}

export const api = {
  me: () => request<UserInfo>('/me'),
  dashboard: () => request<DashboardData>('/dashboard/summary'),
  categories: () => request<Category[]>('/categories'),
  departments: () => request<Department[]>('/departments'),
  users: (keyword = '') =>
    request<UserOption[]>(`/users/search${buildQuery({ keyword })}`),

  ledgers: (query: Record<string, unknown>) =>
    request<PageResult<Ledger>>(`/ledgers${buildQuery(query)}`),
  ledger: (id: string) => request<Ledger>(`/ledgers/${id}`),
  createLedger: (data: Record<string, unknown>) =>
    request<Ledger>('/ledgers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateLedger: (id: string, data: Record<string, unknown>) =>
    request<Ledger>(`/ledgers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteLedger: (id: string, data: Record<string, unknown> = {}) =>
    request<{ id: string }>(`/ledgers/${id}`, {
      method: 'DELETE',
      body: JSON.stringify(data),
    }),
  submitLedger: (id: string, version: number) =>
    request<Ledger>(`/ledgers/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify({ version }),
    }),
  approveLedger: (id: string, version: number, comment?: string) =>
    request<Ledger>(`/ledgers/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ version, comment }),
    }),
  rejectLedger: (id: string, version: number, comment: string) =>
    request<Ledger>(`/ledgers/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ version, comment }),
    }),
  voidLedger: (id: string, version: number, comment: string) =>
    request<Ledger>(`/ledgers/${id}/void`, {
      method: 'POST',
      body: JSON.stringify({ version, comment }),
    }),
  history: (id: string, query: Record<string, unknown> = {}) =>
    request<PageResult<any>>(`/ledgers/${id}/history${buildQuery(query)}`),
  exportLedgers: (filters: object) =>
    download('/ledgers/export', { filters }),

  pendingApprovals: (query: Record<string, unknown> = {}) =>
    request<PageResult<Ledger>>(`/approvals/pending${buildQuery(query)}`),
  processedApprovals: (query: Record<string, unknown> = {}) =>
    request<PageResult<Ledger>>(`/approvals/processed${buildQuery(query)}`),

  uploadFile: (file: File) => upload<{ id: string; fileName: string; url: string }>('/files', file),
  fileUrl: (id: string) => request<{ url: string }>(`/files/${id}/url`),
  fileContent: async (id: string): Promise<Blob> => {
    const res = await fetch(`/api/files/${id}/content`, {
      credentials: 'include',
      headers: { 'x-user-open-id': getDevUser() },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(
        res.status,
        Number(body.code ?? res.status),
        body.message || '附件下载失败',
      );
    }
    return res.blob();
  },

  adminCategories: () => request<Category[]>('/admin/categories'),
  createCategory: (data: Record<string, unknown>) =>
    request<Category>('/admin/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCategory: (id: string, data: Record<string, unknown>) =>
    request<Category>(`/admin/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  adminApprovers: () => request<ApproverConfig[]>('/admin/approvers'),
  saveApprovers: (items: ApproverConfig[]) =>
    request<ApproverConfig[]>('/admin/approvers', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),
  roleBindings: () => request<RoleBinding[]>('/admin/role-bindings'),
  addRoleBinding: (data: Record<string, unknown>) =>
    request<RoleBinding>('/admin/role-bindings', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteRoleBinding: (id: string) =>
    request<{ id: string }>(`/admin/role-bindings/${id}`, {
      method: 'DELETE',
    }),
  fieldPermissions: () =>
    request<FieldPermissionItem[]>('/admin/field-permissions'),
  saveFieldPermissions: (items: FieldPermissionItem[]) =>
    request<FieldPermissionItem[]>('/admin/field-permissions', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),
  adminUsers: () => request<UserOption[]>('/admin/users/all'),
  syncUsers: () =>
    request<{ synced: number; mode: string }>('/admin/users/sync', {
      method: 'POST',
    }),
};
