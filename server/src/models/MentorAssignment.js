const mongoose = require("mongoose");

const MentorAssignmentSchema = new mongoose.Schema(
  {
    mentorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

MentorAssignmentSchema.index({ mentorId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model("MentorAssignment", MentorAssignmentSchema);
