const { Challenge, ARENA_CATEGORIES } = require("../models/Challenge.js");
const ChallengeAttempt = require("../models/ChallengeAttempt.js");
const UserArenaStats = require("../models/UserArenaStats.js");
const { recordAuditLog } = require("../models/AuditLog.js");
const {
  RANK_TIERS,
  getEffectiveStreak,
  getRankProgress,
  sanitizeChallengeForClient,
  ensureActiveChallenges,
  applyGamificationUpdate,
} = require("../services/arenaService.js");

const getActiveChallenges = async (req, res) => {
  try {
    await ensureActiveChallenges();
    const now = new Date();
    const category = req.query?.category;
    const filter = {
      isActive: true,
      startsAt: { $lte: now },
      endsAt: { $gte: now },
    };
    if (category && ARENA_CATEGORIES.includes(category)) {
      filter.category = category;
    }

    const [challenges, attempts] = await Promise.all([
      Challenge.find(filter).sort({ type: 1, category: 1, startsAt: -1 }),
      ChallengeAttempt.find({ userId: req.userId }).select(
        "challengeId score pointsEarned timeTakenSec completedAt",
      ),
    ]);

    const attemptMap = new Map(
      attempts.map((a) => [a.challengeId.toString(), a]),
    );

    const payload = challenges.map((ch) => {
      const sanitized = sanitizeChallengeForClient(ch);
      const attempt = attemptMap.get(ch._id.toString()) || null;
      return {
        ...sanitized,
        completed: Boolean(attempt),
        myAttempt: attempt
          ? {
              score: attempt.score,
              pointsEarned: attempt.pointsEarned,
              timeTakenSec: attempt.timeTakenSec,
              completedAt: attempt.completedAt,
            }
          : null,
      };
    });

    res.json({ challenges: payload });
  } catch (err) {
    res.status(500).json({ message: "Failed to load challenges", error: err.message });
  }
};

const getChallengeById = async (req, res) => {
  try {
    const challenge = await Challenge.findById(req.params.id);
    if (!challenge || !challenge.isActive) {
      return res.status(404).json({ message: "Challenge not found" });
    }

    const attempt = await ChallengeAttempt.findOne({
      userId: req.userId,
      challengeId: challenge._id,
    });

    // Record server-side start timestamp on first view of an uncompleted challenge
    let startedAt = null;
    if (!attempt) {
      let stats = await UserArenaStats.findOne({ userId: req.userId });
      if (!stats) {
        stats = await UserArenaStats.create({ userId: req.userId });
      }
      const chKey = challenge._id.toString();
      const activeStarts =
        stats.activeStarts && typeof stats.activeStarts === "object"
          ? { ...stats.activeStarts }
          : {};
      if (!activeStarts[chKey]) {
        activeStarts[chKey] = new Date().toISOString();
        stats.activeStarts = activeStarts;
        if (typeof stats.markModified === "function") {
          stats.markModified("activeStarts");
        }
        await stats.save();
      }
      startedAt = activeStarts[chKey];
    }

    res.json({
      challenge: sanitizeChallengeForClient(challenge),
      completed: Boolean(attempt),
      attempt: attempt || null,
      startedAt,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load challenge", error: err.message });
  }
};

const submitChallengeAttempt = async (req, res) => {
  try {
    const challenge = await Challenge.findById(req.params.id);
    if (!challenge || !challenge.isActive) {
      return res.status(404).json({ message: "Challenge not found or inactive" });
    }

    const now = new Date();
    if (challenge.endsAt < now) {
      return res.status(400).json({ message: "This challenge has already ended" });
    }

    const existing = await ChallengeAttempt.findOne({
      userId: req.userId,
      challengeId: challenge._id,
    });
    if (existing) {
      return res.status(409).json({
        message: "You have already completed this challenge.",
        code: "ALREADY_ATTEMPTED",
        attempt: existing,
      });
    }

    const { answers = {} } = req.body || {};

    // Compute elapsed time strictly on the server (ignore client-supplied timeTakenSec)
    const chKey = challenge._id.toString();
    const statsForTimer = await UserArenaStats.findOne({ userId: req.userId });
    const serverStartIso = statsForTimer?.activeStarts?.[chKey];
    let safeTime = challenge.timeLimitSec; // Conservative default (0 time bonus) if never started via GET
    if (serverStartIso) {
      const startMs = new Date(serverStartIso).getTime();
      if (Number.isFinite(startMs)) {
        const elapsedSec = Math.max(1, Math.round((now.getTime() - startMs) / 1000));
        safeTime = Math.min(elapsedSec, 7200);
      }
      // Clear consumed start timestamp
      const nextStarts = { ...(statsForTimer.activeStarts || {}) };
      delete nextStarts[chKey];
      statsForTimer.activeStarts = nextStarts;
      if (typeof statsForTimer.markModified === "function") {
        statsForTimer.markModified("activeStarts");
      }
      await statsForTimer.save();
    }

    let correctCount = 0;
    const breakdown = [];
    for (const q of challenge.questions || []) {
      const selected = Number(answers[q.id]);
      const isCorrect = Number.isInteger(selected) && selected === q.correctIndex;
      if (isCorrect) correctCount += 1;
      breakdown.push({
        id: q.id,
        topic: q.topic,
        prompt: q.prompt,
        selectedIndex: Number.isInteger(selected) ? selected : null,
        isCorrect,
      });
    }

    const totalQuestions = challenge.questions.length || 1;
    const score = Math.round((correctCount / totalQuestions) * 100);
    const timeRatio = Math.max(
      0,
      (challenge.timeLimitSec - safeTime) / Math.max(1, challenge.timeLimitSec),
    );
    const timeBonus = score >= 60 ? Math.round(timeRatio * 25) : 0;
    const pointsEarned = score + timeBonus;

    let attempt;
    try {
      attempt = await ChallengeAttempt.create({
        userId: req.userId,
        challengeId: challenge._id,
        category: challenge.category,
        type: challenge.type,
        answers,
        score,
        timeBonus,
        pointsEarned,
        correctCount,
        totalQuestions,
        timeTakenSec: safeTime,
        breakdown,
        completedAt: now,
      });
    } catch (dupErr) {
      if (dupErr.code === 11000) {
        return res.status(409).json({
          message: "You have already completed this challenge.",
          code: "ALREADY_ATTEMPTED",
        });
      }
      throw dupErr;
    }

    const { stats, newBadges } = await applyGamificationUpdate({
      userId: req.userId,
      challenge,
      score,
      pointsEarned,
      now,
    });

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "ARENA",
      action: "CHALLENGE_COMPLETED",
      targetId: challenge._id.toString(),
      details: { score, pointsEarned, rank: stats.rank },
    });

    res.status(201).json({
      attempt,
      stats: {
        totalPoints: stats.totalPoints,
        rank: stats.rank,
        rankProgress: getRankProgress(stats.totalPoints),
        currentStreak: stats.currentStreak,
        longestStreak: stats.longestStreak,
        challengesCompleted: stats.challengesCompleted,
        badges: stats.badges,
      },
      newBadges,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to submit challenge", error: err.message });
  }
};

const getLeaderboard = async (req, res) => {
  try {
    const scope = ["daily", "weekly", "all"].includes(req.query?.scope)
      ? req.query.scope
      : "all";
    const category = ARENA_CATEGORIES.includes(req.query?.category)
      ? req.query.category
      : null;

    if (scope === "all" && !category) {
      const rows = await UserArenaStats.find()
        .populate("userId", "name role")
        .sort({ totalPoints: -1, challengesCompleted: -1, updatedAt: 1 })
        .limit(25);

      const leaderboard = rows
        .filter((r) => r.userId)
        .map((r, idx) => ({
          position: idx + 1,
          userId: r.userId._id.toString(),
          name: r.userId.name,
          totalPoints: r.totalPoints,
          rank: r.rank,
          currentStreak: getEffectiveStreak(r),
          challengesCompleted: r.challengesCompleted,
          isCurrentUser: r.userId._id.toString() === req.userId,
        }));

      return res.json({ scope, category: "All", leaderboard });
    }

    const match = {};
    if (category) match.category = category;
    if (scope === "daily") {
      match.completedAt = { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) };
    } else if (scope === "weekly") {
      match.completedAt = { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) };
    }

    const agg = await ChallengeAttempt.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$userId",
          totalPoints: { $sum: "$pointsEarned" },
          challengesCompleted: { $sum: 1 },
          avgScore: { $avg: "$score" },
        },
      },
      { $sort: { totalPoints: -1, avgScore: -1 } },
      { $limit: 25 },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      {
        $lookup: {
          from: "userarenastats",
          localField: "_id",
          foreignField: "userId",
          as: "arenaStats",
        },
      },
    ]);

    const leaderboard = agg.map((row, idx) => {
      const statsDoc = row.arenaStats?.[0];
      return {
        position: idx + 1,
        userId: row._id.toString(),
        name: row.user.name,
        totalPoints: row.totalPoints,
        rank: statsDoc?.rank || "Bronze",
        currentStreak: statsDoc ? getEffectiveStreak(statsDoc) : 0,
        challengesCompleted: row.challengesCompleted,
        avgScore: Math.round(row.avgScore || 0),
        isCurrentUser: row._id.toString() === req.userId,
      };
    });

    res.json({ scope, category: category || "All", leaderboard });
  } catch (err) {
    res.status(500).json({ message: "Failed to load leaderboard", error: err.message });
  }
};

const getMyArenaStats = async (req, res) => {
  try {
    let stats = await UserArenaStats.findOne({ userId: req.userId });
    if (!stats) {
      stats = await UserArenaStats.create({ userId: req.userId });
    }

    const attempts = await ChallengeAttempt.find({ userId: req.userId }).select("score");
    const scores = (attempts || []).map((a) => Number(a.score) || 0);
    const averageScore = scores.length
      ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
      : 0;
    const bestScore = scores.length ? Math.max(...scores) : 0;

    const effectiveStreak = getEffectiveStreak(stats);
    res.json({
      stats: {
        totalPoints: stats.totalPoints,
        rank: stats.rank,
        rankProgress: getRankProgress(stats.totalPoints),
        rankTiers: RANK_TIERS,
        currentStreak: effectiveStreak,
        longestStreak: stats.longestStreak,
        challengesCompleted: stats.challengesCompleted,
        totalAttempts: scores.length,
        averageScore,
        bestScore,
        perfectScores: stats.perfectScores,
        categoryCompletions: stats.categoryCompletions,
        badges: stats.badges,
        rankHistory: stats.rankHistory,
      },
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load arena stats", error: err.message });
  }
};

// Admin challenge management
const listAllChallengesAdmin = async (req, res) => {
  try {
    const challenges = await Challenge.find().sort({ createdAt: -1 }).limit(50);
    res.json({ challenges });
  } catch (err) {
    res.status(500).json({ message: "Failed to list challenges", error: err.message });
  }
};

const createCustomChallenge = async (req, res) => {
  try {
    const {
      title,
      description = "",
      category,
      domain = "General",
      type = "daily",
      timeLimitSec = 300,
      endsAt,
      questions,
    } = req.body || {};

    const startsAt = new Date();
    const endDate = endsAt
      ? new Date(endsAt)
      : new Date(
          startsAt.getTime() +
            (type === "weekly" ? 7 : 1) * 24 * 60 * 60 * 1000,
        );

    const challenge = await Challenge.create({
      title,
      description,
      category,
      domain,
      type,
      startsAt,
      endsAt: endDate,
      timeLimitSec,
      questions: questions.map((q, idx) => ({
        id: q.id || `q${idx + 1}`,
        topic: q.topic || domain,
        prompt: q.prompt,
        type: "mcq",
        options: q.options,
        correctIndex: q.correctIndex,
        points: Math.round(100 / questions.length),
      })),
      isActive: true,
      createdBy: req.userId,
    });

    await recordAuditLog({
      actorId: req.user._id,
      actorEmail: req.user.email,
      actorRole: req.userRole,
      category: "ARENA",
      action: "CHALLENGE_CREATED_ADMIN",
      targetId: challenge._id.toString(),
    });

    res.status(201).json({ challenge });
  } catch (err) {
    res.status(500).json({ message: "Failed to create challenge", error: err.message });
  }
};

const updateChallengeStatus = async (req, res) => {
  try {
    const { isActive } = req.body || {};
    const challenge = await Challenge.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive: Boolean(isActive) } },
      { new: true },
    );
    if (!challenge) {
      return res.status(404).json({ message: "Challenge not found" });
    }
    res.json({ challenge });
  } catch (err) {
    res.status(500).json({ message: "Failed to update challenge", error: err.message });
  }
};

module.exports = {
  getActiveChallenges,
  getChallengeById,
  submitChallengeAttempt,
  getLeaderboard,
  getMyArenaStats,
  listAllChallengesAdmin,
  createCustomChallenge,
  updateChallengeStatus,
};
