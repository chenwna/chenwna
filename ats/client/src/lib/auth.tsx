import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { getApiErrorMessage } from './api-error';
import {
  DEFAULT_DEV_USER_ID,
  getDevUserId,
  http,
  setDevUserId as persistDevUserId,
} from './http';

export interface DevUser {
  id: string;
  name: string;
  roleNames: string[];
  roleCodes: string[];
  raw: Record<string, unknown>;
}

export interface AuthMe {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  permissions: string[];
  roleCodes: string[];
  roleNames: string[];
  user: Record<string, unknown>;
  raw: Record<string, unknown>;
}

export interface AuthContextValue {
  me: AuthMe | null;
  devUsers: DevUser[];
  loading: boolean;
  error: string | null;
  devUserId: string;
  setDevUserId: (id: string) => void;
  refresh: () => Promise<void>;
  /** 是否拥有某个权限点；admin 角色默认放行 */
  can: (code: string) => boolean;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item !== null && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const picked = rec.code ?? rec.name ?? rec.permission_code ?? rec.id;
        return typeof picked === 'string' ? picked : '';
      }
      return '';
    })
    .filter(Boolean);
}

function normalizeMe(payload: unknown): AuthMe {
  const root = asRecord(payload);
  const user = asRecord(root.user ?? root.admin ?? root.profile ?? root);
  const roles = root.roles ?? user.roles;

  const roleCodes = asStringArray(root.role_codes ?? root.roleCodes ?? user.role_codes ?? user.roleCodes);
  const roleNames = asStringArray(root.role_names ?? root.roleNames ?? user.role_names ?? user.roleNames);
  if (Array.isArray(roles)) {
    for (const role of roles) {
      if (typeof role === 'string') {
        roleNames.push(role);
        continue;
      }
      const rec = asRecord(role);
      if (typeof rec.code === 'string') roleCodes.push(rec.code);
      if (typeof rec.name === 'string') roleNames.push(rec.name);
    }
  }

  const permissions = asStringArray(
    root.permissions ??
      root.permission_codes ??
      root.permissionCodes ??
      user.permissions ??
      user.permission_codes,
  );

  return {
    id: String(
      user.miaoda_user_id ?? user.miaodaUserId ?? user.id ?? root.user_id ?? root.id ?? '',
    ),
    name: String(user.name ?? user.nickname ?? root.name ?? '未命名用户'),
    email: typeof user.email === 'string' ? user.email : undefined,
    avatarUrl:
      typeof user.avatar_url === 'string'
        ? user.avatar_url
        : typeof user.avatar === 'string'
          ? user.avatar
          : undefined,
    permissions,
    roleCodes: Array.from(new Set(roleCodes)),
    roleNames: Array.from(new Set(roleNames)),
    user,
    raw: root,
  };
}

function normalizeDevUser(item: unknown): DevUser | null {
  const rec = asRecord(item);
  // 本地模式下 x-dev-user-id 使用平台的 miaoda_user_id（如 u-admin），不是应用用户表主键
  const id = rec.miaoda_user_id ?? rec.miaodaUserId ?? rec.id ?? rec.user_id ?? rec.userId;
  if (typeof id !== 'string' || !id) return null;
  return {
    id,
    name: String(rec.name ?? rec.nickname ?? rec.label ?? id),
    roleNames: asStringArray(rec.role_names ?? rec.roleNames),
    roleCodes: asStringArray(rec.role_codes ?? rec.roleCodes),
    raw: rec,
  };
}

function normalizeDevUsers(payload: unknown): DevUser[] {
  const root = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root.items)
      ? root.items
      : Array.isArray(root.users)
        ? root.users
        : Array.isArray(root.devUsers)
          ? root.devUsers
          : [];
  return list.map(normalizeDevUser).filter((u): u is DevUser => Boolean(u));
}

const FALLBACK: AuthContextValue = {
  me: null,
  devUsers: [],
  loading: false,
  error: null,
  devUserId: DEFAULT_DEV_USER_ID,
  setDevUserId: () => undefined,
  refresh: async () => undefined,
  can: () => false,
};

const AuthContext = createContext<AuthContextValue>(FALLBACK);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [devUserId, setDevUserIdState] = useState<string>(() => getDevUserId());
  const [me, setMe] = useState<AuthMe | null>(null);
  const [devUsers, setDevUsers] = useState<DevUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [meResult, usersResult] = await Promise.allSettled([
      http.get('/admin/me'),
      http.get('/admin/dev-users'),
    ]);

    if (meResult.status === 'fulfilled') {
      setMe(normalizeMe(meResult.value.data));
    } else {
      setMe(null);
      setError(getApiErrorMessage(meResult.reason, '无法获取当前账号信息'));
    }

    if (usersResult.status === 'fulfilled') {
      setDevUsers(normalizeDevUsers(usersResult.value.data));
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, devUserId]);

  const setDevUserId = useCallback((id: string) => {
    persistDevUserId(id);
    setDevUserIdState(id || DEFAULT_DEV_USER_ID);
  }, []);

  const can = useCallback(
    (code: string) => {
      if (!me) return false;
      if (me.permissions.includes(code) || me.permissions.includes('*')) return true;
      return me.roleCodes.some((role) =>
        ['admin', 'sys_admin', 'super_admin', 'system_admin'].includes(role),
      );
    },
    [me],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      me,
      devUsers,
      loading,
      error,
      devUserId,
      setDevUserId,
      refresh,
      can,
    }),
    [me, devUsers, loading, error, devUserId, setDevUserId, refresh, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
