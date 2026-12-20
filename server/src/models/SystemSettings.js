const mongoose = require("mongoose");
const { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS } = require("../config/rbac.js");

const SystemSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "global", unique: true },
    adminBootstrapped: { type: Boolean, default: false },
    security: {
      requireEmailVerification: { type: Boolean, default: true },
      maxFailedLoginAttempts: { type: Number, default: 5, min: 3, max: 15 },
      lockoutDurationMinutes: { type: Number, default: 15, min: 1, max: 120 },
      preventDuplicateSessions: { type: Boolean, default: true },
      passwordMaxAgeDays: { type: Number, default: 90, min: 7, max: 365 },
    },
    rolePermissions: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({ ...DEFAULT_ROLE_PERMISSIONS }),
    },
    knownPermissions: {
      type: [String],
      default: () => [...ALL_PERMISSIONS],
    },
    platformName: { type: String, default: "MockInterview AI" },
    maintenanceMode: { type: Boolean, default: false },
  },
  { timestamps: true },
);

async function getSystemSettings() {
  let settings = await mongoose.model("SystemSettings").findOne({ key: "global" });
  if (!settings) {
    settings = await mongoose.model("SystemSettings").create({ key: "global" });
    return settings;
  }

  // One-time sync for newly introduced permissions (e.g. recruiter:create / recruiter:read_own)
  // without re-granting permissions an admin intentionally removed previously.
  const known = new Set(Array.isArray(settings.knownPermissions) ? settings.knownPermissions : []);
  const newlyAdded = ALL_PERMISSIONS.filter((p) => !known.has(p));

  if (newlyAdded.length > 0) {
    const roleMap =
      settings.rolePermissions && typeof settings.rolePermissions === "object"
        ? { ...settings.rolePermissions }
        : { ...DEFAULT_ROLE_PERMISSIONS };

    let changed = false;
    for (const [role, defaultPerms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
      const current = Array.isArray(roleMap[role]) ? roleMap[role] : [];
      const toGrant = newlyAdded.filter(
        (p) => defaultPerms.includes(p) && !current.includes(p),
      );
      if (toGrant.length > 0) {
        roleMap[role] = Array.from(new Set([...current, ...toGrant]));
        changed = true;
      }
    }

    settings.knownPermissions = [...ALL_PERMISSIONS];
    if (changed) {
      settings.rolePermissions = roleMap;
      settings.markModified("rolePermissions");
    }
    await settings.save();
  }

  return settings;
}

module.exports = {
  SystemSettings: mongoose.model("SystemSettings", SystemSettingsSchema),
  getSystemSettings,
};
