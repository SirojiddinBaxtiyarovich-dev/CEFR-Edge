import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppUser, CefrLevel } from '@/types';
import { DEMO_USER } from '@/services/demoData';
import { apiRequest, tokens } from '@/services/api';

interface ApiUser {
  username: string;
  name: string;
  email: string;
  cefr_level: CefrLevel;
  daily_goal_minutes: number;
  is_staff: boolean;
  date_joined: string;
}

interface AuthResponse {
  user: ApiUser;
  access: string;
  refresh: string;
}

export interface RegisterInput {
  name: string;
  username: string;
  email: string;
  password: string;
  cefr_level: CefrLevel;
}

export interface ProfileChanges {
  name?: string;
  cefrLevel?: CefrLevel;
  dailyGoalMinutes?: number;
}

interface AuthContextValue {
  user: AppUser | null;
  /** True until the saved session (if any) has been checked with the backend */
  loading: boolean;
  isDemo: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  enterDemo: () => void;
  logout: () => Promise<void>;
  updateProfile: (changes: ProfileChanges) => Promise<void>;
}

function toAppUser(u: ApiUser): AppUser {
  return {
    name: u.name,
    username: u.username,
    email: u.email,
    isDemo: false,
    isStaff: u.is_staff,
    cefrLevel: u.cefr_level,
    joinedAt: u.date_joined.slice(0, 10),
    dailyGoalMinutes: u.daily_goal_minutes,
    todayMinutes: 0,
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(() => Boolean(tokens.access));

  // Restore a saved session
  useEffect(() => {
    if (!tokens.access) return;
    apiRequest<ApiUser>('/api/v1/auth/profile/')
      .then((u) => setUser(toAppUser(u)))
      .catch(() => tokens.clear())
      .finally(() => setLoading(false));
  }, []);

  // api.ts fires this when the refresh token is no longer valid
  useEffect(() => {
    const onLoggedOut = () => setUser((u) => (u && !u.isDemo ? null : u));
    window.addEventListener('cefr-edge:logged-out', onLoggedOut);
    return () => window.removeEventListener('cefr-edge:logged-out', onLoggedOut);
  }, []);

  const startSession = (res: AuthResponse) => {
    tokens.set(res.access, res.refresh);
    setUser(toAppUser(res.user));
  };

  const login = useCallback(async (identifier: string, password: string) => {
    startSession(
      await apiRequest<AuthResponse>('/api/v1/auth/login/', {
        method: 'POST',
        body: { username: identifier, password },
        auth: false,
      }),
    );
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    startSession(await apiRequest<AuthResponse>('/api/v1/auth/register/', { method: 'POST', body: input, auth: false }));
  }, []);

  const logout = useCallback(async () => {
    const refresh = tokens.refresh;
    if (refresh && tokens.access) {
      // Best effort: the local session ends even if the server is unreachable
      await apiRequest('/api/v1/auth/logout/', { method: 'POST', body: { refresh } }).catch(() => undefined);
    }
    tokens.clear();
    setUser(null);
  }, []);

  const updateProfile = useCallback(
    async (changes: ProfileChanges) => {
      if (changes.dailyGoalMinutes !== undefined) {
        changes = { ...changes, dailyGoalMinutes: Math.max(5, Math.min(120, changes.dailyGoalMinutes)) };
      }
      if (!user || user.isDemo) {
        setUser((u) => (u ? { ...u, ...changes } : u));
        return;
      }
      // Optimistic update, rolled back if the server rejects it
      const previous = user;
      setUser({ ...user, ...changes });
      try {
        const saved = await apiRequest<ApiUser>('/api/v1/auth/profile/', {
          method: 'PATCH',
          body: {
            name: changes.name,
            cefr_level: changes.cefrLevel,
            daily_goal_minutes: changes.dailyGoalMinutes,
          },
        });
        setUser(toAppUser(saved));
      } catch (err) {
        setUser(previous);
        throw err;
      }
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isDemo: Boolean(user?.isDemo),
      login,
      register,
      enterDemo: () => setUser({ ...DEMO_USER }),
      logout,
      updateProfile,
    }),
    [user, loading, login, register, logout, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
