const express = require("express");
const {
  getCompanyProfiles,
  startInterview,
  submitAnswer,
  getInterviews,
  getInterview,
} = require("../controllers/interviewcontroller.js");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const { validate, schemas } = require("../middleware/validate.js");

const router = express.Router();

router.use(protect); // all routes require auth

router.get("/companies", getCompanyProfiles);
router.post(
  "/start",
  requirePermission(PERMISSIONS.INTERVIEW_CREATE),
  validate(schemas.startInterview),
  startInterview,
);
router.post(
  "/submit-answer",
  requirePermission(PERMISSIONS.INTERVIEW_CREATE),
  validate(schemas.submitAnswer),
  submitAnswer,
);
router.get("/", requirePermission(PERMISSIONS.INTERVIEW_READ_OWN), getInterviews);
router.get("/:id", requirePermission(PERMISSIONS.INTERVIEW_READ_OWN), getInterview);

module.exports = router;
