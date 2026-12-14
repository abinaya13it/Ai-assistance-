"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { hasAnyPermission, hasRole } from "@/lib/auth";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: string[];
  requiredPermissions?: string[];
}

export function ProtectedRoute({
  children,
  allowedRoles,
  requiredPermissions,
}: ProtectedRouteProps) {
  const router = useRouter();
  const { isLoggedIn, isLoading, user } = useAuth();

  const roleOk =
    !allowedRoles?.length || hasRole(user, allowedRoles);
  const permOk =
    !requiredPermissions?.length ||
    hasAnyPermission(user, requiredPermissions);
  const isAuthorized = roleOk && permOk;

  useEffect(() => {
    if (isLoading) return;
    if (!isLoggedIn) {
      router.replace("/login");
      return;
    }
    if (!isAuthorized) {
      router.replace("/unauthorized");
    }
  }, [isLoading, isLoggedIn, isAuthorized, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-primary border-t-transparent animate-spin" />
          <p className="text-sm text-muted-foreground">Verifying access…</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn || !isAuthorized) return null;

  return <>{children}</>;
}
