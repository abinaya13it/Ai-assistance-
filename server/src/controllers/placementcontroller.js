const Interview = require("../models/Interview.js");
const PlacementProfile = require("../models/PlacementProfile.js");
const SkillQuiz = require("../models/SkillQuiz.js");
const Groq = require("groq-sdk");
const {
  DEFAULT_SCORING_RULES,
  CANDIDATE_TRACKS,
  TRACK_LABELS,
  INDUSTRY_SKILLS_BY_DOMAIN,
} = require("../config/readinessConfig.js");

const ALLOWED_DOMAINS = Object.keys(INDUSTRY_SKILLS_BY_DOMAIN);

const groq = process.env.GROQ_API_KEY
  ? new Groq({ apiKey: process.env.GROQ_API_KEY })
  : null;

const MODEL_NAME = "openai/gpt-oss-120b";

function parseJsonObject(raw = "") {
  const match = String(raw).match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function normalizeScoringRules(customRules = {}) {
  const rawW = customRules?.weights || {};
  const rawT = customRules?.thresholds || {};

  const wResume = Math.max(0, Number(rawW.resume ?? DEFAULT_SCORING_RULES.weights.resume));
  const wInterview = Math.max(0, Number(rawW.interview ?? DEFAULT_SCORING_RULES.weights.interview));
  const wSkill = Math.max(
    0,
    Number(rawW.skillAssessment ?? DEFAULT_SCORING_RULES.weights.skillAssessment),
  );
  const weightSum = wResume + wInterview + wSkill || 1;

  const placementReadyMin = Math.max(
    40,
    Math.min(95, Number(rawT.placementReadyMin ?? DEFAULT_SCORING_RULES.thresholds.placementReadyMin)),
  );
  const highPotentialMin = Math.max(
    20,
    Math.min(
      placementReadyMin - 5,
      Number(rawT.highPotentialMin ?? DEFAULT_SCORING_RULES.thresholds.highPotentialMin),
    ),
  );
  const minInterviewsForReady = Math.max(
    0,
    Math.min(10, Number(rawT.minInterviewsForReady ?? DEFAULT_SCORING_RULES.thresholds.minInterviewsForReady)),
  );
  const highPotentialTrendBonus = Math.max(
    1,
    Math.min(30, Number(rawT.highPotentialTrendBonus ?? DEFAULT_SCORING_RULES.thresholds.highPotentialTrendBonus)),
  );

  return {
    weights: {
      resume: Number((wResume / weightSum).toFixed(4)),
      interview: Number((wInterview / weightSum).toFixed(4)),
      skillAssessment: Number((wSkill / weightSum).toFixed(4)),
    },
    thresholds: {
      placementReadyMin,
      highPotentialMin,
      minInterviewsForReady,
      highPotentialTrendBonus,
    },
  };
}

function computeResumeScore(resumeAnalysis) {
  if (!resumeAnalysis) return 0;
  const skillsCount = Array.isArray(resumeAnalysis.skillsDetected)
    ? resumeAnalysis.skillsDetected.length
    : 0;
  const strengthsCount = Array.isArray(resumeAnalysis.strengths)
    ? resumeAnalysis.strengths.length
    : 0;
  const levelPts =
    resumeAnalysis.experienceLevel === "Senior"
      ? 25
      : resumeAnalysis.experienceLevel === "Mid"
        ? 20
        : 15;
  const skillPts = Math.min(45, skillsCount * 4);
  const strengthPts = Math.min(20, strengthsCount * 6);
  const summaryPts = resumeAnalysis.summary ? 10 : 0;

  return Math.max(0, Math.min(100, Math.round(skillPts + strengthPts + levelPts + summaryPts)));
}


function computeInterviewMetrics(interviews = []) {
  if (!interviews.length) {
    return {
      interviewCount: 0,
      averageScore: 0,
      latestScore: 0,
      improvementDelta: 0,
      technicalAccuracy: 0,
      communicationClarity: 0,
      problemSolving: 0,
      weakAreas: [],
      domainsPracticed: [],
    };
  }

  const sorted = [...interviews].sort(
    (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
  );

  const scores = sorted.map((i) => Number(i.score) || 0);

  const averageScore = Math.round(
    scores.reduce((sum, s) => sum + s, 0) / scores.length,
  );

  const latestScore = scores[scores.length - 1];

  const improvementDelta =
    scores.length >= 2 ? latestScore - scores[0] : 0;

  const avgMetric = (key) => {
    const vals = sorted.map((i) => {
      const m = Number(i.finalReport?.metrics?.[key]);

      if (!Number.isFinite(m)) {
        return Number(i.score) || 0;
      }

      // Convert scores out of 10 into percentages.
      const normalized = m <= 10 ? m * 10 : m;

      return Math.max(0, Math.min(100, normalized));
    });

    return Math.round(
      vals.reduce((sum, value) => sum + value, 0) / vals.length,
    );
  };

  const weakAreasSet = new Set();

  for (const iv of sorted) {
    const areas = iv.finalReport?.areasToImprove || [];

    for (const area of areas) {
      if (area) weakAreasSet.add(area);
    }

    for (const step of iv.difficultyHistory || []) {
      if (step.skipped || step.repeated || (step.score ?? 100) < 55) {
        weakAreasSet.add(
          `${iv.domain}: ${step.difficulty}-level concepts`,
        );
      }
    }
  }

  return {
    interviewCount: sorted.length,
    averageScore,
    latestScore,
    improvementDelta,
    technicalAccuracy: avgMetric("technicalAccuracy"),
    communicationClarity: avgMetric("communicationClarity"),
    problemSolving: avgMetric("problemSolving"),
    weakAreas: Array.from(weakAreasSet).slice(0, 6),
    domainsPracticed: Array.from(
      new Set(sorted.map((i) => i.domain)),
    ),
  };
}


function computeSkillMetrics(skillAssessments = []) {
  if (!skillAssessments.length) {
    return {
      assessmentCount: 0,
      skillScore: 0,
      strongTopics: [],
      weakTopics: [],
    };
  }

  const avgScore = Math.round(
    skillAssessments.reduce((s, a) => s + (Number(a.score) || 0), 0) /
      skillAssessments.length,
  );
  const latest = skillAssessments[skillAssessments.length - 1];
  const blended = Math.round((avgScore + (Number(latest.score) || 0)) / 2);

  const strongSet = new Set();
  const weakSet = new Set();
  for (const a of skillAssessments) {
    (a.strongTopics || []).forEach((t) => strongSet.add(t));
    (a.weakTopics || []).forEach((t) => weakSet.add(t));
  }

  return {
    assessmentCount: skillAssessments.length,
    skillScore: Math.max(0, Math.min(100, blended)),
    strongTopics: Array.from(strongSet).slice(0, 8),
    weakTopics: Array.from(weakSet).slice(0, 8),
  };
}

function calculateOverallReadiness(
  { resumeScore, interviewScore, skillScore },
  rules,
  availability = { hasResume: true, hasInterviews: true, hasSkillAssessments: true },
) {
  const active = [];
  if (availability.hasResume) {
    active.push({ key: "resume", score: resumeScore, weight: rules.weights.resume });
  }
  if (availability.hasInterviews) {
    active.push({ key: "interview", score: interviewScore, weight: rules.weights.interview });
  }
  if (availability.hasSkillAssessments) {
    active.push({ key: "skillAssessment", score: skillScore, weight: rules.weights.skillAssessment });
  }

  if (!active.length) return 0;

  const activeWeightSum = active.reduce((sum, item) => sum + item.weight, 0);
  if (activeWeightSum <= 0) {
    return Math.max(
      0,
      Math.min(100, Math.round(active.reduce((sum, item) => sum + item.score, 0) / active.length)),
    );
  }

  const weighted = active.reduce(
    (sum, item) => sum + item.score * (item.weight / activeWeightSum),
    0,
  );
  return Math.max(0, Math.min(100, Math.round(weighted)));
}

function getEffectiveWeights(rules, availability) {
  const entries = [
    { key: "resume", active: availability.hasResume, weight: rules.weights.resume },
    { key: "interview", active: availability.hasInterviews, weight: rules.weights.interview },
    { key: "skillAssessment", active: availability.hasSkillAssessments, weight: rules.weights.skillAssessment },
  ];
  const activeSum = entries
    .filter((e) => e.active)
    .reduce((sum, e) => sum + e.weight, 0);

  return {
    resume:
      availability.hasResume && activeSum > 0
        ? Number((rules.weights.resume / activeSum).toFixed(4))
        : 0,
    interview:
      availability.hasInterviews && activeSum > 0
        ? Number((rules.weights.interview / activeSum).toFixed(4))
        : 0,
    skillAssessment:
      availability.hasSkillAssessments && activeSum > 0
        ? Number((rules.weights.skillAssessment / activeSum).toFixed(4))
        : 0,
  };
}

function classifyCandidate({ overallScore, interviewCount, improvementDelta }, rules) {
  const {
    placementReadyMin,
    highPotentialMin,
    minInterviewsForReady,
    highPotentialTrendBonus,
  } = rules.thresholds;

  if (overallScore >= placementReadyMin && interviewCount >= minInterviewsForReady) {
    return "Placement Ready";
  }
  if (
    overallScore >= highPotentialMin ||
    (interviewCount >= 2 &&
      improvementDelta >= highPotentialTrendBonus &&
      overallScore >= Math.max(0, highPotentialMin - 10))
  ) {
    return "High Potential Candidate";
  }
  return "Needs Improvement";
}

function detectMissingIndustrySkills(targetDomain, resumeAnalysis, skillMetrics) {
  const baseline =
    INDUSTRY_SKILLS_BY_DOMAIN[targetDomain] || INDUSTRY_SKILLS_BY_DOMAIN.General;
  const known = [
    ...(resumeAnalysis?.skillsDetected || []),
    ...(skillMetrics?.strongTopics || []),
  ].map((s) => String(s).toLowerCase());

  return baseline.filter((reqSkill) => {
    const tokens = reqSkill
      .toLowerCase()
      .split(/[\s/()&,+]+/)
      .filter((t) => t.length >= 2);
    return !known.some((k) => tokens.some((t) => k.includes(t) || t.includes(k)));
  });
}

function buildFallbackReport({
  overallScore,
  category,
  candidateType,
  targetDomain,
  components,
  resumeAnalysis,
  interviewMetrics,
  skillMetrics,
  previousHistory,
}) {
  const missingIndustrySkills = detectMissingIndustrySkills(
    targetDomain,
    resumeAnalysis,
    skillMetrics,
  );

  const weakTechnicalAreas = Array.from(
    new Set([
      ...(skillMetrics.weakTopics || []),
      ...(interviewMetrics.weakAreas || []),
    ]),
  ).slice(0, 5);
  if (!weakTechnicalAreas.length && components.interviewScore < 75) {
    weakTechnicalAreas.push(`${targetDomain} problem-solving depth`);
  }

  const communicationGaps = [];
  if (components.interviewCount === 0) {
    communicationGaps.push("No mock interviews completed yet to evaluate verbal/written clarity");
  } else if (interviewMetrics.communicationClarity < 75) {
    communicationGaps.push("Structure technical answers with clear context, approach, and examples");
  } else {
    communicationGaps.push("Maintain concise explanations during harder follow-up questions");
  }

  const trackConfig = {
    internship: {
      technologies: missingIndustrySkills.slice(0, 3).length
        ? missingIndustrySkills.slice(0, 3)
        : ["Git & GitHub", "SQL Basics", targetDomain],
      projects: [
        `Build a guided ${targetDomain} mini-project with clean README & live demo`,
        "Create a CRUD portfolio app with authentication and unit tests",
      ],
      certifications: [
        `Foundational ${targetDomain} or Git/GitHub Developer Certificate`,
        "Cloud Practitioner / CS50 Fundamentals",
      ],
      interviewTopics: [
        "Core syntax & fundamentals",
        "Basic Data Structures & Arrays/Strings",
        "Explaining college/personal projects clearly",
      ],
    },
    fresher: {
      technologies: missingIndustrySkills.slice(0, 4).length
        ? missingIndustrySkills.slice(0, 4)
        : ["Docker", "Automated Testing", targetDomain],
      projects: [
        `Deploy an end-to-end full-stack ${targetDomain} capstone with CI/CD`,
        "Build a REST API service with database indexing and test coverage",
      ],
      certifications: [
        "AWS Certified Cloud Practitioner / Azure Fundamentals",
        `Verified ${targetDomain} Specialization Certificate`,
      ],
      interviewTopics: [
        `${targetDomain} practical patterns & debugging`,
        "SQL joins, indexing & API design",
        "STAR-method behavioral storytelling",
      ],
    },
    experienced: {
      technologies: missingIndustrySkills.slice(0, 4).length
        ? missingIndustrySkills.slice(0, 4)
        : ["Kubernetes", "Redis Caching", "Observability"],
      projects: [
        `Architect a scalable ${targetDomain} service with caching, rate limiting & monitoring`,
        "Publish an engineering case study on performance tuning & trade-offs",
      ],
      certifications: [
        "AWS Certified Solutions Architect / Kubernetes (CKA)",
        "System Design & Distributed Systems Credential",
      ],
      interviewTopics: [
        "High-level System Design & scalability trade-offs",
        "Production incident debugging & performance bottlenecks",
        "Technical leadership & cross-team architecture decisions",
      ],
    },
  };

  const trackRoadmap = trackConfig[candidateType] || trackConfig.fresher;
  const prevScore = previousHistory?.[previousHistory.length - 1]?.overallScore;
  const evolutionNote =
    typeof prevScore === "number"
      ? overallScore > prevScore
        ? `Readiness improved from ${prevScore}% to ${overallScore}% — roadmap shifts toward higher-impact ${TRACK_LABELS[candidateType]} milestones.`
        : overallScore < prevScore
          ? `Readiness moved from ${prevScore}% to ${overallScore}% — roadmap reinforces foundational gaps before advancing.`
          : `Readiness remains steady at ${overallScore}% — complete another interview or skill check to unlock the next milestone.`
      : `Initial ${TRACK_LABELS[candidateType]} readiness baseline established at ${overallScore}%.`;

  return {
    overallScore,
    category,
    candidateType,
    targetDomain,
    components,
    gaps: {
      weakTechnicalAreas,
      communicationGaps,
      missingIndustrySkills: missingIndustrySkills.slice(0, 6),
    },
    roadmap: trackRoadmap,
    evolutionNote,
    summary: `Classified as "${category}" (${overallScore}%) for the ${TRACK_LABELS[candidateType]} track in ${targetDomain}.`,
    generatedAt: new Date().toISOString(),
  };
}

async function generatePersonalizedReport({
  profile,
  interviews,
  useAI = true,
}) {
  const rules = normalizeScoringRules(profile.scoringRules);
  const candidateType = CANDIDATE_TRACKS.includes(profile.candidateType)
    ? profile.candidateType
    : "fresher";
  const targetDomain = profile.targetDomain || "General";

  const resumeScore = computeResumeScore(profile.resumeAnalysis);
  const interviewMetrics = computeInterviewMetrics(interviews);
  const skillMetrics = computeSkillMetrics(profile.skillAssessments);

  const hasResume = Boolean(profile.resumeAnalysis);
  const hasInterviews = interviewMetrics.interviewCount > 0;
  const hasSkillAssessments = skillMetrics.assessmentCount > 0;
  const availability = { hasResume, hasInterviews, hasSkillAssessments };
  const missingComponents = [
    ...(!hasResume ? ["resume"] : []),
    ...(!hasInterviews ? ["interview"] : []),
    ...(!hasSkillAssessments ? ["skillAssessment"] : []),
  ];
  const effectiveWeights = getEffectiveWeights(rules, availability);

  const overallScore = calculateOverallReadiness(
    {
      resumeScore,
      interviewScore: interviewMetrics.averageScore,
      skillScore: skillMetrics.skillScore,
    },
    rules,
    availability,
  );

  const category = classifyCandidate(
    {
      overallScore,
      interviewCount: interviewMetrics.interviewCount,
      improvementDelta: interviewMetrics.improvementDelta,
    },
    rules,
  );

  const components = {
    resumeScore,
    interviewScore: interviewMetrics.averageScore,
    skillScore: skillMetrics.skillScore,
    interviewCount: interviewMetrics.interviewCount,
    skillAssessmentCount: skillMetrics.assessmentCount,
    improvementDelta: interviewMetrics.improvementDelta,
    technicalAccuracy: interviewMetrics.technicalAccuracy,
    communicationClarity: interviewMetrics.communicationClarity,
    problemSolving: interviewMetrics.problemSolving,
    missingComponents,
    effectiveWeights,
    scoringPolicy: missingComponents.length
      ? "redistribute_available"
      : "full_weighted",
  };

  const fallback = buildFallbackReport({
    overallScore,
    category,
    candidateType,
    targetDomain,
    components,
    resumeAnalysis: profile.resumeAnalysis,
    interviewMetrics,
    skillMetrics,
    previousHistory: profile.history,
  });

  if (!useAI) {
    return { report: fallback, rules };
  }

  try {
    const recentHistory = (profile.history || [])
      .slice(-3)
      .map(
        (h) =>
          `${new Date(h.recordedAt).toISOString().slice(0, 10)}: Score ${h.overallScore}% (${h.category}), Focus: ${(h.roadmapFocus || []).join(", ")}`,
      )
      .join("\n");

    const trackGuidance =
      candidateType === "internship"
        ? "Candidate is an INTERNSHIP SEEKER: emphasize foundational skills, starter/academic portfolio projects, beginner certifications, and core CS/fundamentals interview topics."
        : candidateType === "experienced"
          ? "Candidate is an EXPERIENCED CANDIDATE: emphasize architecture, scalability, cloud/DevOps depth, production-grade system projects, advanced/architect certifications, and senior system-design/leadership topics."
          : "Candidate is a FRESHER (entry-level full-time): emphasize job-ready full-stack/capstone projects, testing & deployment, career-launch certifications, and practical DSA + domain interview topics.";

    const prompt = `You are an AI Placement Readiness Advisor. Analyze the candidate's combined data and generate an evolving, track-specific placement readiness report.

Candidate Track: ${TRACK_LABELS[candidateType]} (${candidateType})
${trackGuidance}
Target Domain: ${targetDomain}
Overall Readiness Score: ${overallScore}/100
Classification Category: ${category}

Component Scores:
- Resume Score: ${resumeScore}/100 (Detected skills: ${(profile.resumeAnalysis?.skillsDetected || []).join(", ") || "None uploaded"})
- Interview Performance: ${interviewMetrics.averageScore}/100 across ${interviewMetrics.interviewCount} completed interviews (Trend delta: ${interviewMetrics.improvementDelta >= 0 ? "+" : ""}${interviewMetrics.improvementDelta}, Technical Accuracy: ${interviewMetrics.technicalAccuracy}%, Communication Clarity: ${interviewMetrics.communicationClarity}%)
- Skill Assessment: ${skillMetrics.skillScore}/100 across ${skillMetrics.assessmentCount} assessments (Strong: ${skillMetrics.strongTopics.join(", ") || "None"}, Weak: ${skillMetrics.weakTopics.join(", ") || "None"})

Baseline missing industry skills detected: ${fallback.gaps.missingIndustrySkills.join(", ") || "None"}
Observed interview weak areas: ${interviewMetrics.weakAreas.join(", ") || "None"}

Previous Readiness Snapshots (use this to evolve recommendations over time):
${recentHistory || "First evaluation."}

Return ONLY valid JSON:
{
  "summary": "2-sentence readiness summary tailored to track and category",
  "evolutionNote": "1-2 sentences explaining how recommendations evolved based on recent progress/history",
  "gaps": {
    "weakTechnicalAreas": ["2-4 specific weak technical areas"],
    "communicationGaps": ["1-3 specific communication gaps"],
    "missingIndustrySkills": ["3-5 missing industry skills for target domain and track"]
  },
  "roadmap": {
    "technologies": ["3-4 specific technologies/tools to learn"],
    "projects": ["2-3 concrete project ideas tailored to track"],
    "certifications": ["2-3 relevant certifications for track"],
    "interviewTopics": ["3-4 specific interview topics to practice next"]
  }
}`;
if (!groq) {
  throw new Error("GROQ_API_KEY is not configured");
}
    const completion = await groq.chat.completions.create({
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.4,
      max_tokens: 650,
    });

    const parsed = parseJsonObject(completion.choices[0]?.message?.content || "");
    if (parsed) {
      const pickArr = (val, fb) =>
        Array.isArray(val) && val.length > 0
          ? val.map((x) => String(x)).slice(0, 6)
          : fb;

      return {
        rules,
        report: {
          ...fallback,
          summary:
            typeof parsed.summary === "string" && parsed.summary.trim()
              ? parsed.summary.trim()
              : fallback.summary,
          evolutionNote:
            typeof parsed.evolutionNote === "string" &&
            parsed.evolutionNote.trim()
              ? parsed.evolutionNote.trim()
              : fallback.evolutionNote,
          gaps: {
            weakTechnicalAreas: pickArr(
              parsed.gaps?.weakTechnicalAreas,
              fallback.gaps.weakTechnicalAreas,
            ),
            communicationGaps: pickArr(
              parsed.gaps?.communicationGaps,
              fallback.gaps.communicationGaps,
            ),
            missingIndustrySkills: pickArr(
              parsed.gaps?.missingIndustrySkills,
              fallback.gaps.missingIndustrySkills,
            ),
          },
          roadmap: {
            technologies: pickArr(
              parsed.roadmap?.technologies,
              fallback.roadmap.technologies,
            ),
            projects: pickArr(
              parsed.roadmap?.projects,
              fallback.roadmap.projects,
            ),
            certifications: pickArr(
              parsed.roadmap?.certifications,
              fallback.roadmap.certifications,
            ),
            interviewTopics: pickArr(
              parsed.roadmap?.interviewTopics,
              fallback.roadmap.interviewTopics,
            ),
          },
        },
      };
    }
  } catch (err) {
    console.error("generatePersonalizedReport AI fallback:", err.message);
  }

  return { report: fallback, rules };
}

async function getOrCreateProfile(userId) {
  let profile = await PlacementProfile.findOne({ userId });
  if (!profile) {
    profile = await PlacementProfile.create({ userId });
  }
  return profile;
}

function appendHistorySnapshot(profile, report, trigger) {
  const roadmapFocus = [
    ...(report.roadmap?.technologies || []).slice(0, 2),
    ...(report.roadmap?.interviewTopics || []).slice(0, 2),
  ];

  profile.history.push({
    recordedAt: new Date(),
    overallScore: report.overallScore,
    resumeScore: report.components.resumeScore,
    interviewScore: report.components.interviewScore,
    skillScore: report.components.skillScore,
    category: report.category,
    candidateType: report.candidateType,
    interviewCount: report.components.interviewCount,
    trigger,
    summary: report.evolutionNote || report.summary,
    roadmapFocus,
  });

  if (profile.history.length > 25) {
    profile.history = profile.history.slice(-25);
  }
  profile.latestReport = report;
}

// ── Background/Automatic Sync Hook for Interview Completion ──
async function syncReadinessOnInterviewComplete(userId) {
  const profile = await PlacementProfile.findOne({ userId });
  if (!profile) return null;

  const interviews = await Interview.find({ userId, isComplete: true }).sort({
    createdAt: 1,
  });
  const { report } = await generatePersonalizedReport({
    profile,
    interviews,
    useAI: true,
  });

  appendHistorySnapshot(profile, report, "interview_completed");
  await profile.save();
  return report;
}

// ── GET /api/placement/readiness ──────────────────────────
const getReadinessProfile = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.userId);
    const interviews = await Interview.find({
      userId: req.userId,
      isComplete: true,
    }).sort({ createdAt: 1 });

    const { report: livePreview, rules } = await generatePersonalizedReport({
      profile,
      interviews,
      useAI: false,
    });

    res.json({
      candidateType: profile.candidateType,
      targetDomain: profile.targetDomain,
      hasResumeAnalysis: Boolean(profile.resumeAnalysis),
      resumeAnalysis: profile.resumeAnalysis,
      skillAssessments: profile.skillAssessments,
      scoringRules: rules,
      report: profile.latestReport || livePreview,
      liveComponents: livePreview.components,
      history: profile.history,
    });
  } catch (err) {
    console.error("getReadinessProfile error:", err);
    res
      .status(500)
      .json({ message: "Failed to load placement readiness", error: err.message });
  }
};

// ── POST /api/placement/evaluate ──────────────────────────
const evaluateReadiness = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.userId);
    const { candidateType, targetDomain } = req.body || {};

    if (candidateType && CANDIDATE_TRACKS.includes(candidateType)) {
      profile.candidateType = candidateType;
    }
    if (targetDomain && typeof targetDomain === "string") {
      if (!ALLOWED_DOMAINS.includes(targetDomain.trim())) {
        return res.status(400).json({
          message: `Invalid targetDomain. Allowed: ${ALLOWED_DOMAINS.join(", ")}`,
        });
      }
      profile.targetDomain = targetDomain.trim();
    }

    const interviews = await Interview.find({
      userId: req.userId,
      isComplete: true,
    }).sort({ createdAt: 1 });

    const { report, rules } = await generatePersonalizedReport({
      profile,
      interviews,
      useAI: true,
    });

    appendHistorySnapshot(profile, report, "manual_evaluation");
    await profile.save();

    res.json({
      candidateType: profile.candidateType,
      targetDomain: profile.targetDomain,
      scoringRules: rules,
      report,
      history: profile.history,
    });
  } catch (err) {
    console.error("evaluateReadiness error:", err);
    res
      .status(500)
      .json({ message: "Failed to evaluate readiness", error: err.message });
  }
};

// ── PUT /api/placement/settings ───────────────────────────
const updateCandidateSettings = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.userId);
    const { candidateType, targetDomain, scoringRules } = req.body || {};

    if (candidateType) {
      if (!CANDIDATE_TRACKS.includes(candidateType)) {
        return res.status(400).json({ message: "Invalid candidateType" });
      }
      profile.candidateType = candidateType;
    }

    if (targetDomain && typeof targetDomain === "string") {
      if (!ALLOWED_DOMAINS.includes(targetDomain.trim())) {
        return res.status(400).json({
          message: `Invalid targetDomain. Allowed: ${ALLOWED_DOMAINS.join(", ")}`,
        });
      }
      profile.targetDomain = targetDomain.trim();
    }

    if (scoringRules) {
      profile.scoringRules = normalizeScoringRules(scoringRules);
    }

    await profile.save();

    res.json({
      candidateType: profile.candidateType,
      targetDomain: profile.targetDomain,
      scoringRules: normalizeScoringRules(profile.scoringRules),
    });
  } catch (err) {
    console.error("updateCandidateSettings error:", err);
    res
      .status(500)
      .json({ message: "Failed to update settings", error: err.message });
  }
};

// ── POST /api/placement/skill-assessment/questions ────────
const getSkillAssessmentQuestions = async (req, res) => {
  try {
    const requestedDomain = String(req.body?.domain || "General").trim();
    if (!ALLOWED_DOMAINS.includes(requestedDomain)) {
      return res.status(400).json({
        message: `Invalid domain. Allowed domains: ${ALLOWED_DOMAINS.join(", ")}`,
      });
    }
    const domain = requestedDomain;
    let questions = null;

    try {
      const prompt = `Create 5 concise multiple-choice technical skill assessment questions for the "${domain}" domain.
Each question should test a distinct sub-topic.
Return ONLY valid JSON:
{
  "questions": [
    {
      "id": "q1",
      "topic": "short topic name",
      "question": "question text",
      "options": ["option A", "option B", "option C", "option D"],
      "correctIndex": 0
    }
  ]}`;
  if (!groq) {
  throw new Error("GROQ_API_KEY is not configured");
}
      const completion = await groq.chat.completions.create({
        model: MODEL_NAME,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.4,
        max_tokens: 900,
      });

      const parsed = parseJsonObject(completion.choices[0]?.message?.content || "");
      if (
        Array.isArray(parsed?.questions) &&
        parsed.questions.length >= 3 &&
        parsed.questions.every(
          (q) =>
            q.question &&
            Array.isArray(q.options) &&
            q.options.length === 4 &&
            Number.isInteger(q.correctIndex) &&
            q.correctIndex >= 0 &&
            q.correctIndex <= 3,
        )
      ) {
        questions = parsed.questions.slice(0, 5).map((q, idx) => ({
          id: q.id || `q${idx + 1}`,
          topic: q.topic || domain,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
        }));
      }
    } catch (err) {
      console.error("Skill quiz generation fallback:", err.message);
    }

    if (!questions) {
      questions = [
        {
          id: "q1",
          topic: `${domain} Fundamentals`,
          question: `Which practice most improves reliability in ${domain} codebases?`,
          options: [
            "Automated unit and integration testing",
            "Disabling error handling",
            "Duplicating logic across modules",
            "Skipping code reviews",
          ],
          correctIndex: 0,
        },
        {
          id: "q2",
          topic: "Complexity & Performance",
          question: "Which time complexity scales best as input size N grows very large?",
          options: ["O(n^2)", "O(2^n)", "O(n log n)", "O(n!)"],
          correctIndex: 2,
        },
        {
          id: "q3",
          topic: "Debugging & Diagnostics",
          question: "What is the best first step when investigating a production failure?",
          options: [
            "Restart servers blindly without checking logs",
            "Reproduce the issue and inspect logs/metrics",
            "Delete recent commits",
            "Ignore intermittent errors",
          ],
          correctIndex: 1,
        },
        {
          id: "q4",
          topic: "Version Control",
          question: "Why are small, focused pull requests preferred in engineering teams?",
          options: [
            "They make code review and rollback easier",
            "They bypass CI checks",
            "They eliminate the need for tests",
            "They prevent branching",
          ],
          correctIndex: 0,
        },
        {
          id: "q5",
          topic: "API & Data Handling",
          question: "Which HTTP status code indicates an unauthorized request lacking valid authentication?",
          options: ["200", "201", "401", "500"],
          correctIndex: 2,
        },
      ];
    }

    const quiz = await SkillQuiz.create({
      userId: req.userId,
      domain,
      answerKey: questions.map((q) => ({
        id: q.id,
        topic: q.topic,
        correctIndex: q.correctIndex,
      })),
      used: false,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    const publicQuestions = questions.map(({ correctIndex, ...rest }) => rest);
    res.json({ domain, quizId: quiz._id.toString(), questions: publicQuestions });
  } catch (err) {
    console.error("getSkillAssessmentQuestions error:", err);
    res
      .status(500)
      .json({ message: "Failed to generate skill assessment", error: err.message });
  }
};

// ── POST /api/placement/skill-assessment/submit ───────────
const submitSkillAssessment = async (req, res) => {
  try {
    const { quizId, answers = {} } = req.body || {};
    if (!quizId) {
      return res.status(400).json({ message: "Missing quizId" });
    }

    const existingQuiz = await SkillQuiz.findById(quizId);
    if (!existingQuiz) {
      return res.status(404).json({ message: "Skill assessment session not found" });
    }
    if (existingQuiz.userId.toString() !== req.userId) {
      return res.status(403).json({ message: "Forbidden: quiz belongs to another user" });
    }
    if (existingQuiz.used) {
      return res.status(409).json({
        message: "This skill assessment has already been submitted.",
        code: "QUIZ_ALREADY_USED",
      });
    }
    if (existingQuiz.expiresAt <= new Date()) {
      return res.status(400).json({
        message: "Skill assessment session has expired.",
        code: "QUIZ_EXPIRED",
      });
    }

    // Atomically mark used to prevent replay/race submissions
    const quiz = await SkillQuiz.findOneAndUpdate(
      {
        _id: quizId,
        userId: req.userId,
        used: false,
        expiresAt: { $gt: new Date() },
      },
      { $set: { used: true } },
      { new: true },
    );

    if (!quiz) {
      return res.status(409).json({
        message: "This skill assessment was already submitted or expired.",
        code: "QUIZ_ALREADY_USED",
      });
    }

    const answerKey = quiz.answerKey || [];
    if (!answerKey.length) {
      return res.status(400).json({ message: "Empty assessment key" });
    }

    let correctCount = 0;
    const strongTopics = [];
    const weakTopics = [];

    for (const item of answerKey) {
      const selected = Number(answers[item.id]);
      if (selected === item.correctIndex) {
        correctCount += 1;
        strongTopics.push(item.topic);
      } else {
        weakTopics.push(item.topic);
      }
    }

    const score = Math.round((correctCount / answerKey.length) * 100);
    const profile = await getOrCreateProfile(req.userId);
    profile.skillAssessments.push({
      domain: quiz.domain || profile.targetDomain || "General",
      score,
      totalQuestions: answerKey.length,
      correctCount,
      strongTopics: Array.from(new Set(strongTopics)),
      weakTopics: Array.from(new Set(weakTopics)),
      assessedAt: new Date(),
    });

    const interviews = await Interview.find({
      userId: req.userId,
      isComplete: true,
    }).sort({ createdAt: 1 });

    const { report } = await generatePersonalizedReport({
      profile,
      interviews,
      useAI: true,
    });

    appendHistorySnapshot(profile, report, "skill_assessment");
    await profile.save();

    res.json({
      assessment: profile.skillAssessments[profile.skillAssessments.length - 1],
      report,
      history: profile.history,
    });
  } catch (err) {
    console.error("submitSkillAssessment error:", err);
    res
      .status(500)
      .json({ message: "Failed to submit skill assessment", error: err.message });
  }
};

module.exports = {
  getReadinessProfile,
  evaluateReadiness,
  updateCandidateSettings,
  getSkillAssessmentQuestions,
  submitSkillAssessment,
  syncReadinessOnInterviewComplete,
  // Exported for testing
  normalizeScoringRules,
  computeResumeScore,
  computeInterviewMetrics,
  computeSkillMetrics,
  calculateOverallReadiness,
  classifyCandidate,
  detectMissingIndustrySkills,
};
