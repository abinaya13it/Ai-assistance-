const mongoose = require("mongoose");

const SkillQuizSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    domain: { type: String, required: true },
    answerKey: [
      {
        id: { type: String, required: true },
        topic: { type: String, required: true },
        correctIndex: { type: Number, required: true },
      },
    ],
    used: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

SkillQuizSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("SkillQuiz", SkillQuizSchema);
