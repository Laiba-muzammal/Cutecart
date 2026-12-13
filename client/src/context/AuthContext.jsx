import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { toast } from "sonner";

const AuthContext = createContext(undefined);
const API_URL = import.meta.env.VITE_API_URL || "/api/v1";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function getCsrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)cutecart_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

export function getDefaultRouteForRole(role) {
  if (role === "platform_admin") return "/admin";
  if (role === "seller" || role === "staff") return "/seller";
  return "/account";
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  if (!SAFE_METHODS.has(method)) {
    const csrf = getCsrfToken();
    if (csrf && !headers["x-csrf-token"]) {
      headers["x-csrf-token"] = csrf;
    }
  }

  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...options,
    method,
    headers,
  });

  if (response.status === 204) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(body.error?.message || "Something went wrong. Please try again.");
    err.status = response.status;
    err.code = body.error?.code || "API_ERROR";
    throw err;
  }
  return body;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const body = await api("/auth/me");
      setUser(body.data.user);
      return body.data.user;
    } catch {
      try {
        const body = await api("/auth/refresh", { method: "POST" });
        setUser(body.data.user);
        return body.data.user;
      } catch {
        setUser(null);
        return null;
      }
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setIsLoading(false));
  }, [refreshUser]);

  const login = async (email, password, extra = {}) => {
    const { mfaCode, captchaToken, captchaAnswer } =
      typeof extra === "string" ? { mfaCode: extra } : extra || {};
    try {
      const body = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          ...(mfaCode ? { mfaCode } : {}),
          captchaToken,
          captchaAnswer,
        }),
      });
      setUser(body.data.user);
      toast.success("Welcome back! 💖");
      return { ok: true, user: body.data.user };
    } catch (error) {
      toast.error(error.message);
      return { ok: false, error: error.message, code: error.code };
    }
  };

  const signup = async (fullName, email, password, extra = {}) => {
    const { captchaToken, captchaAnswer } = extra || {};
    try {
      const body = await api("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          email,
          password,
          captchaToken,
          captchaAnswer,
        }),
      });
      setUser(body.data.user);
      toast.success("Account created! Welcome to CuteCart! 🎀");
      return { ok: true, user: body.data.user };
    } catch (error) {
      toast.error(error.message);
      return { ok: false, error: error.message, code: error.code };
    }
  };

  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      toast.info("Logged out successfully");
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        isAuthenticated: !!user,
        isLoading,
        login,
        signup,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
