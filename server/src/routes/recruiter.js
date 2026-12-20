
const express = require("express");

const {
  startRecruiter,
  submitRecruiterAnswer,
  getRecruiterSessions,
  getRecruiterSession,
} = require("../controllers/recruitercontroller.js");

const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const { validate, schemas } = require("../middleware/validate.js");

const router = express.Router();

router.use(protect);

router.post(
  "/start",
  requirePermission(PERMISSIONS.RECRUITER_CREATE),
  validate(schemas.startRecruiter),
  startRecruiter
);

router.post(
  "/submit-answer",
  requirePermission(PERMISSIONS.RECRUITER_CREATE),
  validate(schemas.submitRecruiterAnswer),
  submitRecruiterAnswer
);

router.get(
  "/",
  requirePermission(PERMISSIONS.RECRUITER_READ_OWN),
  getRecruiterSessions
);

router.get(
  "/:id",
  requirePermission(PERMISSIONS.RECRUITER_READ_OWN),
  getRecruiterSession
);

module.exports = router;
