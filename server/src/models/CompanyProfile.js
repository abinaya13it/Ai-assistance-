const mongoose = require("mongoose");

const CompanyProfileSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, unique: true, trim: true },
    type: {
      type: String,
      enum: ["Product-Based", "Service-Based", "Startup"],
      required: true,
    },
    defaultDifficulty: {
      type: String,
      enum: ["Easy", "Medium", "Hard"],
      default: "Medium",
    },
    passingBar: { type: Number, required: true, min: 40, max: 95 },
    style: { type: String, required: true },
    questionPatterns: { type: [String], default: [] },
    evaluationCriteria: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("CompanyProfile", CompanyProfileSchema);
