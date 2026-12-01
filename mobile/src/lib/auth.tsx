import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AuthApi, Session, setTokenHooks, User } from './api';
import { storage } from './storage';

const REFRESH_KEY = 'kashflow.refresh';
const ONBOARDED_KEY = 'kashflow.onboarded';

type AuthState = {
  ready: boolean;
  user: User | null;
  onboarded: boolean;
  signIn: (s: Session) => Promise<void>;
  signOut: () => Promise<void>;
  setOnboarded: () => Promise<void>;
  reloadUser: () => Promise<void>;
  /** Jeton de cet appareil (pour reconnaître « cet appareil » dans les sessions). */
  getRefreshToken: () => string | null;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [onboarded, setOnboardedState] = useState(false);
  const access = useRef<string | null>(null);
  const refreshToken = useRef<string | null>(null);
  const refreshing = useRef<Promise<string | null> | null>(null);

  const applySession = useCallback(async (s: Session) => {
    access.current = s.accessToken;
    refreshToken.current = s.refreshToken;
    await storage.set(REFRESH_KEY, s.refreshToken);
    setUser(s.user);
  }, []);

  // Fonction stable : sinon les écrans qui rechargent le profil au focus bouclent sans fin.
  const reloadUser = useCallback(async () => {
    setUser(await AuthApi.me());
  }, []);

  const clear = useCallback(async () => {
    access.current = null;
    refreshToken.current = null;
    await storage.remove(REFRESH_KEY);
    setUser(null);
  }, []);

  // Un seul refresh à la fois : le jeton n'est valable qu'une fois côté serveur.
  const doRefresh = useCallback((): Promise<string | null> => {
    if (refreshing.current) return refreshing.current;
    const rt = refreshToken.current;
    if (!rt) return Promise.resolve(null);
    refreshing.current = AuthApi.refresh(rt)
      .then(async (s) => {
        await applySession(s);
        return s.accessToken;
      })
      .catch(async () => {
        await clear();
        return null;
      })
      .finally(() => {
        refreshing.current = null;
      });
    return refreshing.current;
  }, [applySession, clear]);

  useEffect(() => {
    setTokenHooks({ getAccess: () => access.current, refresh: doRefresh });
  }, [doRefresh]);

  useEffect(() => {
    (async () => {
      setOnboardedState((await storage.get(ONBOARDED_KEY)) === '1');
      refreshToken.current = await storage.get(REFRESH_KEY);
      if (refreshToken.current) await doRefresh();
      setReady(true);
    })();
  }, [doRefresh]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      onboarded,
      signIn: applySession,
      signOut: async () => {
        const rt = refreshToken.current;
        await clear();
        if (rt) AuthApi.logout(rt).catch(() => undefined);
      },
      setOnboarded: async () => {
        await storage.set(ONBOARDED_KEY, '1');
        setOnboardedState(true);
      },
      reloadUser,
      getRefreshToken: () => refreshToken.current,
    }),
    [ready, user, onboarded, applySession, clear, reloadUser],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth hors de AuthProvider');
  return v;
}
