import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, getToken, setToken, type User } from "./api";

type Auth = { user: User | null; loading: boolean; signIn: (token: string) => Promise<void>; signOut: () => Promise<void> };
const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  const clear = useCallback(() => { setToken(null); setUser(null); }, []);
  useEffect(() => {
    window.addEventListener("session-expired", clear);
    const sync = () => {
      if (!getToken()) setUser(null);
      else api<User>("/auth/me").then(setUser).catch(() => setUser(null));
    };
    window.addEventListener("storage", sync);
    if (getToken()) api<User>("/auth/me").then(setUser).catch(() => setUser(null)).finally(() => setLoading(false));
    return () => { window.removeEventListener("session-expired", clear); window.removeEventListener("storage", sync); };
  }, [clear]);
  async function signIn(token: string) {
    setToken(token);
    setUser(await api<User>("/auth/me"));
  }
  async function signOut() {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      clear();
    }
  }
  return <AuthContext.Provider value={{ user, loading, signIn, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("Auth provider is missing.");
  return context;
}
