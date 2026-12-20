const express = require("express");
const {
  listStudentsForMentor,
  getStudentDetailsForMentor,
  submitMentorFeedback,
  getMyMentorFeedback,
} = require("../controllers/mentorcontroller.js");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const { validate, schemas } = require("../middleware/validate.js");

const router = express.Router();

router.use(protect);

router.get(
  "/my-feedback",
  requirePermission(PERMISSIONS.MENTOR_FEEDBACK_READ),
  getMyMentorFeedback,
);
router.get(
  "/students",
  requirePermission(PERMISSIONS.MENTOR_STUDENTS_READ),
  listStudentsForMentor,
);
router.get(
  "/students/:studentId",
  requirePermission(PERMISSIONS.MENTOR_STUDENTS_READ),
  getStudentDetailsForMentor,
);
router.post(
  "/feedback",
  requirePermission(PERMISSIONS.MENTOR_FEEDBACK_WRITE),
  validate(schemas.mentorFeedback),
  submitMentorFeedback,
);

module.exports = router;
