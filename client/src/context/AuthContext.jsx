import React, { createContext, useContext, useEffect, useState } from "react";
import { toast } from "sonner";

const AuthContext = createContext(undefined);
const API_URL = import.meta.env.VITE_API_URL || "/api/v1";

export async function api(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message || "Something went wrong. Please try again.");
  return body;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    api("/auth/me")
      .then((body) => setUser(body.data.user))
      .catch(async () => {
        try {
          const body = await api("/auth/refresh", { method: "POST" });
          setUser(body.data.user);
        } catch { setUser(null); }
      })
      .finally(() => setIsLoading(false));
  }, []);

  const login = async (email, password, mfaCode) => {
    try {
      const body = await api("/auth/login", { method: "POST", body: JSON.stringify({ email, password, ...(mfaCode ? { mfaCode } : {}) }) });
      setUser(body.data.user);
      toast.success("Welcome back! 💖");
      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    }
  };

  const signup = async (fullName, email, password) => {
    try {
      const body = await api("/auth/register", { method: "POST", body: JSON.stringify({ fullName, email, password }) });
      setUser(body.data.user);
      toast.success("Account created! Welcome to CuteCart! 🎀");
      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    }
  };

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); }
    finally {
      setUser(null);
      toast.info("Logged out successfully");
    }
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
