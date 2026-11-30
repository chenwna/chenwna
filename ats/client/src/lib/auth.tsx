import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { http } from './http';

export interface RoleInfo {
  id: string;
  code: string;
  name: string;
  scopeCompanyId: string | null;
}

export interface Me {
  user: {
    id: string;
    platformUserId: string;
    name: string;
    account: string | null;
    email: string | null;
    phone: string | null;
    status: string;
    lastLoginAt: string | null;
  };
  roles: RoleInfo[];
  permissions: string[];
  companyScopes: string[] | null;
  isSystemAdmin: boolean;
  authMode: 'local' | 'platform';
}

export interface DevUser {
  id: string;
  name: string;
  account: string | null;
  roles: string[];
  roleCodes: string[];
}

interface AuthState {
  me: Me | null;
  devUsers: DevUser[];
  loading: boolean;
  error: string;
  devUserId: string;
  setDevUserId: (id: string) => void;
  refresh: () => Promise<void>;
  can: (permission: string) => boolean;
  logoutLocal: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

const DEFAULT_USER = 'u-admin';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [devUsers, setDevUsers] = useState<DevUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [devUserId, setDevUserIdState] = useState(() => localStorage.getItem('ats-dev-user') || DEFAULT_USER);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await http.get<Me>('/admin/me');
      setMe(meRes.data);
      setError('');
    } catch (err) {
      const anyErr = err as { response?: { status?: number } };
      setMe(null);
      setError(anyErr.response?.status === 401 || anyErr.response?.status === 403 ? '请先登录或选择演示账号' : '加载身份失败');
    } finally {
      setLoading(false);
    }
    try {
      const devRes = await http.get<{ items: DevUser[] }>('/admin/dev-users');
      setDevUsers(devRes.data.items || []);
    } catch {
      setDevUsers([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, devUserId]);

  const setDevUserId = useCallback((id: string) => {
    localStorage.setItem('ats-dev-user', id);
    setDevUserIdState(id);
  }, []);

  const can = useCallback(
    (permission: string) => Boolean(me?.permissions?.includes(permission)),
    [me],
  );

  const logoutLocal = useCallback(() => {
    localStorage.removeItem('ats-dev-user');
    setDevUserIdState(DEFAULT_USER);
  }, []);

  const value = useMemo(
    () => ({ me, devUsers, loading, error, devUserId, setDevUserId, refresh: load, can, logoutLocal }),
    [me, devUsers, loading, error, devUserId, setDevUserId, load, can, logoutLocal],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
