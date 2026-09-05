import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type SessionUser } from "../api/client";

type AuthState = {
  user: SessionUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setLoading(true);
    try {
      const { user } = await api.auth.me();
      setUser(user);
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    await api.auth.logout();
    setUser(null);
  }

  useEffect(() => {
    refresh();
  }, []);

  return <AuthContext.Provider value={{ user, loading, refresh, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth phải dùng trong AuthProvider");
  return ctx;
}

export function hasPermission(user: SessionUser | null, ...perms: string[]) {
  if (!user) return false;
  return user.permissions.includes("*") || perms.some((p) => user.permissions.includes(p));
}
