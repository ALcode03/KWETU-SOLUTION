import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";

const STORAGE_KEY = "kwetu_session_token";
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(STORAGE_KEY));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));

  useEffect(() => {
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    api("/auth/me", { token })
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem(STORAGE_KEY);
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const persist = useCallback((data) => {
    localStorage.setItem(STORAGE_KEY, data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(
    async (email, password) => {
      const data = await api("/auth/login", { method: "POST", body: { email, password } });
      return persist(data);
    },
    [persist],
  );

  const register = useCallback(
    async (displayName, email, password) => {
      const data = await api("/auth/register", {
        method: "POST",
        body: { displayName, email, password },
      });
      return persist(data);
    },
    [persist],
  );

  const logout = useCallback(async () => {
    const current = localStorage.getItem(STORAGE_KEY);
    try {
      if (current) await api("/auth/logout", { method: "POST", token: current });
    } finally {
      localStorage.removeItem(STORAGE_KEY);
      setToken(null);
      setUser(null);
    }
  }, []);

  const authedApi = useCallback(
    (path, options = {}) => api(path, { ...options, token }),
    [token],
  );

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(user),
      isAdmin: Boolean(user?.roles?.includes("admin")),
      login,
      register,
      logout,
      api: authedApi,
    }),
    [user, token, loading, login, register, logout, authedApi],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
