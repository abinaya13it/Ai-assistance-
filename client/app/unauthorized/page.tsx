"use client";

import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { getDefaultRouteForUser } from "@/lib/auth";

export default function UnauthorizedPage() {
  const { user, isLoggedIn } = useAuth();
  const homeRoute = isLoggedIn ? getDefaultRouteForUser(user) : "/login";

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Card className="max-w-md w-full p-8 text-center border border-destructive/30 space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-destructive/10 border border-destructive/20 flex items-center justify-center text-3xl">
          🛡️
        </div>
        <h1 className="text-2xl font-black text-foreground">Access Denied</h1>
        <p className="text-sm text-muted-foreground">
          Your account role (
          <span className="font-semibold text-foreground uppercase">
            {user?.role || "guest"}
          </span>
          ) does not have permission to view this page. This attempt has been
          logged by RBAC security.
        </p>
        <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
          <Link href={homeRoute}>
            <Button className="rounded-full bg-gradient-to-r from-primary to-accent text-white">
              Return to My Workspace
            </Button>
          </Link>
          <Link href="/security">
            <Button variant="outline" className="rounded-full">
              Security Center
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
