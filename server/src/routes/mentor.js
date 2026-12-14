const express = require("express");
const {
  listStudentsForMentor,
  getStudentDetailsForMentor,
  submitMentorFeedback,
  getMyMentorFeedback,
} = require("../controllers/mentorcontroller.js");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");

const router = express.Router();

router.use(protect);

router.get(
  "/my-feedback",
  requirePermission(PERMISSIONS.MENTOR_FEEDBACK_READ),
  getMyMentorFeedback,
);
router.get(
  "/students",
  requirePermission(PERMISSIONS.PLACEMENT_READ_ALL, PERMISSIONS.INTERVIEW_READ_ALL),
  listStudentsForMentor,
);
router.get(
  "/students/:studentId",
  requirePermission(PERMISSIONS.PLACEMENT_READ_ALL, PERMISSIONS.INTERVIEW_READ_ALL),
  getStudentDetailsForMentor,
);
router.post(
  "/feedback",
  requirePermission(PERMISSIONS.MENTOR_FEEDBACK_WRITE),
  submitMentorFeedback,
);

module.exports = router;
