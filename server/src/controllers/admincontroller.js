const User = require("../models/User.js");
const Session = require("../models/Session.js");
const Interview = require("../models/Interview.js");
const MentorAssignment = require("../models/MentorAssignment.js");
const CompanyProfile = require("../models/CompanyProfile.js");
const { COMPANY_PROFILES } = require("../config/companyProfiles.js");
const { getSystemSettings } = require("../models/SystemSettings.js");
const { AuditLog, recordAuditLog } = require("../models/AuditLog.js");
const {
  ALL_PERMISSIONS,
  BUILTIN_ROLES,
  getRolePermissionsMap,
  resolveUserPermissions,
} = require("../config/rbac.js");

const listUsers = async (req, res) => {
  try {
    const [users, settings, interviewCounts] = await Promise.all([
      User.find()
        .select(
          "name email role customPermissions deniedPermissions isActive isEmailVerified failedLoginAttempts lockUntil lastLoginAt lastLoginDevice mustChangePassword createdAt",
        )
        .sort({ createdAt: -1 }),
      getSystemSettings(),
      Interview.aggregate([
        { $match: { isComplete: true } },
        { $group: { _id: "$userId", count: { $sum: 1 }, avgScore: { $avg: "$score" } } },
      ]),
    ]);

    const ivMap = new Map(interviewCounts.map((i) => [i._id.toString(), i]));

    const mapped = users.map((u) => {
      const iv = ivMap.get(u._id.toString());
      return {
        id: u._id,
        name: u.name,
        email: u.email,
        role: String(u.role || "student").toLowerCase(),
        customPermissions: u.customPermissions || [],
        deniedPermissions: u.deniedPermissions || [],
        effectivePermissions: resolveUserPermissions(u, settings.rolePermissions),
        isActive: u.isActive !== false,
        isEmailVerified: Boolean(u.isEmailVerified),
        isLocked: u.isLocked(),
        failedLoginAttempts: u.failedLoginAttempts || 0,
        lastLoginAt: u.lastLoginAt,
        lastLoginDevice: u.lastLoginDevice,
        mustChangePassword: Boolean(u.mustChangePassword),
        interviewCount: iv?.count || 0,
        avgScore: iv ? Math.round(iv.avgScore) : 0,
        createdAt: u.createdAt,
      };
    });

    res.json({
      users: mapped,
      roles: Object.keys(getRolePermissionsMap(settings.rolePermissions)),
      allPermissions: ALL_PERMISSIONS,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load users", error: err.message });
  }
};

const updateUserAccess = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      role,
      customPermissions,
      deniedPermissions,
      isActive,
      isEmailVerified,
      unlock,
      mustChangePassword,
    } = req.body || {};

    const target = await User.findById(userId);
    if (!target) {
      return res.status(404).json({ message: "User not found" });
    }

    const settings = await getSystemSettings();
    const roleMap = getRolePermissionsMap(settings.rolePermissions);

    if (role !== undefined) {
      const normalizedRole = String(role).trim().toLowerCase();
      if (!roleMap[normalizedRole]) {
        return res.status(400).json({ message: `Unknown role "${role}"` });
      }
      if (target._id.toString() === req.userId && normalizedRole !== "admin") {
        return res
          .status(400)
          .json({ message: "Administrators cannot demote their own active account." });
      }
      target.role = normalizedRole;
    }

    if (Array.isArray(customPermissions)) {
      target.customPermissions = customPermissions.filter((p) =>
        ALL_PERMISSIONS.includes(p),
      );
    }

    if (Array.isArray(deniedPermissions)) {
      target.deniedPermissions = deniedPermissions.filter((p) =>
        ALL_PERMISSIONS.includes(p),
      );
    }

    if (typeof isActive === "boolean") {
      if (target._id.toString() === req.userId && !isActive) {
        return res
          .status(400)
          .json({ message: "Administrators cannot suspend their own account." });
      }
      target.isActive = isActive;
      if (!isActive) {
        await Session.updateMany(
          { userId: target._id, isActive: true },
          {
            $set: {
              isActive: false,
              revokedAt: new Date(),
              revokedReason: "Account suspended by administrator",
            },
          },
        );
      }
    }

    if (typeof isEmailVerified === "boolean") {
      target.isEmailVerified = isEmailVerified;
    }

    if (unlock === true) {
      target.failedLoginAttempts = 0;
      target.lockUntil = null;
    }

    if (typeof mustChangePassword === "boolean") {
      target.mustChangePassword = mustChangePassword;
    }

    await target.save();

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "ADMIN",
      action: "USER_ACCESS_UPDATED",
      targetId: target._id.toString(),
      details: {
        role: target.role,
        isActive: target.isActive,
        unlock: Boolean(unlock),
        customPermissions: target.customPermissions,
      },
    });

    res.json({
      user: {
        id: target._id,
        name: target.name,
        email: target.email,
        role: target.role,
        isActive: target.isActive !== false,
        isEmailVerified: Boolean(target.isEmailVerified),
        isLocked: target.isLocked(),
        customPermissions: target.customPermissions,
        deniedPermissions: target.deniedPermissions,
        effectivePermissions: resolveUserPermissions(target, settings.rolePermissions),
      },
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to update user", error: err.message });
  }
};

const getPlatformActivity = async (req, res) => {
  try {
    const category = req.query?.category;
    const filter = category && category !== "ALL" ? { category } : {};

    const [logs, totalUsers, activeSessions, totalInterviews, roleBreakdown] =
      await Promise.all([
        AuditLog.find(filter).sort({ createdAt: -1 }).limit(80),
        User.countDocuments(),
        Session.countDocuments({ isActive: true, expiresAt: { $gt: new Date() } }),
        Interview.countDocuments({ isComplete: true }),
        User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
      ]);

    const roles = {};
    for (const r of roleBreakdown) {
      roles[r._id || "student"] = r.count;
    }

    res.json({
      summary: {
        totalUsers,
        activeSessions,
        totalInterviews,
        roles,
      },
      logs,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load platform activity", error: err.message });
  }
};

const getAdminSettings = async (req, res) => {
  try {
    const settings = await getSystemSettings();
    res.json({
      settings: {
        platformName: settings.platformName,
        maintenanceMode: settings.maintenanceMode,
        security: settings.security,
        rolePermissions: getRolePermissionsMap(settings.rolePermissions),
      },
      allPermissions: ALL_PERMISSIONS,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load system settings", error: err.message });
  }
};

const updateAdminSettings = async (req, res) => {
  try {
    const settings = await getSystemSettings();
    const { platformName, maintenanceMode, security } = req.body || {};

    if (typeof platformName === "string" && platformName.trim()) {
      settings.platformName = platformName.trim();
    }
    if (typeof maintenanceMode === "boolean") {
      settings.maintenanceMode = maintenanceMode;
    }
    if (security && typeof security === "object") {
      if (typeof security.requireEmailVerification === "boolean") {
        settings.security.requireEmailVerification = security.requireEmailVerification;
      }
      if (typeof security.preventDuplicateSessions === "boolean") {
        settings.security.preventDuplicateSessions = security.preventDuplicateSessions;
      }
      if (Number.isFinite(Number(security.maxFailedLoginAttempts))) {
        settings.security.maxFailedLoginAttempts = Math.max(
          3,
          Math.min(15, Number(security.maxFailedLoginAttempts)),
        );
      }
      if (Number.isFinite(Number(security.lockoutDurationMinutes))) {
        settings.security.lockoutDurationMinutes = Math.max(
          1,
          Math.min(120, Number(security.lockoutDurationMinutes)),
        );
      }
      if (Number.isFinite(Number(security.passwordMaxAgeDays))) {
        settings.security.passwordMaxAgeDays = Math.max(
          7,
          Math.min(365, Number(security.passwordMaxAgeDays)),
        );
      }
    }

    await settings.save();

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "ADMIN",
      action: "SYSTEM_SETTINGS_UPDATED",
      details: { security: settings.security, maintenanceMode: settings.maintenanceMode },
    });

    res.json({
      settings: {
        platformName: settings.platformName,
        maintenanceMode: settings.maintenanceMode,
        security: settings.security,
        rolePermissions: getRolePermissionsMap(settings.rolePermissions),
      },
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to update settings", error: err.message });
  }
};

const upsertRolePermissions = async (req, res) => {
  try {
    const { roleName, permissions } = req.body || {};
    if (!roleName || !Array.isArray(permissions)) {
      return res
        .status(400)
        .json({ message: "roleName and permissions array are required" });
    }

    const cleanRole = String(roleName)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "");
    if (!cleanRole) {
      return res.status(400).json({ message: "Invalid roleName" });
    }

    const validPerms = Array.from(
      new Set(permissions.filter((p) => ALL_PERMISSIONS.includes(p))),
    );

    if (cleanRole === "admin") {
      const requiredAdminPerms = ALL_PERMISSIONS.filter((p) =>
        p.startsWith("admin:"),
      );
      const missingAdmin = requiredAdminPerms.filter(
        (p) => !validPerms.includes(p),
      );
      if (missingAdmin.length > 0) {
        return res.status(400).json({
          message: `Cannot remove administrative permissions from 'admin': ${missingAdmin.join(", ")}`,
          code: "ADMIN_LOCKOUT_PREVENTED",
        });
      }
    }

    const settings = await getSystemSettings();
    const roleMap = getRolePermissionsMap(settings.rolePermissions);
    roleMap[cleanRole] = validPerms;
    settings.rolePermissions = roleMap;
    settings.markModified("rolePermissions");
    await settings.save();

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "ADMIN",
      action: "ROLE_PERMISSIONS_UPDATED",
      targetId: cleanRole,
      details: { permissions: roleMap[cleanRole] },
    });

    res.json({
      rolePermissions: getRolePermissionsMap(settings.rolePermissions),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to update role" });
  }
};

const deleteRole = async (req, res) => {
  try {
    const cleanRole = String(req.params.roleName || "")
      .trim()
      .toLowerCase();
    if (BUILTIN_ROLES.includes(cleanRole)) {
      return res.status(400).json({
        message: `Built-in role "${cleanRole}" cannot be deleted.`,
        code: "BUILTIN_ROLE_PROTECTED",
      });
    }

    const settings = await getSystemSettings();
    const roleMap = getRolePermissionsMap(settings.rolePermissions);
    if (!roleMap[cleanRole]) {
      return res.status(404).json({ message: "Role not found" });
    }
    delete roleMap[cleanRole];
    settings.rolePermissions = roleMap;
    settings.markModified("rolePermissions");
    await settings.save();

    await User.updateMany({ role: cleanRole }, { $set: { role: "student" } });

    res.json({
      rolePermissions: getRolePermissionsMap(settings.rolePermissions),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete role" });
  }
};

const listMentorAssignments = async (req, res) => {
  try {
    const assignments = await MentorAssignment.find()
      .populate("mentorId", "name email role")
      .populate("studentId", "name email role")
      .sort({ createdAt: -1 });
    res.json({ assignments });
  } catch (err) {
    res.status(500).json({ message: "Failed to load mentor assignments" });
  }
};

const createMentorAssignment = async (req, res) => {
  try {
    const { mentorId, studentId } = req.body || {};
    const [mentor, student] = await Promise.all([
      User.findById(mentorId),
      User.findById(studentId),
    ]);
    if (!mentor || String(mentor.role || "").toLowerCase() !== "mentor") {
      return res.status(400).json({ message: "Selected mentor user must have role 'mentor'" });
    }
    if (!student || String(student.role || "").toLowerCase() !== "student") {
      return res.status(400).json({ message: "Selected student user must have role 'student'" });
    }

    const assignment = await MentorAssignment.findOneAndUpdate(
      { mentorId, studentId },
      { $setOnInsert: { mentorId, studentId, assignedBy: req.userId } },
      { upsert: true, new: true },
    )
      .populate("mentorId", "name email role")
      .populate("studentId", "name email role");

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "ADMIN",
      action: "MENTOR_STUDENT_ASSIGNED",
      targetId: `${mentorId}:${studentId}`,
    });

    res.status(201).json({ assignment });
  } catch (err) {
    res.status(500).json({ message: "Failed to assign mentor" });
  }
};

const removeMentorAssignment = async (req, res) => {
  try {
    await MentorAssignment.findByIdAndDelete(req.params.id);
    res.json({ message: "Assignment removed" });
  } catch (err) {
    res.status(500).json({ message: "Failed to remove assignment" });
  }
};

const listCompanyProfilesAdmin = async (req, res) => {
  try {
    const count = await CompanyProfile.countDocuments();
    if (count === 0) {
      await CompanyProfile.insertMany(
        Object.values(COMPANY_PROFILES).map((p) => ({ ...p, isActive: true })),
        { ordered: false },
      ).catch(() => {});
    }
    const companies = await CompanyProfile.find().sort({ name: 1 });
    res.json({ companies });
  } catch (err) {
    res.status(500).json({ message: "Failed to load company profiles" });
  }
};

const createCompanyProfileAdmin = async (req, res) => {
  try {
    const {
      name,
      type,
      defaultDifficulty,
      passingBar,
      style,
      questionPatterns,
      evaluationCriteria,
      isActive = true,
    } = req.body;
    const id = String(name).trim();
    const company = await CompanyProfile.create({
      id,
      name: id,
      type,
      defaultDifficulty,
      passingBar,
      style,
      questionPatterns,
      evaluationCriteria,
      isActive,
    });
    res.status(201).json({ company });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Company profile already exists" });
    }
    res.status(500).json({ message: "Failed to create company profile" });
  }
};

const updateCompanyProfileAdmin = async (req, res) => {
  try {
    const company = await CompanyProfile.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true, runValidators: true },
    );
    if (!company) {
      return res.status(404).json({ message: "Company profile not found" });
    }
    res.json({ company });
  } catch (err) {
    res.status(500).json({ message: "Failed to update company profile" });
  }
};

const deleteCompanyProfileAdmin = async (req, res) => {
  try {
    await CompanyProfile.findByIdAndDelete(req.params.id);
    res.json({ message: "Company profile deleted" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete company profile" });
  }
};

module.exports = {
  listUsers,
  updateUserAccess,
  getPlatformActivity,
  getAdminSettings,
  updateAdminSettings,
  upsertRolePermissions,
  deleteRole,
  listMentorAssignments,
  createMentorAssignment,
  removeMentorAssignment,
  listCompanyProfilesAdmin,
  createCompanyProfileAdmin,
  updateCompanyProfileAdmin,
  deleteCompanyProfileAdmin,
};
