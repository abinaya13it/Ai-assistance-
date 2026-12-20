const User = require("../models/User.js");
const Interview = require("../models/Interview.js");
const PlacementProfile = require("../models/PlacementProfile.js");
const MentorFeedback = require("../models/MentorFeedback.js");
const MentorAssignment = require("../models/MentorAssignment.js");
const { recordAuditLog } = require("../models/AuditLog.js");
const { PERMISSIONS } = require("../config/rbac.js");

function hasAllStudentReadOverride(req) {
  return (req.userPermissions || []).includes(PERMISSIONS.INTERVIEW_READ_ALL);
}

const listStudentsForMentor = async (req, res) => {
  try {
    const canSeeAll = hasAllStudentReadOverride(req);
    let studentFilter = { role: "student" };

    if (!canSeeAll) {
      const assignments = await MentorAssignment.find({ mentorId: req.userId }).select(
        "studentId",
      );
      const assignedIds = assignments.map((a) => a.studentId);
      studentFilter = { _id: { $in: assignedIds }, role: "student" };
    }

    const students = await User.find(studentFilter)
      .select("name email isActive isEmailVerified lastLoginAt createdAt")
      .sort({ createdAt: -1 });

    const studentIds = students.map((s) => s._id);
    const [interviews, profiles, feedbackCounts] = await Promise.all([
      Interview.aggregate([
        { $match: { userId: { $in: studentIds }, isComplete: true } },
        {
          $group: {
            _id: "$userId",
            interviewCount: { $sum: 1 },
            avgScore: { $avg: "$score" },
            lastInterviewAt: { $max: "$createdAt" },
          },
        },
      ]),
      PlacementProfile.find({ userId: { $in: studentIds } }).select(
        "userId candidateType targetDomain latestReport",
      ),
      MentorFeedback.aggregate([
        { $match: { studentId: { $in: studentIds } } },
        { $group: { _id: "$studentId", count: { $sum: 1 } } },
      ]),
    ]);

    const interviewMap = new Map(interviews.map((i) => [i._id.toString(), i]));
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
    const fbMap = new Map(feedbackCounts.map((f) => [f._id.toString(), f.count]));

    const result = students.map((s) => {
      const id = s._id.toString();
      const iv = interviewMap.get(id);
      const prof = profileMap.get(id);
      return {
        id,
        name: s.name,
        email: s.email,
        isActive: s.isActive !== false,
        interviewCount: iv?.interviewCount || 0,
        avgScore: iv ? Math.round(iv.avgScore) : 0,
        lastInterviewAt: iv?.lastInterviewAt || null,
        candidateType: prof?.candidateType || "fresher",
        targetDomain: prof?.targetDomain || "General",
        readinessScore: prof?.latestReport?.overallScore ?? null,
        readinessCategory: prof?.latestReport?.category ?? null,
        feedbackCount: fbMap.get(id) || 0,
      };
    });

    res.json({ students: result, scopedToAssignments: !canSeeAll });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch students" });
  }
};

const getStudentDetailsForMentor = async (req, res) => {
  try {
    const { studentId } = req.params;
    const student = await User.findById(studentId).select(
      "name email role isActive lastLoginAt createdAt",
    );
    if (!student || String(student.role || "student").toLowerCase() !== "student") {
      return res.status(404).json({ message: "Student not found" });
    }

    if (!hasAllStudentReadOverride(req)) {
      const assigned = await MentorAssignment.findOne({
        mentorId: req.userId,
        studentId,
      });
      if (!assigned) {
        return res.status(403).json({
          message: "You can only inspect students assigned to you.",
          code: "FORBIDDEN",
        });
      }
    }

    const [interviews, profile, feedbackList] = await Promise.all([
      Interview.find({ userId: studentId, isComplete: true })
        .select(
          "domain company companyType score duration questionsAnswered finalReport createdAt",
        )
        .sort({ createdAt: -1 })
        .limit(15),
      PlacementProfile.findOne({ userId: studentId }),
      MentorFeedback.find({ studentId })
        .populate("mentorId", "name email role")
        .sort({ createdAt: -1 }),
    ]);

    res.json({
      student: {
        id: student._id,
        name: student.name,
        email: student.email,
        lastLoginAt: student.lastLoginAt,
      },
      interviews,
      placementProfile: profile
        ? {
            candidateType: profile.candidateType,
            targetDomain: profile.targetDomain,
            latestReport: profile.latestReport,
            history: profile.history,
          }
        : null,
      feedback: feedbackList,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load student details" });
  }
};

const submitMentorFeedback = async (req, res) => {
  try {
    const {
      studentId,
      interviewId = null,
      rating = 4,
      strengths = [],
      actionItems = [],
      comment,
    } = req.body || {};

    if (!studentId || !comment || !String(comment).trim()) {
      return res
        .status(400)
        .json({ message: "studentId and feedback comment are required" });
    }

    const student = await User.findById(studentId);
    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }
    if (String(student.role || "").toLowerCase() !== "student") {
      return res.status(400).json({
        message: "Mentor feedback can only be submitted for users with role 'student'.",
      });
    }

    if (!hasAllStudentReadOverride(req)) {
      const assigned = await MentorAssignment.findOne({
        mentorId: req.userId,
        studentId,
      });
      if (!assigned) {
        return res.status(403).json({
          message: "You can only provide feedback to your assigned students.",
          code: "FORBIDDEN",
        });
      }
    }

    const cleanList = (arr) =>
      Array.isArray(arr)
        ? arr.map((x) => String(x).trim()).filter(Boolean).slice(0, 6)
        : String(arr || "")
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean)
            .slice(0, 6);

    const feedback = await MentorFeedback.create({
      studentId,
      mentorId: req.userId,
      interviewId: interviewId || null,
      rating: Math.max(1, Math.min(5, Number(rating) || 4)),
      strengths: cleanList(strengths),
      actionItems: cleanList(actionItems),
      comment: String(comment).trim(),
    });

    await feedback.populate("mentorId", "name email role");

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "MENTOR",
      action: "MENTOR_FEEDBACK_CREATED",
      targetId: studentId,
      details: { rating: feedback.rating, interviewId: feedback.interviewId },
    });

    res.status(201).json({ feedback });
  } catch (err) {
    res.status(500).json({ message: "Failed to save feedback" });
  }
};

const getMyMentorFeedback = async (req, res) => {
  try {
    const feedback = await MentorFeedback.find({ studentId: req.userId })
      .populate("mentorId", "name email role")
      .populate("interviewId", "domain company score createdAt")
      .sort({ createdAt: -1 });

    res.json({ feedback });
  } catch (err) {
    res.status(500).json({ message: "Failed to load mentor feedback" });
  }
};

module.exports = {
  listStudentsForMentor,
  getStudentDetailsForMentor,
  submitMentorFeedback,
  getMyMentorFeedback,
};
