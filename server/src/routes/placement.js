const express = require("express");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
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
  evaluateReadiness,
);
router.put(
  "/settings",
  requirePermission(PERMISSIONS.PLACEMENT_MANAGE_OWN),
  updateCandidateSettings,
);
router.post(
  "/skill-assessment/questions",
  requirePermission(PERMISSIONS.PLACEMENT_MANAGE_OWN),
  getSkillAssessmentQuestions,
);
router.post(
  "/skill-assessment/submit",
  requirePermission(PERMISSIONS.PLACEMENT_MANAGE_OWN),
  submitSkillAssessment,
);

module.exports = router;
