"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  evaluatePasswordChecks,
  PasswordStrengthMeter,
} from "@/components/PasswordStrengthMeter";
import { RegisterResult } from "@/context/Authcontext";
import { useAuth } from "@/hooks/useAuth";
import Link from "next/link";
import React, { useState } from "react";

export default function RegisterPage() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
  });
  const { register, isLoading } = useAuth();
  const [error, setError] = useState("");
  const [verificationInfo, setVerificationInfo] =
    useState<RegisterResult | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const checks = evaluatePasswordChecks(formData.password);
    if (checks.some((c) => !c.ok)) {
      setError("Please satisfy all password strength requirements before continuing.");
      return;
    }

    try {
      const result = await register(
        formData.name,
        formData.email,
        formData.password,
      );
      if (result?.requiresVerification) {
        setVerificationInfo(result);
      }
    } catch (err: unknown) {
      const apiMessage = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(apiMessage || "Failed to create account. Please try again.");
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
          {verificationInfo ? (
            <div className="space-y-4 text-center">
              <div className="text-4xl">📧</div>
              <h1 className="text-2xl font-bold text-foreground">
                Verify Your Email
              </h1>
              <p className="text-sm text-muted-foreground">
                We created your account for{" "}
                <span className="font-semibold text-foreground">
                  {verificationInfo.email}
                </span>
                . Verify your email address before signing in.
              </p>

              {verificationInfo.verificationToken && (
                <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 text-left space-y-2">
                  <p className="text-xs font-semibold text-primary">
                    Development Mode Verification Link
                  </p>
                  <p className="text-[11px] text-muted-foreground break-all">
                    {verificationInfo.verificationUrl}
                  </p>
                  <Link
                    href={`/verify-email?token=${encodeURIComponent(verificationInfo.verificationToken)}`}
                    className="block"
                  >
                    <Button className="w-full rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs">
                      Verify Email Now →
                    </Button>
                  </Link>
                </div>
              )}

              <Link href="/login" className="block pt-2">
                <Button variant="outline" className="w-full rounded-full text-xs">
                  Go to Sign In
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <h1 className="text-3xl font-bold text-foreground mb-2 text-center">
                  Get Started
                </h1>
                <p className="text-center text-muted-foreground text-sm">
                  Create your secured account to begin practicing
                </p>
              </div>

              {error && (
                <div className="mb-5 p-3.5 bg-destructive/10 text-destructive rounded-lg text-xs border border-destructive/20">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="name"
                    className="block text-sm font-semibold mb-1.5 text-foreground"
                  >
                    Full Name
                  </label>
                  <Input
                    type="text"
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="John Doe"
                    required
                    className="rounded-lg"
                  />
                </div>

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
                  <label
                    htmlFor="password"
                    className="block text-sm font-semibold mb-1.5 text-foreground"
                  >
                    Password
                  </label>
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
                  <PasswordStrengthMeter password={formData.password} />
                </div>

                <Button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-gradient-to-r from-primary to-accent hover:opacity-90 text-white font-semibold rounded-full py-2 mt-4"
                >
                  {isLoading ? "Creating Account..." : "Sign Up"}
                </Button>
              </form>

              <div className="mt-6 text-center text-sm">
                <span className="text-muted-foreground">
                  Already have an account?{" "}
                </span>
                <Link
                  href="/login"
                  className="text-primary font-semibold hover:underline"
                >
                  Sign in
                </Link>
              </div>
            </>
          )}
        </Card>

        <p className="text-center text-xs text-muted-foreground mt-6">
          Protected by email verification, strong passwords & RBAC
        </p>
      </div>
    </div>
  );
}
