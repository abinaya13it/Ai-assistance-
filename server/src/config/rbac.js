const PERMISSIONS = {
  INTERVIEW_CREATE: "interview:create",
  INTERVIEW_READ_OWN: "interview:read_own",
  INTERVIEW_READ_ALL: "interview:read_all",
  PLACEMENT_READ_OWN: "placement:read_own",
  PLACEMENT_MANAGE_OWN: "placement:manage_own",
  PLACEMENT_READ_ALL: "placement:read_all",
  RESUME_ANALYZE: "resume:analyze",
  MENTOR_FEEDBACK_READ: "mentor:feedback_read",
  MENTOR_FEEDBACK_WRITE: "mentor:feedback_write",
  MENTOR_STUDENTS_READ: "mentor:students_read",
  SECURITY_MANAGE_OWN: "security:manage_own",
  ARENA_PLAY: "arena:play",
  ARENA_MANAGE: "arena:manage",
  ADMIN_USERS_MANAGE: "admin:users_manage",
  ADMIN_ACTIVITY_READ: "admin:activity_read",
  ADMIN_SETTINGS_MANAGE: "admin:settings_manage",
  ADMIN_ROLES_MANAGE: "admin:roles_manage",
  RECRUITER_CREATE: "recruiter:create",
RECRUITER_READ_OWN: "recruiter:read_own",
};

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

const DEFAULT_ROLE_PERMISSIONS = {
  student: [
    PERMISSIONS.INTERVIEW_CREATE,
    PERMISSIONS.INTERVIEW_READ_OWN,
    PERMISSIONS.PLACEMENT_READ_OWN,
    PERMISSIONS.PLACEMENT_MANAGE_OWN,
    PERMISSIONS.RESUME_ANALYZE,
    PERMISSIONS.MENTOR_FEEDBACK_READ,
    PERMISSIONS.SECURITY_MANAGE_OWN,
    PERMISSIONS.ARENA_PLAY,
    PERMISSIONS.RECRUITER_CREATE,
PERMISSIONS.RECRUITER_READ_OWN,
  ],
  mentor: [
    PERMISSIONS.MENTOR_STUDENTS_READ,
    PERMISSIONS.MENTOR_FEEDBACK_READ,
    PERMISSIONS.MENTOR_FEEDBACK_WRITE,
    PERMISSIONS.SECURITY_MANAGE_OWN,
  ],
  admin: [...ALL_PERMISSIONS],
};

function getRolePermissionsMap(customMap) {
  const merged = {};
  for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    merged[role] = Array.from(new Set(perms));
  }
  if (customMap && typeof customMap === "object") {
    for (const [role, perms] of Object.entries(customMap)) {
      if (Array.isArray(perms)) {
        merged[role] = Array.from(new Set(perms));
      }
    }
  }
  // Always ensure admin retains every defined system permission, including newly added ones.
  merged.admin = Array.from(new Set([...(merged.admin || []), ...ALL_PERMISSIONS]));
  return merged;
}

function resolveUserPermissions(user, customRoleMap = null) {
  if (!user) return [];
  const roleMap = getRolePermissionsMap(customRoleMap);
  const roleKey = String(user.role || "student").toLowerCase();
  const basePerms = roleMap[roleKey] || roleMap.student || [];
  const customPerms = Array.isArray(user.customPermissions)
    ? user.customPermissions
    : [];
  const deniedSet = new Set(
    Array.isArray(user.deniedPermissions) ? user.deniedPermissions : [],
  );

  return Array.from(new Set([...basePerms, ...customPerms])).filter(
    (p) => !deniedSet.has(p),
  );
}

const BUILTIN_ROLES = ["student", "mentor", "admin"];

module.exports = {
  PERMISSIONS,
  ALL_PERMISSIONS,
  BUILTIN_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  getRolePermissionsMap,
  resolveUserPermissions,
};
