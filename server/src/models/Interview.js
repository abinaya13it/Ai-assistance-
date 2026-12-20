const mongoose = require("mongoose");

const MessageSchema = new mongoose.Schema({
  role: { type: String, enum: ["ai", "user"], required: true },
  content: { type: String, required: true },
  difficulty: { type: String, enum: ["Easy", "Medium", "Hard"] },
  timestamp: { type: Date, default: Date.now },
});

const DifficultyStepSchema = new mongoose.Schema(
  {
    questionNumber: { type: Number, required: true },
    question: { type: String, required: true },
    answer: { type: String, default: "" },
    difficulty: { type: String, enum: ["Easy", "Medium", "Hard"], required: true },
    nextDifficulty: { type: String, enum: ["Easy", "Medium", "Hard"], required: true },
    action: {
      type: String,
      enum: ["increase", "maintain", "decrease"],
      required: true,
    },
    score: { type: Number, default: 0 },
    skipped: { type: Boolean, default: false },
    repeated: { type: Boolean, default: false },
    feedback: { type: String, default: "" },
  },
  { _id: false },
);

const InterviewSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  domain: { type: String, required: true },
  company: { type: String, default: null },
  companyType: { type: String, default: null },
  totalQuestions: { type: Number, default: 5, min: 5, max: 10 },
  isSubmitting: { type: Boolean, default: false },
  currentDifficulty: {
    type: String,
    enum: ["Easy", "Medium", "Hard"],
    default: "Medium",
  },
  askedQuestions: { type: [String], default: [] },
  difficultyHistory: { type: [DifficultyStepSchema], default: [] },
  score: { type: Number, default: 0 },
  duration: { type: Number, default: 0 }, // minutes
  questionsAnswered: { type: Number, default: 0 },
  messages: [MessageSchema],
  feedback: { type: String, default: "" },
  finalReport: { type: mongoose.Schema.Types.Mixed, default: null },
  isComplete: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Interview", InterviewSchema);
