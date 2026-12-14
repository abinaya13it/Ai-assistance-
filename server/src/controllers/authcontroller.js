const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const User = require("../models/User.js");
const Session = require("../models/Session.js");
const { getSystemSettings } = require("../models/SystemSettings.js");
const { recordAuditLog } = require("../models/AuditLog.js");
const { resolveUserPermissions } = require("../config/rbac.js");
const {
  encryptText,
  generateSecureToken,
  hashToken,
  validatePasswordStrength,
  parseDeviceInfo,
} = require("../utils/security.js");

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

function signSessionToken(user, sessionId) {
  return jwt.sign(
    {
      userId: user._id.toString(),
      sid: sessionId,
      role: String(user.role || "student").toLowerCase(),
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );
}

function getPasswordPolicyStatus(user, settings) {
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

function sanitizeUser(user, permissions, settings) {
  const unacknowledgedAlerts = (user.securityAlerts || []).filter(
    (a) => !a.acknowledged,
  ).length;

  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: String(user.role || "student").toLowerCase(),
    permissions,
    isEmailVerified: Boolean(user.isEmailVerified),
    isActive: user.isActive !== false,
    lastLoginAt: user.lastLoginAt,
    lastLoginDevice: user.lastLoginDevice,
    securityAlertsCount: unacknowledgedAlerts,
    passwordPolicyStatus: getPasswordPolicyStatus(user, settings),
  };
}

function pushLoginHistory(user, entry) {
  user.loginHistory.push(entry);
  if (user.loginHistory.length > 30) {
    user.loginHistory = user.loginHistory.slice(-30);
  }
}

function pushSecurityAlert(user, alert) {
  user.securityAlerts.push(alert);
  if (user.securityAlerts.length > 30) {
    user.securityAlerts = user.securityAlerts.slice(-30);
  }
}

const register = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const device = parseDeviceInfo(req);

    if (!name || !email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const strength = validatePasswordStrength(password, email);
    if (!strength.valid) {
      return res.status(400).json({
        message: strength.message,
        errors: strength.errors,
        code: "WEAK_PASSWORD",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const exists = await User.findOne({ email: normalizedEmail });
    if (exists) {
      return res.status(409).json({ message: "Email already in use" });
    }

    const settings = await getSystemSettings();
    const requireVerification = settings.security?.requireEmailVerification !== false;

    const rawVerificationToken = generateSecureToken(24);
    const verificationTokenHash = hashToken(rawVerificationToken);

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password,
      role: "student",
      isEmailVerified: !requireVerification,
      emailVerificationTokenHash: requireVerification ? verificationTokenHash : null,
      emailVerificationExpires: requireVerification
        ? new Date(Date.now() + 24 * 60 * 60 * 1000)
        : null,
      knownDeviceFingerprints: [device.deviceFingerprint],
    });

    await recordAuditLog({
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      category: "AUTH",
      action: "USER_REGISTERED",
      targetId: user._id.toString(),
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
      details: { requireVerification },
    });

    if (requireVerification) {
      const clientOrigin = process.env.CLIENT_URL || "http://localhost:3000";
      const responsePayload = {
        message:
          "Registration successful. Please verify your email before signing in.",
        requiresVerification: true,
        email: user.email,
      };
      if (process.env.NODE_ENV !== "production") {
        responsePayload.verificationToken = rawVerificationToken;
        responsePayload.verificationUrl = `${clientOrigin}/verify-email?token=${rawVerificationToken}`;
      }
      return res.status(201).json(responsePayload);
    }

    const sessionId = generateSecureToken(16);
    await Session.create({
      sessionId,
      userId: user._id,
      deviceLabel: device.deviceLabel,
      deviceFingerprint: device.deviceFingerprint,
      userAgent: device.userAgent,
      ipAddress: device.ipAddress,
      encryptedMetadata: encryptText(
        JSON.stringify({ ip: device.ipAddress, ua: device.userAgent }),
      ),
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });

    const token = signSessionToken(user, sessionId);
    const permissions = resolveUserPermissions(user, settings.rolePermissions);

    return res.status(201).json({
      token,
      requiresVerification: false,
      user: sanitizeUser(user, permissions, settings),
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const verifyEmail = async (req, res) => {
  try {
    const token = req.body?.token || req.query?.token;
    if (!token) {
      return res.status(400).json({ message: "Verification token is required" });
    }

    const tokenHash = hashToken(token);
    const user = await User.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpires: { $gt: new Date() },
    }).select("+emailVerificationTokenHash +emailVerificationExpires");

    if (!user) {
      return res.status(400).json({
        message: "Verification link is invalid or has expired.",
        code: "INVALID_VERIFICATION_TOKEN",
      });
    }

    user.isEmailVerified = true;
    user.emailVerificationTokenHash = null;
    user.emailVerificationExpires = null;
    await user.save();

    const device = parseDeviceInfo(req);
    await recordAuditLog({
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      category: "AUTH",
      action: "EMAIL_VERIFIED",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });

    res.json({
      message: "Email verified successfully. You can now sign in.",
      email: user.email,
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const resendVerification = async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.json({
        message: "If that email exists, a verification link has been issued.",
      });
    }
    if (user.isEmailVerified) {
      return res.status(400).json({ message: "Email is already verified." });
    }

    const rawToken = generateSecureToken(24);
    user.emailVerificationTokenHash = hashToken(rawToken);
    user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();

    const clientOrigin = process.env.CLIENT_URL || "http://localhost:3000";
    const payload = {
      message: "Verification link regenerated.",
    };
    if (process.env.NODE_ENV !== "production") {
      payload.verificationToken = rawToken;
      payload.verificationUrl = `${clientOrigin}/verify-email?token=${rawToken}`;
    }
    res.json(payload);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const device = parseDeviceInfo(req);
    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const settings = await getSystemSettings();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      await recordAuditLog({
        actorEmail: normalizedEmail,
        category: "AUTH",
        action: "LOGIN_FAILED_UNKNOWN_EMAIL",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
      });
      return res.status(401).json({ message: "Invalid credentials" });
    }

    if (user.isActive === false) {
      pushLoginHistory(user, {
        status: "blocked",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
        userAgent: device.userAgent,
        reason: "Account suspended",
      });
      await user.save();
      return res.status(403).json({
        message: "Your account has been suspended. Contact an administrator.",
        code: "ACCOUNT_SUSPENDED",
      });
    }

    if (user.isLocked()) {
      const remainingMinutes = Math.max(
        1,
        Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000),
      );
      pushLoginHistory(user, {
        status: "locked",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
        userAgent: device.userAgent,
        reason: "Attempted login while locked",
      });
      await user.save();

      await recordAuditLog({
        actorId: user._id,
        actorEmail: user.email,
        actorRole: user.role,
        category: "SECURITY",
        action: "LOGIN_BLOCKED_LOCKED",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
      });

      return res.status(423).json({
        message: `Account is locked due to multiple failed login attempts. Try again in ${remainingMinutes} minute(s).`,
        code: "ACCOUNT_LOCKED",
        lockUntil: user.lockUntil,
        remainingMinutes,
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      const maxAttempts = settings.security?.maxFailedLoginAttempts || 5;
      const lockoutMinutes = settings.security?.lockoutDurationMinutes || 15;
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;

      pushLoginHistory(user, {
        status: "failed",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
        userAgent: device.userAgent,
        reason: "Invalid password",
      });

      if (user.failedLoginAttempts >= maxAttempts) {
        user.lockUntil = new Date(Date.now() + lockoutMinutes * 60 * 1000);
        pushSecurityAlert(user, {
          type: "ACCOUNT_LOCKED",
          severity: "high",
          title: "Account temporarily locked",
          message: `Account locked for ${lockoutMinutes} minutes after ${user.failedLoginAttempts} failed login attempts.`,
          ipAddress: device.ipAddress,
          deviceLabel: device.deviceLabel,
        });
        await user.save();

        await recordAuditLog({
          actorId: user._id,
          actorEmail: user.email,
          actorRole: user.role,
          category: "SECURITY",
          action: "ACCOUNT_LOCKED",
          ipAddress: device.ipAddress,
          deviceLabel: device.deviceLabel,
          details: { failedAttempts: user.failedLoginAttempts },
        });

        return res.status(423).json({
          message: `Too many failed login attempts. Account locked for ${lockoutMinutes} minutes.`,
          code: "ACCOUNT_LOCKED",
          lockUntil: user.lockUntil,
          remainingMinutes: lockoutMinutes,
        });
      }

      if (user.failedLoginAttempts >= Math.max(2, maxAttempts - 2)) {
        pushSecurityAlert(user, {
          type: "SUSPICIOUS_FAILED_LOGINS",
          severity: "medium",
          title: "Multiple failed login attempts",
          message: `${user.failedLoginAttempts} consecutive failed sign-in attempts detected from ${device.deviceLabel}.`,
          ipAddress: device.ipAddress,
          deviceLabel: device.deviceLabel,
        });
      }

      await user.save();
      await recordAuditLog({
        actorId: user._id,
        actorEmail: user.email,
        actorRole: user.role,
        category: "AUTH",
        action: "LOGIN_FAILED",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
        details: { failedAttempts: user.failedLoginAttempts },
      });

      const remaining = maxAttempts - user.failedLoginAttempts;
      return res.status(401).json({
        message: `Invalid credentials. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining before account lockout.`,
        remainingAttempts: remaining,
      });
    }

    const requireVerification = settings.security?.requireEmailVerification !== false;
    if (requireVerification && !user.isEmailVerified) {
      pushLoginHistory(user, {
        status: "blocked",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
        userAgent: device.userAgent,
        reason: "Email not verified",
      });
      await user.save();

      return res.status(403).json({
        message: "Please verify your email address before signing in.",
        code: "EMAIL_NOT_VERIFIED",
        email: user.email,
      });
    }

    // Successful authentication: reset lockout counters
    user.failedLoginAttempts = 0;
    user.lockUntil = null;

    // Detect login from a new device/IP
    const hadPreviousLogins = Boolean(user.lastLoginAt);
    const knownDevices = user.knownDeviceFingerprints || [];
    if (hadPreviousLogins && !knownDevices.includes(device.deviceFingerprint)) {
      pushSecurityAlert(user, {
        type: "NEW_DEVICE_LOGIN",
        severity: "medium",
        title: "New device sign-in detected",
        message: `Signed in from ${device.deviceLabel} (IP: ${device.ipAddress}).`,
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
      });
    }
    if (!knownDevices.includes(device.deviceFingerprint)) {
      user.knownDeviceFingerprints = [...knownDevices, device.deviceFingerprint].slice(-10);
    }

    // Prevent duplicate sessions across devices when policy is enabled
    let revokedCount = 0;
    if (settings.security?.preventDuplicateSessions !== false) {
      const existingActive = await Session.find({
        userId: user._id,
        isActive: true,
      });

      if (existingActive.length > 0) {
        const differentDevice = existingActive.some(
          (s) => s.deviceFingerprint !== device.deviceFingerprint,
        );
        await Session.updateMany(
          { userId: user._id, isActive: true },
          {
            $set: {
              isActive: false,
              revokedAt: new Date(),
              revokedReason: `Signed in from ${device.deviceLabel}`,
            },
          },
        );
        revokedCount = existingActive.length;
        if (differentDevice) {
          pushSecurityAlert(user, {
            type: "DUPLICATE_SESSION_REVOKED",
            severity: "low",
            title: "Previous device session ended",
            message: `${revokedCount} prior active session(s) were automatically closed to enforce single-device security.`,
            ipAddress: device.ipAddress,
            deviceLabel: device.deviceLabel,
          });
        }
      }
    }

    const sessionId = generateSecureToken(16);
    await Session.create({
      sessionId,
      userId: user._id,
      deviceLabel: device.deviceLabel,
      deviceFingerprint: device.deviceFingerprint,
      userAgent: device.userAgent,
      ipAddress: device.ipAddress,
      encryptedMetadata: encryptText(
        JSON.stringify({ ip: device.ipAddress, ua: device.userAgent }),
      ),
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });

    user.lastLoginAt = new Date();
    user.lastLoginIp = device.ipAddress;
    user.lastLoginDevice = device.deviceLabel;
    pushLoginHistory(user, {
      status: "success",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
      userAgent: device.userAgent,
      reason: revokedCount > 0 ? "Replaced prior session" : "Authenticated",
    });

    await user.save();

    await recordAuditLog({
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      category: "AUTH",
      action: "LOGIN_SUCCESS",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
      details: { sessionId, revokedPriorSessions: revokedCount },
    });

    const token = signSessionToken(user, sessionId);
    const permissions = resolveUserPermissions(user, settings.rolePermissions);
    const sanitized = sanitizeUser(user, permissions, settings);

    res.json({
      token,
      user: sanitized,
      revokedPriorSessions: revokedCount,
      passwordPolicyStatus: sanitized.passwordPolicyStatus,
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    const device = parseDeviceInfo(req);

    if (!user) {
      return res.json({
        message: "If that account exists, a password reset link has been generated.",
      });
    }

    const rawResetToken = generateSecureToken(24);
    user.passwordResetTokenHash = hashToken(rawResetToken);
    user.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 min
    pushSecurityAlert(user, {
      type: "PASSWORD_RESET_REQUESTED",
      severity: "medium",
      title: "Password reset requested",
      message: `A time-limited password reset token was requested from ${device.deviceLabel}.`,
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });
    await user.save();

    await recordAuditLog({
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      category: "SECURITY",
      action: "PASSWORD_RESET_REQUESTED",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });

    const clientOrigin = process.env.CLIENT_URL || "http://localhost:3000";
    const payload = {
      message: "Password reset token generated (valid for 15 minutes).",
    };
    if (process.env.NODE_ENV !== "production") {
      payload.resetToken = rawResetToken;
      payload.resetUrl = `${clientOrigin}/reset-password?token=${rawResetToken}`;
    }
    res.json(payload);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword) {
      return res
        .status(400)
        .json({ message: "Reset token and new password are required" });
    }

    const tokenHash = hashToken(token);
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpires: { $gt: new Date() },
    }).select("+passwordResetTokenHash +passwordResetExpires +passwordHistory");

    if (!user) {
      return res.status(400).json({
        message: "Password reset token is invalid or has expired.",
        code: "INVALID_RESET_TOKEN",
      });
    }

    const strength = validatePasswordStrength(newPassword, user.email);
    if (!strength.valid) {
      return res.status(400).json({
        message: strength.message,
        errors: strength.errors,
        code: "WEAK_PASSWORD",
      });
    }

    for (const prevHash of user.passwordHistory || []) {
      if (await bcrypt.compare(newPassword, prevHash)) {
        return res.status(400).json({
          message: "New password cannot match any of your last 3 passwords.",
          code: "PASSWORD_REUSE",
        });
      }
    }

    const device = parseDeviceInfo(req);
    user.password = newPassword;
    user.passwordResetTokenHash = null;
    user.passwordResetExpires = null;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.mustChangePassword = false;
    pushSecurityAlert(user, {
      type: "PASSWORD_RESET_COMPLETED",
      severity: "high",
      title: "Password was reset",
      message: `Password reset completed from ${device.deviceLabel}. All active sessions were revoked.`,
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });
    await user.save();

    await Session.updateMany(
      { userId: user._id, isActive: true },
      {
        $set: {
          isActive: false,
          revokedAt: new Date(),
          revokedReason: "Password reset",
        },
      },
    );

    await recordAuditLog({
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      category: "SECURITY",
      action: "PASSWORD_RESET_COMPLETED",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });

    res.json({
      message: "Password has been reset successfully. Please sign in with your new password.",
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({ message: "Current password and new password are required" });
    }

    const user = await User.findById(req.userId).select("+passwordHistory");
    if (!user) return res.status(404).json({ message: "User not found" });

    const matchesCurrent = await user.comparePassword(currentPassword);
    if (!matchesCurrent) {
      return res.status(401).json({ message: "Current password is incorrect" });
    }

    const strength = validatePasswordStrength(newPassword, user.email);
    if (!strength.valid) {
      return res.status(400).json({
        message: strength.message,
        errors: strength.errors,
        code: "WEAK_PASSWORD",
      });
    }

    for (const prevHash of user.passwordHistory || []) {
      if (await bcrypt.compare(newPassword, prevHash)) {
        return res.status(400).json({
          message: "New password cannot match any of your last 3 passwords.",
          code: "PASSWORD_REUSE",
        });
      }
    }

    const device = parseDeviceInfo(req);
    user.password = newPassword;
    user.mustChangePassword = false;
    pushSecurityAlert(user, {
      type: "PASSWORD_CHANGED",
      severity: "medium",
      title: "Password updated",
      message: `Password updated from ${device.deviceLabel}. Other sessions were signed out.`,
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });
    await user.save();

    await Session.updateMany(
      { userId: user._id, isActive: true, sessionId: { $ne: req.sessionId } },
      {
        $set: {
          isActive: false,
          revokedAt: new Date(),
          revokedReason: "Password updated",
        },
      },
    );

    await recordAuditLog({
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      category: "SECURITY",
      action: "PASSWORD_CHANGED",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });

    res.json({
      message: "Password updated successfully.",
      passwordPolicyStatus: getPasswordPolicyStatus(user, req.systemSettings),
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const logout = async (req, res) => {
  try {
    await Session.findOneAndUpdate(
      { sessionId: req.sessionId, userId: req.userId },
      {
        $set: {
          isActive: false,
          revokedAt: new Date(),
          revokedReason: "User logged out",
        },
      },
    );
    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "AUTH",
      action: "LOGOUT",
      ipAddress: parseDeviceInfo(req).ipAddress,
      deviceLabel: parseDeviceInfo(req).deviceLabel,
    });
    res.json({ message: "Logged out successfully" });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

const getMe = async (req, res) => {
  try {
    const adminCount = await User.countDocuments({ role: "admin" });
    res.json({
      user: sanitizeUser(req.user, req.userPermissions, req.systemSettings),
      canBootstrapAdmin: adminCount === 0,
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

const getSecurityOverview = async (req, res) => {
  try {
    const sessions = await Session.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(20);

    const activeSessions = sessions
      .filter((s) => s.isActive && s.expiresAt > new Date())
      .map((s) => ({
        sessionId: s.sessionId,
        deviceLabel: s.deviceLabel,
        ipAddress: s.ipAddress,
        lastActiveAt: s.lastActiveAt,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        isCurrent: s.sessionId === req.sessionId,
      }));

    const revokedSessions = sessions
      .filter((s) => !s.isActive || s.expiresAt <= new Date())
      .slice(0, 10)
      .map((s) => ({
        sessionId: s.sessionId,
        deviceLabel: s.deviceLabel,
        ipAddress: s.ipAddress,
        createdAt: s.createdAt,
        revokedAt: s.revokedAt,
        revokedReason: s.revokedReason,
      }));

    res.json({
      activeSessions,
      revokedSessions,
      loginHistory: [...(req.user.loginHistory || [])].reverse(),
      securityAlerts: [...(req.user.securityAlerts || [])].reverse(),
      passwordPolicyStatus: getPasswordPolicyStatus(req.user, req.systemSettings),
      securityPolicy: req.systemSettings?.security || {},
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch security overview", error: err.message });
  }
};

const revokeSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = await Session.findOne({
      sessionId,
      userId: req.userId,
    });
    if (!session) {
      return res.status(404).json({ message: "Session not found" });
    }

    session.isActive = false;
    session.revokedAt = new Date();
    session.revokedReason = "Revoked by user";
    await session.save();

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "SECURITY",
      action: "SESSION_REVOKED",
      targetId: sessionId,
    });

    res.json({
      message: "Session terminated",
      revokedCurrent: sessionId === req.sessionId,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to revoke session", error: err.message });
  }
};

const revokeOtherSessions = async (req, res) => {
  try {
    const result = await Session.updateMany(
      { userId: req.userId, isActive: true, sessionId: { $ne: req.sessionId } },
      {
        $set: {
          isActive: false,
          revokedAt: new Date(),
          revokedReason: "Revoked all other sessions",
        },
      },
    );
    res.json({
      message: "All other active sessions terminated.",
      revokedCount: result.modifiedCount || 0,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to revoke sessions", error: err.message });
  }
};

const acknowledgeSecurityAlert = async (req, res) => {
  try {
    const { alertId } = req.params;
    if (alertId === "all") {
      (req.user.securityAlerts || []).forEach((a) => {
        a.acknowledged = true;
      });
    } else {
      const target = (req.user.securityAlerts || []).id(alertId);
      if (!target) {
        return res.status(404).json({ message: "Alert not found" });
      }
      target.acknowledged = true;
    }
    await req.user.save();
    res.json({
      securityAlerts: [...(req.user.securityAlerts || [])].reverse(),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to update alert", error: err.message });
  }
};

// Safe first-time Admin bootstrap: succeeds ONLY when zero admins exist
const bootstrapAdmin = async (req, res) => {
  try {
    const adminCount = await User.countDocuments({ role: "admin" });
    if (adminCount > 0) {
      return res.status(403).json({
        message: "An administrator already exists. Ask an admin to update your role.",
      });
    }

    req.user.role = "admin";
    await req.user.save();

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: "admin",
      category: "ADMIN",
      action: "ADMIN_BOOTSTRAPPED",
      targetId: req.userId,
    });

    const permissions = resolveUserPermissions(
      req.user,
      req.systemSettings?.rolePermissions,
    );
    res.json({
      message: "Promoted to Administrator.",
      user: sanitizeUser(req.user, permissions, req.systemSettings),
    });
  } catch (err) {
    res.status(500).json({ message: "Bootstrap failed", error: err.message });
  }
};

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  login,
  forgotPassword,
  resetPassword,
  changePassword,
  logout,
  getMe,
  getSecurityOverview,
  revokeSession,
  revokeOtherSessions,
  acknowledgeSecurityAlert,
  bootstrapAdmin,
};
