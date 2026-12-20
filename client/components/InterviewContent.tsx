"use client";
import ChatContainer, {
  DifficultyLevel,
  Message,
} from "@/components/ChatContainer";
import { InputBox } from "@/components/InputBox";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import axiosInstance from "@/lib/axios";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";

interface QuestionStep {
  questionNumber: number;
  question: string;
  answer: string;
  difficulty: DifficultyLevel;
  nextDifficulty: DifficultyLevel;
  action: "increase" | "maintain" | "decrease";
  score: number;
  skipped: boolean;
  repeated: boolean;
  feedback: string;
}

interface CompanyEvaluation {
  company: string;
  companyType: string;
  passingBar: number;
  meetsStandard: boolean;
  standardVerdict: string;
  companyFeedback: string;
}

interface FinalReport {
  summary: string;
  overallScore: number;
  startingDifficulty: DifficultyLevel;
  endingDifficulty: DifficultyLevel;
  progressionTrend: string;
  metrics?: {
    technicalAccuracy: number;
    communicationClarity: number;
    problemSolving: number;
  };
  strengths?: string[];
  areasToImprove?: string[];
  companyEvaluation?: CompanyEvaluation | null;
  questionBreakdown?: QuestionStep[];
}

const difficultyBadgeClass: Record<DifficultyLevel, string> = {
  Easy: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
  Medium: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  Hard: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20",
};

const actionLabel: Record<QuestionStep["action"], string> = {
  increase: "↑ Increased",
  maintain: "→ Maintained",
  decrease: "↓ Decreased",
};

const domainEmoji: Record<string, string> = {
  JavaScript: "🟨",
  "JavaScript/Node.js": "🟨",
  React: "⚛️",
  Python: "🐍",
  "Data Science": "📊",
  DevOps: "⚙️",
  "System Design": "🏗️",
  "Database Design": "🗄️",
  General: "🎯",
};

const InterviewContent = () => {
  const router = useRouter();
  const { isLoggedIn, isLoading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const domain = searchParams.get("domain") || "General";
  const companyParam = searchParams.get("company") || "";
  const questionsParam = Number(searchParams.get("questions"));
  const requestedQuestions =
    questionsParam === 8 || questionsParam === 10 ? questionsParam : 5;
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string>("");
  const [activeCompany, setActiveCompany] = useState<string>(companyParam);
  const [activeCompanyType, setActiveCompanyType] = useState<string>("");
  const [interviewScore, setInterviewScore] = useState<number | null>(null);
  const [isInterviewComplete, setIsInterviewComplete] = useState(false);
  const [questionsAnswered, setQuestionsAnswered] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(requestedQuestions);
  const [currentDifficulty, setCurrentDifficulty] =
    useState<DifficultyLevel>("Medium");
  const [finalReport, setFinalReport] = useState<FinalReport | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  const startInterview = useCallback(async () => {
    try {
      setIsLoading(true);
      const { data } = await axiosInstance.post("/api/interviews/start", {
        domain,
        totalQuestions: requestedQuestions,
        ...(companyParam ? { company: companyParam } : {}),
      });
      if (data) {
        const startDiff: DifficultyLevel = data.difficulty || "Medium";
        setSessionId(data.sessionId);
        setActiveCompany(data.company || companyParam || "");
        setActiveCompanyType(data.companyType || "");
        setQuestionsAnswered(0);
        setTotalQuestions(data.totalQuestions || requestedQuestions);
        setCurrentDifficulty(startDiff);
        setFinalReport(null);
        setMessages([
          {
            id: "1",
            content: data.question || "Tell me about yourself",
            isUser: false,
            timestamp: new Date(),
            difficulty: startDiff,
          },
        ]);
      }
    } catch {
      setMessages([
        {
          id: "1",
          content: "Connection error. Please check your network",
          isUser: false,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [companyParam, domain, requestedQuestions]);

  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      router.push("/login");
    }
  }, [isLoggedIn, authLoading, router]);

  useEffect(() => {
    if (!isLoggedIn) return;
    let active = true;
    axiosInstance
      .post("/api/interviews/start", {
        domain,
        totalQuestions: requestedQuestions,
        ...(companyParam ? { company: companyParam } : {}),
      })
      .then(({ data }) => {
        if (!active || !data) return;
        const startDiff: DifficultyLevel = data.difficulty || "Medium";
        setSessionId(data.sessionId);
        setActiveCompany(data.company || companyParam || "");
        setActiveCompanyType(data.companyType || "");
        setQuestionsAnswered(0);
        setTotalQuestions(data.totalQuestions || requestedQuestions);
        setCurrentDifficulty(startDiff);
        setFinalReport(null);
        setMessages([
          {
            id: "1",
            content: data.question || "Tell me about yourself",
            isUser: false,
            timestamp: new Date(),
            difficulty: startDiff,
          },
        ]);
      })
      .catch(() => {
        if (!active) return;
        setMessages([
          {
            id: "1",
            content: "Connection error. Please check your network",
            isUser: false,
            timestamp: new Date(),
          },
        ]);
      });
    return () => {
      active = false;
    };
  }, [isLoggedIn, domain, requestedQuestions, companyParam]);

  useEffect(() => {
    if (isInterviewComplete) return;
    const t = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [isInterviewComplete]);

  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const submitToEngine = async (userMessage: string, skipped = false) => {
    if (!sessionId || (!skipped && !userMessage.trim())) return;

    setMessages((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        content: skipped ? "⏭ Skipped question" : userMessage,
        isUser: true,
        timestamp: new Date(),
      },
    ]);
    setIsLoading(true);

    try {
      const { data } = await axiosInstance.post(
        "/api/interviews/submit-answer",
        {
          sessionId,
          answer: skipped ? "" : userMessage,
          skipped,
          domain,
          questionsAnswered,
        },
      );

      if (data) {
        const newCount = questionsAnswered + 1;
        const nextDiff: DifficultyLevel =
          data.currentDifficulty || currentDifficulty;
        const limit = data.totalQuestions || totalQuestions;

        setQuestionsAnswered(newCount);
        setTotalQuestions(limit);
        setCurrentDifficulty(nextDiff);

        let feedbackBadge = "";
        if (data.skipped) {
          feedbackBadge = `Skipped · Next: ${nextDiff}`;
        } else if (data.repeated) {
          feedbackBadge = `Repeated Answer · Next: ${nextDiff}`;
        } else if (data.decision === "increase") {
          feedbackBadge = `↑ Difficulty → ${nextDiff}`;
        } else if (data.decision === "decrease") {
          feedbackBadge = `↓ Difficulty → ${nextDiff}`;
        } else {
          feedbackBadge = `→ Maintained (${nextDiff})`;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: Date.now().toString(),
            content:
              data.feedback ||
              "Good answer! Your response demonstrates solid understanding",
            isUser: false,
            timestamp: new Date(),
            badge: feedbackBadge,
          },
        ]);

        if (data.isComplete || newCount >= limit) {
          setInterviewScore(data.score ?? 75);
          setFinalReport(data.finalReport || null);
          setIsInterviewComplete(true);
        } else if (data.nextQuestion) {
          setTimeout(() => {
            setMessages((prev) => [
              ...prev,
              {
                id: (Date.now() + 2).toString(),
                content: data.nextQuestion,
                isUser: false,
                timestamp: new Date(),
                difficulty: nextDiff,
              },
            ]);
          }, 500);
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          content: "Connection error. Please try again",
          isUser: false,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendMessage = (userMessage: string) => {
    void submitToEngine(userMessage, false);
  };

  const handleSkipQuestion = () => {
    void submitToEngine("", true);
  };

  const handleEndInterview = () => router.push("/dashboard");
  if (authLoading) return null;
  if (!isLoggedIn) return null;

  const score = interviewScore ?? 0;
  const scoreLabel =
    score >= 80
      ? {
          text: "Excellent! You're interview-ready 🚀",
          color: "text-green-600 dark:text-green-400",
        }
      : score >= 60
        ? {
            text: "Good effort! A few more sessions will get you there 💪",
            color: "text-blue-600 dark:text-blue-400",
          }
        : {
            text: "Keep practicing! Every session makes you stronger 🌟",
            color: "text-orange-600 dark:text-orange-400",
          };

  const breakdownMetrics = finalReport?.metrics || {
    technicalAccuracy: score,
    communicationClarity: score,
    problemSolving: score,
  };

  return (
    <div
      className={`bg-background flex flex-col ${
        isInterviewComplete
          ? "min-h-[calc(100dvh-4rem)]"
          : "h-[calc(100dvh-4rem)] overflow-hidden"
      }`}
    >
      {/* Sticky Header */}
      <div className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-30 shrink-0">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3">
          <div className="flex items-center justify-between gap-4">
            {/* Left: Domain info */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary/20 to-accent/20 border border-primary/20 flex items-center justify-center text-xl flex-shrink-0">
                {domainEmoji[domain] || "🎯"}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base font-bold text-foreground truncate">
                    {domain} Interview
                  </h1>
                  {activeCompany && (
                    <span className="text-xs bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">
                      🏢 {activeCompany}
                      {activeCompanyType ? ` · ${activeCompanyType}` : ""}
                    </span>
                  )}
                  {!isInterviewComplete && (
                    <>
                      <span className="flex items-center gap-1 text-xs bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20 px-2 py-0.5 rounded-full font-medium flex-shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                        Live
                      </span>
                      <span
                        className={`text-xs border px-2 py-0.5 rounded-full font-semibold flex-shrink-0 ${difficultyBadgeClass[currentDifficulty]}`}
                      >
                        {currentDifficulty}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {activeCompany
                    ? `${activeCompany} Simulation · Adaptive AI Mock Interview`
                    : "Adaptive AI Mock Interview"}
                </p>
              </div>
            </div>

            {/* Center: Progress */}
            {!isInterviewComplete && (
              <div className="hidden sm:flex flex-col items-center gap-1.5">
                <ProgressDots
                  current={questionsAnswered}
                  total={totalQuestions}
                />
                <p className="text-xs text-muted-foreground">
                  Question {Math.min(questionsAnswered + 1, totalQuestions)} of{" "}
                  {totalQuestions}
                </p>
              </div>
            )}
            <div className="flex items-center gap-2 flex-shrink-0">
              {!isInterviewComplete && (
                <div className="hidden sm:flex items-center gap-1.5 bg-muted/50 border border-border/60 px-3 py-1.5 rounded-full">
                  <span className="text-xs text-muted-foreground">⏱</span>
                  <span className="text-sm font-mono font-semibold text-foreground tabular-nums">
                    {formatTime(elapsedSeconds)}
                  </span>
                </div>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  isInterviewComplete
                    ? handleEndInterview()
                    : setShowExitConfirm(true)
                }
                className="rounded-full text-xs border-border/60 hover:border-destructive/50 hover:text-destructive hover:bg-destructive/5 transition-colors"
              >
                {isInterviewComplete ? "Go to Dashboard" : "Exit"}
              </Button>
            </div>
          </div>
          {!isInterviewComplete && (
            <div className="sm:hidden mt-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
                <span>
                  Q{Math.min(questionsAnswered + 1, totalQuestions)} of{" "}
                  {totalQuestions} · {currentDifficulty}
                </span>
                <span className="font-mono">{formatTime(elapsedSeconds)}</span>
              </div>
              <div className="h-1.5 bg-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-primary to-accent rounded-full transition-all duration-700"
                  style={{
                    width: `${(questionsAnswered / totalQuestions) * 100}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 max-w-4xl w-full mx-auto flex flex-col">
        {isInterviewComplete ? (
          <div className="flex-1 flex items-center justify-center p-4 md:p-8">
            <div className="w-full max-w-2xl space-y-5">
              {/* Score card */}
              <Card className="p-8 border border-border/60 text-center">
                <div className="text-3xl mb-3">🎉</div>
                <h2 className="text-2xl font-black text-foreground mb-1">
                  Interview Complete!
                </h2>
                <p className="text-sm text-muted-foreground mb-6">
                  {finalReport?.progressionTrend
                    ? `${finalReport.progressionTrend} (${finalReport.startingDifficulty} → ${finalReport.endingDifficulty})`
                    : "Here's how you performed"}
                </p>

                <ScoreRing score={score} />

                <p className={`text-sm font-semibold mt-6 ${scoreLabel.color}`}>
                  {scoreLabel.text}
                </p>

                {finalReport?.summary && (
                  <p className="text-xs text-muted-foreground mt-3 leading-relaxed max-w-lg mx-auto">
                    {finalReport.summary}
                  </p>
                )}
              </Card>

              {/* Stats row */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "Questions", value: questionsAnswered, icon: "❓" },
                  {
                    label: "Domain",
                    value: domain.split("/")[0],
                    icon: domainEmoji[domain] || "🎯",
                  },
                  {
                    label: "Duration",
                    value: formatTime(elapsedSeconds),
                    icon: "⏱",
                  },
                ].map((stat, i) => (
                  <Card
                    key={i}
                    className="p-4 text-center border border-border/50"
                  >
                    <div className="text-lg mb-1">{stat.icon}</div>
                    <p className="text-base font-bold text-foreground">
                      {stat.value}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {stat.label}
                    </p>
                  </Card>
                ))}
              </div>

              {finalReport?.companyEvaluation && (
                <Card
                  className={`p-5 border ${
                    finalReport.companyEvaluation.meetsStandard
                      ? "border-green-500/30 bg-green-500/5"
                      : "border-orange-500/30 bg-orange-500/5"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-base">🏢</span>
                      <div>
                        <p className="text-sm font-bold text-foreground">
                          {finalReport.companyEvaluation.company} Hiring Standard
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {finalReport.companyEvaluation.companyType} · Passing Bar:{" "}
                          {finalReport.companyEvaluation.passingBar}%
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                        finalReport.companyEvaluation.meetsStandard
                          ? "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/30"
                          : "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30"
                      }`}
                    >
                      {finalReport.companyEvaluation.meetsStandard
                        ? "✅ Meets Standard"
                        : "⚠️ Below Passing Bar"}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-foreground mb-1">
                    {finalReport.companyEvaluation.standardVerdict}
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {finalReport.companyEvaluation.companyFeedback}
                  </p>
                </Card>
              )}

              {/* Score breakdown */}
              <Card className="p-6 border border-border/50">
                <p className="text-sm font-semibold text-foreground mb-4">
                  Performance Breakdown
                </p>
                {[
                  {
                    label: "Technical Accuracy",
                    pct: breakdownMetrics.technicalAccuracy,
                  },
                  {
                    label: "Communication Clarity",
                    pct: breakdownMetrics.communicationClarity,
                  },
                  {
                    label: "Problem-Solving Approach",
                    pct: breakdownMetrics.problemSolving,
                  },
                ].map((bar, i) => (
                  <div key={i} className="mb-3 last:mb-0">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-muted-foreground">{bar.label}</span>
                      <span className="font-semibold text-foreground">
                        {bar.pct}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-border rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-primary to-accent rounded-full transition-all duration-1000"
                        style={{ width: `${bar.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </Card>

              {/* Question-by-Question Adaptive Progression */}
              {finalReport?.questionBreakdown &&
                finalReport.questionBreakdown.length > 0 && (
                  <Card className="p-6 border border-border/50 space-y-3">
                    <p className="text-sm font-semibold text-foreground">
                      Adaptive Difficulty Progression
                    </p>
                    <div className="space-y-3">
                      {finalReport.questionBreakdown.map((step) => (
                        <div
                          key={step.questionNumber}
                          className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-foreground">
                                Q{step.questionNumber}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${difficultyBadgeClass[step.difficulty]}`}
                              >
                                {step.difficulty}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {actionLabel[step.action]}
                              </span>
                              {step.skipped && (
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 font-medium">
                                  Skipped
                                </span>
                              )}
                              {step.repeated && (
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 font-medium">
                                  Repeated
                                </span>
                              )}
                            </div>
                            <span className="text-xs font-bold text-foreground">
                              {step.score}/100
                            </span>
                          </div>
                          <p className="text-xs font-medium text-foreground">
                            {step.question}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {step.feedback}
                          </p>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

              {/* Strengths & Improvements */}
              {((finalReport?.strengths && finalReport.strengths.length > 0) ||
                (finalReport?.areasToImprove &&
                  finalReport.areasToImprove.length > 0)) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {finalReport?.strengths && finalReport.strengths.length > 0 && (
                    <Card className="p-5 border border-green-500/20 bg-green-500/5">
                      <p className="text-xs font-bold text-green-600 dark:text-green-400 mb-2">
                        ✅ Strengths
                      </p>
                      <ul className="space-y-1.5">
                        {finalReport.strengths.map((s, idx) => (
                          <li
                            key={idx}
                            className="text-xs text-muted-foreground flex items-start gap-1.5"
                          >
                            <span className="text-green-500">•</span>
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                  {finalReport?.areasToImprove &&
                    finalReport.areasToImprove.length > 0 && (
                      <Card className="p-5 border border-orange-500/20 bg-orange-500/5">
                        <p className="text-xs font-bold text-orange-600 dark:text-orange-400 mb-2">
                          🎯 Areas to Improve
                        </p>
                        <ul className="space-y-1.5">
                          {finalReport.areasToImprove.map((a, idx) => (
                            <li
                              key={idx}
                              className="text-xs text-muted-foreground flex items-start gap-1.5"
                            >
                              <span className="text-orange-500">•</span>
                              <span>{a}</span>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}
                </div>
              )}

              {/* Actions */}
              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsInterviewComplete(false);
                    setInterviewScore(null);
                    setFinalReport(null);
                    setQuestionsAnswered(0);
                    setCurrentDifficulty("Medium");
                    setMessages([]);
                    setElapsedSeconds(0);
                    startInterview();
                  }}
                  className="rounded-full border-border/60"
                >
                  🔄 Try Again
                </Button>
                <Button
                  onClick={handleEndInterview}
                  className="rounded-full bg-gradient-to-r from-primary to-accent hover:opacity-90 text-white font-semibold"
                >
                  Dashboard →
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <ChatContainer messages={messages} isLoading={isLoading} />
            <div className="border-t border-border/50 bg-background">
              {/* Tip bar */}
              <div className="max-w-4xl mx-auto px-4 pt-2">
                <p className="text-xs text-muted-foreground text-center">
                  💡 Tip: Difficulty adapts after each answer — or click Skip if
                  you are unsure
                </p>
              </div>
              <InputBox
                onSend={handleSendMessage}
                onSkip={handleSkipQuestion}
                disabled={isLoading}
              />
            </div>
          </>
        )}
      </div>

      {showExitConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-sm p-6 border border-border space-y-4">
            <h3 className="text-base font-bold text-foreground">
              Exit Interview?
            </h3>
            <p className="text-xs text-muted-foreground">
              Your current session progress won&apos;t be included in your completed
              reports.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowExitConfirm(false)}
              >
                Continue
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleEndInterview}
              >
                Exit
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};

function ScoreRing({ score }: { score: number }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = score >= 80 ? "#22c55e" : score >= 60 ? "#3b82f6" : "#f97316";

  return (
    <div className="relative w-40 h-40 mx-auto">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          className="text-border"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transition: "stroke-dashoffset 1.2s cubic-bezier(0.4,0,0.2,1)",
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-black text-foreground">{score}</span>
        <span className="text-xs text-muted-foreground font-semibold uppercase tracking-widest">
          Score
        </span>
      </div>
    </div>
  );
}

function ProgressDots({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-2">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={`h-2 rounded-full transition-all duration-500 ${
            i < current
              ? "bg-gradient-to-r from-primary to-accent w-6"
              : i === current
                ? "bg-primary/40 w-4 animate-pulse"
                : "bg-border w-2"
          }`}
        />
      ))}
    </div>
  );
}
export default InterviewContent;
