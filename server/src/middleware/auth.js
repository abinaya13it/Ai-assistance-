const jwt = require("jsonwebtoken");
const User = require("../models/User.js");
const Session = require("../models/Session.js");
const { getSystemSettings } = require("../models/SystemSettings.js");
const { recordAuditLog } = require("../models/AuditLog.js");
const { resolveUserPermissions } = require("../config/rbac.js");
const { parseDeviceInfo } = require("../utils/security.js");

const protect = async (req, res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ message: "No token provided" });
  }

  try {
    const token = header.split(" ")[1];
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

    // Refresh lastActiveAt at most once per minute to reduce write churn
    if (Date.now() - new Date(session.lastActiveAt).getTime() > 60_000) {
      session.lastActiveAt = new Date();
      session.save().catch(() => {});
    }

    const permissions = resolveUserPermissions(user, settings.rolePermissions);

    req.user = user;
    req.userId = user._id.toString();
    req.userRole = String(user.role || "student").toLowerCase();
    req.userPermissions = permissions;
    req.sessionId = session.sessionId;
    req.systemSettings = settings;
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
};
