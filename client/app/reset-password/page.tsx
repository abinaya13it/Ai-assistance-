"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  evaluatePasswordChecks,
  PasswordStrengthMeter,
} from "@/components/PasswordStrengthMeter";
import axiosInstance from "@/lib/axios";

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState(searchParams.get("token") || "");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");

    if (evaluatePasswordChecks(newPassword).some((c) => !c.ok)) {
      setError("Please satisfy all password strength requirements.");
      return;
    }

    try {
      setLoading(true);
      const { data } = await axiosInstance.post("/api/auth/reset-password", {
        token,
        newPassword,
      });
      setMessage(data.message || "Password reset successfully.");
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="max-w-md w-full p-5 sm:p-8 border border-border/60 space-y-4">
        <div className="text-center">
          <div className="text-3xl mb-2">🛡️</div>
          <h1 className="text-2xl font-bold text-foreground">Set New Password</h1>
          <p className="text-xs text-muted-foreground mt-1">
            All active sessions will be revoked when your password is reset
          </p>
        </div>

        {error && (
          <p className="text-xs p-3 rounded-lg bg-destructive/10 text-destructive border border-destructive/20">
            {error}
          </p>
        )}

        {message ? (
          <div className="space-y-3 text-center">
            <p className="text-xs p-3 rounded-lg bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/25">
              {message}
            </p>
            <Link href="/login" className="block">
              <Button className="w-full rounded-full bg-gradient-to-r from-primary to-accent text-white">
                Sign In with New Password
              </Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-foreground block mb-1.5">
                Reset Token
              </label>
              <Input
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground block mb-1.5">
                New Password
              </label>
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
              <PasswordStrengthMeter password={newPassword} />
            </div>
            <Button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-gradient-to-r from-primary to-accent text-white"
            >
              {loading ? "Resetting…" : "Reset Password"}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <ResetPasswordInner />
    </Suspense>
  );
}
