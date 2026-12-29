import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Admin } from './api';
import { session } from './session';

interface AuthState {
  token: string | null;
  admin: Admin | null;
  /** True after a 401 kicked the admin out, so sign-in can explain why. */
  expired: boolean;
  signIn(email: string, password: string): Promise<void>;
  /** Changes the password; the API returns a fresh token (older ones stop working), so this session continues. */
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  signOut(): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [token, setToken] = useState(session.get);
  const [expired, setExpired] = useState(false);
  const [admin, setAdmin] = useState<Admin | null>(null);

  useEffect(() => session.subscribe(reason => {
    setToken(session.get());
    if (reason !== 'signin') {
      setAdmin(null);
      qc.clear();
    }
    setExpired(reason === 'expired');
  }), [qc]);

  const me = useQuery({ queryKey: ['me', token], queryFn: api.me, enabled: !!token && !admin, staleTime: Infinity });
  const current = admin ?? me.data ?? null;

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setAdmin(res.admin);
    session.set(res.token);
  }, []);
  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const res = await api.changePassword(currentPassword, newPassword);
    setAdmin(res.admin);
    session.set(res.token);
  }, []);
  const signOut = useCallback(() => session.clear(), []);

  const value = useMemo(() => ({ token, admin: current, expired, signIn, changePassword, signOut }),
    [token, current, expired, signIn, changePassword, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Write actions (suspend, spam registry, moderation, templates, config) need the ADMIN role; SUPPORT is read-only. */
export function useCanEdit(): boolean {
  return useAuth().admin?.role === 'ADMIN';
}

export function useAuth(): AuthState {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
