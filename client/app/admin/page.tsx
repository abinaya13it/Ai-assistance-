"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { hasPermission } from "@/lib/auth";
import axiosInstance from "@/lib/axios";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  customPermissions: string[];
  effectivePermissions: string[];
  isActive: boolean;
  isEmailVerified: boolean;
  isLocked: boolean;
  failedLoginAttempts: number;
  lastLoginAt?: string;
  interviewCount: number;
  avgScore: number;
}

interface AuditEntry {
  _id: string;
  actorEmail: string;
  actorRole: string;
  category: string;
  action: string;
  targetId: string;
  ipAddress: string;
  deviceLabel: string;
  createdAt: string;
}

interface SecuritySettings {
  requireEmailVerification: boolean;
  preventDuplicateSessions: boolean;
  maxFailedLoginAttempts: number;
  lockoutDurationMinutes: number;
  passwordMaxAgeDays: number;
}

export default function AdminConsolePage() {
  const { user } = useAuth();
  const canManageUsers = hasPermission(user, "admin:users_manage");
  const canReadActivity = hasPermission(user, "admin:activity_read");
  const canManageSettings = hasPermission(user, "admin:settings_manage");

  const [tab, setTab] = useState<"users" | "activity" | "settings">("users");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<string[]>(["student", "mentor", "admin"]);
  const [allPermissions, setAllPermissions] = useState<string[]>([]);

  const [activityCategory, setActivityCategory] = useState("ALL");
  const [summary, setSummary] = useState<{
    totalUsers: number;
    activeSessions: number;
    totalInterviews: number;
    roles: Record<string, number>;
  } | null>(null);
  const [logs, setLogs] = useState<AuditEntry[]>([]);

  const [platformName, setPlatformName] = useState("MockInterview AI");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [security, setSecurity] = useState<SecuritySettings>({
    requireEmailVerification: true,
    preventDuplicateSessions: true,
    maxFailedLoginAttempts: 5,
    lockoutDurationMinutes: 15,
    passwordMaxAgeDays: 90,
  });
  const [rolePermissions, setRolePermissions] = useState<
    Record<string, string[]>
  >({});
  const [newRoleName, setNewRoleName] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const loadUsers = async () => {
    if (!canManageUsers) return;
    const { data } = await axiosInstance.get("/api/admin/users");
    setUsers(data.users || []);
    setRoles(data.roles || ["student", "mentor", "admin"]);
    setAllPermissions(data.allPermissions || []);
  };

  const loadActivity = async (cat = activityCategory) => {
    if (!canReadActivity) return;
    const { data } = await axiosInstance.get(
      `/api/admin/activity?category=${encodeURIComponent(cat)}`,
    );
    setSummary(data.summary || null);
    setLogs(data.logs || []);
  };

  const loadSettings = async () => {
    if (!canManageSettings) return;
    const { data } = await axiosInstance.get("/api/admin/settings");
    if (data.settings) {
      setPlatformName(data.settings.platformName || "MockInterview AI");
      setMaintenanceMode(Boolean(data.settings.maintenanceMode));
      setSecurity(data.settings.security);
      setRolePermissions(data.settings.rolePermissions || {});
    }
    setAllPermissions(data.allPermissions || []);
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const tasks: Promise<void>[] = [];
        if (canManageUsers) {
          tasks.push(
            axiosInstance.get("/api/admin/users").then(({ data }) => {
              if (!active) return;
              setUsers(data.users || []);
              setRoles(data.roles || ["student", "mentor", "admin"]);
              setAllPermissions(data.allPermissions || []);
            }),
          );
        }
        if (canReadActivity) {
          tasks.push(
            axiosInstance.get("/api/admin/activity?category=ALL").then(({ data }) => {
              if (!active) return;
              setSummary(data.summary || null);
              setLogs(data.logs || []);
            }),
          );
        }
        if (canManageSettings) {
          tasks.push(
            axiosInstance.get("/api/admin/settings").then(({ data }) => {
              if (!active) return;
              if (data.settings) {
                setPlatformName(data.settings.platformName || "MockInterview AI");
                setMaintenanceMode(Boolean(data.settings.maintenanceMode));
                setSecurity(data.settings.security);
                setRolePermissions(data.settings.rolePermissions || {});
              }
              setAllPermissions(data.allPermissions || []);
            }),
          );
        }
        await Promise.all(tasks);
      } catch {
        // errors handled by individual actions
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [canManageUsers, canReadActivity, canManageSettings]);

  const updateUser = async (userId: string, body: Record<string, unknown>) => {
    try {
      setErrorMsg("");
      setStatusMsg("");
      await axiosInstance.patch(`/api/admin/users/${userId}`, body);
      setStatusMsg("User access updated.");
      await loadUsers();
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setErrorMsg(msg || "Failed to update user.");
    }
  };

  const saveSettings = async () => {
    try {
      setErrorMsg("");
      setStatusMsg("");
      await axiosInstance.put("/api/admin/settings", {
        platformName,
        maintenanceMode,
        security,
      });
      setStatusMsg("System security settings saved.");
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setErrorMsg(msg || "Failed to save settings.");
    }
  };

  const toggleRolePerm = async (roleName: string, perm: string) => {
    const current = rolePermissions[roleName] || [];
    const next = current.includes(perm)
      ? current.filter((p) => p !== perm)
      : [...current, perm];
    const { data } = await axiosInstance.put("/api/admin/roles", {
      roleName,
      permissions: next,
    });
    setRolePermissions(data.rolePermissions || {});
    setStatusMsg(`Updated permissions for role "${roleName}".`);
  };

  const createCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    const { data } = await axiosInstance.put("/api/admin/roles", {
      roleName: newRoleName.trim(),
      permissions: ["security:manage_own"],
    });
    setRolePermissions(data.rolePermissions || {});
    setNewRoleName("");
    await loadUsers();
    setStatusMsg("Custom role created.");
  };

  return (
    <ProtectedRoute
      requiredPermissions={[
        "admin:users_manage",
        "admin:activity_read",
        "admin:settings_manage",
      ]}
    >
      <div className="min-h-screen bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div>
            <h1 className="text-3xl font-black text-foreground">
              🛠️ Administrator Console
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Manage users & RBAC permissions, monitor security/platform
              activity, and configure enterprise policies
            </p>
          </div>

          {summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card className="p-4 border border-border/50">
                <p className="text-xs text-muted-foreground">Total Users</p>
                <p className="text-2xl font-black text-foreground mt-1">
                  {summary.totalUsers}
                </p>
              </Card>
              <Card className="p-4 border border-border/50">
                <p className="text-xs text-muted-foreground">Active Sessions</p>
                <p className="text-2xl font-black text-primary mt-1">
                  {summary.activeSessions}
                </p>
              </Card>
              <Card className="p-4 border border-border/50">
                <p className="text-xs text-muted-foreground">Completed Interviews</p>
                <p className="text-2xl font-black text-foreground mt-1">
                  {summary.totalInterviews}
                </p>
              </Card>
              <Card className="p-4 border border-border/50">
                <p className="text-xs text-muted-foreground">Roles Distribution</p>
                <p className="text-xs font-semibold text-foreground mt-2">
                  {Object.entries(summary.roles)
                    .map(([r, c]) => `${r}: ${c}`)
                    .join(" · ") || "—"}
                </p>
              </Card>
            </div>
          )}

          {errorMsg && (
            <Card className="p-3 border border-destructive/30 bg-destructive/10 text-xs text-destructive">
              ⚠️ {errorMsg}
            </Card>
          )}
          {statusMsg && (
            <Card className="p-3 border border-green-500/30 bg-green-500/10 text-xs text-green-600">
              ✅ {statusMsg}
            </Card>
          )}

          <div className="flex items-center gap-1 border-b border-border/50">
            {canManageUsers && (
              <button
                onClick={() => setTab("users")}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
                  tab === "users"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                👥 Users & Roles
              </button>
            )}
            {canReadActivity && (
              <button
                onClick={() => setTab("activity")}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
                  tab === "activity"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                📊 Platform Activity
              </button>
            )}
            {canManageSettings && (
              <button
                onClick={() => setTab("settings")}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
                  tab === "settings"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                ⚙️ Settings & RBAC Matrix
              </button>
            )}
          </div>

          {tab === "users" && canManageUsers && (
            <Card className="p-5 border border-border/50 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border/50 text-left text-muted-foreground">
                    <th className="py-2 pr-3">User</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Interviews</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-border/30">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-foreground">{u.name}</p>
                        <p className="text-[11px] text-muted-foreground">{u.email}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          value={u.role}
                          onChange={(e) =>
                            void updateUser(u.id, { role: e.target.value })
                          }
                          className="border border-border rounded px-2 py-1 bg-background text-xs uppercase font-semibold"
                        >
                          {roles.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pr-3 space-x-1">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            u.isActive
                              ? "bg-green-500/10 text-green-600"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {u.isActive ? "Active" : "Suspended"}
                        </span>
                        {!u.isEmailVerified && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-orange-500/10 text-orange-600">
                            Unverified
                          </span>
                        )}
                        {u.isLocked && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-500/10 text-red-600">
                            Locked
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {u.interviewCount} ({u.avgScore}%)
                      </td>
                      <td className="py-3 flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void updateUser(u.id, { isActive: !u.isActive })
                          }
                          className="rounded-full text-[11px] h-7"
                        >
                          {u.isActive ? "Suspend" : "Activate"}
                        </Button>
                        {u.isLocked && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void updateUser(u.id, { unlock: true })}
                            className="rounded-full text-[11px] h-7"
                          >
                            Unlock
                          </Button>
                        )}
                        {!u.isEmailVerified && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void updateUser(u.id, { isEmailVerified: true })
                            }
                            className="rounded-full text-[11px] h-7"
                          >
                            Verify Email
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {tab === "activity" && canReadActivity && (
            <Card className="p-5 border border-border/50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-foreground">
                  Audit & Security Event Stream
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {["ALL", "AUTH", "SECURITY", "RBAC_DENIED", "INTERVIEW", "MENTOR", "ADMIN"].map(
                    (cat) => (
                      <button
                        key={cat}
                        onClick={() => {
                          setActivityCategory(cat);
                          void loadActivity(cat);
                        }}
                        className={`text-[11px] px-2.5 py-1 rounded-full border ${
                          activityCategory === cat
                            ? "bg-primary text-primary-foreground border-primary"
                            : "border-border/60 text-muted-foreground"
                        }`}
                      >
                        {cat}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground">
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Actor</th>
                      <th className="py-2">Device / IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log._id} className="border-b border-border/30">
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2 pr-3 font-semibold">{log.category}</td>
                        <td className="py-2 pr-3">{log.action}</td>
                        <td className="py-2 pr-3">
                          {log.actorEmail || "system"}{" "}
                          {log.actorRole ? `(${log.actorRole})` : ""}
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {log.deviceLabel} · {log.ipAddress}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === "settings" && canManageSettings && (
            <div className="space-y-6">
              <Card className="p-5 border border-border/50 space-y-4">
                <h2 className="text-sm font-bold text-foreground">
                  Enterprise Authentication & Security Policies
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="font-semibold block mb-1">
                      Max Failed Login Attempts
                    </label>
                    <Input
                      type="number"
                      min={3}
                      max={15}
                      value={security.maxFailedLoginAttempts}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          maxFailedLoginAttempts: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">
                      Lockout Duration (Minutes)
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={120}
                      value={security.lockoutDurationMinutes}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          lockoutDurationMinutes: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">
                      Password Max Age (Days)
                    </label>
                    <Input
                      type="number"
                      min={7}
                      max={365}
                      value={security.passwordMaxAgeDays}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          passwordMaxAgeDays: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 text-xs pt-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={security.requireEmailVerification}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          requireEmailVerification: e.target.checked,
                        })
                      }
                    />
                    Require Email Verification
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={security.preventDuplicateSessions}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          preventDuplicateSessions: e.target.checked,
                        })
                      }
                    />
                    Prevent Duplicate Multi-Device Sessions
                  </label>
                </div>

                <Button
                  onClick={() => void saveSettings()}
                  className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs"
                >
                  Save Security Settings
                </Button>
              </Card>

              <Card className="p-5 border border-border/50 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-foreground">
                      Scalable Role-Permission Matrix
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Customize permissions per role or register new roles dynamically
                    </p>
                  </div>
                  <form onSubmit={createCustomRole} className="flex gap-2">
                    <Input
                      value={newRoleName}
                      onChange={(e) => setNewRoleName(e.target.value)}
                      placeholder="New role (e.g. reviewer)"
                      className="text-xs w-48"
                    />
                    <Button type="submit" size="sm" variant="outline" className="text-xs rounded-full">
                      Add Role
                    </Button>
                  </form>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/50 text-left text-muted-foreground">
                        <th className="py-2 pr-4">Permission</th>
                        {Object.keys(rolePermissions).map((r) => (
                          <th key={r} className="py-2 px-3 uppercase">
                            {r}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {allPermissions.map((perm) => (
                        <tr key={perm} className="border-b border-border/30">
                          <td className="py-2 pr-4 font-mono text-[11px]">{perm}</td>
                          {Object.keys(rolePermissions).map((r) => (
                            <td key={r} className="py-2 px-3">
                              <input
                                type="checkbox"
                                checked={(rolePermissions[r] || []).includes(perm)}
                                onChange={() => void toggleRolePerm(r, perm)}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
