import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { cinemaApi } from '../lib/cinema-api.ts';
import { CinemaApiError } from '../lib/cinema-transport.ts';
import type { Account, Auth } from '../lib/cinema-schemas.ts';
import { CinemaAuthContext } from '../lib/cinema-auth-context.ts';

const key = 'troond.cinema.session';
const sessionSchema = z.object({ accessToken: z.string().min(1), expiresAt: z.number().finite().positive() });
type Session = z.infer<typeof sessionSchema>;
function readSession(): Session | null {
  try {
    const result = sessionSchema.safeParse(JSON.parse(sessionStorage.getItem(key) || 'null'));
    if (result.success && result.data.expiresAt > Date.now()) return result.data;
    sessionStorage.removeItem(key);
  } catch { /* Storage can be unavailable; an in-memory session still works. */ }
  return null;
}
export function CinemaAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(readSession);
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(!!session);
  const [error, setError] = useState<Error | null>(null);
  const [revision, setRevision] = useState(0);
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const logout = () => {
    generation.current += 1;
    active.current?.abort();
    try { sessionStorage.removeItem(key); } catch { /* optional storage */ }
    setSession(null); setAccount(null); setError(null); setLoading(false);
    window.dispatchEvent(new Event('cinema:session-ended'));
  };
  useEffect(() => {
    const handler = () => logout();
    window.addEventListener('cinema:unauthorized', handler);
    return () => window.removeEventListener('cinema:unauthorized', handler);
  }, []);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(logout, Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [session]);
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    active.current = controller;
    const current = generation.current;
    setLoading(true);
    void cinemaApi.me({ token: session.accessToken, signal: controller.signal }).then((response) => {
      if (!controller.signal.aborted && generation.current === current) { setAccount(response.data); setError(null); }
    }).catch((failure: unknown) => {
      if (controller.signal.aborted || generation.current !== current) return;
      if (failure instanceof CinemaApiError && failure.status === 401) logout();
      else setError(failure instanceof Error ? failure : new Error('Không thể xác minh phiên đăng nhập.'));
    }).finally(() => { if (!controller.signal.aborted && generation.current === current) setLoading(false); });
    return () => controller.abort();
  }, [session, revision]);
  const accept = (data: Auth) => {
    const next = { accessToken: data.accessToken, expiresAt: Date.now() + data.expiresIn * 1000 };
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* optional storage */ }
    setSession(next); setAccount(data.user); setError(null);
  };
  const authenticate = async (operation: (signal: AbortSignal) => Promise<{ data: Auth }>) => {
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    const current = ++generation.current;
    const response = await operation(controller.signal);
    if (!controller.signal.aborted && generation.current === current) accept(response.data);
  };
  return <CinemaAuthContext.Provider value={{ account, token: session?.accessToken || '', loading, error, logout, retry: () => setRevision((r) => r + 1),
    login: (email, password, accountType) => authenticate((signal) => cinemaApi.login({ email, password, accountType }, { signal })),
    register: (email, password, displayName) => authenticate((signal) => cinemaApi.register({ email, password, displayName }, { signal })),
  }}>{children}</CinemaAuthContext.Provider>;
}
export function useCinemaAuth() {
  const value = useContext(CinemaAuthContext);
  if (!value) throw new Error('Cinema session provider is missing.');
  const accountKey = value.account?.role === 'ADMIN' ? `env-admin:${value.account.username}` : value.account?.id;
  return { ...value, accountKey };
}
