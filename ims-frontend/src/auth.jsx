import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "./api";

const AuthContext = createContext(null);
let currentUserRequest;

function fetchCurrentUser() {
  if (!currentUserRequest) {
    currentUserRequest = api.get("/auth/me").finally(() => {
      currentUserRequest = null;
    });
  }
  return currentUserRequest;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ims-user") || "null"); } catch { return null; }
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const handler = () => { setUser(null); setReady(true); };
    window.addEventListener("ims:unauthorized", handler);
    fetchCurrentUser().then(({ data }) => {
      const current = data.user || data.data?.user || data.data || data;
      setUser(current); localStorage.setItem("ims-user", JSON.stringify(current));
    }).catch((error) => {
      if (error?.response?.status === 401) {
        localStorage.removeItem("ims-token"); localStorage.removeItem("ims-user"); setUser(null);
      }
    }).finally(() => setReady(true));
    return () => window.removeEventListener("ims:unauthorized", handler);
  }, []);
  const value = useMemo(() => ({
    user, ready,
    async login(payload) {
      const { role, ...credentials } = payload;
      const { data } = await api.post(role === "admin" ? "/auth/admin/login" : "/auth/login", credentials);
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (!token || !current) throw new Error("Login response was incomplete");
      if (current.role === "customer") localStorage.removeItem("ims-token"); else localStorage.setItem("ims-token", token);
      localStorage.setItem("ims-user", JSON.stringify(current)); setUser(current);
      return current;
    },
    async register(payload) {
      const { data } = await api.post("/auth/register", payload);
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (token && current) { if (current.role === "customer") localStorage.removeItem("ims-token"); else localStorage.setItem("ims-token", token); localStorage.setItem("ims-user", JSON.stringify(current)); setUser(current); }
      return current;
    },
    async completeGoogleLogin() {
      const { data } = await api.post("/auth/google/exchange", {}, {
        baseURL: `${window.location.origin}/api`,
        withCredentials: true,
      });
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (!token || !current) throw new Error("Google sign-in response was incomplete");
      localStorage.removeItem("ims-token");
      localStorage.setItem("ims-user", JSON.stringify(current));
      setUser(current);
      return { user: current, returnTo: data.returnTo };
    },
    async loginWithFirebaseEmail(firebaseIdToken, password, role = "customer") {
      const { data } = await api.post("/auth/firebase/login", { firebaseIdToken, password, role });
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (!token || !current) throw new Error("Sign-in response was incomplete");
      if (current.role === "customer") localStorage.removeItem("ims-token"); else localStorage.setItem("ims-token", token);
      localStorage.setItem("ims-user", JSON.stringify(current));
      setUser(current);
      return current;
    },
    async loginWithFirebasePhone(firebaseIdToken) {
      const { data } = await api.post("/auth/admin/phone-login", { firebaseIdToken });
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (!token || current?.role !== "admin") throw new Error("Administrator phone sign-in response was incomplete");
      localStorage.setItem("ims-token", token);
      localStorage.setItem("ims-user", JSON.stringify(current));
      setUser(current);
      return current;
    },
    async verifyPhone(firebaseIdToken) {
      const { data } = await api.post("/auth/phone/verify", { firebaseIdToken });
      const current = data.user || data.data?.user || data.data;
      if (!current?.phoneVerified) throw new Error("Phone verification response was incomplete");
      localStorage.setItem("ims-user", JSON.stringify(current));
      setUser(current);
      return current;
    },
    async verifyEmail(firebaseIdToken) {
      const { data } = await api.post("/auth/email/verify", { firebaseIdToken });
      const token = data.token || data.accessToken;
      const current = data.user || data.data?.user || data.data;
      if (!current?.emailVerified) throw new Error("Email verification response was incomplete");
      if (current.role === "customer") localStorage.removeItem("ims-token"); else if (token) localStorage.setItem("ims-token", token);
      localStorage.setItem("ims-user", JSON.stringify(current));
      setUser(current);
      return current;
    },
    updateUser(current) {
      localStorage.setItem("ims-user", JSON.stringify(current));
      setUser(current);
    },
    logout() { api.post("/auth/logout").catch(() => {}); localStorage.removeItem("ims-token"); localStorage.removeItem("ims-user"); setUser(null); }
  }), [user, ready]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
