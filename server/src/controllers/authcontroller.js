const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const User = require("../models/User.js");
const Session = require("../models/Session.js");
const AuthToken = require("../models/AuthToken.js");
const { SystemSettings, getSystemSettings } = require("../models/SystemSettings.js");
const { recordAuditLog } = require("../models/AuditLog.js");
const { resolveUserPermissions } = require("../config/rbac.js");
const { computePasswordPolicyStatus } = require("../middleware/auth.js");
const {
  encryptText,
  generateSecureToken,
  hashToken,
  validatePasswordStrength,
  parseDeviceInfo,
} = require("../utils/security.js");
const {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendSecurityAlertEmail,
} = require("../utils/mailer.js");

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const DUMMY_BCRYPT_HASH =
  "$2b$12$PKYw06jNe8/mLJzNxO.x4eHYxn.UUu9/DEjcP8xL7q7XbeMe6I7eC";

function canReturnDevTokens() {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.DEV_RETURN_TOKENS === "true"
  );
}

function setAuthCookie(res, token) {
  res.cookie("auth_token", token, {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_DURATION_MS,
    path: "/",
  });
}

function clearAuthCookie(res) {
  res.clearCookie("auth_token", {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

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
    passwordPolicyStatus: computePasswordPolicyStatus(user, settings),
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
    const settings = await getSystemSettings();
    const requireVerification = settings.security?.requireEmailVerification !== false;

    const genericSuccessMessage = requireVerification
      ? "If your email is eligible, a verification link has been sent to your inbox."
      : "Registration processed. You may now sign in.";

    if (exists) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      return res.status(201).json({
        message: genericSuccessMessage,
        requiresVerification: requireVerification,
      });
    }

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password,
      role: "student",
      isEmailVerified: !requireVerification,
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
      const rawVerificationToken = generateSecureToken(24);
      await AuthToken.deleteMany({ userId: user._id, type: "verify_email" });
      await AuthToken.create({
        userId: user._id,
        type: "verify_email",
        tokenHash: hashToken(rawVerificationToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      const clientOrigin = process.env.CLIENT_URL || "http://localhost:3000";
      const verificationUrl = `${clientOrigin}/verify-email?token=${rawVerificationToken}`;

      const emailResult = await sendVerificationEmail(
        user.email,
        verificationUrl
      );

      if (!emailResult.delivered) {
        console.error("Verification email delivery failed:", emailResult.error);
      }

      const responsePayload = {
        message: genericSuccessMessage,
        requiresVerification: true,
        email: user.email,
      };

      if (canReturnDevTokens()) {
        responsePayload.verificationToken = rawVerificationToken;
        responsePayload.verificationUrl = verificationUrl;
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
    setAuthCookie(res, token);
    const permissions = resolveUserPermissions(user, settings.rolePermissions);

    return res.status(201).json({
      requiresVerification: false,
      token,
      user: sanitizeUser(user, permissions, settings),
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

const verifyEmail = async (req, res) => {
  try {
    const token = req.body?.token || req.query?.token;
    if (!token) {
      return res.status(400).json({ message: "Verification token is required" });
    }

    const tokenHash = hashToken(token);
    const tokenDoc = await AuthToken.findOneAndDelete({
      type: "verify_email",
      tokenHash,
      expiresAt: { $gt: new Date() },
    });

    if (!tokenDoc) {
      return res.status(400).json({
        message: "Verification link is invalid or has expired.",
        code: "INVALID_VERIFICATION_TOKEN",
      });
    }

    const user = await User.findByIdAndUpdate(
      tokenDoc.userId,
      { $set: { isEmailVerified: true } },
      { new: true },
    );

    if (!user) {
      return res.status(400).json({ message: "Verification link is invalid." });
    }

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
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};
const resendVerification = async (req, res) => {
  try {
    const { email } = req.body || {};

    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const genericMessage =
      "If that email is registered and awaiting verification, a verification link has been sent.";

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user || user.isEmailVerified) {
      return res.json({ message: genericMessage });
    }

    const rawToken = generateSecureToken(24);

    await AuthToken.deleteMany({
      userId: user._id,
      type: "verify_email",
    });

    await AuthToken.create({
      userId: user._id,
      type: "verify_email",
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const clientOrigin = process.env.CLIENT_URL || "http://localhost:3000";
    const verificationUrl = `${clientOrigin}/verify-email?token=${rawToken}`;

    const emailResult = await sendVerificationEmail(
      user.email,
      verificationUrl
    );

    if (!emailResult.delivered) {
      console.error("Resend verification failed:", emailResult.error);
    }

    const payload = { message: genericMessage };

    if (canReturnDevTokens()) {
      payload.verificationToken = rawToken;
      payload.verificationUrl = verificationUrl;
    }

    res.json(payload);
  } catch (err) {
    res.status(500).json({ message: "Server error" });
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
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);

      await recordAuditLog({
        actorEmail: normalizedEmail,
        category: "AUTH",
        action: "LOGIN_FAILED",
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
      });

      return res.status(401).json({ message: "Invalid email or password." });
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
        reason: "Invalid credentials",
      });

      if (user.failedLoginAttempts >= maxAttempts) {
        user.lockUntil = new Date(Date.now() + lockoutMinutes * 60 * 1000);

        const lockMsg = `Account locked for ${lockoutMinutes} minutes after ${user.failedLoginAttempts} failed login attempts.`;

        pushSecurityAlert(user, {
          type: "ACCOUNT_LOCKED",
          severity: "high",
          title: "Account temporarily locked",
          message: lockMsg,
          ipAddress: device.ipAddress,
          deviceLabel: device.deviceLabel,
        });

        await user.save();

        await sendSecurityAlertEmail(
          user.email,
          "Account Locked",
          lockMsg
        );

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

      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const requireVerification =
      settings.security?.requireEmailVerification !== false;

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

    user.failedLoginAttempts = 0;
    user.lockUntil = null;

    const hadPreviousLogins = Boolean(user.lastLoginAt);
    const knownDevices = user.knownDeviceFingerprints || [];

    if (
      hadPreviousLogins &&
      !knownDevices.includes(device.deviceFingerprint)
    ) {
      const msg = `Signed in from ${device.deviceLabel} (IP: ${device.ipAddress}).`;

      pushSecurityAlert(user, {
        type: "NEW_DEVICE_LOGIN",
        severity: "medium",
        title: "New device sign-in detected",
        message: msg,
        ipAddress: device.ipAddress,
        deviceLabel: device.deviceLabel,
      });

      await sendSecurityAlertEmail(
        user.email,
        "New Device Sign-In",
        msg
      );
    }

    if (!knownDevices.includes(device.deviceFingerprint)) {
      user.knownDeviceFingerprints = [
        ...knownDevices,
        device.deviceFingerprint,
      ].slice(-10);
    }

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
    setAuthCookie(res, token);

    const permissions = resolveUserPermissions(user, settings.rolePermissions);
    const sanitized = sanitizeUser(user, permissions, settings);

    res.json({
      token,
      user: sanitized,
      revokedPriorSessions: revokedCount,
      passwordPolicyStatus: sanitized.passwordPolicyStatus,
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};

    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const genericMessage =
      "If that account exists, a password reset link has been sent (valid for 15 minutes).";

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    const device = parseDeviceInfo(req);

    if (!user) {
      return res.json({ message: genericMessage });
    }

    const rawResetToken = generateSecureToken(24);

    await AuthToken.deleteMany({
      userId: user._id,
      type: "reset_password",
    });

    await AuthToken.create({
      userId: user._id,
      type: "reset_password",
      tokenHash: hashToken(rawResetToken),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    pushSecurityAlert(user, {
      type: "PASSWORD_RESET_REQUESTED",
      severity: "medium",
      title: "Password reset requested",
      message: `A time-limited password reset token was requested from ${device.deviceLabel}.`,
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });

    await user.save();

    const clientOrigin = process.env.CLIENT_URL || "http://localhost:3000";
    const resetUrl = `${clientOrigin}/reset-password?token=${rawResetToken}`;

    const emailResult = await sendPasswordResetEmail(
      user.email,
      resetUrl
    );

    if (!emailResult.delivered) {
      console.error("Password reset email failed:", emailResult.error);
    }

    await recordAuditLog({
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      category: "SECURITY",
      action: "PASSWORD_RESET_REQUESTED",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });

    const payload = { message: genericMessage };

    if (canReturnDevTokens()) {
      payload.resetToken = rawResetToken;
      payload.resetUrl = resetUrl;
    }

    res.json(payload);
  } catch (err) {
    res.status(500).json({ message: "Server error" });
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

    const tokenDoc = await AuthToken.findOne({
      type: "reset_password",
      tokenHash,
      expiresAt: { $gt: new Date() },
    });

    if (!tokenDoc) {
      return res.status(400).json({
        message: "Password reset token is invalid or has expired.",
        code: "INVALID_RESET_TOKEN",
      });
    }

    const user = await User.findById(tokenDoc.userId).select("+passwordHistory");

    if (!user) {
      return res.status(400).json({
        message: "Password reset token is invalid.",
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

    await AuthToken.deleteMany({
      userId: user._id,
      type: "reset_password",
    });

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

    clearAuthCookie(res);

    res.json({
      message: "Password has been reset successfully. Please sign in with your new password.",
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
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

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const matchesCurrent = await user.comparePassword(currentPassword);

    if (!matchesCurrent) {
      return res.status(401).json({
        message: "Current password is incorrect",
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
      {
        userId: user._id,
        isActive: true,
        sessionId: { $ne: req.sessionId },
      },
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
      passwordPolicyStatus: computePasswordPolicyStatus(
        user,
        req.systemSettings
      ),
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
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

    const device = parseDeviceInfo(req);

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "AUTH",
      action: "LOGOUT",
      ipAddress: device.ipAddress,
      deviceLabel: device.deviceLabel,
    });

    clearAuthCookie(res);
    res.json({ message: "Logged out successfully" });
  } catch (err) {
    clearAuthCookie(res);
    res.status(500).json({ message: "Server error" });
  }
};

const getMe = async (req, res) => {
  try {
    const adminCount = await User.countDocuments({ role: "admin" });

    res.json({
      user: sanitizeUser(req.user, req.userPermissions, req.systemSettings),
      canBootstrapAdmin: adminCount === 0 && !process.env.BOOTSTRAP_ADMIN_TOKEN,
      requiresBootstrapToken: Boolean(process.env.BOOTSTRAP_ADMIN_TOKEN),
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
      passwordPolicyStatus: computePasswordPolicyStatus(
        req.user,
        req.systemSettings
      ),
      securityPolicy: req.systemSettings?.security || {},
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch security overview" });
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

    if (sessionId === req.sessionId) {
      clearAuthCookie(res);
    }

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
    res.status(500).json({ message: "Failed to revoke session" });
  }
};

const revokeOtherSessions = async (req, res) => {
  try {
    const result = await Session.updateMany(
      {
        userId: req.userId,
        isActive: true,
        sessionId: { $ne: req.sessionId },
      },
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
    res.status(500).json({ message: "Failed to revoke sessions" });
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
    res.status(500).json({ message: "Failed to update alert" });
  }
};

const bootstrapAdmin = async (req, res) => {
  try {
    const configuredToken = process.env.BOOTSTRAP_ADMIN_TOKEN;

    if (configuredToken) {
      const provided = String(req.body?.bootstrapToken || "");
      const bufA = Buffer.from(configuredToken, "utf8");
      const bufB = Buffer.from(provided, "utf8");

      if (
        bufA.length !== bufB.length ||
        !crypto.timingSafeEqual(bufA, bufB)
      ) {
        return res.status(403).json({
          message: "Invalid bootstrap admin token.",
        });
      }
    } else if (process.env.NODE_ENV === "production") {
      return res.status(403).json({
        message: "BOOTSTRAP_ADMIN_TOKEN is required in production.",
      });
    }

    const existingAdminCount = await User.countDocuments({ role: "admin" });

    if (existingAdminCount > 0) {
      return res.status(403).json({
        message: "An administrator already exists.",
      });
    }

    // Atomic guard against concurrent bootstrap races
    const claimed = await SystemSettings.findOneAndUpdate(
      { key: "global", adminBootstrapped: { $ne: true } },
      { $set: { adminBootstrapped: true } },
      { new: true },
    );

    if (!claimed) {
      return res.status(403).json({
        message: "Administrator bootstrap has already been completed.",
      });
    }

    let updatedUser;

try {
  updatedUser = await User.findByIdAndUpdate(
    req.userId,
    { $set: { role: "admin" } },
    { new: true },
  );

  if (!updatedUser) {
    throw new Error("Bootstrap user not found.");
  }
} catch (error) {
  await SystemSettings.updateOne(
    { key: "global", adminBootstrapped: true },
    { $set: { adminBootstrapped: false } },
  );

  throw error;
}

    await recordAuditLog({
      actorId: updatedUser._id,
      actorEmail: updatedUser.email,
      actorRole: "admin",
      category: "ADMIN",
      action: "ADMIN_BOOTSTRAPPED",
      targetId: req.userId,
    });

    const permissions = resolveUserPermissions(
      updatedUser,
      req.systemSettings?.rolePermissions,
    );

    res.json({
      message: "Promoted to Administrator.",
      user: sanitizeUser(updatedUser, permissions, req.systemSettings),
    });
  } catch (err) {
    res.status(500).json({ message: "Bootstrap failed" });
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