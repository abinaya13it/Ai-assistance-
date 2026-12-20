const jwt = require("jsonwebtoken");
const User = require("../models/User.js");
const Session = require("../models/Session.js");
const { getSystemSettings } = require("../models/SystemSettings.js");
const { recordAuditLog } = require("../models/AuditLog.js");
const { resolveUserPermissions } = require("../config/rbac.js");
const { parseDeviceInfo } = require("../utils/security.js");

const PASSWORD_EXPIRED_ALLOWLIST = new Set([
  "/api/auth/change-password",
  "/api/auth/me",
  "/api/auth/logout",
]);

function computePasswordPolicyStatus(user, settings) {
  const maxAgeDays = settings?.security?.passwordMaxAgeDays || 90;
  const changedAt = user.passwordChangedAt
    ? new Date(user.passwordChangedAt)
    : new Date(user.createdAt || Date.now());
  const ageDays = Math.floor(
    (Date.now() - changedAt.getTime()) / (24 * 60 * 60 * 1000),
  );
  const daysUntilExpiry = Math.max(0, maxAgeDays - ageDays);
  const isExpired = ageDays >= maxAgeDays;

  return {
    passwordChangedAt: changedAt.toISOString(),
    passwordAgeDays: ageDays,
    passwordMaxAgeDays: maxAgeDays,
    daysUntilExpiry,
    isExpired,
    mustChangePassword: Boolean(user.mustChangePassword || isExpired),
  };
}

function extractRequestToken(req) {
  if (req.cookies?.auth_token) {
    return req.cookies.auth_token;
  }
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    return header.split(" ")[1];
  }
  return null;
}

const protect = async (req, res, next) => {
  const token = extractRequestToken(req);
  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded.sid) {
      return res.status(401).json({
        message: "Invalid session token. Please sign in again.",
        code: "SESSION_INVALID",
      });
    }

    const [user, session, settings] = await Promise.all([
      User.findById(decoded.userId),
      Session.findOne({
        sessionId: decoded.sid,
        userId: decoded.userId,
      }),
      getSystemSettings(),
    ]);

    if (!user) {
      return res.status(401).json({ message: "User account not found" });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        message: "Your account has been suspended by an administrator.",
        code: "ACCOUNT_SUSPENDED",
      });
    }

    if (!session || !session.isActive || session.expiresAt <= new Date()) {
      return res.status(401).json({
        message:
          session?.revokedReason ||
          "Your session has expired or been revoked from another device.",
        code: "SESSION_REVOKED",
      });
    }

    const userRole = String(user.role || "student").toLowerCase();
    const requestPath = (req.originalUrl || req.url || "").split("?")[0];

    // Enforce maintenance mode (503 for non-admin users except auth me/logout)
    if (
      settings.maintenanceMode &&
      userRole !== "admin" &&
      requestPath !== "/api/auth/me" &&
      requestPath !== "/api/auth/logout"
    ) {
      return res.status(503).json({
        message: "Platform is currently undergoing scheduled maintenance.",
        code: "MAINTENANCE_MODE",
      });
    }

    // Enforce password expiry / forced password change
    const passwordPolicyStatus = computePasswordPolicyStatus(user, settings);
    if (
      passwordPolicyStatus.mustChangePassword &&
      !PASSWORD_EXPIRED_ALLOWLIST.has(requestPath)
    ) {
      return res.status(403).json({
        message:
          "Your password has expired or requires rotation. Please update your password to continue.",
        code: "PASSWORD_EXPIRED",
      });
    }

    if (Date.now() - new Date(session.lastActiveAt).getTime() > 60_000) {
      session.lastActiveAt = new Date();
      session.save().catch(() => {});
    }

    const permissions = resolveUserPermissions(user, settings.rolePermissions);

    req.user = user;
    req.userId = user._id.toString();
    req.userRole = userRole;
    req.userPermissions = permissions;
    req.sessionId = session.sessionId;
    req.systemSettings = settings;
    req.passwordPolicyStatus = passwordPolicyStatus;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

function handleUnauthorizedAccess(req, res, requiredLabel) {
  const device = parseDeviceInfo(req);
  recordAuditLog({
    actorId: req.user?._id || null,
    actorEmail: req.user?.email || "",
    actorRole: req.userRole || "",
    category: "RBAC_DENIED",
    action: "UNAUTHORIZED_ACCESS_ATTEMPT",
    targetId: req.originalUrl,
    ipAddress: device.ipAddress,
    deviceLabel: device.deviceLabel,
    details: {
      method: req.method,
      path: req.originalUrl,
      required: requiredLabel,
    },
  });

  if (req.user) {
    req.user.securityAlerts.push({
      type: "UNAUTHORIZED_ACCESS",
      severity: "medium",
      title: "Unauthorized access blocked",
      message: `Blocked ${req.method} ${req.originalUrl} (requires ${requiredLabel}).`,
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });
    if (req.user.securityAlerts.length > 30) {
      req.user.securityAlerts = req.user.securityAlerts.slice(-30);
    }
    req.user.save().catch(() => {});
  }

  return res.status(403).json({
    message: "You do not have permission to access this resource.",
    code: "FORBIDDEN",
    required: requiredLabel,
  });
}

const requireRole = (...allowedRoles) => {
  const normalized = allowedRoles.map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    if (!req.userRole || !normalized.includes(req.userRole)) {
      return handleUnauthorizedAccess(req, res, `role:${normalized.join("|")}`);
    }
    next();
  };
};

const requirePermission = (...requiredPermissions) => {
  return (req, res, next) => {
    const perms = req.userPermissions || [];
    const hasAll = requiredPermissions.every((p) => perms.includes(p));
    if (!hasAll) {
      return handleUnauthorizedAccess(
        req,
        res,
        `permission:${requiredPermissions.join(",")}`,
      );
    }
    next();
  };
};

module.exports = {
  protect,
  requireRole,
  requirePermission,
  computePasswordPolicyStatus,
};
