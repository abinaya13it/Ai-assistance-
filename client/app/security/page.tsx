"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  evaluatePasswordChecks,
  PasswordStrengthMeter,
} from "@/components/PasswordStrengthMeter";
import { useAuth } from "@/hooks/useAuth";
import axiosInstance from "@/lib/axios";

interface ActiveSession {
  sessionId: string;
  deviceLabel: string;
  ipAddress: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}

interface LoginEntry {
  timestamp: string;
  status: "success" | "failed" | "locked" | "blocked";
  ipAddress: string;
  deviceLabel: string;
  reason: string;
}

interface SecurityAlert {
  _id: string;
  type: string;
  severity: "low" | "medium" | "high" | "critical";
  title: string;
  message: string;
  ipAddress: string;
  deviceLabel: string;
  acknowledged: boolean;
  createdAt: string;
}

export default function SecurityCenterPage() {
  const { refreshUser, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginEntry[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [policyStatus, setPolicyStatus] = useState<{
    passwordAgeDays: number;
    passwordMaxAgeDays: number;
    daysUntilExpiry: number;
    mustChangePassword: boolean;
  } | null>(null);
  const [securityPolicy, setSecurityPolicy] = useState<{
    preventDuplicateSessions?: boolean;
    maxFailedLoginAttempts?: number;
    lockoutDurationMinutes?: number;
  }>({});

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [changingPw, setChangingPw] = useState(false);

  const loadOverview = async () => {
    try {
      setLoading(true);
      const { data } = await axiosInstance.get("/api/auth/security");
      setActiveSessions(data.activeSessions || []);
      setLoginHistory(data.loginHistory || []);
      setAlerts(data.securityAlerts || []);
      setPolicyStatus(data.passwordPolicyStatus || null);
      setSecurityPolicy(data.securityPolicy || {});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const handleRevokeSession = async (sessionId: string) => {
    const { data } = await axiosInstance.delete(`/api/auth/sessions/${sessionId}`);
    if (data.revokedCurrent) {
      await logout();
      return;
    }
    await loadOverview();
  };

  const handleRevokeOthers = async () => {
    await axiosInstance.post("/api/auth/sessions/revoke-others");
    await loadOverview();
  };

  const handleAckAlert = async (alertId: string) => {
    const { data } = await axiosInstance.post(
      `/api/auth/security/alerts/${alertId}/acknowledge`,
    );
    setAlerts(data.securityAlerts || []);
    await refreshUser();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg("");
    setPwErr("");
    if (evaluatePasswordChecks(newPassword).some((c) => !c.ok)) {
      setPwErr("New password does not meet strength requirements.");
      return;
    }
    try {
      setChangingPw(true);
      const { data } = await axiosInstance.post("/api/auth/change-password", {
        currentPassword,
        newPassword,
      });
      setPwMsg(data.message || "Password updated.");
      setCurrentPassword("");
      setNewPassword("");
      await loadOverview();
      await refreshUser();
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setPwErr(msg || "Failed to change password.");
    } finally {
      setChangingPw(false);
    }
  };

  const severityBadge: Record<string, string> = {
    critical: "bg-red-500/15 text-red-600 border-red-500/30",
    high: "bg-orange-500/15 text-orange-600 border-orange-500/30",
    medium: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30",
    low: "bg-blue-500/15 text-blue-600 border-blue-500/30",
  };

  return (
    <ProtectedRoute requiredPermissions={["security:manage_own"]}>
      <div className="min-h-screen bg-background">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div>
            <h1 className="text-3xl font-black text-foreground">
              🔐 Enterprise Security Center
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Manage active sessions, inspect login history, acknowledge security
              alerts, and enforce password policies
            </p>
          </div>

          {policyStatus?.mustChangePassword && (
            <Card className="p-4 border border-orange-500/40 bg-orange-500/10">
              <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                ⚠️ Password update required: Your password has expired or been
                flagged for rotation. Update it below.
              </p>
            </Card>
          )}

          {loading ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Loading security telemetry…
            </Card>
          ) : (
            <>
              {/* Policy Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="p-4 border border-border/50">
                  <p className="text-xs text-muted-foreground">Single-Device Mode</p>
                  <p className="text-lg font-bold text-foreground mt-1">
                    {securityPolicy.preventDuplicateSessions
                      ? "Enforced (Active)"
                      : "Multi-Device Allowed"}
                  </p>
                </Card>
                <Card className="p-4 border border-border/50">
                  <p className="text-xs text-muted-foreground">Lockout Protection</p>
                  <p className="text-lg font-bold text-foreground mt-1">
                    {securityPolicy.maxFailedLoginAttempts || 5} fails →{" "}
                    {securityPolicy.lockoutDurationMinutes || 15}m lock
                  </p>
                </Card>
                <Card className="p-4 border border-border/50">
                  <p className="text-xs text-muted-foreground">Password Rotation</p>
                  <p className="text-lg font-bold text-foreground mt-1">
                    {policyStatus
                      ? `${policyStatus.daysUntilExpiry} days left (${policyStatus.passwordMaxAgeDays}d policy)`
                      : "90d policy"}
                  </p>
                </Card>
              </div>

              {/* Active Sessions + Change Password */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="p-5 border border-border/50 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-foreground">
                      💻 Active Sessions ({activeSessions.length})
                    </h2>
                    {activeSessions.length > 1 && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleRevokeOthers()}
                        className="rounded-full text-xs"
                      >
                        Revoke All Others
                      </Button>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {activeSessions.map((s) => (
                      <div
                        key={s.sessionId}
                        className="p-3 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-semibold text-foreground truncate">
                              {s.deviceLabel}
                            </p>
                            {s.isCurrent && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-500/10 text-green-600 border border-green-500/25 font-semibold">
                                Current
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            IP: {s.ipAddress} · Last active{" "}
                            {new Date(s.lastActiveAt).toLocaleString()}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleRevokeSession(s.sessionId)}
                          className="rounded-full text-xs text-destructive border-destructive/30 hover:bg-destructive/10"
                        >
                          Revoke
                        </Button>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="p-5 border border-border/50 space-y-4">
                  <h2 className="text-sm font-bold text-foreground">
                    🔑 Update Password (Policy Enforced)
                  </h2>
                  {pwErr && (
                    <p className="text-xs p-2.5 rounded-lg bg-destructive/10 text-destructive border border-destructive/20">
                      {pwErr}
                    </p>
                  )}
                  {pwMsg && (
                    <p className="text-xs p-2.5 rounded-lg bg-green-500/10 text-green-600 border border-green-500/25">
                      {pwMsg}
                    </p>
                  )}
                  <form onSubmit={handleChangePassword} className="space-y-3">
                    <div>
                      <label className="text-xs font-semibold block mb-1">
                        Current Password
                      </label>
                      <Input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold block mb-1">
                        New Password (cannot reuse last 3)
                      </label>
                      <Input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                      />
                      <PasswordStrengthMeter password={newPassword} />
                    </div>
                    <Button
                      type="submit"
                      disabled={changingPw}
                      className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs"
                    >
                      {changingPw ? "Updating…" : "Update Password"}
                    </Button>
                  </form>
                </Card>
              </div>

              {/* Security Alerts */}
              <Card className="p-5 border border-border/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-foreground">
                    🚨 Security Alerts ({alerts.filter((a) => !a.acknowledged).length} unread)
                  </h2>
                  {alerts.some((a) => !a.acknowledged) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleAckAlert("all")}
                      className="rounded-full text-xs"
                    >
                      Acknowledge All
                    </Button>
                  )}
                </div>
                {alerts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No security alerts recorded.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {alerts.slice(0, 12).map((a) => (
                      <div
                        key={a._id}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          a.acknowledged
                            ? "border-border/40 bg-muted/10 opacity-75"
                            : "border-primary/30 bg-primary/5"
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                severityBadge[a.severity] || severityBadge.medium
                              }`}
                            >
                              {a.severity}
                            </span>
                            <p className="text-xs font-bold text-foreground">
                              {a.title}
                            </p>
                            <span className="text-[11px] text-muted-foreground">
                              {new Date(a.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">{a.message}</p>
                        </div>
                        {!a.acknowledged && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void handleAckAlert(a._id)}
                            className="text-xs rounded-full"
                          >
                            Acknowledge
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* Login History */}
              <Card className="p-5 border border-border/50 space-y-3">
                <h2 className="text-sm font-bold text-foreground">
                  📜 Login Activity History
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/50 text-left text-muted-foreground">
                        <th className="py-2 pr-3">Timestamp</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Device</th>
                        <th className="py-2 pr-3">IP Address</th>
                        <th className="py-2">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loginHistory.slice(0, 20).map((entry, idx) => (
                        <tr key={idx} className="border-b border-border/30">
                          <td className="py-2 pr-3 whitespace-nowrap">
                            {new Date(entry.timestamp).toLocaleString()}
                          </td>
                          <td className="py-2 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                entry.status === "success"
                                  ? "bg-green-500/10 text-green-600"
                                  : "bg-destructive/10 text-destructive"
                              }`}
                            >
                              {entry.status}
                            </span>
                          </td>
                          <td className="py-2 pr-3">{entry.deviceLabel}</td>
                          <td className="py-2 pr-3 font-mono">{entry.ipAddress}</td>
                          <td className="py-2 text-muted-foreground">{entry.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
