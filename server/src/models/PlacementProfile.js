const mongoose = require("mongoose");
const {
  CANDIDATE_TRACKS,
  DEFAULT_SCORING_RULES,
} = require("../config/readinessConfig.js");

const SkillAssessmentSchema = new mongoose.Schema(
  {
    domain: { type: String, required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    totalQuestions: { type: Number, default: 5 },
    correctCount: { type: Number, default: 0 },
    strongTopics: { type: [String], default: [] },
    weakTopics: { type: [String], default: [] },
    assessedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const ReadinessHistorySchema = new mongoose.Schema(
  {
    recordedAt: { type: Date, default: Date.now },
    overallScore: { type: Number, required: true },
    resumeScore: { type: Number, default: 0 },
    interviewScore: { type: Number, default: 0 },
    skillScore: { type: Number, default: 0 },
    category: {
      type: String,
      enum: ["Placement Ready", "High Potential Candidate", "Needs Improvement"],
      required: true,
    },
    candidateType: {
      type: String,
      enum: CANDIDATE_TRACKS,
      default: "fresher",
    },
    interviewCount: { type: Number, default: 0 },
    trigger: { type: String, default: "manual" },
    summary: { type: String, default: "" },
    roadmapFocus: { type: [String], default: [] },
  },
  { _id: false },
);

const PlacementProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    candidateType: {
      type: String,
      enum: CANDIDATE_TRACKS,
      default: "fresher",
    },
    targetDomain: { type: String, default: "General" },
    resumeAnalysis: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    skillAssessments: {
      type: [SkillAssessmentSchema],
      default: [],
    },
    scoringRules: {
      weights: {
        resume: {
          type: Number,
          default: DEFAULT_SCORING_RULES.weights.resume,
        },
        interview: {
          type: Number,
          default: DEFAULT_SCORING_RULES.weights.interview,
        },
        skillAssessment: {
          type: Number,
          default: DEFAULT_SCORING_RULES.weights.skillAssessment,
        },
      },
      thresholds: {
        placementReadyMin: {
          type: Number,
          default: DEFAULT_SCORING_RULES.thresholds.placementReadyMin,
        },
        highPotentialMin: {
          type: Number,
          default: DEFAULT_SCORING_RULES.thresholds.highPotentialMin,
        },
        minInterviewsForReady: {
          type: Number,
          default: DEFAULT_SCORING_RULES.thresholds.minInterviewsForReady,
        },
        highPotentialTrendBonus: {
          type: Number,
          default: DEFAULT_SCORING_RULES.thresholds.highPotentialTrendBonus,
        },
      },
    },
    latestReport: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    history: {
      type: [ReadinessHistorySchema],
      default: [],
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("PlacementProfile", PlacementProfileSchema);
