"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import axiosInstance from "@/lib/axios";

type CandidateTrack = "fresher" | "internship" | "experienced";
type ReadinessCategory =
  | "Placement Ready"
  | "High Potential Candidate"
  | "Needs Improvement";

interface ScoringRules {
  weights: {
    resume: number;
    interview: number;
    skillAssessment: number;
  };
  thresholds: {
    placementReadyMin: number;
    highPotentialMin: number;
    minInterviewsForReady: number;
    highPotentialTrendBonus: number;
  };
}

interface ReadinessReport {
  overallScore: number;
  category: ReadinessCategory;
  candidateType: CandidateTrack;
  targetDomain: string;
  components: {
    resumeScore: number;
    interviewScore: number;
    skillScore: number;
    interviewCount: number;
    skillAssessmentCount: number;
    improvementDelta: number;
    technicalAccuracy?: number;
    communicationClarity?: number;
    problemSolving?: number;
  };
  gaps: {
    weakTechnicalAreas: string[];
    communicationGaps: string[];
    missingIndustrySkills: string[];
  };
  roadmap: {
    technologies: string[];
    projects: string[];
    certifications: string[];
    interviewTopics: string[];
  };
  evolutionNote: string;
  summary: string;
  generatedAt: string;
}

interface HistoryEntry {
  recordedAt: string;
  overallScore: number;
  resumeScore: number;
  interviewScore: number;
  skillScore: number;
  category: ReadinessCategory;
  candidateType: CandidateTrack;
  interviewCount: number;
  trigger: string;
  summary: string;
  roadmapFocus: string[];
}

interface QuizQuestion {
  id: string;
  topic: string;
  question: string;
  options: string[];
}

const TRACKS: { value: CandidateTrack; label: string; desc: string }[] = [
  { value: "internship", label: "Internship Seeker", desc: "Foundations & starter projects" },
  { value: "fresher", label: "Fresher", desc: "Entry-level & capstone readiness" },
  { value: "experienced", label: "Experienced", desc: "Architecture & senior depth" },
];

const DOMAINS = [
  "JavaScript/Node.js",
  "React",
  "Python",
  "Data Science",
  "DevOps",
  "System Design",
  "Database Design",
  "General",
];

const categoryBadgeStyle: Record<ReadinessCategory, string> = {
  "Placement Ready":
    "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/30",
  "High Potential Candidate":
    "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
  "Needs Improvement":
    "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30",
};

function getApiErr(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data
      ?.message || fallback
  );
}

export function PlacementReadinessPanel({
  onStartInterview,
}: {
  onStartInterview: (domain: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [savingRules, setSavingRules] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [candidateType, setCandidateType] = useState<CandidateTrack>("fresher");
  const [targetDomain, setTargetDomain] = useState("General");
  const [hasResume, setHasResume] = useState(false);
  const [report, setReport] = useState<ReadinessReport | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [rules, setRules] = useState<ScoringRules>({
    weights: { resume: 0.25, interview: 0.5, skillAssessment: 0.25 },
    thresholds: {
      placementReadyMin: 75,
      highPotentialMin: 55,
      minInterviewsForReady: 1,
      highPotentialTrendBonus: 5,
    },
  });
  const [showRules, setShowRules] = useState(false);

  // Skill Assessment state
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizId, setQuizId] = useState<string | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  useEffect(() => {
    let active = true;
    axiosInstance
      .get("/api/placement/readiness")
      .then(({ data }) => {
        if (!active) return;
        setCandidateType(data.candidateType || "fresher");
        setTargetDomain(data.targetDomain || "General");
        setHasResume(Boolean(data.hasResumeAnalysis));
        if (data.scoringRules) setRules(data.scoringRules);
        if (data.report) setReport(data.report);
        setHistory(data.history || []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(getApiErr(err, "Failed to load placement readiness."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleEvaluate = async (
    nextTrack: CandidateTrack = candidateType,
    nextDomain: string = targetDomain,
  ) => {
    try {
      setEvaluating(true);
      setError(null);
      const { data } = await axiosInstance.post("/api/placement/evaluate", {
        candidateType: nextTrack,
        targetDomain: nextDomain,
      });
      if (data.report) setReport(data.report);
      if (data.scoringRules) setRules(data.scoringRules);
      if (data.history) setHistory(data.history);
    } catch (err: unknown) {
      setError(getApiErr(err, "Failed to generate readiness roadmap."));
    } finally {
      setEvaluating(false);
    }
  };

  const handleSaveRules = async () => {
    try {
      setSavingRules(true);
      setError(null);
      await axiosInstance.put("/api/placement/settings", {
        candidateType,
        targetDomain,
        scoringRules: rules,
      });
      await handleEvaluate(candidateType, targetDomain);
      setShowRules(false);
    } catch (err: unknown) {
      setError(getApiErr(err, "Failed to save scoring rules."));
    } finally {
      setSavingRules(false);
    }
  };

  const handleStartQuiz = async () => {
    try {
      setQuizLoading(true);
      setError(null);
      const { data } = await axiosInstance.post(
        "/api/placement/skill-assessment/questions",
        { domain: targetDomain },
      );
      setQuizId(data.quizId);
      setQuizQuestions(data.questions || []);
      setQuizAnswers({});
    } catch (err: unknown) {
      setError(getApiErr(err, "Failed to start skill assessment."));
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quizId) return;
    try {
      setQuizSubmitting(true);
      setError(null);
      const { data } = await axiosInstance.post(
        "/api/placement/skill-assessment/submit",
        { quizId, answers: quizAnswers },
      );
      setQuizId(null);
      setQuizQuestions([]);
      setQuizAnswers({});
      if (data.report) setReport(data.report);
      if (data.history) setHistory(data.history);
    } catch (err: unknown) {
      setError(getApiErr(err, "Failed to submit skill assessment."));
    } finally {
      setQuizSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Card className="p-8 border border-border/50 text-center">
        <p className="text-sm text-muted-foreground">
          Loading placement readiness engine…
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <Card className="p-3.5 border border-destructive/30 bg-destructive/10">
          <p className="text-xs text-destructive">⚠️ {error}</p>
        </Card>
      )}

      {/* Profile Track & Controls */}
      <Card className="p-5 border border-border/50 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              🎯 AI Placement Readiness Engine
            </h3>
            <p className="text-xs text-muted-foreground">
              Combines resume analysis, interview performance & skill assessments
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowRules((v) => !v)}
              className="rounded-full text-xs"
            >
              ⚙️ Scoring Rules
            </Button>
            <Button
              size="sm"
              disabled={evaluating}
              onClick={() => void handleEvaluate()}
              className="rounded-full text-xs bg-gradient-to-r from-primary to-accent text-white"
            >
              {evaluating ? "Evaluating…" : "✨ Generate Updated Roadmap"}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {TRACKS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setCandidateType(t.value)}
              className={`p-3 rounded-xl border text-left transition-all ${
                candidateType === t.value
                  ? "border-primary bg-primary/5"
                  : "border-border/50 hover:border-primary/40"
              }`}
            >
              <p className="text-xs font-bold text-foreground">{t.label}</p>
              <p className="text-[11px] text-muted-foreground">{t.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-xs font-semibold text-foreground">
            Target Role / Domain:
          </label>
          <select
            value={targetDomain}
            onChange={(e) => setTargetDomain(e.target.value)}
            className="text-xs border border-border rounded-lg px-3 py-1.5 bg-background text-foreground"
          >
            {DOMAINS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          {!hasResume && (
            <span className="text-[11px] text-muted-foreground">
              Tip: Upload your resume in the Resume Analysis tab to boost accuracy.
            </span>
          )}
        </div>

        {showRules && (
          <div className="p-4 rounded-xl border border-border/60 bg-muted/20 space-y-3">
            <p className="text-xs font-bold text-foreground">
              Configurable Scoring Rules
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">
                  Resume Weight
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={rules.weights.resume}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      weights: { ...rules.weights, resume: Number(e.target.value) },
                    })
                  }
                  className="w-full text-xs border border-border rounded px-2 py-1 bg-background"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">
                  Interview Weight
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={rules.weights.interview}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      weights: { ...rules.weights, interview: Number(e.target.value) },
                    })
                  }
                  className="w-full text-xs border border-border rounded px-2 py-1 bg-background"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">
                  Skill Weight
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={rules.weights.skillAssessment}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      weights: {
                        ...rules.weights,
                        skillAssessment: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full text-xs border border-border rounded px-2 py-1 bg-background"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">
                  Placement Ready ≥
                </label>
                <input
                  type="number"
                  min="40"
                  max="95"
                  value={rules.thresholds.placementReadyMin}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      thresholds: {
                        ...rules.thresholds,
                        placementReadyMin: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full text-xs border border-border rounded px-2 py-1 bg-background"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">
                  High Potential ≥
                </label>
                <input
                  type="number"
                  min="20"
                  max="90"
                  value={rules.thresholds.highPotentialMin}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      thresholds: {
                        ...rules.thresholds,
                        highPotentialMin: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full text-xs border border-border rounded px-2 py-1 bg-background"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                size="sm"
                disabled={savingRules}
                onClick={() => void handleSaveRules()}
                className="rounded-full text-xs"
              >
                {savingRules ? "Saving…" : "Apply Rules & Recalculate"}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Overall Score & Component Breakdown */}
      {report && (
        <>
          <Card className="p-5 border border-border/50 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-3xl font-black text-foreground">
                    {report.overallScore}%
                  </span>
                  <span
                    className={`text-xs font-bold px-3 py-1 rounded-full border ${categoryBadgeStyle[report.category]}`}
                  >
                    {report.category}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5">
                  {report.summary}
                </p>
                {report.evolutionNote && (
                  <p className="text-[11px] text-primary mt-1 font-medium">
                    📈 {report.evolutionNote}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  label: "Resume Analysis",
                  score: report.components.resumeScore,
                  weight: Math.round(rules.weights.resume * 100),
                  meta: hasResume ? "Resume analyzed" : "Not uploaded yet",
                },
                {
                  label: "Interview Performance",
                  score: report.components.interviewScore,
                  weight: Math.round(rules.weights.interview * 100),
                  meta: `${report.components.interviewCount} session${report.components.interviewCount !== 1 ? "s" : ""}`,
                },
                {
                  label: "Skill Assessment",
                  score: report.components.skillScore,
                  weight: Math.round(rules.weights.skillAssessment * 100),
                  meta: `${report.components.skillAssessmentCount} check${report.components.skillAssessmentCount !== 1 ? "s" : ""}`,
                },
              ].map((comp) => (
                <div
                  key={comp.label}
                  className="p-3.5 rounded-xl border border-border/50 bg-muted/20 space-y-2"
                >
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-foreground">
                      {comp.label}
                    </span>
                    <span className="font-bold text-primary">{comp.score}%</span>
                  </div>
                  <div className="h-1.5 bg-border rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-primary to-accent rounded-full"
                      style={{ width: `${comp.score}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>{comp.meta}</span>
                    <span>Weight: {comp.weight}%</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Skill Assessment Quiz */}
          <Card className="p-5 border border-border/50 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  📝 Skill Assessment ({targetDomain})
                </h4>
                <p className="text-xs text-muted-foreground">
                  Complete a quick 5-question check to update your skill score & weak topics
                </p>
              </div>
              {!quizQuestions.length && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={quizLoading}
                  onClick={() => void handleStartQuiz()}
                  className="rounded-full text-xs"
                >
                  {quizLoading ? "Generating Quiz…" : "Start Skill Assessment"}
                </Button>
              )}
            </div>

            {quizQuestions.length > 0 && (
              <div className="space-y-4">
                {quizQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl border border-border/60 bg-muted/20 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-foreground">
                        {idx + 1}. {q.question}
                      </p>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium flex-shrink-0">
                        {q.topic}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() =>
                            setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                          }
                          className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                            quizAnswers[q.id] === optIdx
                              ? "border-primary bg-primary/10 text-foreground font-semibold"
                              : "border-border/50 text-muted-foreground hover:border-primary/40"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setQuizQuestions([]);
                      setQuizId(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={
                      quizSubmitting ||
                      Object.keys(quizAnswers).length < quizQuestions.length
                    }
                    onClick={() => void handleSubmitQuiz()}
                    className="rounded-full text-xs bg-gradient-to-r from-primary to-accent text-white"
                  >
                    {quizSubmitting ? "Scoring…" : "Submit Skill Assessment"}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Gap Analysis */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-4 border border-orange-500/20 bg-orange-500/5 space-y-2">
              <p className="text-xs font-bold text-orange-600 dark:text-orange-400">
                ⚠️ Weak Technical Areas
              </p>
              <ul className="space-y-1.5">
                {(report.gaps.weakTechnicalAreas.length
                  ? report.gaps.weakTechnicalAreas
                  : ["No major weak areas flagged yet"]
                ).map((item, idx) => (
                  <li key={idx} className="text-xs text-muted-foreground flex gap-1.5">
                    <span>•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-4 border border-blue-500/20 bg-blue-500/5 space-y-2">
              <p className="text-xs font-bold text-blue-600 dark:text-blue-400">
                💬 Communication Gaps
              </p>
              <ul className="space-y-1.5">
                {(report.gaps.communicationGaps.length
                  ? report.gaps.communicationGaps
                  : ["Strong communication clarity"]
                ).map((item, idx) => (
                  <li key={idx} className="text-xs text-muted-foreground flex gap-1.5">
                    <span>•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-4 border border-purple-500/20 bg-purple-500/5 space-y-2">
              <p className="text-xs font-bold text-purple-600 dark:text-purple-400">
                🧩 Missing Industry Skills
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(report.gaps.missingIndustrySkills.length
                  ? report.gaps.missingIndustrySkills
                  : ["All core skills covered"]
                ).map((skill, idx) => (
                  <span
                    key={idx}
                    className="text-[11px] px-2 py-0.5 rounded-full border border-purple-500/20 bg-purple-500/10 text-purple-600 dark:text-purple-400"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </Card>
          </div>

          {/* Personalized Roadmap */}
          <Card className="p-5 border border-border/50 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  🗺️ Personalized Improvement Roadmap
                </h4>
                <p className="text-xs text-muted-foreground">
                  Tailored for{" "}
                  {TRACKS.find((t) => t.value === report.candidateType)?.label ||
                    report.candidateType}{" "}
                  · {report.targetDomain}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onStartInterview(report.targetDomain)}
                className="rounded-full text-xs"
              >
                ⚡ Practice {report.targetDomain} Interview
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  title: "🛠 Recommended Technologies",
                  items: report.roadmap.technologies,
                },
                {
                  title: "🚀 Recommended Projects",
                  items: report.roadmap.projects,
                },
                {
                  title: "🎓 Recommended Certifications",
                  items: report.roadmap.certifications,
                },
                {
                  title: "🎤 Interview Topics to Practice",
                  items: report.roadmap.interviewTopics,
                },
              ].map((section) => (
                <div
                  key={section.title}
                  className="p-4 rounded-xl border border-border/50 bg-muted/20 space-y-2"
                >
                  <p className="text-xs font-bold text-foreground">
                    {section.title}
                  </p>
                  <ul className="space-y-1.5">
                    {section.items.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-muted-foreground flex items-start gap-2"
                      >
                        <span className="text-primary">→</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Card>

          {/* Historical Evolution */}
          <Card className="p-5 border border-border/50 space-y-3">
            <h4 className="text-sm font-bold text-foreground">
              📊 Readiness History & Evolution
            </h4>
            {history.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Click &quot;Generate Updated Roadmap&quot; or complete an interview/skill
                check to record your first historical snapshot.
              </p>
            ) : (
              <div className="space-y-2.5">
                {[...history].reverse().map((h, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-border/50 bg-muted/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-foreground">
                          {h.overallScore}%
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${categoryBadgeStyle[h.category]}`}
                        >
                          {h.category}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(h.recordedAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{h.summary}</p>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex-shrink-0">
                      R:{h.resumeScore}% · I:{h.interviewScore}% · S:{h.skillScore}%
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
