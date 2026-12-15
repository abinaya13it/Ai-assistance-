const mongoose = require("mongoose");

const ARENA_CATEGORIES = ["HR", "Technical", "Aptitude", "Domain-Specific"];
const ARENA_TYPES = ["daily", "weekly"];

const ArenaQuestionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    topic: { type: String, default: "General" },
    prompt: { type: String, required: true },
    type: { type: String, enum: ["mcq", "open"], default: "mcq" },
    options: { type: [String], default: [] },
    correctIndex: { type: Number, default: 0 },
    rubric: { type: String, default: "" },
    points: { type: Number, default: 20 },
  },
  { _id: false },
);

const ChallengeSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    category: {
      type: String,
      enum: ARENA_CATEGORIES,
      required: true,
    },
    domain: { type: String, default: "General" },
    type: {
      type: String,
      enum: ARENA_TYPES,
      required: true,
    },
    periodKey: { type: String, default: null, index: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    timeLimitSec: { type: Number, default: 300, min: 60, max: 3600 },
    questions: { type: [ArenaQuestionSchema], required: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: String, default: "ai" },
  },
  { timestamps: true },
);

ChallengeSchema.index(
  { periodKey: 1 },
  { unique: true, partialFilterExpression: { periodKey: { $type: "string" } } },
);

module.exports = {
  Challenge: mongoose.model("Challenge", ChallengeSchema),
  ARENA_CATEGORIES,
  ARENA_TYPES,
};
