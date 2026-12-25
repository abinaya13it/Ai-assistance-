
const mongoose = require("mongoose");

const RecruiterMessageSchema = new mongoose.Schema({
  role: {
    type: String,
    enum: ["recruiter", "candidate"],
    required: true,
  },
  content: {
    type: String,
    required: true,
  },
  questionType: {
    type: String,
    enum: [
      "introduction",
      "behavioral",
      "technical",
      "situational",
      "company_specific",
      "closing",
    ],
    default: null,
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
});

const RecruiterSessionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  company: {
    type: String,
    required: true,
    trim: true,
  },
  role: {
    type: String,
    required: true,
    trim: true,
  },
  experienceLevel: {
    type: String,
    enum: ["Fresher", "Junior", "Mid-Level", "Senior"],
    default: "Fresher",
  },
  candidateType: {
    type: String,
    enum: ["fresher", "experienced"],
    default: "fresher",
  },
  targetDomain: {
    type: String,
    required: true,
  },
  difficulty: {
    type: String,
    enum: ["Easy", "Medium", "Hard"],
    default: "Medium",
  },
  defaultDifficulty: {
    type: String,
    enum: ["Easy", "Medium", "Hard"],
    default: "Medium",
  },
  totalQuestions: {
    type: Number,
    default: 5,
    min: 5,
    max: 10,
  },
  currentQuestion: {
    type: Number,
    default: 0,
  },
isSubmitting: {
  type: Boolean,
  default: false,
},
  messages: {
    type: [RecruiterMessageSchema],
    default: [],
  },
  evaluationHistory: {
    type: [mongoose.Schema.Types.Mixed],
    default: [],
  },
  finalReport: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
  hiringDecision: {
    type: String,
    enum: ["Strong Hire", "Hire", "Maybe", "No Hire", null],
    default: null,
  },
  isComplete: {
    type: Boolean,
    default: false,
  },
  startedAt: {
    type: Date,
    default: Date.now,
  },
  completedAt: {
    type: Date,
    default: null,
  },
});

module.exports = mongoose.model(
  "RecruiterSession",
  RecruiterSessionSchema,
);
