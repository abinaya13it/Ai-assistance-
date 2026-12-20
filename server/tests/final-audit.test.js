process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key-at-least-32-chars-long";
process.env.ENCRYPTION_KEY = "test-encryption-key-at-least-32-chars-long";

const {
  PERMISSIONS,
  ALL_PERMISSIONS,
  getRolePermissionsMap,
  resolveUserPermissions,
} = require("../src/config/rbac.js");
const {
  encryptText,
  decryptText,
  validatePasswordStrength,
} = require("../src/utils/security.js");
const {
  getRankForPoints,
  getRankProgress,
  getEffectiveStreak,
} = require("../src/services/arenaService.js");
const { COMPANY_PROFILES } = require("../src/config/companyProfiles.js");

describe("Final Audit: Tasks 3, 4, 5, and 6", () => {
  test("Task 3: All 6 required company profiles exist with valid passingBar and criteria", () => {
    const required = ["Google", "Amazon", "Microsoft", "TCS", "Infosys", "Startup"];
    for (const name of required) {
      const p = COMPANY_PROFILES[name];
      expect(p).toBeDefined();
      expect(p.passingBar).toBeGreaterThanOrEqual(40);
      expect(p.passingBar).toBeLessThanOrEqual(95);
      expect(Array.isArray(p.questionPatterns)).toBe(true);
      expect(Array.isArray(p.evaluationCriteria)).toBe(true);
    }
  });

  test("Task 4: Rank tiers, progress, and missed-day streak reset work accurately", () => {
    expect(getRankForPoints(0)).toBe("Bronze");
    expect(getRankForPoints(299)).toBe("Bronze");
    expect(getRankForPoints(300)).toBe("Silver");
    expect(getRankForPoints(800)).toBe("Gold");
    expect(getRankForPoints(1500)).toBe("Platinum");
    expect(getRankForPoints(2500)).toBe("Diamond");

    const prog = getRankProgress(550);
    expect(prog.currentRank).toBe("Silver");
    expect(prog.nextRank).toBe("Gold");
    expect(prog.pointsToNext).toBe(250);

    const now = new Date("2026-12-19T12:00:00.000Z");
    expect(getEffectiveStreak({ lastCompletedDay: "2026-12-19", currentStreak: 4 }, now)).toBe(4);
    expect(getEffectiveStreak({ lastCompletedDay: "2026-12-18", currentStreak: 4 }, now)).toBe(4);
    expect(getEffectiveStreak({ lastCompletedDay: "2026-12-16", currentStreak: 4 }, now)).toBe(0);
  });

  test("Task 5: AES-256-GCM encryption round-trip and password strength policy", () => {
    const secret = "Sensitive device IP 10.0.0.42";
    const encrypted = encryptText(secret);
    expect(encrypted).not.toBe(secret);
    expect(encrypted.split(":").length).toBe(3);
    expect(decryptText(encrypted)).toBe(secret);
    expect(decryptText("invalid:payload")).toBe("");

    expect(validatePasswordStrength("password123", "user@test.com").valid).toBe(false);
    expect(validatePasswordStrength("AlicePass@1", "alice@test.com").valid).toBe(false);
    expect(validatePasswordStrength("Str0ng!Pass#2026", "alice@test.com").valid).toBe(true);
  });

  test("Task 6: RBAC customPermissions, deniedPermissions, and stale admin sync", () => {
    // Stale persisted admin role missing recruiter:create still gets ALL_PERMISSIONS
    const staleMap = { admin: [PERMISSIONS.ADMIN_USERS_MANAGE] };
    const merged = getRolePermissionsMap(staleMap);
    for (const perm of ALL_PERMISSIONS) {
      expect(merged.admin).toContain(perm);
    }

    // Student with customPermission + deniedPermission override
    const student = {
      role: "student",
      customPermissions: [PERMISSIONS.MENTOR_STUDENTS_READ],
      deniedPermissions: [PERMISSIONS.ARENA_PLAY],
    };
    const resolved = resolveUserPermissions(student);
    expect(resolved).toContain(PERMISSIONS.RECRUITER_CREATE);
    expect(resolved).toContain(PERMISSIONS.RECRUITER_READ_OWN);
    expect(resolved).toContain(PERMISSIONS.MENTOR_STUDENTS_READ);
    expect(resolved).not.toContain(PERMISSIONS.ARENA_PLAY);
  });
});
