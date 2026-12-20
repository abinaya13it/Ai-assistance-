const { z } = require("zod");

const schemas = {
  register: z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(150),
    password: z.string().min(8).max(128),
  }),
  login: z.object({
    email: z.string().trim().email().max(150),
    password: z.string().min(1).max(128),
  }),
  emailOnly: z.object({
    email: z.string().trim().email().max(150),
  }),
  verifyEmail: z.object({
    token: z.string().trim().min(8).max(256),
  }),
  resetPassword: z.object({
    token: z.string().trim().min(8).max(256),
    newPassword: z.string().min(8).max(128),
  }),
  changePassword: z.object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(8).max(128),
  }),
  startInterview: z.object({
    domain: z.string().trim().min(1).max(60),
    company: z.string().trim().max(60).optional().nullable(),
    totalQuestions: z.union([z.literal(5), z.literal(8), z.literal(10)]).optional(),
  }),
  submitAnswer: z.object({
    sessionId: z.string().trim().min(1),
    answer: z.string().max(4000).optional(),
    skipped: z.boolean().optional(),
  }),
  startRecruiter: z.object({
    company: z.string().trim().min(2).max(80),
    role: z.string().trim().min(2).max(100),
    experienceLevel: z.enum([
      "Fresher",
      "Junior",
      "Mid-Level",
      "Senior",
    ]).optional(),
    candidateType: z.enum(["fresher", "experienced"]).optional(),
    targetDomain: z.string().trim().min(1).max(60),
    totalQuestions: z.union([
      z.literal(5),
      z.literal(8),
      z.literal(10),
    ]).optional(),
  }),

  submitRecruiterAnswer: z.object({
    sessionId: z.string().trim().min(1),
    answer: z.string().trim().max(4000).optional(),
    skipped: z.boolean().optional(),
  }),
  evaluatePlacement: z.object({
    candidateType: z.enum(["fresher", "internship", "experienced"]).optional(),
    targetDomain: z.string().trim().min(1).max(60).optional(),
  }),
  placementSettings: z.object({
    candidateType: z.enum(["fresher", "internship", "experienced"]).optional(),
    targetDomain: z.string().trim().min(1).max(60).optional(),
    scoringRules: z
      .object({
        weights: z
          .object({
            resume: z.number().min(0).max(1).optional(),
            interview: z.number().min(0).max(1).optional(),
            skillAssessment: z.number().min(0).max(1).optional(),
          })
          .optional(),
        thresholds: z
          .object({
            placementReadyMin: z.number().min(40).max(95).optional(),
            highPotentialMin: z.number().min(20).max(90).optional(),
            minInterviewsForReady: z.number().min(0).max(10).optional(),
            highPotentialTrendBonus: z.number().min(1).max(30).optional(),
          })
          .optional(),
      })
      .optional(),
  }),
  skillQuizQuestions: z.object({
    domain: z.string().trim().min(1).max(60).optional(),
  }),
  skillQuizSubmit: z.object({
    quizId: z.string().trim().min(1),
    answers: z.record(z.string(), z.number().int().min(0).max(3)),
  }),
  mentorFeedback: z.object({
    studentId: z.string().trim().min(1),
    interviewId: z.string().trim().optional().nullable(),
    rating: z.number().int().min(1).max(5).optional(),
    strengths: z.union([z.array(z.string()), z.string()]).optional(),
    actionItems: z.union([z.array(z.string()), z.string()]).optional(),
    comment: z.string().trim().min(3).max(2000),
  }),
  mentorAssignment: z.object({
    mentorId: z.string().trim().min(1),
    studentId: z.string().trim().min(1),
  }),
  adminUpdateSettings: z.object({
    platformName: z.string().trim().min(1).max(80).optional(),
    maintenanceMode: z.boolean().optional(),
    security: z
      .object({
        requireEmailVerification: z.boolean().optional(),
        preventDuplicateSessions: z.boolean().optional(),
        maxFailedLoginAttempts: z.number().int().min(3).max(15).optional(),
        lockoutDurationMinutes: z.number().int().min(1).max(120).optional(),
        passwordMaxAgeDays: z.number().int().min(7).max(365).optional(),
      })
      .optional(),
  }),
  upsertRole: z.object({
    roleName: z.string().trim().min(2).max(40),
    permissions: z.array(z.string()),
  }),
  companyProfile: z.object({
    name: z.string().trim().min(2).max(60),
    type: z.enum(["Product-Based", "Service-Based", "Startup"]),
    defaultDifficulty: z.enum(["Easy", "Medium", "Hard"]),
    passingBar: z.number().min(40).max(95),
    style: z.string().trim().min(5).max(300),
    questionPatterns: z.array(z.string().trim().min(2)).min(1),
    evaluationCriteria: z.array(z.string().trim().min(2)).min(1),
    isActive: z.boolean().optional(),
  }),
  submitChallenge: z.object({
    answers: z.record(z.string(), z.number().int().min(0).max(3)),
    timeTakenSec: z.number().min(1).max(7200).optional(),
  }),
  createChallenge: z.object({
    title: z.string().trim().min(3).max(120),
    description: z.string().max(400).optional(),
    category: z.enum(["HR", "Technical", "Aptitude", "Domain-Specific"]),
    domain: z.string().trim().max(60).optional(),
    type: z.enum(["daily", "weekly"]).optional(),
    timeLimitSec: z.number().int().min(60).max(3600).optional(),
    endsAt: z.string().optional(),
    questions: z
      .array(
        z.object({
          id: z.string().optional(),
          topic: z.string().optional(),
          prompt: z.string().trim().min(5),
          options: z.array(z.string().trim().min(1)).length(4),
          correctIndex: z.number().int().min(0).max(3),
        }),
      )
      .min(1)
      .max(20),
  }),
};

function validate(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: parsed.error.issues[0]?.message || "Invalid request payload",
        errors: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
        code: "VALIDATION_ERROR",
      });
    }
    req.body = parsed.data;
    next();
  };
}

module.exports = {
  validate,
  schemas,
};
