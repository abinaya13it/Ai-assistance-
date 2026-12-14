"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import axiosInstance from "@/lib/axios";
import {
  clearAuth,
  getDefaultRouteForUser,
  getStoredUser,
  getToken,
  setStoredUser,
  setToken,
  StoredUser,
} from "@/lib/auth";

export interface RegisterResult {
  requiresVerification: boolean;
  email?: string;
  message?: string;
  verificationToken?: string;
  verificationUrl?: string;
}

interface AuthContextValue {
  user: StoredUser | null;
  token: string | null;
  isLoading: boolean;
  isLoggedIn: boolean;
  canBootstrapAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
  ) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  bootstrapAdmin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  const [user, setUser] = useState<StoredUser | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [canBootstrapAdmin, setCanBootstrapAdmin] = useState(false);

  const syncMe = useCallback(async () => {
    try {
      const { data } = await axiosInstance.get("/api/auth/me");
      if (data?.user) {
        setStoredUser(data.user);
        setUser(data.user);
      }
      setCanBootstrapAdmin(Boolean(data?.canBootstrapAdmin));
    } catch {
      clearAuth();
      setTokenState(null);
      setUser(null);
      setCanBootstrapAdmin(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      const storedToken = getToken();
      const storedUser = getStoredUser();

      if (storedToken && storedUser) {
        if (!active) return;
        setTokenState(storedToken);
        setUser(storedUser);
        await syncMe();
      }
      if (active) setIsLoading(false);
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, [syncMe]);

  const login = useCallback(
    async (email: string, password: string) => {
      setIsLoading(true);
      try {
        const { data } = await axiosInstance.post("/api/auth/login", {
          email,
          password,
        });

        setToken(data.token);
        setStoredUser(data.user);
        setTokenState(data.token);
        setUser(data.user);

        await syncMe();
        router.push(getDefaultRouteForUser(data.user));
      } finally {
        setIsLoading(false);
      }
    },
    [router, syncMe],
  );

  const register = useCallback(
    async (
      name: string,
      email: string,
      password: string,
    ): Promise<RegisterResult> => {
      setIsLoading(true);
      try {
        const { data } = await axiosInstance.post("/api/auth/register", {
          name,
          email,
          password,
        });

        if (data.requiresVerification) {
          return {
            requiresVerification: true,
            email: data.email,
            message: data.message,
            verificationToken: data.verificationToken,
            verificationUrl: data.verificationUrl,
          };
        }

        setToken(data.token);
        setStoredUser(data.user);
        setTokenState(data.token);
        setUser(data.user);
        router.push(getDefaultRouteForUser(data.user));

        return { requiresVerification: false };
      } finally {
        setIsLoading(false);
      }
    },
    [router],
  );

  const logout = useCallback(async () => {
    try {
      if (getToken()) {
        await axiosInstance.post("/api/auth/logout");
      }
    } catch {
      // ignore errors on logout cleanup
    } finally {
      clearAuth();
      setTokenState(null);
      setUser(null);
      setCanBootstrapAdmin(false);
      router.push("/");
    }
  }, [router]);

  const refreshUser = useCallback(async () => {
    await syncMe();
  }, [syncMe]);

  const bootstrapAdmin = useCallback(async () => {
    const { data } = await axiosInstance.post("/api/auth/bootstrap-admin");
    if (data?.user) {
      setStoredUser(data.user);
      setUser(data.user);
      setCanBootstrapAdmin(false);
      router.push("/admin");
    }
  }, [router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isLoggedIn: !!token && !!user,
      canBootstrapAdmin,
      login,
      register,
      logout,
      refreshUser,
      bootstrapAdmin,
    }),
    [
      user,
      token,
      isLoading,
      canBootstrapAdmin,
      login,
      register,
      logout,
      refreshUser,
      bootstrapAdmin,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export { AuthContext };
