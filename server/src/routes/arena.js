const express = require("express");
const {
  getActiveChallenges,
  getChallengeById,
  submitChallengeAttempt,
  getLeaderboard,
  getMyArenaStats,
  listAllChallengesAdmin,
  createCustomChallenge,
  updateChallengeStatus,
} = require("../controllers/arenacontroller.js");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const { validate, schemas } = require("../middleware/validate.js");

const router = express.Router();

router.use(protect);

router.get(
  "/challenges",
  requirePermission(PERMISSIONS.ARENA_PLAY),
  getActiveChallenges,
);
router.get(
  "/challenges/:id",
  requirePermission(PERMISSIONS.ARENA_PLAY),
  getChallengeById,
);
router.post(
  "/challenges/:id/submit",
  requirePermission(PERMISSIONS.ARENA_PLAY),
  validate(schemas.submitChallenge),
  submitChallengeAttempt,
);
router.get(
  "/leaderboard",
  requirePermission(PERMISSIONS.ARENA_PLAY),
  getLeaderboard,
);
router.get("/me", requirePermission(PERMISSIONS.ARENA_PLAY), getMyArenaStats);

router.get(
  "/admin/challenges",
  requirePermission(PERMISSIONS.ARENA_MANAGE),
  listAllChallengesAdmin,
);
router.post(
  "/admin/challenges",
  requirePermission(PERMISSIONS.ARENA_MANAGE),
  validate(schemas.createChallenge),
  createCustomChallenge,
);
router.patch(
  "/admin/challenges/:id",
  requirePermission(PERMISSIONS.ARENA_MANAGE),
  updateChallengeStatus,
);

module.exports = router;
