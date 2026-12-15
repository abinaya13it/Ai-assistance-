const mongoose = require("mongoose");

const ChallengeAttemptSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    challengeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Challenge",
      required: true,
      index: true,
    },
    category: { type: String, required: true },
    type: { type: String, enum: ["daily", "weekly"], required: true },
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    score: { type: Number, required: true, min: 0, max: 100 },
    timeBonus: { type: Number, default: 0 },
    pointsEarned: { type: Number, default: 0 },
    correctCount: { type: Number, default: 0 },
    totalQuestions: { type: Number, default: 0 },
    timeTakenSec: { type: Number, default: 0 },
    breakdown: { type: [mongoose.Schema.Types.Mixed], default: [] },
    completedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

ChallengeAttemptSchema.index({ userId: 1, challengeId: 1 }, { unique: true });

module.exports = mongoose.model("ChallengeAttempt", ChallengeAttemptSchema);
