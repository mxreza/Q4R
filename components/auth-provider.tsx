'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AuthModal, type AuthMode } from './auth-modal';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isBlocked: boolean;
  photoURL?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  dbConfigured: boolean;
  emailConfigured: boolean;
  openAuthModal: (mode?: AuthMode) => Promise<AuthUser | null>;
  loginWithEmail: (email: string, password: string) => Promise<string | null>;
  registerWithEmail: (email: string, password: string, displayName: string) => Promise<string | null>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<AuthMode>('login');
  const pendingResolverRef = useRef<((u: AuthUser | null) => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { user?: AuthUser | null; dbConfigured?: boolean; emailConfigured?: boolean }) => {
        if (cancelled) return;
        setUser(data.user ?? null);
        setDbConfigured(data.dbConfigured !== false);
        setEmailConfigured(Boolean(data.emailConfigured));
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setAuthReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const resolvePending = useCallback((nextUser: AuthUser | null) => {
    const resolver = pendingResolverRef.current;
    pendingResolverRef.current = null;
    if (resolver) resolver(nextUser);
  }, []);

  const openAuthModal = useCallback(
    (mode: AuthMode = 'login'): Promise<AuthUser | null> => {
      setAuthError(null);
      setModalMode(mode);
      setModalOpen(true);
      return new Promise((resolve) => {
        if (pendingResolverRef.current) pendingResolverRef.current(null);
        pendingResolverRef.current = resolve;
      });
    },
    []
  );

  const handleCloseModal = useCallback(() => {
    setModalOpen(false);
    resolvePending(null);
  }, [resolvePending]);

  const loginWithEmail = useCallback(
    async (email: string, password: string): Promise<string | null> => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json().catch(() => null)) as {
          user?: AuthUser;
          error?: string;
        } | null;
        if (!res.ok || !data?.user) {
          const msg = data?.error || 'ورود انجام نشد.';
          setAuthError(msg);
          return msg;
        }
        setUser(data.user);
        setDbConfigured(true);
        resolvePending(data.user);
        return null;
      } catch {
        const msg = 'اتصال به سرور برقرار نشد.';
        setAuthError(msg);
        return msg;
      } finally {
        setSigningIn(false);
      }
    },
    [resolvePending]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName: string): Promise<string | null> => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, displayName }),
        });
        const data = (await res.json().catch(() => null)) as {
          user?: AuthUser;
          error?: string;
        } | null;
        if (!res.ok || !data?.user) {
          const msg = data?.error || 'ثبت‌نام انجام نشد.';
          setAuthError(msg);
          return msg;
        }
        setUser(data.user);
        setDbConfigured(true);
        resolvePending(data.user);
        return null;
      } catch {
        const msg = 'اتصال به سرور برقرار نشد.';
        setAuthError(msg);
        return msg;
      } finally {
        setSigningIn(false);
      }
    },
    [resolvePending]
  );

  const requestPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          message?: string;
          error?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          return {
            ok: false,
            message: data?.error || 'ارسال لینک بازیابی انجام نشد.',
          };
        }
        return {
          ok: true,
          message:
            data.message ||
            'اگر این ایمیل در سیستم ثبت شده باشد، لینک بازیابی رمز عبور ارسال شد.',
        };
      } catch {
        return {
          ok: false,
          message: 'اتصال به سرور برقرار نشد.',
        };
      }
    },
    []
  );

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Clear client state regardless
    }
    setUser(null);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        dbConfigured,
        emailConfigured,
        openAuthModal,
        loginWithEmail,
        registerWithEmail,
        requestPasswordReset,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
      <AuthModal
        key={modalOpen ? modalMode : 'auth-closed'}
        open={modalOpen}
        initialMode={modalMode}
        dbConfigured={dbConfigured}
        emailConfigured={emailConfigured}
        onClose={handleCloseModal}
        onSubmitLogin={loginWithEmail}
        onSubmitRegister={registerWithEmail}
        onSubmitForgot={requestPasswordReset}
      />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
