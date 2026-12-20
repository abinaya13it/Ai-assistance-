const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { DEFAULT_ROLE_PERMISSIONS } = require("../config/rbac.js");

const LoginHistorySchema = new mongoose.Schema(
  {
    timestamp: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ["success", "failed", "locked", "blocked"],
      required: true,
    },
    ipAddress: { type: String, default: "127.0.0.1" },
    deviceLabel: { type: String, default: "Unknown Device" },
    userAgent: { type: String, default: "" },
    reason: { type: String, default: "" },
  },
  { _id: false },
);

const SecurityAlertSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    severity: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    ipAddress: { type: String, default: "" },
    deviceLabel: { type: String, default: "" },
    acknowledged: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, unique: true },
  password: { type: String, required: true, minlength: 8 },

  // Role-Based Access Control (RBAC)
  role: {
    type: String,
    default: "student",
    lowercase: true,
    trim: true,
    validate: {
      validator: async function (val) {
        const normalized = String(val || "").trim().toLowerCase();
        if (DEFAULT_ROLE_PERMISSIONS[normalized]) return true;
        try {
          const settings = await mongoose
            .model("SystemSettings")
            .findOne({ key: "global" })
            .select("rolePermissions");
          return Boolean(settings?.rolePermissions && settings.rolePermissions[normalized]);
        } catch {
          return false;
        }
      },
      message: (props) => `Role "${props.value}" does not exist in role map.`,
    },
  },
  customPermissions: { type: [String], default: [] },
  deniedPermissions: { type: [String], default: [] },
  isActive: { type: Boolean, default: true },

  // Email verification
  isEmailVerified: { type: Boolean, default: false },
  emailVerificationTokenHash: { type: String, default: null, select: false },
  emailVerificationExpires: { type: Date, default: null, select: false },

  // Password reset & password policies
  passwordResetTokenHash: { type: String, default: null, select: false },
  passwordResetExpires: { type: Date, default: null, select: false },
  passwordChangedAt: { type: Date, default: Date.now },
  passwordHistory: { type: [String], default: [], select: false },
  mustChangePassword: { type: Boolean, default: false },

  // Brute-force & account lockout
  failedLoginAttempts: { type: Number, default: 0 },
  lockUntil: { type: Date, default: null },

  // Login tracking & security alerts
  lastLoginAt: { type: Date, default: null },
  lastLoginIp: { type: String, default: "" },
  lastLoginDevice: { type: String, default: "" },
  knownDeviceFingerprints: { type: [String], default: [] },
  loginHistory: { type: [LoginHistorySchema], default: [] },
  securityAlerts: { type: [SecurityAlertSchema], default: [] },

  createdAt: { type: Date, default: Date.now },
});

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  const hashed = await bcrypt.hash(this.password, 12);
  this.password = hashed;
  this.passwordChangedAt = new Date();
  this.passwordHistory = [hashed, ...(this.passwordHistory || [])].slice(0, 3);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.isLocked = function () {
  return Boolean(this.lockUntil && this.lockUntil.getTime() > Date.now());
};

module.exports = mongoose.model("User", userSchema);
