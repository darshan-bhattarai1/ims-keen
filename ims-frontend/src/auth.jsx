import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "./api";

const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ims-user") || "null"); } catch { return null; }
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const handler = () => { setUser(null); setReady(true); };
    window.addEventListener("ims:unauthorized", handler);
    const token = localStorage.getItem("ims-token");
    if (token) api.get("/auth/me").then(({ data }) => {
      const current = data.user || data.data?.user || data.data || data;
      setUser(current); localStorage.setItem("ims-user", JSON.stringify(current));
    }).catch(() => { localStorage.removeItem("ims-token"); localStorage.removeItem("ims-user"); setUser(null); }).finally(() => setReady(true));
    else setReady(true);
    return () => window.removeEventListener("ims:unauthorized", handler);
  }, []);
  const value = useMemo(() => ({
    user, ready,
    async login(payload) {
      const { data } = await api.post("/auth/login", payload);
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (!token || !current) throw new Error("Login response was incomplete");
      localStorage.setItem("ims-token", token); localStorage.setItem("ims-user", JSON.stringify(current)); setUser(current);
      return current;
    },
    async register(payload) {
      const { data } = await api.post("/auth/register", payload);
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (token && current) { localStorage.setItem("ims-token", token); localStorage.setItem("ims-user", JSON.stringify(current)); setUser(current); }
      return current;
    },
    updateUser(current) {
      localStorage.setItem("ims-user", JSON.stringify(current));
      setUser(current);
    },
    logout() { localStorage.removeItem("ims-token"); localStorage.removeItem("ims-user"); setUser(null); }
  }), [user, ready]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
