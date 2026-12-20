"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import axiosInstance from "@/lib/axios";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";

function LoginForm() {
  const searchParams = useSearchParams();
  const reason = searchParams.get("reason");

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });
  const { login, isLoading } = useAuth();
  const [error, setError] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendInfo, setResendInfo] = useState<{
    message: string;
    token?: string;
  } | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNeedsVerification(false);
    setResendInfo(null);

    try {
      await login(formData.email, formData.password);
    } catch (err: unknown) {
      const respData = (
        err as { response?: { data?: { message?: string; code?: string } } }
      )?.response?.data;
      if (respData?.code === "EMAIL_NOT_VERIFIED") {
        setNeedsVerification(true);
      }
      setError(respData?.message || "Invalid email or password. Please try again.");
    }
  };

  const handleResendVerification = async () => {
    try {
      const { data } = await axiosInstance.post("/api/auth/resend-verification", {
        email: formData.email,
      });
      setResendInfo({
        message: data.message,
        token: data.verificationToken,
      });
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setResendInfo({ message: msg || "Could not resend verification link." });
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-secondary px-4 py-8">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <div className="w-12 h-12 bg-gradient-to-br from-primary to-accent rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-lg">AI</span>
          </div>
        </div>

        <Card className="p-5 sm:p-8 border border-border/50 shadow-lg">
          <div className="mb-6">
            <h1 className="text-3xl font-bold text-foreground mb-2 text-center">
              Welcome Back
            </h1>
            <p className="text-center text-muted-foreground text-sm">
              Sign in to continue your interview practice
            </p>
          </div>

          {reason === "session_revoked" && (
            <div className="mb-4 p-3 bg-orange-500/10 text-orange-600 dark:text-orange-400 rounded-lg text-xs border border-orange-500/25">
              Your previous session was closed because you signed in from another
              device or revoked the session.
            </div>
          )}

          {reason === "suspended" && (
            <div className="mb-4 p-3 bg-destructive/10 text-destructive rounded-lg text-xs border border-destructive/20">
              Your account has been suspended by an administrator.
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 bg-destructive/10 text-destructive rounded-lg text-xs border border-destructive/20 space-y-2">
              <p>{error}</p>
              {needsVerification && formData.email && (
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  className="underline font-semibold text-primary block"
                >
                  Resend verification link
                </button>
              )}
            </div>
          )}

          {resendInfo && (
            <div className="mb-5 p-3.5 bg-primary/5 border border-primary/20 rounded-lg text-xs space-y-2">
              <p className="text-foreground">{resendInfo.message}</p>
              {resendInfo.token && (
                <Link
                  href={`/verify-email?token=${encodeURIComponent(resendInfo.token)}`}
                  className="text-primary font-semibold underline block"
                >
                  Click here to verify email →
                </Link>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-semibold mb-1.5 text-foreground"
              >
                Email Address
              </label>
              <Input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                required
                className="rounded-lg"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-sm font-semibold text-foreground"
                >
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-primary hover:underline font-medium"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                type="password"
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="••••••••"
                required
                className="rounded-lg"
              />
            </div>

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full bg-gradient-to-r from-primary to-accent hover:opacity-90 text-white font-semibold rounded-full py-2 mt-4"
            >
              {isLoading ? "Signing In..." : "Sign In"}
            </Button>
          </form>

          <div className="mt-6 text-center text-sm">
            <span className="text-muted-foreground">
              Don&apos;t have an account?{" "}
            </span>
            <Link
              href="/register"
              className="text-primary font-semibold hover:underline"
            >
              Create one
            </Link>
          </div>
        </Card>

        <p className="text-center text-xs text-muted-foreground mt-6">
          Protected by account lockout, session tracking & RBAC
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <LoginForm />
    </Suspense>
  );
}
