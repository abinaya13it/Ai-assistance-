process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key-at-least-32-chars-long";
process.env.ENCRYPTION_KEY = "test-encryption-key-at-least-32-chars-long";
process.env.CLIENT_URL = "http://localhost:3000";

const request = require("supertest");
const mockBcrypt = require("bcryptjs");

// ── In-Memory Stores for Isolated End-to-End Route Testing ─
const mockDb = {
  users: new Map(),
  sessions: new Map(),
  authTokens: new Map(),
  quizzes: new Map(),
  challenges: new Map(),
  attempts: new Map(),
  arenaStats: new Map(),
  settings: {
    key: "global",
    adminBootstrapped: false,
    maintenanceMode: false,
    platformName: "MockInterview AI",
    security: {
      requireEmailVerification: false,
      maxFailedLoginAttempts: 5,
      lockoutDurationMinutes: 15,
      preventDuplicateSessions: true,
      passwordMaxAgeDays: 90,
    },
    rolePermissions: undefined,
    save: async () => {},
  },
};

let mockSeq = 1;
const mockNextId = () => String(mockSeq++).padStart(24, "0");

function mockWrapUser(doc) {
  return {
    ...doc,
    isLocked() {
      return Boolean(this.lockUntil && this.lockUntil.getTime() > Date.now());
    },
    async comparePassword(cand) {
      return mockBcrypt.compare(cand, this.password);
    },
    async save() {
      if (this._plainPasswordUpdate) {
        const hash = await mockBcrypt.hash(this._plainPasswordUpdate, 4);
        this.password = hash;
        this.passwordHistory = [hash, ...(this.passwordHistory || [])].slice(0, 3);
        this.passwordChangedAt = new Date();
        delete this._plainPasswordUpdate;
      }
      mockDb.users.set(this._id.toString(), this);
      return this;
    },
  };
}

jest.mock("../src/models/SystemSettings.js", () => ({
  SystemSettings: {
    findOneAndUpdate: jest.fn(async () => mockDb.settings),
  },
  getSystemSettings: jest.fn(async () => mockDb.settings),
}));

jest.mock("../src/models/AuditLog.js", () => ({
  AuditLog: { find: jest.fn(() => ({ sort: () => ({ limit: async () => [] }) })) },
  recordAuditLog: jest.fn(async () => {}),
}));

jest.mock("../src/models/User.js", () => ({
  findOne: jest.fn(async (query) => {
    for (const u of mockDb.users.values()) {
      if (query.email && u.email === query.email) return u;
    }
    return null;
  }),
  findById: jest.fn((id) => {
    const found = mockDb.users.get(String(id)) || null;
    const obj = found;
    return {
      select: async () => obj,
      then: (res, rej) => Promise.resolve(obj).then(res, rej),
    };
  }),
  create: jest.fn(async (data) => {
    const id = mockNextId();
    const hash = await mockBcrypt.hash(data.password, 4);
    const doc = mockWrapUser({
      _id: id,
      name: data.name,
      email: data.email,
      password: hash,
      passwordHistory: [hash],
      passwordChangedAt: new Date(),
      role: data.role || "student",
      customPermissions: [],
      deniedPermissions: [],
      isActive: true,
      isEmailVerified: Boolean(data.isEmailVerified),
      failedLoginAttempts: 0,
      lockUntil: null,
      loginHistory: [],
      securityAlerts: [],
      knownDeviceFingerprints: data.knownDeviceFingerprints || [],
      createdAt: new Date(),
    });
    mockDb.users.set(id, doc);
    return doc;
  }),
  countDocuments: jest.fn(async (filter = {}) => {
    let c = 0;
    for (const u of mockDb.users.values()) {
      if (!filter.role || u.role === filter.role) c += 1;
    }
    return c;
  }),
  find: jest.fn(() => ({
    select: () => ({
      sort: async () => Array.from(mockDb.users.values()),
    }),
  })),
}));

jest.mock("../src/models/Session.js", () => ({
  create: jest.fn(async (data) => {
    const doc = { ...data, isActive: true, lastActiveAt: new Date(), save: async () => doc };
    mockDb.sessions.set(data.sessionId, doc);
    return doc;
  }),
  find: jest.fn(async (q) =>
    Array.from(mockDb.sessions.values()).filter(
      (s) => s.userId.toString() === q.userId.toString() && (q.isActive === undefined || s.isActive === q.isActive),
    ),
  ),
  findOne: jest.fn(async (q) => {
    const s = mockDb.sessions.get(q.sessionId);
    if (!s || s.userId.toString() !== q.userId.toString()) return null;
    return s;
  }),
  updateMany: jest.fn(async (q, upd) => {
    let count = 0;
    for (const s of mockDb.sessions.values()) {
      if (s.userId.toString() === q.userId.toString() && (!q.sessionId?.$ne || s.sessionId !== q.sessionId.$ne)) {
        Object.assign(s, upd.$set);
        count += 1;
      }
    }
    return { modifiedCount: count };
  }),
  findOneAndUpdate: jest.fn(async (q, upd) => {
    const s = mockDb.sessions.get(q.sessionId);
    if (s) Object.assign(s, upd.$set);
    return s;
  }),
}));

jest.mock("../src/models/AuthToken.js", () => ({
  deleteMany: jest.fn(async () => {}),
  create: jest.fn(async (doc) => doc),
  findOne: jest.fn(async () => null),
  findOneAndDelete: jest.fn(async () => null),
}));

jest.mock("../src/models/SkillQuiz.js", () => ({
  create: jest.fn(async (data) => {
    const id = mockNextId();
    const doc = { _id: id, ...data };
    mockDb.quizzes.set(id, doc);
    return doc;
  }),
  findById: jest.fn(async (id) => mockDb.quizzes.get(String(id)) || null),
  findOneAndUpdate: jest.fn(async (q, upd) => {
    const qz = mockDb.quizzes.get(String(q._id));
    if (!qz || qz.userId.toString() !== q.userId.toString() || qz.used !== q.used || qz.expiresAt <= new Date()) {
      return null;
    }
    Object.assign(qz, upd.$set);
    return qz;
  }),
}));

jest.mock("../src/models/PlacementProfile.js", () => ({
  findOne: jest.fn(async () => null),
  create: jest.fn(async (d) => ({
    ...d,
    skillAssessments: [],
    history: [],
    scoringRules: {},
    save: async () => {},
  })),
}));

jest.mock("../src/models/Interview.js", () => ({
  find: jest.fn(() => ({ sort: async () => [] })),
}));

jest.mock("../src/models/Challenge.js", () => ({
  ARENA_CATEGORIES: ["HR", "Technical", "Aptitude", "Domain-Specific"],
  ARENA_TYPES: ["daily", "weekly"],
  Challenge: {
    find: jest.fn(() => ({
      select: async () => [],
      sort: async () => Array.from(mockDb.challenges.values()),
    })),
    findById: jest.fn(async (id) => mockDb.challenges.get(String(id)) || null),
    create: jest.fn(async (d) => {
      const id = mockNextId();
      const doc = { _id: id, ...d };
      mockDb.challenges.set(id, doc);
      return doc;
    }),
  },
}));

jest.mock("../src/models/ChallengeAttempt.js", () => ({
  findOne: jest.fn(async (q) => mockDb.attempts.get(`${q.userId}:${q.challengeId}`) || null),
  find: jest.fn(() => ({ select: async () => [] })),
  create: jest.fn(async (d) => {
    const key = `${d.userId}:${d.challengeId}`;
    if (mockDb.attempts.has(key)) {
      const err = new Error("Duplicate key");
      err.code = 11000;
      throw err;
    }
    const doc = { _id: mockNextId(), ...d };
    mockDb.attempts.set(key, doc);
    return doc;
  }),
}));

jest.mock("../src/models/UserArenaStats.js", () => ({
  findOne: jest.fn(async (q) => mockDb.arenaStats.get(String(q.userId)) || null),
  create: jest.fn(async (d) => {
    const doc = {
      userId: d.userId,
      totalPoints: 0,
      rank: "Bronze",
      currentStreak: 0,
      longestStreak: 0,
      lastCompletedDay: null,
      challengesCompleted: 0,
      perfectScores: 0,
      categoryCompletions: {},
      badges: [],
      rankHistory: [],
      markModified: () => {},
      save: async () => doc,
    };
    mockDb.arenaStats.set(String(d.userId), doc);
    return doc;
  }),
  find: jest.fn(() => ({
    sort: () => ({ limit: () => ({ select: async () => [] }) }),
  })),
}));

jest.mock("../src/models/MentorAssignment.js", () => ({
  find: jest.fn(() => ({ select: async () => [] })),
  findOne: jest.fn(async () => null),
}));

jest.mock("../src/models/MentorFeedback.js", () => ({
  find: jest.fn(() => ({ populate: () => ({ sort: async () => [] }) })),
}));

const app = require("../src/app.js");
const User = require("../src/models/User.js");
const { Challenge } = require("../src/models/Challenge.js");
const { isDuplicateQuestion } = require("../src/controllers/interviewcontroller.js");

describe("Enterprise Security, RBAC, Skill Quiz, Arena, and Interview Engine", () => {
  beforeEach(() => {
    mockDb.users.clear();
    mockDb.sessions.clear();
    mockDb.quizzes.clear();
    mockDb.challenges.clear();
    mockDb.attempts.clear();
    mockDb.arenaStats.clear();
  });

  test("1. Login lockout triggers 423 after max failed login attempts and equals unknown-email response before lockout", async () => {
    await User.create({
      name: "Alice Student",
      email: "alice@example.com",
      password: "StrongPassword@1",
      role: "student",
      isEmailVerified: true,
    });

    const unknownRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "WrongPassword@1" });
    expect(unknownRes.status).toBe(401);

    for (let i = 0; i < 4; i += 1) {
      const failRes = await request(app)
        .post("/api/auth/login")
        .send({ email: "alice@example.com", password: "WrongPassword@1" });
      expect(failRes.status).toBe(401);
      expect(failRes.body.message).toBe(unknownRes.body.message);
      expect(failRes.body.remainingAttempts).toBeUndefined();
    }

    const lockRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "alice@example.com", password: "WrongPassword@1" });
    expect(lockRes.status).toBe(423);
    expect(lockRes.body.code).toBe("ACCOUNT_LOCKED");
  });

  test("2. Password reuse block prevents reusing current/recent password on change-password", async () => {
    const user = await User.create({
      name: "Bob Student",
      email: "bob@example.com",
      password: "StrongPassword@1",
      role: "student",
      isEmailVerified: true,
    });

    const agent = request.agent(app);
    const loginRes = await agent
      .post("/api/auth/login")
      .send({ email: "bob@example.com", password: "StrongPassword@1" });
    expect(loginRes.status).toBe(200);

    // Verify password comparison works against hashed history
    user.comparePassword = async (cand) => mockBcrypt.compare(cand, user.password);

    const reuseRes = await agent.post("/api/auth/change-password").send({
      currentPassword: "StrongPassword@1",
      newPassword: "StrongPassword@1",
    });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.code).toBe("PASSWORD_REUSE");
  });

  test("3. RBAC denial returns 403 when a student accesses admin or mentor routes", async () => {
    await User.create({
      name: "Student User",
      email: "student@example.com",
      password: "StrongPassword@1",
      role: "student",
      isEmailVerified: true,
    });

    const agent = request.agent(app);
    await agent
      .post("/api/auth/login")
      .send({ email: "student@example.com", password: "StrongPassword@1" });

    const adminRes = await agent.get("/api/admin/users");
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.code).toBe("FORBIDDEN");

    const mentorRes = await agent.get("/api/mentor/students");
    expect(mentorRes.status).toBe(403);
    expect(mentorRes.body.code).toBe("FORBIDDEN");
  });

  test("4. Skill quiz stores answerKey server-side and cannot be replayed", async () => {
    await User.create({
      name: "Quiz User",
      email: "quiz@example.com",
      password: "StrongPassword@1",
      role: "student",
      isEmailVerified: true,
    });

    const agent = request.agent(app);
    await agent
      .post("/api/auth/login")
      .send({ email: "quiz@example.com", password: "StrongPassword@1" });

    const qRes = await agent
      .post("/api/placement/skill-assessment/questions")
      .send({ domain: "React" });
    expect(qRes.status).toBe(200);
    expect(qRes.body.quizId).toBeDefined();
    expect(qRes.body.quizToken).toBeUndefined();
    expect(qRes.body.questions[0].correctIndex).toBeUndefined();

    const answers = {};
    for (const q of qRes.body.questions) answers[q.id] = 0;

    const firstSubmit = await agent
      .post("/api/placement/skill-assessment/submit")
      .send({ quizId: qRes.body.quizId, answers });
    expect(firstSubmit.status).toBe(200);

    const replaySubmit = await agent
      .post("/api/placement/skill-assessment/submit")
      .send({ quizId: qRes.body.quizId, answers });
    expect(replaySubmit.status).toBe(409);
    expect(replaySubmit.body.code).toBe("QUIZ_ALREADY_USED");
  });

  test("5. Peer Challenge Arena allows only one attempt per challenge", async () => {
    await User.create({
      name: "Arena User",
      email: "arena@example.com",
      password: "StrongPassword@1",
      role: "student",
      isEmailVerified: true,
    });

    const challenge = await Challenge.create({
      title: "Daily Technical Sprint",
      category: "Technical",
      domain: "General",
      type: "daily",
      startsAt: new Date(Date.now() - 1000),
      endsAt: new Date(Date.now() + 86400000),
      timeLimitSec: 300,
      isActive: true,
      questions: [
        {
          id: "q1",
          topic: "HTTP",
          prompt: "Which status code means Forbidden?",
          type: "mcq",
          options: ["200", "401", "403", "500"],
          correctIndex: 2,
          points: 100,
        },
      ],
    });

    const agent = request.agent(app);
    await agent
      .post("/api/auth/login")
      .send({ email: "arena@example.com", password: "StrongPassword@1" });

    const getRes = await agent.get(`/api/arena/challenges/${challenge._id}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.challenge.questions[0].correctIndex).toBeUndefined();
    expect(getRes.body.startedAt).toBeTruthy();

    // Client tries to spoof timeTakenSec = 1; server computes elapsed time from startedAt
    const firstAttempt = await agent
      .post(`/api/arena/challenges/${challenge._id}/submit`)
      .send({ answers: { q1: 2 }, timeTakenSec: 1 });
    expect(firstAttempt.status).toBe(201);
    expect(firstAttempt.body.attempt.score).toBe(100);
    expect(firstAttempt.body.attempt.timeTakenSec).toBeGreaterThanOrEqual(1);

    const secondAttempt = await agent
      .post(`/api/arena/challenges/${challenge._id}/submit`)
      .send({ answers: { q1: 2 }, timeTakenSec: 30 });
    expect(secondAttempt.status).toBe(409);
    expect(secondAttempt.body.code).toBe("ALREADY_ATTEMPTED");
  });

  test("6. Duplicate-question detector blocks exact and near-duplicate questions", () => {
    const asked = [
      "How does React useEffect differ from useLayoutEffect during rendering?",
    ];
    expect(
      isDuplicateQuestion(
        "How does React useEffect differ from useLayoutEffect during rendering?",
        asked,
      ),
    ).toBe(true);
    expect(
      isDuplicateQuestion(
        "How does React useEffect differ from useLayoutEffect in rendering?",
        asked,
      ),
    ).toBe(true);
    expect(
      isDuplicateQuestion(
        "Explain how Redis caching invalidation strategies work in microservices.",
        asked,
      ),
    ).toBe(false);
  });
});
