const express = require("express");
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

const router = express.Router();

router.post("/register", register);
router.post("/verify-email", verifyEmail);
router.get("/verify-email", verifyEmail);
router.post("/resend-verification", resendVerification);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

router.post("/logout", protect, logout);
router.get("/me", protect, getMe);
router.post("/bootstrap-admin", protect, bootstrapAdmin);
router.post(
  "/change-password",
  protect,
  requirePermission(PERMISSIONS.SECURITY_MANAGE_OWN),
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
