const mongoose = require("mongoose");

const AuditLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    actorEmail: { type: String, default: "" },
    actorRole: { type: String, default: "" },
    category: {
      type: String,
      enum: ["AUTH", "SECURITY", "RBAC_DENIED", "INTERVIEW", "MENTOR", "ADMIN", "ARENA"],
      required: true,
    },
    action: { type: String, required: true },
    targetId: { type: String, default: "" },
    ipAddress: { type: String, default: "" },
    deviceLabel: { type: String, default: "" },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

async function recordAuditLog({
  actorId = null,
  actorEmail = "",
  actorRole = "",
  category,
  action,
  targetId = "",
  ipAddress = "",
  deviceLabel = "",
  details = {},
}) {
  try {
    await mongoose.model("AuditLog").create({
      actorId,
      actorEmail,
      actorRole,
      category,
      action,
      targetId,
      ipAddress,
      deviceLabel,
      details,
    });
  } catch (err) {
    console.error("AuditLog write failed:", err.message);
  }
}

module.exports = {
  AuditLog: mongoose.model("AuditLog", AuditLogSchema),
  recordAuditLog,
};
