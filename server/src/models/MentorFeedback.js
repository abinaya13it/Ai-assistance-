const mongoose = require("mongoose");

const MentorFeedbackSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    mentorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    interviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Interview",
      default: null,
    },
    rating: { type: Number, min: 1, max: 5, default: 4 },
    strengths: { type: [String], default: [] },
    actionItems: { type: [String], default: [] },
    comment: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("MentorFeedback", MentorFeedbackSchema);
