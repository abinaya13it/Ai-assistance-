"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import axiosInstance from "@/lib/axios";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get("token") || "";

  const [token, setToken] = useState(initialToken);
  const [status, setStatus] = useState<"idle" | "verifying" | "success" | "error">(
    initialToken ? "verifying" : "idle",
  );
  const [message, setMessage] = useState("");

  const verify = async (tok: string) => {
    if (!tok.trim()) return;
    try {
      setStatus("verifying");
      const { data } = await axiosInstance.post("/api/auth/verify-email", {
        token: tok.trim(),
      });
      setStatus("success");
      setMessage(data.message || "Email verified successfully.");
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setStatus("error");
      setMessage(msg || "Verification token is invalid or expired.");
    }
  };

  useEffect(() => {
    if (!initialToken) return;
    let active = true;
    axiosInstance
      .post("/api/auth/verify-email", { token: initialToken.trim() })
      .then(({ data }) => {
        if (!active) return;
        setStatus("success");
        setMessage(data.message || "Email verified successfully.");
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = (
          err as { response?: { data?: { message?: string } } }
        )?.response?.data?.message;
        setStatus("error");
        setMessage(msg || "Verification token is invalid or expired.");
      });
    return () => {
      active = false;
    };
  }, [initialToken]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="max-w-md w-full p-5 sm:p-8 border border-border/60 space-y-4 text-center">
        <div className="text-4xl">
          {status === "success" ? "✅" : status === "error" ? "⚠️" : "📧"}
        </div>
        <h1 className="text-2xl font-bold text-foreground">Email Verification</h1>

        {status === "verifying" && (
          <p className="text-sm text-muted-foreground">Verifying your token…</p>
        )}

        {message && (
          <p
            className={`text-xs p-3 rounded-lg border ${
              status === "success"
                ? "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/25"
                : "bg-destructive/10 text-destructive border-destructive/20"
            }`}
          >
            {message}
          </p>
        )}

        {status !== "success" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify(token);
            }}
            className="space-y-3 text-left"
          >
            <label className="text-xs font-semibold text-foreground block">
              Verification Token
            </label>
            <Input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste verification token"
              required
            />
            <Button
              type="submit"
              className="w-full rounded-full bg-gradient-to-r from-primary to-accent text-white"
            >
              Verify Email
            </Button>
          </form>
        )}

        <Link href="/login" className="block pt-2">
          <Button variant="outline" className="w-full rounded-full text-xs">
            Continue to Sign In
          </Button>
        </Link>
      </Card>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
