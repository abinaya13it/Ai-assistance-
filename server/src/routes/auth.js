const express = require("express");
const { rateLimit } = require("express-rate-limit");
const {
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
} = require("../controllers/authcontroller.js");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const { validate, schemas } = require("../middleware/validate.js");

const router = express.Router();

const isTestEnv = process.env.NODE_ENV === "test";

const strictAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 1000 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many authentication requests. Please try again later.",
    code: "RATE_LIMITED",
  },
});

router.post(
  "/register",
  strictAuthLimiter,
  validate(schemas.register),
  register,
);
router.post("/verify-email", validate(schemas.verifyEmail), verifyEmail);
router.get("/verify-email", verifyEmail);
router.post(
  "/resend-verification",
  strictAuthLimiter,
  validate(schemas.emailOnly),
  resendVerification,
);
router.post("/login", strictAuthLimiter, validate(schemas.login), login);
router.post(
  "/forgot-password",
  strictAuthLimiter,
  validate(schemas.emailOnly),
  forgotPassword,
);
router.post(
  "/reset-password",
  strictAuthLimiter,
  validate(schemas.resetPassword),
  resetPassword,
);

router.post("/logout", protect, logout);
router.get("/me", protect, getMe);
router.post("/bootstrap-admin", protect, bootstrapAdmin);
router.post(
  "/change-password",
  protect,
  requirePermission(PERMISSIONS.SECURITY_MANAGE_OWN),
  validate(schemas.changePassword),
  changePassword,
);
router.get(
  "/security",
  protect,
  requirePermission(PERMISSIONS.SECURITY_MANAGE_OWN),
  getSecurityOverview,
);
router.delete(
  "/sessions/:sessionId",
  protect,
  requirePermission(PERMISSIONS.SECURITY_MANAGE_OWN),
  revokeSession,
);
router.post(
  "/sessions/revoke-others",
  protect,
  requirePermission(PERMISSIONS.SECURITY_MANAGE_OWN),
  revokeOtherSessions,
);
router.post(
  "/security/alerts/:alertId/acknowledge",
  protect,
  requirePermission(PERMISSIONS.SECURITY_MANAGE_OWN),
  acknowledgeSecurityAlert,
);

module.exports = router;
