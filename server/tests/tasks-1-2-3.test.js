process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key-at-least-32-chars-long";
process.env.ENCRYPTION_KEY = "test-encryption-key-at-least-32-chars-long";
process.env.CLIENT_URL = "http://localhost:3000";

const request = require("supertest");
const mockBcrypt = require("bcryptjs");

const mockDb = {
  users: new Map(),
  sessions: new Map(),
  recruiterSessions: new Map(),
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

let seq = 1;
const nextId = () => String(seq++).padStart(24, "0");

jest.mock("../src/models/SystemSettings.js", () => ({
  SystemSettings: { findOneAndUpdate: jest.fn(async () => mockDb.settings) },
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
    return {
      select: async () => found,
      then: (res, rej) => Promise.resolve(found).then(res, rej),
    };
  }),
  create: jest.fn(async (data) => {
    const id = nextId();
    const hash = await mockBcrypt.hash(data.password, 4);
    const doc = {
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
      isEmailVerified: true,
      failedLoginAttempts: 0,
      lockUntil: null,
      loginHistory: [],
      securityAlerts: [],
      knownDeviceFingerprints: [],
      createdAt: new Date(),
      isLocked() {
        return Boolean(this.lockUntil && this.lockUntil.getTime() > Date.now());
      },
      async comparePassword(cand) {
        return mockBcrypt.compare(cand, this.password);
      },
      async save() {
        mockDb.users.set(this._id.toString(), this);
        return this;
      },
    };
    mockDb.users.set(id, doc);
    return doc;
  }),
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
  updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
  findOneAndUpdate: jest.fn(async (q, upd) => {
    const s = mockDb.sessions.get(q.sessionId);
    if (s) Object.assign(s, upd.$set);
    return s;
  }),
}));

jest.mock("../src/models/PlacementProfile.js", () => ({
  findOne: jest.fn(() => ({ lean: async () => null })),
}));

jest.mock("../src/models/CompanyProfile.js", () => ({
  countDocuments: jest.fn(async () => 0),
  insertMany: jest.fn(async () => []),
  findOne: jest.fn(async () => null),
  find: jest.fn(() => ({ sort: async () => [] })),
}));

jest.mock("../src/models/RecruiterSession.js", () => ({
  create: jest.fn(async (data) => {
    const id = nextId();
    const doc = {
      _id: id,
      ...data,
      isComplete: false,
      isSubmitting: false,
      startedAt: new Date(),
      async save() {
        mockDb.recruiterSessions.set(this._id, this);
        return this;
      },
    };
    mockDb.recruiterSessions.set(id, doc);
    return doc;
  }),
  findOneAndUpdate: jest.fn(async (query, update) => {
    const doc = mockDb.recruiterSessions.get(String(query._id));
    if (!doc) return null;
    if (doc.userId.toString() !== query.userId.toString()) return null;
    if (query.isComplete === false && doc.isComplete) return null;
    if (update.$set) Object.assign(doc, update.$set);
    return doc;
  }),
  updateOne: jest.fn(async (query, update) => {
    const doc = mockDb.recruiterSessions.get(String(query._id));
    if (doc && update.$set) Object.assign(doc, update.$set);
  }),
  find: jest.fn((query) => {
    const list = Array.from(mockDb.recruiterSessions.values()).filter(
      (s) => s.userId.toString() === query.userId.toString(),
    );
    return {
      select: () => ({
        sort: () => ({
          lean: async () => list,
        }),
      }),
    };
  }),
  findOne: jest.fn((query) => {
    const doc = mockDb.recruiterSessions.get(String(query._id));
    const match =
      doc && doc.userId.toString() === query.userId.toString() ? doc : null;
    return {
      lean: async () => match,
    };
  }),
}));

const app = require("../src/app.js");
const User = require("../src/models/User.js");
const {
  adjustDifficulty,
  isSkipInput,
  isRepeatedAnswer,
  isDuplicateQuestion,
} = require("../src/controllers/interviewcontroller.js");
const {
  normalizeScoringRules,
  calculateOverallReadiness,
  classifyCandidate,
  detectMissingIndustrySkills,
} = require("../src/controllers/placementcontroller.js");

describe("Task 1, Task 2, and Task 3 comprehensive checks", () => {
  beforeEach(() => {
    mockDb.users.clear();
    mockDb.sessions.clear();
    mockDb.recruiterSessions.clear();
  });

  test("Task 1: difficulty adjustment obeys Easy..Hard bounds", () => {
    expect(adjustDifficulty("Easy", "decrease")).toEqual({
      nextDifficulty: "Easy",
      action: "maintain",
    });
    expect(adjustDifficulty("Easy", "increase")).toEqual({
      nextDifficulty: "Medium",
      action: "increase",
    });
    expect(adjustDifficulty("Hard", "increase")).toEqual({
      nextDifficulty: "Hard",
      action: "maintain",
    });
    expect(adjustDifficulty("Hard", "decrease")).toEqual({
      nextDifficulty: "Medium",
      action: "decrease",
    });
  });

  test("Task 1: skip detection and repeated answer detection work accurately", () => {
    expect(isSkipInput("skip", false)).toBe(true);
    expect(isSkipInput("any answer", true)).toBe(true);
    expect(isSkipInput("React hooks manage state and side effects", false)).toBe(false);

    const history = [
      {
        skipped: false,
        answer: "I use indexes on frequently queried columns to optimize read latency.",
      },
    ];
    expect(
      isRepeatedAnswer(
        "I use indexes on frequently queried columns to optimize read latency",
        history,
      ),
    ).toBe(true);
    expect(
      isRepeatedAnswer(
        "Consistent hashing minimizes key redistribution when scaling distributed caches.",
        history,
      ),
    ).toBe(false);
    expect(
      isDuplicateQuestion(
        "Explain the difference between REST and GraphQL APIs",
        ["Explain the difference between REST and GraphQL APIs"],
      ),
    ).toBe(true);
    // Semantic / concept-level duplicate: different wording, same React render optimization concept
    expect(
      isDuplicateQuestion(
        "How can you avoid unnecessary re-renders and improve rendering performance in React using memoization?",
        [
          "When would you apply React.memo or useCallback to optimize React component rendering?",
        ],
      ),
    ).toBe(true);
    // Distinct concept should NOT be flagged as duplicate
    expect(
      isDuplicateQuestion(
        "How does database B-Tree indexing accelerate selective SQL queries?",
        [
          "When would you apply React.memo or useCallback to optimize React component rendering?",
        ],
      ),
    ).toBe(false);
  });

  test("Task 2: missing-data policy redistributes available component weights", () => {
    const rules = normalizeScoringRules({});
    // Only interview score of 80 available -> should be 80, not 40
    expect(
      calculateOverallReadiness(
        { resumeScore: 0, interviewScore: 80, skillScore: 0 },
        rules,
        { hasResume: false, hasInterviews: true, hasSkillAssessments: false },
      ),
    ).toBe(80);
    // All missing -> 0
    expect(
      calculateOverallReadiness(
        { resumeScore: 0, interviewScore: 0, skillScore: 0 },
        rules,
        { hasResume: false, hasInterviews: false, hasSkillAssessments: false },
      ),
    ).toBe(0);
  });

  test("Task 2: candidate classification boundaries and missing industry skill detection", () => {
    const rules = normalizeScoringRules({});
    expect(
      classifyCandidate({ overallScore: 75, interviewCount: 1, improvementDelta: 0 }, rules),
    ).toBe("Placement Ready");
    expect(
      classifyCandidate({ overallScore: 74, interviewCount: 1, improvementDelta: 0 }, rules),
    ).toBe("High Potential Candidate");
    expect(
      classifyCandidate({ overallScore: 48, interviewCount: 2, improvementDelta: 8 }, rules),
    ).toBe("High Potential Candidate");
    expect(
      classifyCandidate({ overallScore: 40, interviewCount: 1, improvementDelta: 0 }, rules),
    ).toBe("Needs Improvement");

    const missing = detectMissingIndustrySkills(
      "React",
      { skillsDetected: ["React Hooks", "TypeScript"] },
      { strongTopics: [] },
    );
    expect(missing.length).toBeGreaterThan(0);
    expect(missing).not.toContain("React Hooks");
  });

  test("Task 3: recruiter API enforces auth, RBAC, company validation, and handles skipped questions cleanly", async () => {
    // Unauthenticated -> 401
    const unauthRes = await request(app).get("/api/recruiter");
    expect(unauthRes.status).toBe(401);

    // Mentor role without recruiter:create -> 403
    await User.create({
      name: "Mentor User",
      email: "mentor@example.com",
      password: "StrongPassword@1",
      role: "mentor",
    });
    const mentorAgent = request.agent(app);
    const mentorLogin = await mentorAgent
      .post("/api/auth/login")
      .send({ email: "mentor@example.com", password: "StrongPassword@1" });
    expect(mentorLogin.status).toBe(200);
    const mentorStartRes = await mentorAgent.post("/api/recruiter/start").send({
      company: "Google",
      role: "Software Engineer",
      targetDomain: "React",
      totalQuestions: 5,
    });
    expect(mentorStartRes.status).toBe(403);

    // Student starts a valid Google simulation
    await User.create({
      name: "Student One",
      email: "s1@example.com",
      password: "StrongPassword@1",
      role: "student",
    });
    const studentAgent = request.agent(app);
    await studentAgent
      .post("/api/auth/login")
      .send({ email: "s1@example.com", password: "StrongPassword@1" });

    // Unknown company -> 400
    const badCompany = await studentAgent.post("/api/recruiter/start").send({
      company: "UnknownCorpXYZ",
      role: "Software Engineer",
      targetDomain: "React",
      totalQuestions: 5,
    });
    expect(badCompany.status).toBe(400);

    // Valid start
    const startRes = await studentAgent.post("/api/recruiter/start").send({
      company: "Google",
      role: "Software Engineer",
      experienceLevel: "Fresher",
      targetDomain: "React",
      totalQuestions: 5,
    });
    expect(startRes.status).toBe(201);
    expect(startRes.body.companyProfile.passingBar).toBe(80);
    expect(startRes.body.difficulty).toBe("Hard");
    expect(startRes.body.defaultDifficulty).toBe("Hard");
    const sid = startRes.body.sessionId;

    // Skip all 5 questions without requiring Groq API key -> completes cleanly
    let lastRes;
    for (let i = 0; i < 5; i += 1) {
      lastRes = await studentAgent.post("/api/recruiter/submit-answer").send({
        sessionId: sid,
        answer: "",
        skipped: true,
      });
      expect(lastRes.status).toBe(200);
      expect(lastRes.body.difficulty).toBe("Hard");
      expect(lastRes.body.difficultyAction).toBe("maintain");
    }

    expect(lastRes.body.isComplete).toBe(true);
    expect(lastRes.body.finalReport.passingBar).toBe(80);
    expect(lastRes.body.finalReport.meetsStandard).toBe(false);
    expect(lastRes.body.finalReport.skippedQuestions).toBe(5);
    expect(lastRes.body.finalReport.answeredQuestions).toBe(0);

    // Ownership isolation: another student cannot read s1's session
    await User.create({
      name: "Student Two",
      email: "s2@example.com",
      password: "StrongPassword@1",
      role: "student",
    });
    const otherAgent = request.agent(app);
    await otherAgent
      .post("/api/auth/login")
      .send({ email: "s2@example.com", password: "StrongPassword@1" });
    const stealRes = await otherAgent.get(`/api/recruiter/${sid}`);
    expect(stealRes.status).toBe(404);
  });
});
