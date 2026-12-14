const mongoose = require("mongoose");
const { DEFAULT_ROLE_PERMISSIONS } = require("../config/rbac.js");

const SystemSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "global", unique: true },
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
    platformName: { type: String, default: "MockInterview AI" },
    maintenanceMode: { type: Boolean, default: false },
  },
  { timestamps: true },
);

async function getSystemSettings() {
  let settings = await mongoose.model("SystemSettings").findOne({ key: "global" });
  if (!settings) {
    settings = await mongoose.model("SystemSettings").create({ key: "global" });
  }
  return settings;
}

module.exports = {
  SystemSettings: mongoose.model("SystemSettings", SystemSettingsSchema),
  getSystemSettings,
};
