import { createContext, useContext, useState, useEffect, useCallback } from "react";
import api from "../api/client";
import { connectSocket, disconnectSocket } from "../socket";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // On app load, if a token is stored, verify it's still valid by fetching
  // the current user. This is what lets a refresh keep you logged in.
  useEffect(() => {
    const token = localStorage.getItem("collabai_token");
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get("/users/me")
      .then((res) => {
        setUser(res.data.user);
        connectSocket(token);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.post("/auth/login", { email, password });
    localStorage.setItem("collabai_token", res.data.token);
    setUser(res.data.user);
    connectSocket(res.data.token);
  }, []);

  const signup = useCallback(async (name, email, password) => {
    const res = await api.post("/auth/signup", { name, email, password });
    localStorage.setItem("collabai_token", res.data.token);
    setUser(res.data.user);
    connectSocket(res.data.token);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("collabai_token");
    setUser(null);
    disconnectSocket();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside an AuthProvider");
  return ctx;
}
