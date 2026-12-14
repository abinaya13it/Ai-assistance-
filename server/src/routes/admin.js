const express = require("express");
const {
  listUsers,
  updateUserAccess,
  getPlatformActivity,
  getAdminSettings,
  updateAdminSettings,
  upsertRolePermissions,
} = require("../controllers/admincontroller.js");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");

const router = express.Router();

router.use(protect);

router.get("/users", requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE), listUsers);
router.patch(
  "/users/:userId",
  requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE),
  updateUserAccess,
);
router.get(
  "/activity",
  requirePermission(PERMISSIONS.ADMIN_ACTIVITY_READ),
  getPlatformActivity,
);
router.get(
  "/settings",
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  getAdminSettings,
);
router.put(
  "/settings",
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  updateAdminSettings,
);
router.put(
  "/roles",
  requirePermission(PERMISSIONS.ADMIN_ROLES_MANAGE),
  upsertRolePermissions,
);

module.exports = router;
