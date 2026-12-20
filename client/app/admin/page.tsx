"use client";

import { useCallback, useEffect, useState } from "react";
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

interface MentorAssignmentItem {
  _id: string;
  mentorId: { _id: string; name: string; email: string };
  studentId: { _id: string; name: string; email: string };
  createdAt: string;
}

interface CompanyProfileItem {
  _id: string;
  name: string;
  type: "Product-Based" | "Service-Based" | "Startup";
  defaultDifficulty: "Easy" | "Medium" | "Hard";
  passingBar: number;
  style: string;
  questionPatterns: string[];
  evaluationCriteria: string[];
  isActive: boolean;
}

interface ArenaChallengeAdmin {
  _id: string;
  title: string;
  category: string;
  type: string;
  isActive: boolean;
  endsAt: string;
}

function getErr(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data
      ?.message || fallback
  );
}

export default function AdminConsolePage() {
  const { user } = useAuth();
  const canManageUsers = hasPermission(user, "admin:users_manage");
  const canReadActivity = hasPermission(user, "admin:activity_read");
  const canManageSettings = hasPermission(user, "admin:settings_manage");
  const canManageArena = hasPermission(user, "arena:manage");

  const [tab, setTab] = useState<
    "users" | "mentors" | "companies" | "arena" | "activity" | "settings"
  >("users");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<string[]>(["student", "mentor", "admin"]);
  const [allPermissions, setAllPermissions] = useState<string[]>([]);

  const [assignments, setAssignments] = useState<MentorAssignmentItem[]>([]);
  const [assignMentorId, setAssignMentorId] = useState("");
  const [assignStudentId, setAssignStudentId] = useState("");

  const [companies, setCompanies] = useState<CompanyProfileItem[]>([]);
  const [newCompany, setNewCompany] = useState({
    name: "",
    type: "Product-Based" as CompanyProfileItem["type"],
    defaultDifficulty: "Medium" as CompanyProfileItem["defaultDifficulty"],
    passingBar: 75,
    style: "",
    questionPatterns: "System design, Problem solving",
    evaluationCriteria: "Clarity, Correctness",
  });

  const [arenaChallenges, setArenaChallenges] = useState<ArenaChallengeAdmin[]>([]);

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

  const loadUsers = useCallback(async () => {
    if (!canManageUsers) return;
    const [uRes, mRes] = await Promise.all([
      axiosInstance.get("/api/admin/users"),
      axiosInstance.get("/api/admin/mentor-assignments"),
    ]);
    setUsers(uRes.data.users || []);
    setRoles(uRes.data.roles || ["student", "mentor", "admin"]);
    setAllPermissions(uRes.data.allPermissions || []);
    setAssignments(mRes.data.assignments || []);
  }, [canManageUsers]);

  const loadActivity = useCallback(
    async (cat = activityCategory) => {
      if (!canReadActivity) return;
      const { data } = await axiosInstance.get(
        `/api/admin/activity?category=${encodeURIComponent(cat)}`,
      );
      setSummary(data.summary || null);
      setLogs(data.logs || []);
    },
    [activityCategory, canReadActivity],
  );

  const loadCompanies = useCallback(async () => {
    if (!canManageSettings) return;
    const { data } = await axiosInstance.get("/api/admin/companies");
    setCompanies(data.companies || []);
  }, [canManageSettings]);

  const loadArena = useCallback(async () => {
    if (!canManageArena) return;
    const { data } = await axiosInstance.get("/api/arena/admin/challenges");
    setArenaChallenges(data.challenges || []);
  }, [canManageArena]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const tasks: Promise<void>[] = [];
        if (canManageUsers) {
          tasks.push(
            Promise.all([
              axiosInstance.get("/api/admin/users"),
              axiosInstance.get("/api/admin/mentor-assignments"),
            ]).then(([uRes, mRes]) => {
              if (!active) return;
              setUsers(uRes.data.users || []);
              setRoles(uRes.data.roles || ["student", "mentor", "admin"]);
              setAllPermissions(uRes.data.allPermissions || []);
              setAssignments(mRes.data.assignments || []);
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
            Promise.all([
              axiosInstance.get("/api/admin/settings"),
              axiosInstance.get("/api/admin/companies"),
            ]).then(([sRes, cRes]) => {
              if (!active) return;
              if (sRes.data.settings) {
                setPlatformName(
                  sRes.data.settings.platformName || "MockInterview AI",
                );
                setMaintenanceMode(Boolean(sRes.data.settings.maintenanceMode));
                setSecurity(sRes.data.settings.security);
                setRolePermissions(sRes.data.settings.rolePermissions || {});
              }
              setAllPermissions(sRes.data.allPermissions || []);
              setCompanies(cRes.data.companies || []);
            }),
          );
        }
        if (canManageArena) {
          tasks.push(
            axiosInstance.get("/api/arena/admin/challenges").then(({ data }) => {
              if (!active) return;
              setArenaChallenges(data.challenges || []);
            }),
          );
        }
        await Promise.all(tasks);
      } catch {
        // individual actions show errors
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [canManageUsers, canReadActivity, canManageSettings, canManageArena]);

  const updateUser = async (userId: string, body: Record<string, unknown>) => {
    try {
      setErrorMsg("");
      setStatusMsg("");
      await axiosInstance.patch(`/api/admin/users/${userId}`, body);
      setStatusMsg("User access updated.");
      await loadUsers();
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to update user."));
    }
  };

  const handleAssignMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignMentorId || !assignStudentId) return;
    try {
      setErrorMsg("");
      await axiosInstance.post("/api/admin/mentor-assignments", {
        mentorId: assignMentorId,
        studentId: assignStudentId,
      });
      setStatusMsg("Mentor assigned to student.");
      await loadUsers();
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to assign mentor."));
    }
  };

  const handleRemoveAssignment = async (id: string) => {
    try {
      await axiosInstance.delete(`/api/admin/mentor-assignments/${id}`);
      setStatusMsg("Mentor assignment removed.");
      await loadUsers();
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to remove assignment."));
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setErrorMsg("");
      await axiosInstance.post("/api/admin/companies", {
        name: newCompany.name,
        type: newCompany.type,
        defaultDifficulty: newCompany.defaultDifficulty,
        passingBar: Number(newCompany.passingBar),
        style: newCompany.style,
        questionPatterns: newCompany.questionPatterns
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        evaluationCriteria: newCompany.evaluationCriteria
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setNewCompany({
        name: "",
        type: "Product-Based",
        defaultDifficulty: "Medium",
        passingBar: 75,
        style: "",
        questionPatterns: "System design, Problem solving",
        evaluationCriteria: "Clarity, Correctness",
      });
      setStatusMsg("Company profile created.");
      await loadCompanies();
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to create company profile."));
    }
  };

  const handleToggleCompany = async (c: CompanyProfileItem) => {
    try {
      await axiosInstance.put(`/api/admin/companies/${c._id}`, {
        name: c.name,
        type: c.type,
        defaultDifficulty: c.defaultDifficulty,
        passingBar: c.passingBar,
        style: c.style,
        questionPatterns: c.questionPatterns,
        evaluationCriteria: c.evaluationCriteria,
        isActive: !c.isActive,
      });
      await loadCompanies();
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to update company."));
    }
  };

  const handleDeleteCompany = async (id: string) => {
    try {
      await axiosInstance.delete(`/api/admin/companies/${id}`);
      await loadCompanies();
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to delete company."));
    }
  };

  const handleToggleChallenge = async (ch: ArenaChallengeAdmin) => {
    try {
      await axiosInstance.patch(`/api/arena/admin/challenges/${ch._id}`, {
        isActive: !ch.isActive,
      });
      await loadArena();
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to toggle challenge."));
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
      setErrorMsg(getErr(err, "Failed to save settings."));
    }
  };

  const toggleRolePerm = async (roleName: string, perm: string) => {
    try {
      setErrorMsg("");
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
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Cannot update role permissions."));
    }
  };

  const createCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    try {
      setErrorMsg("");
      const { data } = await axiosInstance.put("/api/admin/roles", {
        roleName: newRoleName.trim(),
        permissions: ["security:manage_own"],
      });
      setRolePermissions(data.rolePermissions || {});
      setNewRoleName("");
      await loadUsers();
      setStatusMsg("Custom role created.");
    } catch (err: unknown) {
      setErrorMsg(getErr(err, "Failed to create role."));
    }
  };

  const mentorsList = users.filter((u) => u.role === "mentor");
  const studentsList = users.filter((u) => u.role === "student");

  const tabs = [
    ...(canManageUsers ? [{ id: "users" as const, label: "👥 Users & Roles" }] : []),
    ...(canManageUsers ? [{ id: "mentors" as const, label: "🎓 Mentor Assignments" }] : []),
    ...(canManageSettings ? [{ id: "companies" as const, label: "🏢 Companies" }] : []),
    ...(canManageArena ? [{ id: "arena" as const, label: "🏆 Arena" }] : []),
    ...(canReadActivity ? [{ id: "activity" as const, label: "📊 Activity" }] : []),
    ...(canManageSettings ? [{ id: "settings" as const, label: "⚙️ Settings & RBAC" }] : []),
  ];

  return (
    <ProtectedRoute
      requiredPermissions={[
        "admin:users_manage",
        "admin:activity_read",
        "admin:settings_manage",
      ]}
    >
      <div className="min-h-screen bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-foreground">
              🛠️ Administrator Console
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Manage users & RBAC permissions, mentor assignments, company
              profiles, platform activity, and security policies
            </p>
          </div>

          {summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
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
                <p className="text-xs text-muted-foreground">
                  Completed Interviews
                </p>
                <p className="text-2xl font-black text-foreground mt-1">
                  {summary.totalInterviews}
                </p>
              </Card>
              <Card className="p-4 border border-border/50">
                <p className="text-xs text-muted-foreground">Roles</p>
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

          {/* Horizontally scrollable tab bar */}
          <div className="flex items-center gap-1 border-b border-border/50 overflow-x-auto no-scrollbar">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px whitespace-nowrap shrink-0 ${
                  tab === t.id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "users" && canManageUsers && (
            <Card className="p-4 sm:p-5 border border-border/50">
              {/* Mobile cards */}
              <div className="space-y-3 md:hidden">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{u.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {u.email}
                        </p>
                      </div>
                      <select
                        value={u.role}
                        onChange={(e) =>
                          void updateUser(u.id, { role: e.target.value })
                        }
                        className="border border-border rounded px-2 py-1 bg-background text-xs uppercase font-semibold shrink-0"
                      >
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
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
                      <span className="text-[11px] text-muted-foreground ml-auto">
                        {u.interviewCount} iv ({u.avgScore}%)
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void updateUser(u.id, { isActive: !u.isActive })
                        }
                        className="rounded-full text-[11px]"
                      >
                        {u.isActive ? "Suspend" : "Activate"}
                      </Button>
                      {u.isLocked && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void updateUser(u.id, { unlock: true })}
                          className="rounded-full text-[11px]"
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
                          className="rounded-full text-[11px]"
                        >
                          Verify Email
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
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
                          <p className="text-[11px] text-muted-foreground">
                            {u.email}
                          </p>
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
                        <td className="py-3 pr-3">
                          <div className="flex flex-wrap gap-1">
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
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          {u.interviewCount} ({u.avgScore}%)
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-1.5">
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
                                onClick={() =>
                                  void updateUser(u.id, { unlock: true })
                                }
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
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === "mentors" && canManageUsers && (
            <Card className="p-4 sm:p-5 border border-border/50 space-y-4">
              <h2 className="text-sm font-bold text-foreground">
                🎓 Mentor-to-Student Assignments
              </h2>
              <form
                onSubmit={handleAssignMentor}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
              >
                <select
                  value={assignMentorId}
                  onChange={(e) => setAssignMentorId(e.target.value)}
                  className="border border-border rounded-lg px-3 py-2 bg-background"
                  required
                >
                  <option value="">Select Mentor…</option>
                  {mentorsList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.email})
                    </option>
                  ))}
                </select>
                <select
                  value={assignStudentId}
                  onChange={(e) => setAssignStudentId(e.target.value)}
                  className="border border-border rounded-lg px-3 py-2 bg-background"
                  required
                >
                  <option value="">Select Student…</option>
                  {studentsList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.email})
                    </option>
                  ))}
                </select>
                <Button
                  type="submit"
                  className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs"
                >
                  Assign Student
                </Button>
              </form>

              <div className="space-y-2">
                {assignments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No mentor assignments yet. Mentors only see assigned
                    students unless granted interview:read_all.
                  </p>
                ) : (
                  assignments.map((a) => (
                    <div
                      key={a._id}
                      className="p-3 rounded-xl border border-border/50 bg-muted/20 flex items-center justify-between gap-2 text-xs"
                    >
                      <span>
                        <strong>{a.mentorId?.name}</strong> →{" "}
                        <strong>{a.studentId?.name}</strong> (
                        {a.studentId?.email})
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleRemoveAssignment(a._id)}
                        className="rounded-full text-[11px]"
                      >
                        Remove
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}

          {tab === "companies" && canManageSettings && (
            <div className="space-y-5">
              <Card className="p-4 sm:p-5 border border-border/50 space-y-4">
                <h2 className="text-sm font-bold text-foreground">
                  🏢 Add Company Interview Profile
                </h2>
                <form
                  onSubmit={handleCreateCompany}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
                >
                  <Input
                    value={newCompany.name}
                    onChange={(e) =>
                      setNewCompany({ ...newCompany, name: e.target.value })
                    }
                    placeholder="Company name"
                    required
                  />
                  <select
                    value={newCompany.type}
                    onChange={(e) =>
                      setNewCompany({
                        ...newCompany,
                        type: e.target.value as CompanyProfileItem["type"],
                      })
                    }
                    className="border border-border rounded-lg px-3 py-2 bg-background"
                  >
                    <option value="Product-Based">Product-Based</option>
                    <option value="Service-Based">Service-Based</option>
                    <option value="Startup">Startup</option>
                  </select>
                  <select
                    value={newCompany.defaultDifficulty}
                    onChange={(e) =>
                      setNewCompany({
                        ...newCompany,
                        defaultDifficulty: e.target
                          .value as CompanyProfileItem["defaultDifficulty"],
                      })
                    }
                    className="border border-border rounded-lg px-3 py-2 bg-background"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                  <Input
                    type="number"
                    min={40}
                    max={95}
                    value={newCompany.passingBar}
                    onChange={(e) =>
                      setNewCompany({
                        ...newCompany,
                        passingBar: Number(e.target.value),
                      })
                    }
                    placeholder="Passing bar %"
                  />
                  <Input
                    value={newCompany.style}
                    onChange={(e) =>
                      setNewCompany({ ...newCompany, style: e.target.value })
                    }
                    placeholder="Hiring style summary"
                    className="sm:col-span-2"
                    required
                  />
                  <Input
                    value={newCompany.questionPatterns}
                    onChange={(e) =>
                      setNewCompany({
                        ...newCompany,
                        questionPatterns: e.target.value,
                      })
                    }
                    placeholder="Patterns (comma-separated)"
                  />
                  <Button
                    type="submit"
                    className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs"
                  >
                    Add Company
                  </Button>
                </form>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {companies.map((c) => (
                  <Card key={c._id} className="p-4 border border-border/50 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-foreground">
                        {c.name} · {c.type}
                      </span>
                      <span className="text-muted-foreground">
                        {c.defaultDifficulty} · Bar {c.passingBar}%
                      </span>
                    </div>
                    <p className="text-muted-foreground">{c.style}</p>
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleToggleCompany(c)}
                        className="rounded-full text-[11px]"
                      >
                        {c.isActive ? "Disable" : "Enable"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDeleteCompany(c._id)}
                        className="rounded-full text-[11px] text-destructive"
                      >
                        Delete
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {tab === "arena" && canManageArena && (
            <Card className="p-4 sm:p-5 border border-border/50 space-y-3">
              <h2 className="text-sm font-bold text-foreground">
                🏆 Arena Challenges ({arenaChallenges.length})
              </h2>
              <div className="space-y-2">
                {arenaChallenges.map((ch) => (
                  <div
                    key={ch._id}
                    className="p-3 rounded-xl border border-border/50 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-foreground">{ch.title}</p>
                      <p className="text-muted-foreground">
                        {ch.category} · {ch.type} · ends{" "}
                        {new Date(ch.endsAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleToggleChallenge(ch)}
                      className="rounded-full text-[11px] self-start sm:self-auto"
                    >
                      {ch.isActive ? "Disable" : "Enable"}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {tab === "activity" && canReadActivity && (
            <Card className="p-4 sm:p-5 border border-border/50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-foreground">
                  Audit & Security Event Stream
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "ALL",
                    "AUTH",
                    "SECURITY",
                    "RBAC_DENIED",
                    "INTERVIEW",
                    "MENTOR",
                    "ARENA",
                    "ADMIN",
                  ].map((cat) => (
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
                  ))}
                </div>
              </div>

              {/* Mobile cards */}
              <div className="space-y-2 md:hidden">
                {logs.map((log) => (
                  <div
                    key={log._id}
                    className="p-3 rounded-xl border border-border/50 bg-muted/20 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-foreground">{log.action}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                        {log.category}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {log.actorEmail || "system"}{" "}
                      {log.actorRole ? `(${log.actorRole})` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString()} · {log.ipAddress}
                    </p>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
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
              <Card className="p-4 sm:p-5 border border-border/50 space-y-4">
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
                  <label className="flex items-center gap-2 cursor-pointer text-orange-600 dark:text-orange-400 font-semibold">
                    <input
                      type="checkbox"
                      checked={maintenanceMode}
                      onChange={(e) => setMaintenanceMode(e.target.checked)}
                    />
                    Maintenance Mode (503 for non-admins)
                  </label>
                </div>

                <Button
                  onClick={() => void saveSettings()}
                  className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs"
                >
                  Save Security Settings
                </Button>
              </Card>

              <Card className="p-4 sm:p-5 border border-border/50 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-foreground">
                      Scalable Role-Permission Matrix
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Customize permissions per role or register new roles
                      dynamically
                    </p>
                  </div>
                  <form onSubmit={createCustomRole} className="flex gap-2">
                    <Input
                      value={newRoleName}
                      onChange={(e) => setNewRoleName(e.target.value)}
                      placeholder="New role (e.g. reviewer)"
                      className="text-xs w-44 sm:w-48"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      className="text-xs rounded-full shrink-0"
                    >
                      Add Role
                    </Button>
                  </form>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-xs">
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
                          <td className="py-2 pr-4 font-mono text-[11px]">
                            {perm}
                          </td>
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
