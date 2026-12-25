const mongoose = require("mongoose");

const BadgeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: "" },
    earnedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const RankHistorySchema = new mongoose.Schema(
  {
    recordedAt: { type: Date, default: Date.now },
    totalPoints: { type: Number, required: true },
    rank: { type: String, required: true },
    challengeId: { type: mongoose.Schema.Types.ObjectId, ref: "Challenge" },
    score: { type: Number, default: 0 },
  },
  { _id: false },
);

const UserArenaStatsSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    totalPoints: { type: Number, default: 0 },
    rank: {
      type: String,
      enum: ["Bronze", "Silver", "Gold", "Platinum", "Diamond"],
      default: "Bronze",
    },
    currentStreak: { type: Number, default: 0 },
    longestStreak: { type: Number, default: 0 },
    lastCompletedDay: { type: String, default: null },
    challengesCompleted: { type: Number, default: 0 },
    perfectScores: { type: Number, default: 0 },
    categoryCompletions: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({
        HR: 0,
        Technical: 0,
        Aptitude: 0,
        "Domain-Specific": 0,
      }),
    },
    badges: { type: [BadgeSchema], default: [] },
    rankHistory: { type: [RankHistorySchema], default: [] },
    // Server-side start timestamps keyed by challengeId to prevent client time spoofing
    activeStarts: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true },
);

module.exports = mongoose.model("UserArenaStats", UserArenaStatsSchema);
