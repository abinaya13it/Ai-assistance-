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
  setStoredToken,
  setStoredUser,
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
  isLoading: boolean;
  isLoggedIn: boolean;
  canBootstrapAdmin: boolean;
  requiresBootstrapToken: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
  ) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  bootstrapAdmin: (bootstrapToken?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  const [user, setUser] = useState<StoredUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [canBootstrapAdmin, setCanBootstrapAdmin] = useState(false);
  const [requiresBootstrapToken, setRequiresBootstrapToken] = useState(false);

  const syncMe = useCallback(async () => {
    try {
      const { data } = await axiosInstance.get("/api/auth/me");
      if (data?.user) {
        setStoredUser(data.user);
        setUser(data.user);
      }
      setCanBootstrapAdmin(Boolean(data?.canBootstrapAdmin));
      setRequiresBootstrapToken(Boolean(data?.requiresBootstrapToken));
    } catch {
      clearAuth();
      setUser(null);
      setCanBootstrapAdmin(false);
      setRequiresBootstrapToken(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      await syncMe();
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

        if (data.token) {
          setStoredToken(data.token);
        }
        setStoredUser(data.user);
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

        if (data.user) {
          if (data.token) {
            setStoredToken(data.token);
          }
          setStoredUser(data.user);
          setUser(data.user);
          router.push(getDefaultRouteForUser(data.user));
        }

        return { requiresVerification: false };
      } finally {
        setIsLoading(false);
      }
    },
    [router],
  );

  const logout = useCallback(async () => {
    try {
      await axiosInstance.post("/api/auth/logout");
    } catch {
      // ignore errors on logout cleanup
    } finally {
      clearAuth();
      setUser(null);
      setCanBootstrapAdmin(false);
      router.push("/");
    }
  }, [router]);

  const refreshUser = useCallback(async () => {
    await syncMe();
  }, [syncMe]);

  const bootstrapAdmin = useCallback(
    async (bootstrapToken?: string) => {
      const { data } = await axiosInstance.post("/api/auth/bootstrap-admin", {
        ...(bootstrapToken ? { bootstrapToken } : {}),
      });
      if (data?.user) {
        setStoredUser(data.user);
        setUser(data.user);
        setCanBootstrapAdmin(false);
        router.push("/admin");
      }
    },
    [router],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isLoggedIn: !!user,
      canBootstrapAdmin,
      requiresBootstrapToken,
      login,
      register,
      logout,
      refreshUser,
      bootstrapAdmin,
    }),
    [
      user,
      isLoading,
      canBootstrapAdmin,
      requiresBootstrapToken,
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
