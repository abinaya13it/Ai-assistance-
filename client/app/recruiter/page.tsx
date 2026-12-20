"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import axiosInstance from "@/lib/axios";

interface CompanyProfile {
  id?: string;
  _id?: string;
  name: string;
  type: "Product-Based" | "Service-Based" | "Startup";
  defaultDifficulty: "Easy" | "Medium" | "Hard";
  passingBar: number;
  style: string;
  questionPatterns?: string[];
  evaluationCriteria?: string[];
}

interface RecruiterMessage {
  role: "recruiter" | "candidate";
  content: string;
  questionType?: string | null;
  timestamp?: string;
}

interface QuestionEvaluation {
  score: number;
  technicalScore?: number;
  communicationScore?: number;
  problemSolvingScore?: number;
  feedback: string;
  strengths?: string[];
  improvements?: string[];
  nextFocus?: string;
}

interface RecruiterReport {
  averageScore: number;
  technicalScore?: number;
  communicationScore?: number;
  problemSolvingScore?: number;
  passingBar?: number;
  meetsStandard?: boolean;
  standardVerdict?: string;
  hiringDecision: "Strong Hire" | "Hire" | "Maybe" | "No Hire";
  companyFeedback?: string;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  technicalSkills: string;
  communication: string;
  recommendations: string[];
  totalQuestions: number;
  answeredQuestions?: number;
  skippedQuestions?: number;
  questionsEvaluated: number;
  generatedAt?: string;
}

interface RecruiterSessionSummary {
  _id: string;
  company: string;
  role: string;
  experienceLevel: string;
  candidateType: string;
  targetDomain: string;
  totalQuestions: number;
  currentQuestion: number;
  hiringDecision: string | null;
  isComplete: boolean;
  startedAt: string;
  completedAt?: string | null;
  finalReport?: { averageScore?: number } | null;
}

const JOB_ROLES = [
  "Software Engineer",
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "Data Scientist",
  "DevOps Engineer",
];

const TARGET_DOMAINS = [
  "JavaScript/Node.js",
  "React",
  "Python",
  "Data Science",
  "DevOps",
  "System Design",
  "Database Design",
  "General",
];

const EXPERIENCE_LEVELS = ["Fresher", "Junior", "Mid-Level", "Senior"] as const;
const QUESTION_COUNTS = [5, 8, 10] as const;

const DECISION_BADGE: Record<string, string> = {
  "Strong Hire":
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  Hire: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30",
  Maybe:
    "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  "No Hire":
    "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30",
};

const DIFFICULTY_BADGE: Record<string, string> = {
  Easy: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  Medium:
    "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
  Hard: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
};

const TYPE_LABEL: Record<string, string> = {
  introduction: "Introduction",
  behavioral: "Behavioral",
  technical: "Technical",
  situational: "Situational",
  company_specific: "Company Specific",
  closing: "Closing",
};

export default function RecruiterPage() {
  const [companies, setCompanies] = useState<CompanyProfile[]>([]);
  const [sessions, setSessions] = useState<RecruiterSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Setup state
  const [selectedCompany, setSelectedCompany] = useState<string>("");
  const [selectedRole, setSelectedRole] = useState<string>(JOB_ROLES[0]);
  const [selectedDomain, setSelectedDomain] = useState<string>(TARGET_DOMAINS[0]);
  const [experienceLevel, setExperienceLevel] =
    useState<(typeof EXPERIENCE_LEVELS)[number]>("Fresher");
  const [totalQuestions, setTotalQuestions] =
    useState<(typeof QUESTION_COUNTS)[number]>(5);
  const [starting, setStarting] = useState(false);

  // Active interview state
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [activeCompany, setActiveCompany] = useState<CompanyProfile | null>(null);
  const [activeRole, setActiveRole] = useState<string>("");
  const [activeDomain, setActiveDomain] = useState<string>("");
  const [activeQuestion, setActiveQuestion] = useState<string>("");
  const [activeQuestionType, setActiveQuestionType] =
    useState<string>("introduction");
  const [currentQuestionNum, setCurrentQuestionNum] = useState<number>(1);
  const [activeTotalQuestions, setActiveTotalQuestions] = useState<number>(5);
  const [answer, setAnswer] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [messages, setMessages] = useState<RecruiterMessage[]>([]);
  const [lastEvaluation, setLastEvaluation] =
    useState<QuestionEvaluation | null>(null);
  const [finalReport, setFinalReport] = useState<RecruiterReport | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [compRes, sessRes] = await Promise.all([
        axiosInstance.get("/api/interviews/companies"),
        axiosInstance.get("/api/recruiter"),
      ]);
      const loadedCompanies: CompanyProfile[] = compRes.data.companies || [];
      setCompanies(loadedCompanies);
      setSessions(sessRes.data.sessions || []);
      if (loadedCompanies.length > 0 && !selectedCompany) {
        setSelectedCompany(loadedCompanies[0].name);
      }
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Failed to load recruiter simulator data.");
    } finally {
      setLoading(false);
    }
  }, [selectedCompany]);

  useEffect(() => {
    let active = true;
    const fetchInitial = async () => {
      try {
        const [compRes, sessRes] = await Promise.all([
          axiosInstance.get("/api/interviews/companies"),
          axiosInstance.get("/api/recruiter"),
        ]);
        if (!active) return;
        const loadedCompanies: CompanyProfile[] = compRes.data.companies || [];
        setCompanies(loadedCompanies);
        setSessions(sessRes.data.sessions || []);
        if (loadedCompanies.length > 0) {
          setSelectedCompany((prev) => prev || loadedCompanies[0].name);
        }
        setError("");
      } catch (err: unknown) {
        if (!active) return;
        const msg = (
          err as { response?: { data?: { message?: string } } }
        )?.response?.data?.message;
        setError(msg || "Failed to load recruiter simulator data.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchInitial();
    return () => {
      active = false;
    };
  }, []);

  const currentCompanyObj =
    companies.find((c) => c.name === selectedCompany) || null;

  const handleStartSimulation = async () => {
    if (!selectedCompany || starting) return;
    try {
      setStarting(true);
      setError("");
      setSuccessMsg("");
      setFinalReport(null);
      setLastEvaluation(null);

      const candidateType =
        experienceLevel === "Mid-Level" || experienceLevel === "Senior"
          ? "experienced"
          : "fresher";

      const { data } = await axiosInstance.post("/api/recruiter/start", {
        company: selectedCompany,
        role: selectedRole,
        experienceLevel,
        candidateType,
        targetDomain: selectedDomain,
        totalQuestions,
      });

      setSessionId(data.sessionId);
      setActiveCompany(data.companyProfile || currentCompanyObj);
      setActiveRole(data.role);
      setActiveDomain(data.targetDomain);
      setActiveQuestion(data.question);
      setActiveQuestionType(data.questionType || "introduction");
      setCurrentQuestionNum(data.currentQuestion || 1);
      setActiveTotalQuestions(data.totalQuestions || totalQuestions);
      setMessages([
        {
          role: "recruiter",
          content: data.question,
          questionType: data.questionType || "introduction",
        },
      ]);
      setAnswer("");
      setSuccessMsg(`Started ${data.company} recruiter simulation.`);
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Failed to start recruiter simulation.");
    } finally {
      setStarting(false);
    }
  };

  const handleSubmit = async (skipped = false) => {
    if (!sessionId || submitting) return;
    if (!skipped && !answer.trim()) {
      setError("Please enter an answer or click Skip Question.");
      return;
    }

    try {
      setSubmitting(true);
      setError("");
      const { data } = await axiosInstance.post("/api/recruiter/submit-answer", {
        sessionId,
        answer: skipped ? "" : answer.trim(),
        skipped,
      });

      setLastEvaluation(data.evaluation || null);
      setMessages((prev) => [
        ...prev,
        {
          role: "candidate",
          content: skipped ? "[Skipped]" : answer.trim(),
        },
        ...(data.nextQuestion
          ? [
              {
                role: "recruiter" as const,
                content: data.nextQuestion,
                questionType: data.questionType || "technical",
              },
            ]
          : []),
      ]);
      setAnswer("");

      if (data.isComplete) {
        setFinalReport(data.finalReport || null);
        setActiveQuestion("");
        setSuccessMsg("Recruiter simulation complete! Your report is ready.");
        await loadData();
      } else {
        setActiveQuestion(data.nextQuestion || "");
        setActiveQuestionType(data.questionType || "technical");
        setCurrentQuestionNum((data.progress?.completed || currentQuestionNum) + 1);
      }
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Failed to submit answer. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const openSavedSession = async (id: string) => {
    try {
      setError("");
      setSuccessMsg("");
      const { data } = await axiosInstance.get(`/api/recruiter/${id}`);
      const sess = data.session;
      if (!sess) return;

      const compObj =
        companies.find((c) => c.name === sess.company) || {
          name: sess.company,
          type: "Product-Based" as const,
          defaultDifficulty: "Medium" as const,
          passingBar: sess.finalReport?.passingBar ?? 70,
          style: "",
        };

      setSessionId(sess._id);
      setActiveCompany(compObj);
      setActiveRole(sess.role);
      setActiveDomain(sess.targetDomain);
      setActiveTotalQuestions(sess.totalQuestions);
      setCurrentQuestionNum(sess.currentQuestion || 1);
      setMessages(sess.messages || []);
      setLastEvaluation(
        sess.evaluationHistory?.length
          ? sess.evaluationHistory[sess.evaluationHistory.length - 1]
          : null,
      );

      if (sess.isComplete && sess.finalReport) {
        setFinalReport(sess.finalReport);
        setActiveQuestion("");
      } else {
        setFinalReport(null);
        const lastRecruiter = [...(sess.messages || [])]
          .reverse()
          .find((m: RecruiterMessage) => m.role === "recruiter");
        setActiveQuestion(lastRecruiter?.content || "");
        setActiveQuestionType(lastRecruiter?.questionType || "technical");
      }
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Failed to open session.");
    }
  };

  const resetToSetup = () => {
    setSessionId(null);
    setFinalReport(null);
    setLastEvaluation(null);
    setActiveQuestion("");
    setMessages([]);
    setAnswer("");
    setError("");
    setSuccessMsg("");
  };

  return (
    <ProtectedRoute requiredPermissions={["recruiter:create", "recruiter:read_own"]}>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              AI Recruiter Simulator
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Practice company-specific hiring interviews tailored to real
              evaluation criteria and passing bars.
            </p>
          </div>
          {sessionId && (
            <Button
              variant="outline"
              onClick={resetToSetup}
              className="rounded-full self-start sm:self-auto"
            >
              ← New Simulation
            </Button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
            {successMsg}
          </div>
        )}

        {loading && companies.length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">
            Loading company profiles…
          </Card>
        ) : finalReport ? (
          /* ── Final Report View ─────────────────────────────── */
          <div className="space-y-6">
            <Card className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/60 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-widest text-muted-foreground font-semibold">
                    Final Recruiter Evaluation
                  </p>
                  <h2 className="text-2xl font-bold mt-1">
                    {activeCompany?.name} · {activeRole}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Domain: {activeDomain}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`px-3 py-1 rounded-full border text-sm font-bold ${
                      DECISION_BADGE[finalReport.hiringDecision] ||
                      "bg-muted text-foreground"
                    }`}
                  >
                    {finalReport.hiringDecision}
                  </span>
                  <div className="text-right">
                    <p className="text-3xl font-black text-primary">
                      {finalReport.averageScore}%
                    </p>
                    {typeof finalReport.passingBar === "number" && (
                      <p className="text-xs text-muted-foreground">
                        Passing bar: {finalReport.passingBar}%
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {finalReport.standardVerdict && (
                <div
                  className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                    finalReport.meetsStandard
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {finalReport.standardVerdict}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Card className="p-4 bg-muted/30">
                  <p className="text-xs text-muted-foreground">Technical</p>
                  <p className="text-xl font-bold mt-1">
                    {finalReport.technicalScore ?? finalReport.averageScore}%
                  </p>
                </Card>
                <Card className="p-4 bg-muted/30">
                  <p className="text-xs text-muted-foreground">Communication</p>
                  <p className="text-xl font-bold mt-1">
                    {finalReport.communicationScore ?? finalReport.averageScore}%
                  </p>
                </Card>
                <Card className="p-4 bg-muted/30">
                  <p className="text-xs text-muted-foreground">Problem Solving</p>
                  <p className="text-xl font-bold mt-1">
                    {finalReport.problemSolvingScore ?? finalReport.averageScore}%
                  </p>
                </Card>
                <Card className="p-4 bg-muted/30">
                  <p className="text-xs text-muted-foreground">Questions</p>
                  <p className="text-xl font-bold mt-1">
                    {finalReport.answeredQuestions ??
                      finalReport.questionsEvaluated}
                    /{finalReport.totalQuestions}
                  </p>
                  {(finalReport.skippedQuestions ?? 0) > 0 && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">
                      {finalReport.skippedQuestions} skipped
                    </p>
                  )}
                </Card>
              </div>

              <div className="space-y-2">
                <h3 className="font-semibold">Executive Summary</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {finalReport.summary}
                </p>
              </div>

              {finalReport.companyFeedback && (
                <div className="space-y-2">
                  <h3 className="font-semibold">
                    {activeCompany?.name}-Specific Feedback
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {finalReport.companyFeedback}
                  </p>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <Card className="p-4 border-emerald-500/20 bg-emerald-500/5 space-y-2">
                  <h3 className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Strengths
                  </h3>
                  {finalReport.strengths?.length ? (
                    <ul className="list-disc pl-5 text-sm space-y-1">
                      {finalReport.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No specific strengths recorded.
                    </p>
                  )}
                </Card>
                <Card className="p-4 border-rose-500/20 bg-rose-500/5 space-y-2">
                  <h3 className="font-semibold text-rose-700 dark:text-rose-400">
                    Areas to Improve
                  </h3>
                  {finalReport.weaknesses?.length ? (
                    <ul className="list-disc pl-5 text-sm space-y-1">
                      {finalReport.weaknesses.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No specific weaknesses recorded.
                    </p>
                  )}
                </Card>
              </div>

              {finalReport.recommendations?.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-semibold">
                    Personalized Recommendations
                  </h3>
                  <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
                    {finalReport.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-2">
                <Button onClick={resetToSetup} className="rounded-full">
                  Start Another Simulation
                </Button>
              </div>
            </Card>
          </div>
        ) : sessionId && activeQuestion ? (
          /* ── Active Interview Session View ─────────────────── */
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <Card className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                  <div>
                    <p className="font-bold text-base">
                      {activeCompany?.name} · {activeRole}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {activeDomain} · Passing bar:{" "}
                      {activeCompany?.passingBar ?? 70}%
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                      {TYPE_LABEL[activeQuestionType] || activeQuestionType}
                    </span>
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-muted text-foreground">
                      Q{currentQuestionNum} / {activeTotalQuestions}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        (currentQuestionNum / Math.max(1, activeTotalQuestions)) *
                          100,
                      )}%`,
                    }}
                  />
                </div>

                {/* Conversation thread */}
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl p-3.5 text-sm leading-relaxed ${
                        msg.role === "recruiter"
                          ? "bg-muted/60 border border-border/60"
                          : "bg-primary/10 border border-primary/20 ml-6"
                      }`}
                    >
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                        {msg.role === "recruiter"
                          ? `${activeCompany?.name || "Recruiter"} (${
                              TYPE_LABEL[msg.questionType || ""] || "Question"
                            })`
                          : "You"}
                      </p>
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ))}
                </div>

                {/* Answer input */}
                <div className="space-y-3 pt-2 border-t border-border/60">
                  <textarea
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Type a clear, structured response (STAR method for behavioral, trade-offs for technical)…"
                    rows={5}
                    maxLength={4000}
                    disabled={submitting}
                    className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">
                      {answer.length} / 4000 characters
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={submitting}
                        onClick={() => void handleSubmit(true)}
                        className="rounded-full"
                      >
                        Skip Question
                      </Button>
                      <Button
                        type="button"
                        disabled={submitting || !answer.trim()}
                        onClick={() => void handleSubmit(false)}
                        className="rounded-full"
                      >
                        {submitting ? "Evaluating…" : "Submit Answer"}
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            </div>

            {/* Sidebar: Live Feedback & Company Expectations */}
            <div className="space-y-4">
              {lastEvaluation && (
                <Card className="p-5 space-y-3 border-primary/30 bg-primary/5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm">Last Answer Feedback</h3>
                    <span className="text-lg font-black text-primary">
                      {lastEvaluation.score}%
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {lastEvaluation.feedback}
                  </p>
                  {lastEvaluation.improvements &&
                    lastEvaluation.improvements.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold mb-1">
                          Tips to improve:
                        </p>
                        <ul className="list-disc pl-4 text-xs text-muted-foreground space-y-0.5">
                          {lastEvaluation.improvements.map((tip, i) => (
                            <li key={i}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </Card>
              )}

              {activeCompany && (
                <Card className="p-5 space-y-3">
                  <h3 className="font-bold text-sm">
                    {activeCompany.name} Expectations
                  </h3>
                  {activeCompany.style && (
                    <p className="text-xs text-muted-foreground">
                      {activeCompany.style}
                    </p>
                  )}
                  {activeCompany.evaluationCriteria &&
                    activeCompany.evaluationCriteria.length > 0 && (
                      <ul className="list-disc pl-4 text-xs text-muted-foreground space-y-1">
                        {activeCompany.evaluationCriteria.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    )}
                </Card>
              )}
            </div>
          </div>
        ) : (
          /* ── Company & Role Setup View ─────────────────────── */
          <div className="space-y-8">
            <section className="space-y-4">
              <h2 className="text-lg font-bold">1. Select a Company</h2>
              {companies.length === 0 ? (
                <Card className="p-6 text-sm text-muted-foreground">
                  No company profiles available yet.
                </Card>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {companies.map((company) => {
                    const selected = selectedCompany === company.name;
                    return (
                      <button
                        key={company._id || company.id || company.name}
                        type="button"
                        onClick={() => setSelectedCompany(company.name)}
                        className={`text-left rounded-2xl border p-5 transition-all ${
                          selected
                            ? "border-primary bg-primary/5 ring-2 ring-primary/30 shadow-sm"
                            : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-base">
                              {company.name}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {company.type}
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              DIFFICULTY_BADGE[company.defaultDifficulty] ||
                              "bg-muted"
                            }`}
                          >
                            {company.defaultDifficulty}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-3 line-clamp-2">
                          {company.style}
                        </p>
                        <p className="text-xs font-semibold text-primary mt-3">
                          Passing bar: {company.passingBar}%
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {currentCompanyObj && (
              <Card className="p-5 bg-muted/20 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">
                    {currentCompanyObj.name} Interview Profile
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    Default difficulty: {currentCompanyObj.defaultDifficulty} ·
                    Bar: {currentCompanyObj.passingBar}%
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {currentCompanyObj.style}
                </p>
                <div className="grid sm:grid-cols-2 gap-4 pt-1">
                  {currentCompanyObj.questionPatterns &&
                    currentCompanyObj.questionPatterns.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                          Question Patterns
                        </p>
                        <ul className="list-disc pl-4 text-xs text-muted-foreground space-y-1">
                          {currentCompanyObj.questionPatterns.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  {currentCompanyObj.evaluationCriteria &&
                    currentCompanyObj.evaluationCriteria.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                          Evaluation Criteria
                        </p>
                        <ul className="list-disc pl-4 text-xs text-muted-foreground space-y-1">
                          {currentCompanyObj.evaluationCriteria.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>
              </Card>
            )}

            <section className="space-y-4">
              <h2 className="text-lg font-bold">2. Configure Your Simulation</h2>
              <Card className="p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Job Role
                  </label>
                  <select
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                  >
                    {JOB_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Technical Domain
                  </label>
                  <select
                    value={selectedDomain}
                    onChange={(e) => setSelectedDomain(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                  >
                    {TARGET_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Experience Level
                  </label>
                  <select
                    value={experienceLevel}
                    onChange={(e) =>
                      setExperienceLevel(
                        e.target.value as (typeof EXPERIENCE_LEVELS)[number],
                      )
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                  >
                    {EXPERIENCE_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Questions
                  </label>
                  <select
                    value={totalQuestions}
                    onChange={(e) =>
                      setTotalQuestions(
                        Number(e.target.value) as (typeof QUESTION_COUNTS)[number],
                      )
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                  >
                    {QUESTION_COUNTS.map((cnt) => (
                      <option key={cnt} value={cnt}>
                        {cnt} Questions
                      </option>
                    ))}
                  </select>
                </div>
              </Card>

              <Button
                size="lg"
                disabled={!selectedCompany || starting}
                onClick={() => void handleStartSimulation()}
                className="rounded-full px-8"
              >
                {starting
                  ? "Starting Simulation…"
                  : `Start ${selectedCompany || "Company"} Simulation →`}
              </Button>
            </section>

            {/* Past Recruiter Sessions */}
            <section className="space-y-4">
              <h2 className="text-lg font-bold">Recent Simulations</h2>
              {sessions.length === 0 ? (
                <Card className="p-6 text-sm text-muted-foreground">
                  You haven&apos;t completed any recruiter simulations yet.
                </Card>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sessions.map((s) => (
                    <Card
                      key={s._id}
                      className="p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-sm">{s.company}</p>
                          {s.hiringDecision ? (
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                DECISION_BADGE[s.hiringDecision] || "bg-muted"
                              }`}
                            >
                              {s.hiringDecision}
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                              In Progress
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          {s.role} · {s.targetDomain}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {s.isComplete
                            ? `Score: ${s.finalReport?.averageScore ?? 0}%`
                            : `Question ${s.currentQuestion}/${s.totalQuestions}`}{" "}
                          · {new Date(s.startedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void openSavedSession(s._id)}
                        className="rounded-full w-full"
                      >
                        {s.isComplete ? "View Report" : "Resume Session"}
                      </Button>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </ProtectedRoute>
  );
}
