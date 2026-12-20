"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import axiosInstance from "@/lib/axios";

type ArenaCategory = "HR" | "Technical" | "Aptitude" | "Domain-Specific";

interface ArenaQuestion {
  id: string;
  topic: string;
  prompt: string;
  type: "mcq" | "open";
  options: string[];
  points: number;
}

interface ArenaChallenge {
  _id: string;
  title: string;
  description: string;
  category: ArenaCategory;
  domain: string;
  type: "daily" | "weekly";
  startsAt: string;
  endsAt: string;
  timeLimitSec: number;
  questionCount: number;
  questions: ArenaQuestion[];
  completed: boolean;
  myAttempt: {
    score: number;
    pointsEarned: number;
    timeTakenSec: number;
    completedAt: string;
  } | null;
}

interface Badge {
  id: string;
  name: string;
  description: string;
  earnedAt?: string;
}

interface RankHistoryItem {
  recordedAt: string;
  totalPoints: number;
  rank: string;
  score: number;
}

interface ArenaStats {
  totalPoints: number;
  rank: "Bronze" | "Silver" | "Gold" | "Platinum" | "Diamond";
  rankProgress: {
    currentRank: string;
    nextRank: string | null;
    pointsToNext: number;
    progressPct: number;
  };
  currentStreak: number;
  longestStreak: number;
  challengesCompleted: number;
  perfectScores: number;
  categoryCompletions: Record<string, number>;
  badges: Badge[];
  rankHistory: RankHistoryItem[];
}

interface LeaderboardRow {
  position: number;
  userId: string;
  name: string;
  totalPoints: number;
  rank: string;
  currentStreak: number;
  challengesCompleted: number;
  avgScore?: number;
  isCurrentUser: boolean;
}

interface AttemptResult {
  score: number;
  timeBonus: number;
  pointsEarned: number;
  correctCount: number;
  totalQuestions: number;
  timeTakenSec: number;
  breakdown: {
    id: string;
    topic: string;
    prompt: string;
    selectedIndex: number | null;
    isCorrect: boolean;
  }[];
}

const CATEGORIES: ("All" | ArenaCategory)[] = [
  "All",
  "HR",
  "Technical",
  "Aptitude",
  "Domain-Specific",
];

const ALL_BADGE_CATALOG: Badge[] = [
  {
    id: "FIRST_CHALLENGE",
    name: "First Challenge",
    description: "Complete your first Peer Arena challenge",
  },
  {
    id: "SEVEN_DAY_STREAK",
    name: "7-Day Streak",
    description: "Maintain a 7-day consecutive streak",
  },
  {
    id: "PERFECT_SCORE",
    name: "Perfect Score",
    description: "Achieve 100% accuracy in a challenge",
  },
  {
    id: "TOP_10",
    name: "Top 10",
    description: "Reach the Top 10 on the leaderboard",
  },
  {
    id: "CATEGORY_MASTER",
    name: "Category Master",
    description: "Complete 3+ challenges in one category",
  },
];

const RANK_COLOR: Record<string, string> = {
  Bronze: "bg-amber-700/15 text-amber-700 dark:text-amber-400 border-amber-600/30",
  Silver: "bg-slate-400/15 text-slate-600 dark:text-slate-300 border-slate-400/30",
  Gold: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/30",
  Platinum: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30",
  Diamond: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30",
};

export default function ArenaPage() {
  const [challenges, setChallenges] = useState<ArenaChallenge[]>([]);
  const [stats, setStats] = useState<ArenaStats | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [categoryTab, setCategoryTab] = useState<"All" | ArenaCategory>("All");
  const [viewTab, setViewTab] = useState<"challenges" | "leaderboard" | "badges">(
    "challenges",
  );
  const [lbScope, setLbScope] = useState<"daily" | "weekly" | "all">("all");
  const [lbCategory, setLbCategory] = useState<"All" | ArenaCategory>("All");

  // Active challenge-taking state
  const [activeChallenge, setActiveChallenge] = useState<ArenaChallenge | null>(
    null,
  );
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [remainingSec, setRemainingSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    challengeTitle: string;
    attempt: AttemptResult;
    newBadges: Badge[];
  } | null>(null);

  const loadArenaData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [chRes, meRes, lbRes] = await Promise.all([
        axiosInstance.get("/api/arena/challenges"),
        axiosInstance.get("/api/arena/me"),
        axiosInstance.get(
          `/api/arena/leaderboard?scope=${lbScope}&category=${
            lbCategory === "All" ? "" : encodeURIComponent(lbCategory)
          }`,
        ),
      ]);
      setChallenges(chRes.data.challenges || []);
      setStats(meRes.data.stats || null);
      setLeaderboard(lbRes.data.leaderboard || []);
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Failed to load Peer Challenge Arena.");
    } finally {
      setLoading(false);
    }
  }, [lbScope, lbCategory]);

  useEffect(() => {
    let active = true;
    const fetchAll = async () => {
      try {
        const [chRes, meRes, lbRes] = await Promise.all([
          axiosInstance.get("/api/arena/challenges"),
          axiosInstance.get("/api/arena/me"),
          axiosInstance.get(
            `/api/arena/leaderboard?scope=${lbScope}&category=${
              lbCategory === "All" ? "" : encodeURIComponent(lbCategory)
            }`,
          ),
        ]);
        if (!active) return;
        setChallenges(chRes.data.challenges || []);
        setStats(meRes.data.stats || null);
        setLeaderboard(lbRes.data.leaderboard || []);
        setError("");
      } catch (err: unknown) {
        if (!active) return;
        const msg = (
          err as { response?: { data?: { message?: string } } }
        )?.response?.data?.message;
        setError(msg || "Failed to load Peer Challenge Arena.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchAll();
    return () => {
      active = false;
    };
  }, [lbScope, lbCategory]);

  const handleSubmitChallenge = useCallback(
    async (autoSubmit = false) => {
      if (!activeChallenge || submitting) return;
      if (!autoSubmit && Object.keys(answers).length < activeChallenge.questions.length) {
        setError("Please answer all questions before submitting.");
        return;
      }
      try {
        setSubmitting(true);
        setError("");
        const timeTakenSec = Math.max(
          1,
          activeChallenge.timeLimitSec - remainingSec,
        );
        const { data } = await axiosInstance.post(
          `/api/arena/challenges/${activeChallenge._id}/submit`,
          { answers, timeTakenSec },
        );
        setResult({
          challengeTitle: activeChallenge.title,
          attempt: data.attempt,
          newBadges: data.newBadges || [],
        });
        setActiveChallenge(null);
        await loadArenaData();
      } catch (err: unknown) {
        const msg = (
          err as { response?: { data?: { message?: string } } }
        )?.response?.data?.message;
        setError(msg || "Failed to submit challenge.");
      } finally {
        setSubmitting(false);
      }
    },
    [activeChallenge, answers, loadArenaData, remainingSec, submitting],
  );

  // Countdown timer while taking a challenge
  useEffect(() => {
    if (!activeChallenge) return;
    const timer = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          void handleSubmitChallenge(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeChallenge, handleSubmitChallenge]);

  const startChallenge = async (challengeId: string) => {
    try {
      setError("");
      setResult(null);
      const { data } = await axiosInstance.get(
        `/api/arena/challenges/${challengeId}`,
      );
      if (data.completed && data.attempt) {
        setResult({
          challengeTitle: data.challenge.title,
          attempt: data.attempt,
          newBadges: [],
        });
        return;
      }
      setActiveChallenge(data.challenge);
      setAnswers({});
      setRemainingSec(data.challenge.timeLimitSec || 300);
    } catch (err: unknown) {
      const msg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(msg || "Unable to open challenge.");
    }
  };

  const filteredChallenges = useMemo(
    () =>
      categoryTab === "All"
        ? challenges
        : challenges.filter((c) => c.category === categoryTab),
    [challenges, categoryTab],
  );

  const earnedBadgeMap = useMemo(
    () => new Map((stats?.badges || []).map((b) => [b.id, b])),
    [stats?.badges],
  );

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  return (
    <ProtectedRoute requiredPermissions={["arena:play"]}>
      <div className="min-h-screen bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* Header + Gamification Overview */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-foreground">
                🏆 Peer Challenge Arena
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                Compete in timed daily & weekly challenges across HR, Technical,
                Aptitude, and Domain tracks
              </p>
            </div>
            {stats && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-xs font-bold px-3 py-1.5 rounded-full border ${
                    RANK_COLOR[stats.rank] || RANK_COLOR.Bronze
                  }`}
                >
                  {stats.rank} · {stats.totalPoints} pts
                </span>
                <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/25">
                  🔥 {stats.currentStreak}d streak (best {stats.longestStreak}d)
                </span>
              </div>
            )}
          </div>

          {/* Rank Progress Bar */}
          {stats && (
            <Card className="p-4 sm:p-5 border border-border/50 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Total Points</p>
                  <p className="text-lg font-black text-foreground">
                    {stats.totalPoints}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Completed</p>
                  <p className="text-lg font-black text-foreground">
                    {stats.challengesCompleted}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Badges Earned</p>
                  <p className="text-lg font-black text-primary">
                    {stats.badges.length}/{ALL_BADGE_CATALOG.length}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Next Rank</p>
                  <p className="text-sm font-bold text-foreground mt-0.5">
                    {stats.rankProgress.nextRank
                      ? `${stats.rankProgress.nextRank} (${stats.rankProgress.pointsToNext} pts)`
                      : "Max Rank Reached"}
                  </p>
                </div>
              </div>
              <div className="h-2 bg-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-primary to-accent rounded-full transition-all duration-500"
                  style={{ width: `${stats.rankProgress.progressPct}%` }}
                />
              </div>
            </Card>
          )}

          {error && (
            <Card className="p-3.5 border border-destructive/30 bg-destructive/10 text-xs text-destructive">
              ⚠️ {error}
            </Card>
          )}

          {/* Active Challenge Taking Screen */}
          {activeChallenge ? (
            <Card className="p-4 sm:p-6 border border-primary/30 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/50 pb-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                      {activeChallenge.category} · {activeChallenge.type}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {Object.keys(answers).length}/{activeChallenge.questions.length}{" "}
                      answered
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-foreground mt-1">
                    {activeChallenge.title}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono text-sm font-bold px-3 py-1.5 rounded-full border ${
                      remainingSec <= 30
                        ? "bg-destructive/10 text-destructive border-destructive/30"
                        : "bg-muted text-foreground border-border"
                    }`}
                  >
                    ⏱ {formatTimer(remainingSec)}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveChallenge(null)}
                    className="rounded-full text-xs"
                  >
                    Exit
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                {activeChallenge.questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl border border-border/60 bg-muted/20 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        {idx + 1}. {q.prompt}
                      </p>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary shrink-0">
                        {q.topic}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                          }
                          className={`p-3 rounded-lg border text-left text-xs transition-all ${
                            answers[q.id] === optIdx
                              ? "border-primary bg-primary/10 text-foreground font-semibold"
                              : "border-border/60 text-muted-foreground hover:border-primary/40"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  disabled={submitting}
                  onClick={() => void handleSubmitChallenge(false)}
                  className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs px-6"
                >
                  {submitting ? "Scoring…" : "Submit Challenge"}
                </Button>
              </div>
            </Card>
          ) : result ? (
            <Card className="p-5 sm:p-6 border border-green-500/30 bg-green-500/5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase text-green-600 dark:text-green-400">
                    Challenge Completed
                  </p>
                  <h2 className="text-xl font-black text-foreground">
                    {result.challengeTitle}
                  </h2>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setResult(null)}
                  className="rounded-full text-xs self-start sm:self-auto"
                >
                  Back to Arena
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <Card className="p-3 border border-border/50">
                  <p className="text-muted-foreground">Accuracy Score</p>
                  <p className="text-xl font-black text-foreground">
                    {result.attempt.score}%
                  </p>
                </Card>
                <Card className="p-3 border border-border/50">
                  <p className="text-muted-foreground">Speed Bonus</p>
                  <p className="text-xl font-black text-primary">
                    +{result.attempt.timeBonus}
                  </p>
                </Card>
                <Card className="p-3 border border-border/50">
                  <p className="text-muted-foreground">Points Earned</p>
                  <p className="text-xl font-black text-green-600 dark:text-green-400">
                    +{result.attempt.pointsEarned}
                  </p>
                </Card>
                <Card className="p-3 border border-border/50">
                  <p className="text-muted-foreground">Correct / Time</p>
                  <p className="text-base font-bold text-foreground mt-1">
                    {result.attempt.correctCount}/{result.attempt.totalQuestions} ·{" "}
                    {result.attempt.timeTakenSec}s
                  </p>
                </Card>
              </div>

              {result.newBadges.length > 0 && (
                <div className="p-3.5 rounded-xl border border-primary/25 bg-primary/10 space-y-1">
                  <p className="text-xs font-bold text-primary">
                    🎖️ New Badge(s) Unlocked!
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {result.newBadges.map((b) => (
                      <span
                        key={b.id}
                        className="text-xs px-2.5 py-1 rounded-full bg-background border border-primary/30 font-semibold"
                      >
                        {b.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {result.attempt.breakdown.map((b, i) => (
                  <div
                    key={b.id}
                    className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                      b.isCorrect
                        ? "border-green-500/25 bg-green-500/5"
                        : "border-orange-500/25 bg-orange-500/5"
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-foreground">
                        Q{i + 1}. {b.prompt}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Topic: {b.topic}
                      </p>
                    </div>
                    <span className="font-bold shrink-0">
                      {b.isCorrect ? "✅ Correct" : "❌ Missed"}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <>
              {/* Main Arena Navigation Tabs */}
              <div className="flex items-center gap-1 border-b border-border/50 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: "challenges", label: "⚡ Active Challenges" },
                    { id: "leaderboard", label: "🏅 Leaderboard" },
                    { id: "badges", label: "🎖️ Badges & Rank History" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setViewTab(t.id)}
                    className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px whitespace-nowrap shrink-0 ${
                      viewTab === t.id
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {loading ? (
                <Card className="p-8 text-center text-sm text-muted-foreground">
                  Loading Arena challenges…
                </Card>
              ) : viewTab === "challenges" ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setCategoryTab(cat)}
                        className={`text-xs px-3 py-1.5 rounded-full border font-medium whitespace-nowrap shrink-0 ${
                          categoryTab === cat
                            ? "bg-primary text-primary-foreground border-primary"
                            : "border-border/60 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredChallenges.map((c) => (
                      <Card
                        key={c._id}
                        className="p-5 border border-border/50 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                              {c.category}
                            </span>
                            <span className="text-[11px] uppercase font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                              {c.type} · {Math.round(c.timeLimitSec / 60)}m
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-foreground">
                            {c.title}
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            {c.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
                          <span className="text-xs text-muted-foreground">
                            {c.questionCount} questions
                          </span>
                          {c.completed && c.myAttempt ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-green-600 dark:text-green-400">
                                ✓ {c.myAttempt.score}% (+{c.myAttempt.pointsEarned}{" "}
                                pts)
                              </span>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void startChallenge(c._id)}
                                className="rounded-full text-xs"
                              >
                                View
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => void startChallenge(c._id)}
                              className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs"
                            >
                              Start Challenge →
                            </Button>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              ) : viewTab === "leaderboard" ? (
                <Card className="p-4 sm:p-5 border border-border/50 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(["all", "weekly", "daily"] as const).map((s) => (
                        <button
                          key={s}
                          onClick={() => setLbScope(s)}
                          className={`text-xs px-3 py-1.5 rounded-full border capitalize ${
                            lbScope === s
                              ? "bg-primary text-primary-foreground border-primary"
                              : "border-border/60 text-muted-foreground"
                          }`}
                        >
                          {s === "all" ? "All-Time" : s}
                        </button>
                      ))}
                    </div>
                    <select
                      value={lbCategory}
                      onChange={(e) =>
                        setLbCategory(e.target.value as "All" | ArenaCategory)
                      }
                      className="text-xs border border-border rounded-lg px-3 py-1.5 bg-background text-foreground"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          Category: {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {leaderboard.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      No attempts recorded in this window yet.
                    </p>
                  ) : (
                    <>
                      {/* Mobile cards */}
                      <div className="space-y-2 md:hidden">
                        {leaderboard.map((row) => (
                          <div
                            key={row.userId}
                            className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                              row.isCurrentUser
                                ? "border-primary bg-primary/10"
                                : "border-border/50 bg-muted/20"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-foreground truncate">
                                #{row.position} {row.name}{" "}
                                {row.isCurrentUser ? "(You)" : ""}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {row.rank} · {row.challengesCompleted} completed · 🔥
                                {row.currentStreak}d
                              </p>
                            </div>
                            <span className="font-black text-primary shrink-0">
                              {row.totalPoints} pts
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Desktop table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-border/50 text-left text-muted-foreground">
                              <th className="py-2 pr-3">#</th>
                              <th className="py-2 pr-3">Challenger</th>
                              <th className="py-2 pr-3">Rank</th>
                              <th className="py-2 pr-3">Streak</th>
                              <th className="py-2 pr-3">Completed</th>
                              <th className="py-2">Points</th>
                            </tr>
                          </thead>
                          <tbody>
                            {leaderboard.map((row) => (
                              <tr
                                key={row.userId}
                                className={`border-b border-border/30 ${
                                  row.isCurrentUser ? "bg-primary/10 font-semibold" : ""
                                }`}
                              >
                                <td className="py-2.5 pr-3">#{row.position}</td>
                                <td className="py-2.5 pr-3">
                                  {row.name} {row.isCurrentUser ? "(You)" : ""}
                                </td>
                                <td className="py-2.5 pr-3">{row.rank}</td>
                                <td className="py-2.5 pr-3">🔥 {row.currentStreak}d</td>
                                <td className="py-2.5 pr-3">
                                  {row.challengesCompleted}
                                </td>
                                <td className="py-2.5 font-bold text-primary">
                                  {row.totalPoints}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </Card>
              ) : (
                <div className="space-y-5">
                  <Card className="p-5 border border-border/50 space-y-3">
                    <h3 className="text-sm font-bold text-foreground">
                      🎖️ Achievement Badges
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {ALL_BADGE_CATALOG.map((b) => {
                        const earned = earnedBadgeMap.get(b.id);
                        return (
                          <div
                            key={b.id}
                            className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                              earned
                                ? "border-primary/30 bg-primary/5"
                                : "border-border/50 bg-muted/20 opacity-60"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-foreground">
                                {earned ? "🏅 " : "🔒 "}
                                {b.name}
                              </span>
                              {earned?.earnedAt && (
                                <span className="text-[10px] text-primary">
                                  {new Date(earned.earnedAt).toLocaleDateString()}
                                </span>
                              )}
                            </div>
                            <p className="text-muted-foreground">{b.description}</p>
                          </div>
                        );
                      })}
                    </div>
                  </Card>

                  <Card className="p-5 border border-border/50 space-y-3">
                    <h3 className="text-sm font-bold text-foreground">
                      📈 Rank History Snapshots
                    </h3>
                    {!stats?.rankHistory?.length ? (
                      <p className="text-xs text-muted-foreground">
                        Complete your first challenge to record rank history.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {[...stats.rankHistory].reverse().map((h, i) => (
                          <div
                            key={i}
                            className="p-3 rounded-xl border border-border/50 bg-muted/20 flex items-center justify-between gap-2 text-xs"
                          >
                            <span>
                              {new Date(h.recordedAt).toLocaleString()} · Score{" "}
                              {h.score}%
                            </span>
                            <span className="font-bold text-primary">
                              {h.rank} ({h.totalPoints} pts)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
