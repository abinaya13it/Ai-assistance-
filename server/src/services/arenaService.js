const Groq = require("groq-sdk");
const cron = require("node-cron");
const {
  Challenge,
  ARENA_CATEGORIES,
} = require("../models/Challenge.js");
const UserArenaStats = require("../models/UserArenaStats.js");

const MODEL_NAME = "llama-3.3-70b-versatile";

const RANK_TIERS = [
  { name: "Bronze", minPoints: 0 },
  { name: "Silver", minPoints: 300 },
  { name: "Gold", minPoints: 800 },
  { name: "Platinum", minPoints: 1500 },
  { name: "Diamond", minPoints: 2500 },
];

const BADGE_DEFINITIONS = {
  FIRST_CHALLENGE: {
    id: "FIRST_CHALLENGE",
    name: "First Challenge",
    description: "Completed your first Peer Arena challenge",
  },
  SEVEN_DAY_STREAK: {
    id: "SEVEN_DAY_STREAK",
    name: "7-Day Streak",
    description: "Maintained a 7-day consecutive challenge streak",
  },
  PERFECT_SCORE: {
    id: "PERFECT_SCORE",
    name: "Perfect Score",
    description: "Achieved 100% accuracy in an Arena challenge",
  },
  TOP_10: {
    id: "TOP_10",
    name: "Top 10",
    description: "Ranked among the Top 10 challengers on the leaderboard",
  },
  CATEGORY_MASTER: {
    id: "CATEGORY_MASTER",
    name: "Category Master",
    description: "Completed 3+ challenges in a single Arena category",
  },
};

function getGroqClient() {
  if (!process.env.GROQ_API_KEY) return null;
  return new Groq({ apiKey: process.env.GROQ_API_KEY });
}

function getRankForPoints(totalPoints = 0) {
  let current = RANK_TIERS[0].name;
  for (const tier of RANK_TIERS) {
    if (totalPoints >= tier.minPoints) current = tier.name;
  }
  return current;
}

function getRankProgress(totalPoints = 0) {
  const idx = RANK_TIERS.reduce(
    (best, tier, i) => (totalPoints >= tier.minPoints ? i : best),
    0,
  );
  const currentTier = RANK_TIERS[idx];
  const nextTier = RANK_TIERS[idx + 1] || null;
  if (!nextTier) {
    return {
      currentRank: currentTier.name,
      nextRank: null,
      pointsToNext: 0,
      progressPct: 100,
    };
  }
  const span = nextTier.minPoints - currentTier.minPoints;
  const gained = totalPoints - currentTier.minPoints;
  return {
    currentRank: currentTier.name,
    nextRank: nextTier.name,
    pointsToNext: Math.max(0, nextTier.minPoints - totalPoints),
    progressPct: Math.max(0, Math.min(100, Math.round((gained / span) * 100))),
  };
}

function utcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function utcYesterdayKey(date = new Date()) {
  const prev = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  return utcDateKey(prev);
}

function getEffectiveStreak(stats, now = new Date()) {
  if (!stats?.lastCompletedDay) return 0;
  const today = utcDateKey(now);
  const yesterday = utcYesterdayKey(now);
  if (stats.lastCompletedDay === today || stats.lastCompletedDay === yesterday) {
    return stats.currentStreak || 0;
  }
  return 0;
}

function getIsoWeekKey(date = new Date()) {
  const tmp = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function getPeriodWindow(type, now = new Date()) {
  if (type === "daily") {
    const startsAt = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0),
    );
    const endsAt = new Date(startsAt.getTime() + 24 * 60 * 60 * 1000 - 1);
    return { key: utcDateKey(now), startsAt, endsAt };
  }
  const day = now.getUTCDay();
  const diffToMon = (day + 6) % 7;
  const startsAt = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - diffToMon,
      0,
      0,
      0,
    ),
  );
  const endsAt = new Date(startsAt.getTime() + 7 * 24 * 60 * 60 * 1000 - 1);
  return { key: getIsoWeekKey(now), startsAt, endsAt };
}

function sanitizeChallengeForClient(challenge) {
  const doc = challenge.toObject ? challenge.toObject() : challenge;
  return {
    _id: doc._id,
    title: doc.title,
    description: doc.description,
    category: doc.category,
    domain: doc.domain,
    type: doc.type,
    startsAt: doc.startsAt,
    endsAt: doc.endsAt,
    timeLimitSec: doc.timeLimitSec,
    isActive: doc.isActive,
    questionCount: Array.isArray(doc.questions) ? doc.questions.length : 0,
    questions: (doc.questions || []).map((q) => ({
      id: q.id,
      topic: q.topic,
      prompt: q.prompt,
      type: q.type || "mcq",
      options: q.options || [],
      points: q.points || 20,
    })),
  };
}

function buildFallbackQuestions(category, domain, count = 5) {
  const bank = {
    HR: [
      {
        topic: "STAR Method",
        prompt: "When answering a behavioral question about resolving team conflict, which structure gives the clearest signal?",
        options: [
          "Situation, Task, Action, Result with measurable impact",
          "General opinion without mentioning a specific project",
          "Blaming teammates while skipping your own actions",
          "Listing unrelated technical buzzwords",
        ],
        correctIndex: 0,
      },
      {
        topic: "Ownership",
        prompt: "If you discover a critical bug minutes before a release deadline, what is the strongest engineering response?",
        options: [
          "Hide it and hope QA does not notice",
          "Alert stakeholders immediately with impact and a mitigation plan",
          "Delete the feature tests so CI passes",
          "Wait until after deployment to mention it",
        ],
        correctIndex: 1,
      },
      {
        topic: "Prioritization",
        prompt: "How should you handle two urgent tasks requested by different stakeholders at the same time?",
        options: [
          "Work on whichever arrived second without informing anyone",
          "Assess business impact/deadlines and align stakeholders on priority",
          "Commit to delivering both in half the time without trade-offs",
          "Decline both tasks outright",
        ],
        correctIndex: 1,
      },
      {
        topic: "Feedback Culture",
        prompt: "During a code review, a peer points out a flaw in your design. What shows strong collaboration?",
        options: [
          "Ask clarifying questions, evaluate the trade-off objectively, and iterate",
          "Merge anyway because the code already compiles",
          "Ignore the comment thread",
          "Rewrite their unrelated pull requests in retaliation",
        ],
        correctIndex: 0,
      },
      {
        topic: "Growth Mindset",
        prompt: "What makes an answer about a past failure credible to an interviewer?",
        options: [
          "Claiming you have never made a mistake",
          "Explaining what went wrong, your accountability, and concrete safeguards added",
          "Saying your biggest weakness is working too hard",
          "Changing the topic to your GPA",
        ],
        correctIndex: 1,
      },
    ],
    Technical: [
      {
        topic: "Data Structures",
        prompt: "Which data structure provides O(1) average time complexity for key-value lookups?",
        options: ["Binary Search Tree", "Hash Table", "Linked List", "Stack"],
        correctIndex: 1,
      },
      {
        topic: "Databases",
        prompt: "Why does adding a B-Tree index speed up selective WHERE queries on a large SQL table?",
        options: [
          "It removes the need for primary keys",
          "It narrows row lookups logarithmically instead of scanning the full table",
          "It compresses all strings into integers",
          "It disables ACID transactions",
        ],
        correctIndex: 1,
      },
      {
        topic: "HTTP & APIs",
        prompt: "Which HTTP status code best represents an authenticated user lacking permission for an admin endpoint?",
        options: ["400 Bad Request", "401 Unauthorized", "403 Forbidden", "404 Not Found"],
        correctIndex: 2,
      },
      {
        topic: "Concurrency",
        prompt: "What is the primary purpose of a rate limiter in a public API gateway?",
        options: [
          "Encrypt database backups",
          "Protect services from abuse, bursts, and brute-force traffic",
          "Replace authentication tokens",
          "Compile TypeScript at runtime",
        ],
        correctIndex: 1,
      },
      {
        topic: "Caching",
        prompt: "When using a cache-aside pattern with Redis, what happens on a cache miss?",
        options: [
          "The API returns 500 immediately",
          "The app reads from the primary DB, populates the cache, and returns the data",
          "Redis automatically drops the keyspace",
          "The client retries with a different JWT",
        ],
        correctIndex: 1,
      },
    ],
    Aptitude: [
      {
        topic: "Ratios & Work",
        prompt: "If 4 engineers complete a sprint task in 6 days, how many days will 6 engineers take at the same pace?",
        options: ["3 days", "4 days", "5 days", "9 days"],
        correctIndex: 1,
      },
      {
        topic: "Probability",
        prompt: "A fair 6-sided die is rolled once. What is the probability of rolling an even number greater than 2?",
        options: ["1/6", "1/3", "1/2", "2/3"],
        correctIndex: 1,
      },
      {
        topic: "Percentages",
        prompt: "An API latency drops from 250 ms to 150 ms. What is the percentage reduction?",
        options: ["25%", "33%", "40%", "60%"],
        correctIndex: 2,
      },
      {
        topic: "Logical Series",
        prompt: "Find the next number in the sequence: 3, 9, 27, 81, ...",
        options: ["162", "243", "324", "729"],
        correctIndex: 1,
      },
      {
        topic: "Speed & Distance",
        prompt: "A train travels 180 km in 2.5 hours. What is its average speed?",
        options: ["60 km/h", "68 km/h", "72 km/h", "75 km/h"],
        correctIndex: 2,
      },
    ],
    "Domain-Specific": [
      {
        topic: `${domain} Architecture`,
        prompt: `In ${domain}, which practice most improves long-term maintainability and testability?`,
        options: [
          "Separating business logic from transport/UI layers with clear interfaces",
          "Putting all logic and DB queries inside one global handler",
          "Ignoring schema validation on incoming payloads",
          "Hardcoding environment secrets in source files",
        ],
        correctIndex: 0,
      },
      {
        topic: "Error Handling",
        prompt: `When an external AI or third-party API fails in a ${domain} service, what is the safest behavior?`,
        options: [
          "Return raw stack traces to clients",
          "Retry boundedly and fall back gracefully without leaking internals",
          "Crash the entire server process immediately",
          "Silently return HTTP 200 with empty data",
        ],
        correctIndex: 1,
      },
      {
        topic: "Validation",
        prompt: "Why should server-side validation always accompany client-side form validation?",
        options: [
          "Clients can bypass browser checks via direct API calls",
          "Server validation makes CSS load faster",
          "Browser validation encrypts cookies",
          "Databases reject parameterized queries otherwise",
        ],
        correctIndex: 0,
      },
      {
        topic: "Observability",
        prompt: "Which signal is most useful for detecting unauthorized RBAC probing in production?",
        options: [
          "Font load times",
          "Structured audit logs tracking 401/403 events by actor and route",
          "CSS bundle size",
          "Number of React components",
        ],
        correctIndex: 1,
      },
      {
        topic: "Performance",
        prompt: `What reduces redundant database round-trips in a ${domain} dashboard API?`,
        options: [
          "Running parallel indexed queries/aggregations with Promise.all",
          "Polling every 50 milliseconds from the browser",
          "Returning full unindexed collections on every render",
          "Disabling connection pooling",
        ],
        correctIndex: 0,
      },
    ],
  };

  const selected = bank[category] || bank.Technical;
  return selected.slice(0, count).map((q, idx) => ({
    id: `q${idx + 1}`,
    topic: q.topic,
    prompt: q.prompt,
    type: "mcq",
    options: q.options,
    correctIndex: q.correctIndex,
    rubric: "",
    points: Math.round(100 / Math.min(count, selected.length)),
  }));
}

function validateGeneratedQuestions(rawQuestions, expectedCount) {
  if (!Array.isArray(rawQuestions) || rawQuestions.length < 3) return null;
  const cleaned = [];
  for (let i = 0; i < Math.min(expectedCount, rawQuestions.length); i += 1) {
    const q = rawQuestions[i];
    if (
      !q ||
      typeof q.prompt !== "string" ||
      !q.prompt.trim() ||
      !Array.isArray(q.options) ||
      q.options.length !== 4 ||
      !q.options.every((o) => typeof o === "string" && o.trim()) ||
      !Number.isInteger(q.correctIndex) ||
      q.correctIndex < 0 ||
      q.correctIndex > 3
    ) {
      return null;
    }
    cleaned.push({
      id: `q${i + 1}`,
      topic: typeof q.topic === "string" && q.topic.trim() ? q.topic.trim() : "General",
      prompt: q.prompt.trim(),
      type: "mcq",
      options: q.options.map((o) => o.trim()),
      correctIndex: q.correctIndex,
      rubric: "",
      points: Math.round(100 / Math.min(expectedCount, rawQuestions.length)),
    });
  }
  return cleaned;
}

async function generateChallengePayload({ category, type, domain = "General" }) {
  const questionCount = type === "weekly" ? 8 : 5;
  const titlePrefix = type === "weekly" ? "Weekly" : "Daily";
  let title = `${titlePrefix} ${category} Challenge`;
  let description = `Timed ${type} ${category.toLowerCase()} challenge for ${domain} readiness.`;
  let questions = null;

  const groq = getGroqClient();
  if (groq) {
    try {
      const prompt = `Generate a ${type} competitive interview challenge for category "${category}" (domain: "${domain}").
Create ${questionCount} challenging multiple-choice questions with 4 options each and a single unambiguous correctIndex (0-3).
Return ONLY valid JSON:
{
  "title": "concise challenge title",
  "description": "1 sentence description",
  "questions": [
    {
      "topic": "short topic",
      "prompt": "clear question text",
      "options": ["option A", "option B", "option C", "option D"],
      "correctIndex": 0
    }
  ]
}`;
      const completion = await groq.chat.completions.create({
        model: MODEL_NAME,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.5,
        max_tokens: 1400,
      });
      const raw = completion.choices[0]?.message?.content || "";
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        const validQs = validateGeneratedQuestions(parsed.questions, questionCount);
        if (validQs) {
          questions = validQs;
          if (typeof parsed.title === "string" && parsed.title.trim()) {
            title = parsed.title.trim().slice(0, 100);
          }
          if (typeof parsed.description === "string" && parsed.description.trim()) {
            description = parsed.description.trim().slice(0, 240);
          }
        }
      }
    } catch (err) {
      console.error("Arena AI challenge generation fallback:", err.message);
    }
  }

  if (!questions) {
    const base = buildFallbackQuestions(category, domain, 5);
    if (questionCount > base.length) {
      const extra = buildFallbackQuestions("Technical", domain, questionCount - base.length).map(
        (q, i) => ({ ...q, id: `q${base.length + i + 1}` }),
      );
      questions = [...base, ...extra];
    } else {
      questions = base;
    }
  }

  return {
    title,
    description,
    questions,
    timeLimitSec: type === "weekly" ? 480 : 300,
  };
}

let ensureInFlight = null;

async function ensureActiveChallenges() {
  if (ensureInFlight) return ensureInFlight;

  ensureInFlight = (async () => {
    const now = new Date();
    const dailyWindow = getPeriodWindow("daily", now);
    const weeklyWindow = getPeriodWindow("weekly", now);

    const targets = [];
    for (const category of ARENA_CATEGORIES) {
      const domain = category === "Domain-Specific" ? "React & Node.js" : "General";
      targets.push({ category, type: "daily", domain, window: dailyWindow });
      targets.push({ category, type: "weekly", domain, window: weeklyWindow });
    }

    const keys = targets.map((t) => `${t.type}:${t.window.key}:${t.category}`);
    const existing = await Challenge.find({ periodKey: { $in: keys } }).select(
      "periodKey",
    );
    const existingKeys = new Set(existing.map((c) => c.periodKey));

    for (const t of targets) {
      const periodKey = `${t.type}:${t.window.key}:${t.category}`;
      if (existingKeys.has(periodKey)) continue;

      const payload = await generateChallengePayload({
        category: t.category,
        type: t.type,
        domain: t.domain,
      });

      try {
        await Challenge.create({
          title: payload.title,
          description: payload.description,
          category: t.category,
          domain: t.domain,
          type: t.type,
          periodKey,
          startsAt: t.window.startsAt,
          endsAt: t.window.endsAt,
          timeLimitSec: payload.timeLimitSec,
          questions: payload.questions,
          isActive: true,
          createdBy: "ai",
        });
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }
  })();

  try {
    await ensureInFlight;
  } finally {
    ensureInFlight = null;
  }
}

async function applyGamificationUpdate({
  userId,
  challenge,
  score,
  pointsEarned,
  now = new Date(),
}) {
  let stats = await UserArenaStats.findOne({ userId });
  if (!stats) {
    stats = await UserArenaStats.create({ userId });
  }

  const today = utcDateKey(now);
  const yesterday = utcYesterdayKey(now);

  if (stats.lastCompletedDay === today) {
    stats.currentStreak = Math.max(1, stats.currentStreak || 1);
  } else if (stats.lastCompletedDay === yesterday) {
    stats.currentStreak = (stats.currentStreak || 0) + 1;
  } else {
    stats.currentStreak = 1;
  }
  stats.lastCompletedDay = today;
  stats.longestStreak = Math.max(stats.longestStreak || 0, stats.currentStreak);

  stats.totalPoints = (stats.totalPoints || 0) + pointsEarned;
  stats.rank = getRankForPoints(stats.totalPoints);
  stats.challengesCompleted = (stats.challengesCompleted || 0) + 1;
  if (score === 100) {
    stats.perfectScores = (stats.perfectScores || 0) + 1;
  }

  const catCounts = {
    HR: 0,
    Technical: 0,
    Aptitude: 0,
    "Domain-Specific": 0,
    ...(stats.categoryCompletions || {}),
  };
  catCounts[challenge.category] = (catCounts[challenge.category] || 0) + 1;
  stats.categoryCompletions = catCounts;
  stats.markModified("categoryCompletions");

  stats.rankHistory.push({
    recordedAt: now,
    totalPoints: stats.totalPoints,
    rank: stats.rank,
    challengeId: challenge._id,
    score,
  });
  if (stats.rankHistory.length > 30) {
    stats.rankHistory = stats.rankHistory.slice(-30);
  }

  const ownedIds = new Set((stats.badges || []).map((b) => b.id));
  const newBadges = [];
  const grant = (def) => {
    if (!ownedIds.has(def.id)) {
      ownedIds.add(def.id);
      const badge = { ...def, earnedAt: now };
      stats.badges.push(badge);
      newBadges.push(badge);
    }
  };

  if (stats.challengesCompleted >= 1) grant(BADGE_DEFINITIONS.FIRST_CHALLENGE);
  if (stats.currentStreak >= 7) grant(BADGE_DEFINITIONS.SEVEN_DAY_STREAK);
  if (score === 100) grant(BADGE_DEFINITIONS.PERFECT_SCORE);
  if ((catCounts[challenge.category] || 0) >= 3) {
    grant(BADGE_DEFINITIONS.CATEGORY_MASTER);
  }

  await stats.save();

  // Check Top 10 leaderboard placement
  const top10 = await UserArenaStats.find()
    .sort({ totalPoints: -1, updatedAt: 1 })
    .limit(10)
    .select("userId");
  if (top10.some((row) => row.userId.toString() === userId.toString())) {
    if (!ownedIds.has(BADGE_DEFINITIONS.TOP_10.id)) {
      const badge = { ...BADGE_DEFINITIONS.TOP_10, earnedAt: now };
      stats.badges.push(badge);
      newBadges.push(badge);
      await stats.save();
    }
  }

  return { stats, newBadges };
}

function startArenaCron() {
  // Run daily at 00:05 UTC and weekly on Monday at 00:10 UTC
  const dailyTask = cron.schedule("5 0 * * *", () => {
    ensureActiveChallenges().catch((err) =>
      console.error("Arena daily cron error:", err.message),
    );
  });
  const weeklyTask = cron.schedule("10 0 * * 1", () => {
    ensureActiveChallenges().catch((err) =>
      console.error("Arena weekly cron error:", err.message),
    );
  });
  return { dailyTask, weeklyTask };
}

module.exports = {
  RANK_TIERS,
  BADGE_DEFINITIONS,
  getRankForPoints,
  getRankProgress,
  getEffectiveStreak,
  sanitizeChallengeForClient,
  ensureActiveChallenges,
  applyGamificationUpdate,
  startArenaCron,
};
