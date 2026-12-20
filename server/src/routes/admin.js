const express = require("express");
const {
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
} = require("../controllers/admincontroller.js");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const { validate, schemas } = require("../middleware/validate.js");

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
  validate(schemas.adminUpdateSettings),
  updateAdminSettings,
);
router.put(
  "/roles",
  requirePermission(PERMISSIONS.ADMIN_ROLES_MANAGE),
  validate(schemas.upsertRole),
  upsertRolePermissions,
);
router.delete(
  "/roles/:roleName",
  requirePermission(PERMISSIONS.ADMIN_ROLES_MANAGE),
  deleteRole,
);
router.get(
  "/mentor-assignments",
  requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE),
  listMentorAssignments,
);
router.post(
  "/mentor-assignments",
  requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE),
  validate(schemas.mentorAssignment),
  createMentorAssignment,
);
router.delete(
  "/mentor-assignments/:id",
  requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE),
  removeMentorAssignment,
);
router.get(
  "/companies",
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  listCompanyProfilesAdmin,
);
router.post(
  "/companies",
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validate(schemas.companyProfile),
  createCompanyProfileAdmin,
);
router.put(
  "/companies/:id",
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validate(schemas.companyProfile),
  updateCompanyProfileAdmin,
);
router.delete(
  "/companies/:id",
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  deleteCompanyProfileAdmin,
);

module.exports = router;
