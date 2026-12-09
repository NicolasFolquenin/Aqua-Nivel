import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, sessionExpired } from '../lib/api';
import { disablePush, syncPush } from '../lib/push';
import type { User } from '../lib/types';

interface AuthState {
  /** undefined = ainda verificando a sessão; null = deslogado. */
  user: User | null | undefined;
  /** Erro ao verificar a sessão (ex.: servidor fora do ar), diferente de "não logado". */
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(() => {
    setError(null);
    setUser(undefined);
    api
      .me()
      .then(setUser)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) setUser(null);
        else setError(err instanceof Error ? err.message : 'Falha ao conectar');
      });
  }, []);

  useEffect(check, [check]);

  // Aparelho já inscrito para notificações: garante que o servidor saiba que é deste usuário.
  useEffect(() => {
    if (user) void syncPush();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sessão expirou durante o uso: volta para o login.
  useEffect(() => {
    const onExpired = () => setUser(null);
    sessionExpired.addEventListener('expired', onExpired);
    return () => sessionExpired.removeEventListener('expired', onExpired);
  }, []);

  const login = async (email: string, password: string) => {
    setUser(await api.login(email, password));
  };

  const logout = async () => {
    // Antes de encerrar a sessão: este aparelho para de receber os avisos desta conta.
    await disablePush();
    await api.logout().catch(() => undefined);
    setUser(null);
    window.location.hash = '';
  };

  return (
    <AuthContext.Provider value={{ user, error, login, logout, retry: check, isAdmin: user?.role === 'admin' }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthProvider');
  return ctx;
}

/** Usuário logado (use só dentro de telas que exigem login). */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error('useUser sem usuário logado');
  return user;
}
