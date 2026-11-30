import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, getDevUser, setDevUser } from '../api/client';
import type { UserInfo } from '../types';

interface AppContextValue {
  me: UserInfo | null;
  loading: boolean;
  error: { status: number; message: string } | null;
  devUser: string;
  refresh: () => Promise<void>;
  switchUser: (openId: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number; message: string } | null>(
    null,
  );
  const [devUser, setDevUserState] = useState(getDevUser());

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const user = await api.me();
      setMe(user);
      setError(null);
    } catch (err) {
      const apiError = err as ApiError;
      setMe(null);
      setError({
        status: apiError.status ?? 500,
        message: apiError.message ?? '无法获取当前用户',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const switchUser = useCallback((openId: string) => {
    setDevUser(openId);
    setDevUserState(openId);
    window.location.href = '/';
  }, []);

  const value = useMemo(
    () => ({
      me,
      loading,
      error,
      devUser,
      refresh,
      switchUser,
    }),
    [me, loading, error, devUser, refresh, switchUser],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used within AppProvider');
  return value;
}
