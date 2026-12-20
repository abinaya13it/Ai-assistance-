"use client";

import { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import axiosInstance from "@/lib/axios";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    setResetToken("");
    try {
      const { data } = await axiosInstance.post("/api/auth/forgot-password", {
        email,
      });
      setMessage(data.message);
      if (data.resetToken) setResetToken(data.resetToken);
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Failed to request password reset.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="max-w-md w-full p-5 sm:p-8 border border-border/60 space-y-4">
        <div className="text-center">
          <div className="text-3xl mb-2">🔑</div>
          <h1 className="text-2xl font-bold text-foreground">Reset Password</h1>
          <p className="text-xs text-muted-foreground mt-1">
            Generate a time-limited token (15 minutes) to reset your password
          </p>
        </div>

        {error && (
          <p className="text-xs p-3 rounded-lg bg-destructive/10 text-destructive border border-destructive/20">
            {error}
          </p>
        )}

        {message && (
          <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 text-xs space-y-2">
            <p className="text-foreground">{message}</p>
            {resetToken && (
              <Link
                href={`/reset-password?token=${encodeURIComponent(resetToken)}`}
                className="block"
              >
                <Button className="w-full rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs">
                  Proceed to Reset Password →
                </Button>
              </Link>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-foreground block mb-1.5">
              Account Email
            </label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>
          <Button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-gradient-to-r from-primary to-accent text-white"
          >
            {loading ? "Generating Token…" : "Request Reset Token"}
          </Button>
        </form>

        <div className="text-center text-xs">
          <Link href="/login" className="text-primary hover:underline">
            Back to Sign In
          </Link>
        </div>
      </Card>
    </div>
  );
}
