"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { hasPermission } from "@/lib/auth";
import axiosInstance from "@/lib/axios";

interface StudentSummary {
  id: string;
  name: string;
  email: string;
  interviewCount: number;
  avgScore: number;
  candidateType: string;
  targetDomain: string;
  readinessScore: number | null;
  readinessCategory: string | null;
  feedbackCount: number;
}

interface StudentDetail {
  student: { id: string; name: string; email: string; lastLoginAt?: string };
  interviews: {
    _id: string;
    domain: string;
    company?: string | null;
    score: number;
    duration: number;
    createdAt: string;
    finalReport?: { summary?: string; progressionTrend?: string };
  }[];
  placementProfile: {
    candidateType: string;
    targetDomain: string;
    latestReport?: {
      overallScore: number;
      category: string;
      summary: string;
      gaps?: { weakTechnicalAreas?: string[]; communicationGaps?: string[] };
    };
  } | null;
  feedback: {
    _id: string;
    rating: number;
    strengths: string[];
    actionItems: string[];
    comment: string;
    createdAt: string;
    mentorId?: { name: string; email: string };
  }[];
}

export default function MentorPortalPage() {
  const { user } = useAuth();
  const canWriteFeedback = hasPermission(user, "mentor:feedback_write");

  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [rating, setRating] = useState(4);
  const [interviewId, setInterviewId] = useState("");
  const [strengths, setStrengths] = useState("");
  const [actionItems, setActionItems] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const loadStudents = async () => {
    try {
      setLoading(true);
      const { data } = await axiosInstance.get("/api/mentor/students");
      setStudents(data.students || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStudents();
  }, []);

  const loadStudentDetail = async (id: string) => {
    try {
      setSelectedId(id);
      setDetailLoading(true);
      setStatusMsg("");
      const { data } = await axiosInstance.get(`/api/mentor/students/${id}`);
      setDetail(data);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !comment.trim()) return;
    try {
      setSubmitting(true);
      setStatusMsg("");
      await axiosInstance.post("/api/mentor/feedback", {
        studentId: selectedId,
        interviewId: interviewId || null,
        rating,
        strengths,
        actionItems,
        comment,
      });
      setComment("");
      setStrengths("");
      setActionItems("");
      setInterviewId("");
      setStatusMsg("Feedback submitted and visible to the student.");
      await Promise.all([loadStudentDetail(selectedId), loadStudents()]);
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = students.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase()) ||
      s.targetDomain.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <ProtectedRoute requiredPermissions={["mentor:students_read", "interview:read_all"]}>
      <div className="min-h-screen bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-black text-foreground">
                🎓 Mentor Review Portal
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Review student interview progression, placement readiness gaps,
                and provide structured coaching feedback
              </p>
            </div>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or domain…"
              className="sm:w-72"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Student List */}
            <Card className="lg:col-span-5 p-4 border border-border/50 space-y-3 max-h-[75vh] overflow-y-auto">
              <p className="text-xs font-bold text-foreground">
                Students ({filtered.length})
              </p>
              {loading ? (
                <p className="text-xs text-muted-foreground">Loading students…</p>
              ) : filtered.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No students match your search.
                </p>
              ) : (
                filtered.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void loadStudentDetail(s.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                      selectedId === s.id
                        ? "border-primary bg-primary/5"
                        : "border-border/50 hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-foreground truncate">
                        {s.name}
                      </p>
                      <span className="text-xs font-bold text-primary">
                        Avg {s.avgScore}%
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {s.email}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2 text-[10px]">
                      <span className="px-2 py-0.5 rounded-full bg-muted text-foreground">
                        {s.targetDomain}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {s.interviewCount} interviews
                      </span>
                      {s.readinessCategory && (
                        <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                          {s.readinessCategory} ({s.readinessScore}%)
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </Card>

            {/* Student Detail & Feedback Form */}
            <div className="lg:col-span-7 space-y-5">
              {!selectedId ? (
                <Card className="p-10 text-center border border-dashed border-border">
                  <p className="text-sm text-muted-foreground">
                    Select a student on the left to review performance and write
                    mentor feedback.
                  </p>
                </Card>
              ) : detailLoading || !detail ? (
                <Card className="p-8 text-center text-sm text-muted-foreground">
                  Loading student profile…
                </Card>
              ) : (
                <>
                  <Card className="p-5 border border-border/50 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-foreground">
                          {detail.student.name}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          {detail.student.email}
                        </p>
                      </div>
                      {detail.placementProfile?.latestReport && (
                        <span className="text-xs font-bold px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                          Readiness:{" "}
                          {detail.placementProfile.latestReport.overallScore}% (
                          {detail.placementProfile.latestReport.category})
                        </span>
                      )}
                    </div>
                    {detail.placementProfile?.latestReport?.summary && (
                      <p className="text-xs text-muted-foreground">
                        {detail.placementProfile.latestReport.summary}
                      </p>
                    )}
                  </Card>

                  {/* Recent Interviews */}
                  <Card className="p-5 border border-border/50 space-y-3">
                    <h3 className="text-sm font-bold text-foreground">
                      Completed Interviews ({detail.interviews.length})
                    </h3>
                    {detail.interviews.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No completed interviews yet.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {detail.interviews.map((iv) => (
                          <div
                            key={iv._id}
                            className="p-3 rounded-xl border border-border/50 bg-muted/20 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-foreground">
                                {iv.domain}
                                {iv.company ? ` · 🏢 ${iv.company}` : ""}
                              </span>
                              <span className="font-bold text-primary">
                                {iv.score}%
                              </span>
                            </div>
                            {iv.finalReport?.summary && (
                              <p className="text-muted-foreground">
                                {iv.finalReport.summary}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  {/* Write Feedback (Permission-gated) */}
                  {canWriteFeedback && (
                    <Card className="p-5 border border-border/50 space-y-3">
                      <h3 className="text-sm font-bold text-foreground">
                        ✍️ Provide Mentor Feedback
                      </h3>
                      {statusMsg && (
                        <p className="text-xs p-2.5 rounded-lg bg-green-500/10 text-green-600 border border-green-500/25">
                          {statusMsg}
                        </p>
                      )}
                      <form onSubmit={handleSubmitFeedback} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold block mb-1">
                              Rating (1–5)
                            </label>
                            <select
                              value={rating}
                              onChange={(e) => setRating(Number(e.target.value))}
                              className="w-full text-xs border border-border rounded-lg px-3 py-2 bg-background"
                            >
                              {[5, 4, 3, 2, 1].map((r) => (
                                <option key={r} value={r}>
                                  {"★".repeat(r)} ({r}/5)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-xs font-semibold block mb-1">
                              Link Interview (Optional)
                            </label>
                            <select
                              value={interviewId}
                              onChange={(e) => setInterviewId(e.target.value)}
                              className="w-full text-xs border border-border rounded-lg px-3 py-2 bg-background"
                            >
                              <option value="">General Feedback</option>
                              {detail.interviews.map((iv) => (
                                <option key={iv._id} value={iv._id}>
                                  {iv.domain} ({iv.score}%)
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Input
                            value={strengths}
                            onChange={(e) => setStrengths(e.target.value)}
                            placeholder="Strengths (comma-separated)"
                            className="text-xs"
                          />
                          <Input
                            value={actionItems}
                            onChange={(e) => setActionItems(e.target.value)}
                            placeholder="Action items (comma-separated)"
                            className="text-xs"
                          />
                        </div>
                        <textarea
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          rows={3}
                          required
                          placeholder="Write detailed coaching feedback and next steps…"
                          className="w-full text-xs border border-border rounded-xl p-3 bg-background text-foreground"
                        />
                        <Button
                          type="submit"
                          disabled={submitting}
                          className="rounded-full bg-gradient-to-r from-primary to-accent text-white text-xs"
                        >
                          {submitting ? "Saving…" : "Submit Mentor Feedback"}
                        </Button>
                      </form>
                    </Card>
                  )}

                  {/* Feedback History */}
                  <Card className="p-5 border border-border/50 space-y-3">
                    <h3 className="text-sm font-bold text-foreground">
                      Previous Feedback ({detail.feedback.length})
                    </h3>
                    {detail.feedback.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No mentor feedback recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {detail.feedback.map((fb) => (
                          <div
                            key={fb._id}
                            className="p-3 rounded-xl border border-border/50 bg-muted/20 text-xs space-y-1"
                          >
                            <div className="flex justify-between">
                              <span className="font-semibold text-foreground">
                                {fb.mentorId?.name || "Mentor"} · {"★".repeat(fb.rating)}
                              </span>
                              <span className="text-muted-foreground">
                                {new Date(fb.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                            <p className="text-muted-foreground">{fb.comment}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}
