const Groq = require("groq-sdk");
const Interview = require("../models/Interview.js");
const {
  COMPANY_PROFILES,
  getCompanyProfile,
} = require("../config/companyProfiles.js");
const {
  syncReadinessOnInterviewComplete,
} = require("./placementcontroller.js");
const { recordAuditLog } = require("../models/AuditLog.js");

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

const MODEL_NAME = "llama-3.3-70b-versatile";
const TOTAL_QUESTIONS = 5;
const DIFFICULTY_LEVELS = ["Easy", "Medium", "Hard"];
const SKIP_PHRASES = new Set([
  "skip",
  "skipped",
  "pass",
  "next question",
  "skip question",
  "i want to skip",
]);

function normalizeText(text = "") {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jaccardSimilarity(a, b) {
  const tokensA = new Set(normalizeText(a).split(" ").filter(Boolean));
  const tokensB = new Set(normalizeText(b).split(" ").filter(Boolean));
  if (!tokensA.size || !tokensB.size) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  return intersection / (tokensA.size + tokensB.size - intersection);
}

function isSkipInput(answer, skippedFlag) {
  if (skippedFlag === true) return true;
  const normalized = normalizeText(answer);
  return SKIP_PHRASES.has(normalized);
}

function isRepeatedAnswer(answer, difficultyHistory = []) {
  const normalized = normalizeText(answer);
  if (!normalized) return false;
  const wordCount = normalized.split(" ").filter(Boolean).length;

  return difficultyHistory.some((entry) => {
    if (entry.skipped || !entry.answer) return false;
    const prevNorm = normalizeText(entry.answer);
    if (!prevNorm) return false;
    if (normalized === prevNorm) return true;
    return wordCount >= 5 && jaccardSimilarity(normalized, prevNorm) >= 0.82;
  });
}

function isDuplicateQuestion(candidate, askedQuestions = []) {
  const normalized = normalizeText(candidate);
  if (!normalized) return true;
  const wordCount = normalized.split(" ").filter(Boolean).length;

  return askedQuestions.some((q) => {
    const prevNorm = normalizeText(q);
    if (!prevNorm) return false;
    if (normalized === prevNorm) return true;
    return wordCount >= 5 && jaccardSimilarity(normalized, prevNorm) >= 0.78;
  });
}

function adjustDifficulty(currentDifficulty, requestedAction) {
  const idx = Math.max(0, DIFFICULTY_LEVELS.indexOf(currentDifficulty));
  let nextIdx = idx;
  if (requestedAction === "increase") nextIdx = Math.min(2, idx + 1);
  if (requestedAction === "decrease") nextIdx = Math.max(0, idx - 1);

  const nextDifficulty = DIFFICULTY_LEVELS[nextIdx];
  const action =
    nextIdx > idx ? "increase" : nextIdx < idx ? "decrease" : "maintain";
  return { nextDifficulty, action };
}

function parseJsonObject(raw = "") {
  const match = String(raw).match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function buildContextTranscript(interview, currentQuestion) {
  const historyLines = (interview.difficultyHistory || []).map(
    (step) =>
      `Q${step.questionNumber} [${step.difficulty}]: ${step.question}\nCandidate (${step.skipped ? "SKIPPED" : step.repeated ? "REPEATED ANSWER" : `Score ${step.score}/100`}): ${step.answer}\nFeedback: ${step.feedback}`,
  );
  if (currentQuestion) {
    historyLines.push(
      `Q${(interview.difficultyHistory || []).length + 1} [${interview.currentDifficulty || "Medium"}] (Current): ${currentQuestion}`,
    );
  }
  return historyLines.join("\n\n");
}

function difficultyGuidance(difficulty) {
  if (difficulty === "Easy") {
    return "Easy (foundational concepts, core syntax/definitions, basic usage)";
  }
  if (difficulty === "Hard") {
    return "Hard (architecture, trade-offs, performance optimization, internals, edge cases)";
  }
  return "Medium (practical application, common patterns, debugging, real-world scenarios)";
}

function formatCompanyContext(companyProfile) {
  if (!companyProfile) return "";
  return `
Company Simulation: ${companyProfile.name} (${companyProfile.type})
Hiring Style: ${companyProfile.style}
Question Patterns: ${companyProfile.questionPatterns.join("; ")}
Evaluation Criteria: ${companyProfile.evaluationCriteria.join("; ")}
Expected Passing Bar: ${companyProfile.passingBar}/100`.trim();
}

async function generateUniqueQuestion({
  domain,
  nextDifficulty,
  transcript,
  askedQuestions,
  reason,
  companyProfile,
}) {
  const forbiddenList = askedQuestions
    .map((q, i) => `${i + 1}. ${q}`)
    .join("\n");
  const companyBlock = formatCompanyContext(companyProfile);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt = `You are a senior technical interviewer conducting an adaptive mock interview for a ${domain} role${companyProfile ? ` at ${companyProfile.name}` : ""}.

${companyBlock ? companyBlock + "\n\n" : ""}Target difficulty for this NEXT question: ${difficultyGuidance(nextDifficulty)}
Adaptation context: ${reason}

Interview transcript so far:
${transcript || "None yet."}

Already asked questions (DO NOT repeat, rephrase, or overlap with any of these):
${forbiddenList || "None."}
${attempt > 0 ? "\nIMPORTANT: Your previous attempt overlapped with an already-asked question. Pick a completely different subtopic within " + domain + "." : ""}

Return ONLY the single next interview question as plain text, nothing else.`;

    const completion = await groq.chat.completions.create({
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      temperature: attempt === 0 ? 0.7 : 0.85,
      max_tokens: 180,
    });

    const candidate = completion.choices[0]?.message?.content?.trim();
    if (candidate && !isDuplicateQuestion(candidate, askedQuestions)) {
      return candidate;
    }
  }

  const fallbackPool = [
    `At a ${nextDifficulty.toLowerCase()} level in ${domain}, how would you diagnose and resolve a subtle production bug in this area?`,
    `What is a key ${domain} design trade-off you consider when building maintainable systems, and why?`,
    `Explain a core ${domain} concept that often trips up developers and how you apply it correctly in practice.`,
    `Walk through how you would test and optimize a ${domain} feature under real-world constraints.`,
  ];
  return (
    fallbackPool.find((q) => !isDuplicateQuestion(q, askedQuestions)) ||
    `Describe a challenging ${domain} problem you solved and what you learned from it (Question ${askedQuestions.length + 1}).`
  );
}

async function evaluateAnswerWithAI({
  domain,
  currentQuestion,
  answer,
  currentDifficulty,
  transcript,
  askedQuestions,
  needsNextQuestion,
  companyProfile,
}) {
  const { nextDifficulty: upDiff } = adjustDifficulty(
    currentDifficulty,
    "increase",
  );
  const { nextDifficulty: downDiff } = adjustDifficulty(
    currentDifficulty,
    "decrease",
  );

  const forbiddenList = askedQuestions
    .map((q, i) => `${i + 1}. ${q}`)
    .join("\n");
  const companyBlock = formatCompanyContext(companyProfile);

  const prompt = `You are an expert ${domain} technical interviewer running an Adaptive Interview Engine${companyProfile ? ` simulating ${companyProfile.name}'s hiring process` : ""}.

${companyBlock ? companyBlock + "\n\n" : ""}Current difficulty: ${currentDifficulty}
Current question: "${currentQuestion}"
Candidate's answer: "${answer}"

Full interview context so far:
${transcript}

Already asked questions (NEVER repeat or rephrase any of these):
${forbiddenList}

Evaluate the candidate's answer and decide the next adaptive step:
1. Score the answer from 0 to 100 for technical accuracy, clarity, and depth.
2. Decide "decision":
   - "increase": answer is strong, accurate, and well-explained (next question will be ${upDiff}, digging deeper into advanced follow-ups or related advanced topics).
   - "maintain": answer is partially correct or adequate (next question stays at ${currentDifficulty}).
   - "decrease": answer is weak, inaccurate, incomplete, or shows confusion (next question drops to ${downDiff}, focusing on simpler foundational concepts).
3. Write 2-3 concise, constructive sentences of "feedback".
${
  needsNextQuestion
    ? `4. Generate "nextQuestion": a single adaptive follow-up question matching the chosen difficulty (${upDiff} if increase, ${currentDifficulty} if maintain, ${downDiff} if decrease) that builds naturally on the conversation or pivots to foundational concepts if weak, and is strictly distinct from all already asked questions.`
    : `4. Set "nextQuestion" to null because this was the final question.`
}

Respond ONLY with valid JSON:
{
  "score": 75,
  "decision": "increase" | "maintain" | "decrease",
  "feedback": "...",
  "nextQuestion": ${needsNextQuestion ? '"..."' : "null"}
}`;

  const response = await groq.chat.completions.create({
    model: MODEL_NAME,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.5,
    max_tokens: 450,
  });

  const parsed = parseJsonObject(response.choices[0]?.message?.content || "");
  const rawScore = Number(parsed?.score);
  const score = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : 65;

  let requestedDecision = parsed?.decision;
  if (!["increase", "maintain", "decrease"].includes(requestedDecision)) {
    requestedDecision =
      score >= 78 ? "increase" : score < 50 ? "decrease" : "maintain";
  }

  const { nextDifficulty, action } = adjustDifficulty(
    currentDifficulty,
    requestedDecision,
  );
  const feedback =
    (typeof parsed?.feedback === "string" && parsed.feedback.trim()) ||
    "Thank you for your answer. Let's continue based on your explanation.";

  let nextQuestion = null;
  if (needsNextQuestion) {
    const candidate =
      typeof parsed?.nextQuestion === "string"
        ? parsed.nextQuestion.trim()
        : "";
    if (candidate && !isDuplicateQuestion(candidate, askedQuestions)) {
      nextQuestion = candidate;
    } else {
      nextQuestion = await generateUniqueQuestion({
        domain,
        nextDifficulty,
        transcript,
        askedQuestions,
        reason: `Previous answer scored ${score}/100; difficulty ${action} from ${currentDifficulty} to ${nextDifficulty}.`,
        companyProfile,
      });
    }
  }

  return { score, action, nextDifficulty, feedback, nextQuestion };
}

async function generateFinalReport({
  domain,
  difficultyHistory,
  overallScore,
  companyProfile,
}) {
  const startingDifficulty = difficultyHistory[0]?.difficulty || "Medium";
  const endingDifficulty =
    difficultyHistory[difficultyHistory.length - 1]?.nextDifficulty ||
    difficultyHistory[difficultyHistory.length - 1]?.difficulty ||
    "Medium";

  const breakdownLines = difficultyHistory
    .map(
      (s) =>
        `Q${s.questionNumber} (${s.difficulty} -> ${s.nextDifficulty}, action: ${s.action}, score: ${s.score}${s.skipped ? ", SKIPPED" : ""}${s.repeated ? ", REPEATED" : ""})\nQuestion: ${s.question}\nAnswer: ${s.answer}\nFeedback: ${s.feedback}`,
    )
    .join("\n\n");

  const answeredSteps = difficultyHistory.filter((s) => !s.skipped);
  const fallbackTrend =
    DIFFICULTY_LEVELS.indexOf(endingDifficulty) >
    DIFFICULTY_LEVELS.indexOf(startingDifficulty)
      ? "Upward progression"
      : DIFFICULTY_LEVELS.indexOf(endingDifficulty) <
          DIFFICULTY_LEVELS.indexOf(startingDifficulty)
        ? "Stepped down to fundamentals"
        : "Steady level";

  const companyFallback = companyProfile
    ? {
        company: companyProfile.name,
        companyType: companyProfile.type,
        passingBar: companyProfile.passingBar,
        meetsStandard: overallScore >= companyProfile.passingBar,
        standardVerdict:
          overallScore >= companyProfile.passingBar
            ? `Meets ${companyProfile.name}'s expected hiring bar (${overallScore}% ≥ ${companyProfile.passingBar}%)`
            : `Below ${companyProfile.name}'s expected hiring bar (${overallScore}% < ${companyProfile.passingBar}%)`,
        companyFeedback:
          overallScore >= companyProfile.passingBar
            ? `Your performance aligns with ${companyProfile.name}'s focus on ${companyProfile.style.toLowerCase()}`
            : `To meet ${companyProfile.name}'s bar, strengthen: ${companyProfile.evaluationCriteria.join("; ")}.`,
      }
    : null;

  try {
    const companyBlock = formatCompanyContext(companyProfile);
    const prompt = `You are a senior technical interviewer summarizing an adaptive ${domain} interview${companyProfile ? ` for ${companyProfile.name}` : ""}.

${companyBlock ? companyBlock + "\n" : ""}Overall Score: ${overallScore}/100
Starting Difficulty: ${startingDifficulty}
Ending Difficulty: ${endingDifficulty}

Question-by-question progression:
${breakdownLines}

Return ONLY valid JSON describing how the candidate progressed across the interview:
{
  "summary": "2-3 sentence summary of progression from start to finish",
  "progressionTrend": "short 2-4 word label like 'Strong upward growth', 'Steady mid-level', or 'Needs foundational review'",
  "metrics": {
    "technicalAccuracy": 0-100,
    "communicationClarity": 0-100,
    "problemSolving": 0-100
  },
  "strengths": ["strength 1", "strength 2"],
  "areasToImprove": ["area 1", "area 2"]${companyProfile ? `,
  "companyFeedback": "2 sentences evaluating whether the candidate meets ${companyProfile.name}'s hiring standards and criteria"` : ""}
}`;

    const response = await groq.chat.completions.create({
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.4,
      max_tokens: 450,
    });

    const parsed = parseJsonObject(response.choices[0]?.message?.content || "");
    if (parsed) {
      const clamp = (v, fb) =>
        Number.isFinite(Number(v))
          ? Math.max(0, Math.min(100, Math.round(Number(v))))
          : fb;

      return {
        summary:
          typeof parsed.summary === "string" && parsed.summary.trim()
            ? parsed.summary.trim()
            : `Completed ${difficultyHistory.length} adaptive ${domain} questions with an overall score of ${overallScore}%.`,
        overallScore,
        startingDifficulty,
        endingDifficulty,
        progressionTrend:
          typeof parsed.progressionTrend === "string" &&
          parsed.progressionTrend.trim()
            ? parsed.progressionTrend.trim()
            : fallbackTrend,
        metrics: {
          technicalAccuracy: clamp(
            parsed.metrics?.technicalAccuracy,
            overallScore,
          ),
          communicationClarity: clamp(
            parsed.metrics?.communicationClarity,
            overallScore,
          ),
          problemSolving: clamp(parsed.metrics?.problemSolving, overallScore),
        },
        strengths: Array.isArray(parsed.strengths)
          ? parsed.strengths.slice(0, 3)
          : [],
        areasToImprove: Array.isArray(parsed.areasToImprove)
          ? parsed.areasToImprove.slice(0, 3)
          : [],
        companyEvaluation: companyFallback
          ? {
              ...companyFallback,
              companyFeedback:
                typeof parsed.companyFeedback === "string" &&
                parsed.companyFeedback.trim()
                  ? parsed.companyFeedback.trim()
                  : companyFallback.companyFeedback,
            }
          : null,
        questionBreakdown: difficultyHistory,
      };
    }
  } catch (err) {
    console.error("generateFinalReport fallback:", err.message);
  }

  return {
    summary: `Completed ${difficultyHistory.length} adaptive ${domain} questions (${answeredSteps.length} answered, ${difficultyHistory.length - answeredSteps.length} skipped), moving from ${startingDifficulty} to ${endingDifficulty}.`,
    overallScore,
    startingDifficulty,
    endingDifficulty,
    progressionTrend: fallbackTrend,
    metrics: {
      technicalAccuracy: overallScore,
      communicationClarity: overallScore,
      problemSolving: overallScore,
    },
    strengths: answeredSteps.length
      ? ["Engaged with adaptive technical questions"]
      : [],
    areasToImprove:
      difficultyHistory.length - answeredSteps.length > 0
        ? ["Practice answering unfamiliar questions before skipping"]
        : ["Deepen explanations with concrete examples"],
    companyEvaluation: companyFallback,
    questionBreakdown: difficultyHistory,
  };
}

// ── Get Predefined Company Profiles ───────────────────────
const getCompanyProfiles = (req, res) => {
  res.json({ companies: Object.values(COMPANY_PROFILES) });
};

// ── Start Interview ───────────────────────────────────────
const startInterview = async (req, res) => {
  try {
    const { domain, company } = req.body;
    if (!domain) return res.status(400).json({ message: "Domain is required" });

    const companyProfile = getCompanyProfile(company);
    const startingDifficulty = companyProfile?.defaultDifficulty || "Medium";
    const companyBlock = formatCompanyContext(companyProfile);
    const completion = await groq.chat.completions.create({
      model: MODEL_NAME,
      messages: [
        {
          role: "system",
          content: `You are a senior technical interviewer conducting an adaptive mock interview for a ${domain} developer role${companyProfile ? ` at ${companyProfile.name}` : ""}.
${companyBlock ? companyBlock + "\n" : ""}Ask one clear, specific ${startingDifficulty}-difficulty technical question matching this style to establish the candidate's baseline.
Return ONLY the question, nothing else.`,
        },
        {
          role: "user",
          content: `Start the interview. Ask the first ${startingDifficulty}-level ${domain} technical question${companyProfile ? ` tailored to ${companyProfile.name}'s hiring pattern` : ""}. Only ask the question, no preamble.`,
        },
      ],
      temperature: 0.7,
    });

    const firstQuestion =
      completion.choices[0]?.message?.content?.trim() ||
      `What are the core principles of ${domain} and how do you apply them in a project?`;

    const interview = await Interview.create({
      userId: req.userId,
      domain,
      company: companyProfile?.name || null,
      companyType: companyProfile?.type || null,
      currentDifficulty: startingDifficulty,
      askedQuestions: [firstQuestion],
      difficultyHistory: [],
      messages: [
        {
          role: "ai",
          content: firstQuestion,
          difficulty: startingDifficulty,
        },
      ],
    });

    res.status(201).json({
      sessionId: interview._id,
      question: firstQuestion,
      difficulty: startingDifficulty,
      company: interview.company,
      companyType: interview.companyType,
      totalQuestions: TOTAL_QUESTIONS,
    });
  } catch (err) {
    console.error("startInterview error:", err);
    res
      .status(500)
      .json({ message: "Failed to start interview", error: err.message });
  }
};

// ── Submit Answer (or Skip) ───────────────────────────────
const submitAnswer = async (req, res) => {
  try {
    const { sessionId, answer = "", skipped = false } = req.body;

    const isSkipped = isSkipInput(answer, skipped);
    if (!sessionId || (!isSkipped && !String(answer).trim())) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const interview = await Interview.findOne({
      _id: sessionId,
      userId: req.userId,
    });
    if (!interview) {
      return res.status(404).json({ message: "Session not found" });
    }
    if (interview.isComplete) {
      return res.status(400).json({ message: "Interview is already complete" });
    }

    const domain = interview.domain || req.body.domain || "General";
    const companyProfile = getCompanyProfile(interview.company);
    const currentDifficulty = interview.currentDifficulty || "Medium";
    const questionNumber = interview.questionsAnswered + 1;
    const isComplete = questionNumber >= TOTAL_QUESTIONS;
    const needsNextQuestion = !isComplete;

    const currentQuestion =
      interview.askedQuestions?.[interview.askedQuestions.length - 1] ||
      [...(interview.messages || [])]
        .reverse()
        .find((m) => m.role === "ai")?.content ||
      `Tell me about ${domain}.`;

    const transcript = buildContextTranscript(interview, currentQuestion);
    const isRepeated =
      !isSkipped && isRepeatedAnswer(answer, interview.difficultyHistory);

    let questionScore = 0;
    let action = "maintain";
    let nextDifficulty = currentDifficulty;
    let feedback = "";
    let nextQuestion = null;

    if (isSkipped) {
      const adjusted = adjustDifficulty(currentDifficulty, "decrease");
      nextDifficulty = adjusted.nextDifficulty;
      action = adjusted.action;
      questionScore = 0;
      feedback =
        nextDifficulty !== currentDifficulty
          ? `Question skipped. Let's step down to ${nextDifficulty} level and cover a more foundational concept.`
          : `Question skipped. Let's move on to a different ${nextDifficulty}-level foundational question.`;

      if (needsNextQuestion) {
        nextQuestion = await generateUniqueQuestion({
          domain,
          nextDifficulty,
          transcript,
          askedQuestions: interview.askedQuestions || [],
          reason: `Candidate skipped the previous ${currentDifficulty} question; move to a fresh ${nextDifficulty} question.`,
          companyProfile,
        });
      }
    } else if (isRepeated) {
      const adjusted = adjustDifficulty(currentDifficulty, "decrease");
      nextDifficulty = adjusted.nextDifficulty;
      action = adjusted.action;
      questionScore = 25;
      feedback =
        "Repeated answer detected — this closely repeats an earlier response. Let's pivot to a new question so you can demonstrate fresh knowledge.";

      if (needsNextQuestion) {
        nextQuestion = await generateUniqueQuestion({
          domain,
          nextDifficulty,
          transcript,
          askedQuestions: interview.askedQuestions || [],
          reason: `Candidate repeated a previous answer; ask a clearly different ${nextDifficulty} question.`,
          companyProfile,
        });
      }
    } else {
      const evaluated = await evaluateAnswerWithAI({
        domain,
        currentQuestion,
        answer: String(answer).trim(),
        currentDifficulty,
        transcript,
        askedQuestions: interview.askedQuestions || [],
        needsNextQuestion,
        companyProfile,
      });
      questionScore = evaluated.score;
      action = evaluated.action;
      nextDifficulty = evaluated.nextDifficulty;
      feedback = evaluated.feedback;
      nextQuestion = evaluated.nextQuestion;
    }

    const storedAnswer = isSkipped ? "[Skipped]" : String(answer).trim();

    interview.messages.push({
      role: "user",
      content: storedAnswer,
      timestamp: new Date(),
    });
    interview.messages.push({
      role: "ai",
      content: feedback,
      difficulty: currentDifficulty,
      timestamp: new Date(),
    });

    interview.difficultyHistory.push({
      questionNumber,
      question: currentQuestion,
      answer: storedAnswer,
      difficulty: currentDifficulty,
      nextDifficulty,
      action,
      score: questionScore,
      skipped: isSkipped,
      repeated: isRepeated,
      feedback,
    });

    interview.questionsAnswered = questionNumber;
    interview.currentDifficulty = nextDifficulty;

    if (isComplete) {
      const total = interview.difficultyHistory.reduce(
        (sum, s) => sum + (s.score || 0),
        0,
      );
      const overallScore = Math.max(
        0,
        Math.min(100, Math.round(total / interview.difficultyHistory.length)),
      );

      const finalReport = await generateFinalReport({
        domain,
        difficultyHistory: interview.difficultyHistory,
        overallScore,
        companyProfile,
      });

      interview.score = overallScore;
      interview.isComplete = true;
      interview.feedback = finalReport.summary || feedback;
      interview.finalReport = finalReport;
      interview.duration = Math.max(
        1,
        Math.round((Date.now() - interview.createdAt.getTime()) / 60000),
      );

      await interview.save();

      try {
        await syncReadinessOnInterviewComplete(req.userId);
      } catch (syncErr) {
        console.error("Readiness auto-sync skipped:", syncErr.message);
      }

      await recordAuditLog({
        actorId: req.userId,
        actorEmail: req.user?.email || "",
        actorRole: req.userRole || "student",
        category: "INTERVIEW",
        action: "INTERVIEW_COMPLETED",
        targetId: interview._id.toString(),
        details: {
          domain,
          company: interview.company || null,
          score: overallScore,
        },
      });

      return res.json({
        feedback,
        decision: action,
        previousDifficulty: currentDifficulty,
        currentDifficulty: nextDifficulty,
        skipped: isSkipped,
        repeated: isRepeated,
        questionScore,
        score: overallScore,
        isComplete: true,
        totalQuestions: TOTAL_QUESTIONS,
        finalReport,
      });
    }

    if (nextQuestion) {
      interview.askedQuestions.push(nextQuestion);
      interview.messages.push({
        role: "ai",
        content: nextQuestion,
        difficulty: nextDifficulty,
        timestamp: new Date(),
      });
    }

    await interview.save();

    return res.json({
      feedback,
      nextQuestion,
      decision: action,
      previousDifficulty: currentDifficulty,
      currentDifficulty: nextDifficulty,
      skipped: isSkipped,
      repeated: isRepeated,
      questionScore,
      isComplete: false,
      totalQuestions: TOTAL_QUESTIONS,
    });
  } catch (err) {
    console.error("submitAnswer error:", err);
    res
      .status(500)
      .json({ message: "Internal server error", error: err.message });
  }
};

// ── Get All Completed Interviews ──────────────────────────
const getInterviews = async (req, res) => {
  try {
    const interviews = await Interview.find({
      userId: req.userId,
      isComplete: true,
    })
      .select("domain company companyType score duration questionsAnswered createdAt")
      .sort({ createdAt: -1 });

    const mapped = interviews.map((i) => ({
      id: i._id,
      topic: i.domain,
      company: i.company || null,
      companyType: i.companyType || null,
      score: i.score,
      duration: i.duration,
      date: i.createdAt,
    }));

    res.json({ interviews: mapped });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Failed to fetch interviews", error: err.message });
  }
};

// ── Get Single Interview ──────────────────────────────────
const getInterview = async (req, res) => {
  try {
    const interview = await Interview.findOne({
      _id: req.params.id,
      userId: req.userId,
    });
    if (!interview)
      return res.status(404).json({ message: "Interview not found" });
    res.json({ interview });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

module.exports = {
  getCompanyProfiles,
  startInterview,
  submitAnswer,
  getInterviews,
  getInterview,
};
