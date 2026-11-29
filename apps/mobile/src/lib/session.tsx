import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, request, type Me } from './api';
import { clearToken, loadToken, saveToken } from './token';

interface Session {
  ready: boolean;
  token: string | null;
  me: Me | null;
  signIn(email: string, password: string, mode: 'sign-in' | 'register'): Promise<void>;
  /** Finishes Google sign-in with the one-time code the API handed back to the app. */
  signInWithGoogleCode(code: string): Promise<void>;
  signOut(): Promise<void>;
  refresh(): Promise<Me | null>;
  call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);

  const signOut = useCallback(async () => {
    await clearToken();
    setToken(null);
    setMe(null);
  }, []);

  const fetchMe = useCallback(
    async (t: string | null) => {
      if (!t) return null;
      try {
        const m = await request<Me>('/me', { token: t });
        setMe(m);
        return m;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await signOut();
        throw e;
      }
    },
    [signOut],
  );

  useEffect(() => {
    (async () => {
      const t = await loadToken();
      setToken(t);
      await fetchMe(t).catch(() => undefined);
      setReady(true);
    })();
  }, [fetchMe]);

  const value = useMemo<Session>(
    () => ({
      ready,
      token,
      me,
      async signIn(email, password, mode) {
        const { accessToken } = await request<{ accessToken: string }>(`/auth/${mode}`, { method: 'POST', body: { email, password } });
        await saveToken(accessToken);
        setToken(accessToken);
        await fetchMe(accessToken);
      },
      async signInWithGoogleCode(code) {
        const { accessToken } = await request<{ accessToken: string }>('/auth/google/exchange', { method: 'POST', body: { code } });
        await saveToken(accessToken);
        setToken(accessToken);
        await fetchMe(accessToken);
      },
      signOut,
      refresh: () => fetchMe(token),
      call: (path, init) => request(path, { ...init, token }),
    }),
    [ready, token, me, fetchMe, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
