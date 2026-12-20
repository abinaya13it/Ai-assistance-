const express = require("express");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const { validate, schemas } = require("../middleware/validate.js");
const {
  getReadinessProfile,
  evaluateReadiness,
  updateCandidateSettings,
  getSkillAssessmentQuestions,
  submitSkillAssessment,
} = require("../controllers/placementcontroller.js");

const router = express.Router();

router.use(protect);

router.get(
  "/readiness",
  requirePermission(PERMISSIONS.PLACEMENT_READ_OWN),
  getReadinessProfile,
);
router.post(
  "/evaluate",
  requirePermission(PERMISSIONS.PLACEMENT_MANAGE_OWN),
  validate(schemas.evaluatePlacement),
  evaluateReadiness,
);
router.put(
  "/settings",
  requirePermission(PERMISSIONS.PLACEMENT_MANAGE_OWN),
  validate(schemas.placementSettings),
  updateCandidateSettings,
);
router.post(
  "/skill-assessment/questions",
  requirePermission(PERMISSIONS.PLACEMENT_MANAGE_OWN),
  validate(schemas.skillQuizQuestions),
  getSkillAssessmentQuestions,
);
router.post(
  "/skill-assessment/submit",
  requirePermission(PERMISSIONS.PLACEMENT_MANAGE_OWN),
  validate(schemas.skillQuizSubmit),
  submitSkillAssessment,
);

module.exports = router;
