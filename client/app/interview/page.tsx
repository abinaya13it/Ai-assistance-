"use client";
import InterviewContent from "@/components/InterviewContent";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import React, { Suspense } from "react";

export default function InterviewPage() {
  return (
    <ProtectedRoute requiredPermissions={["interview:create"]}>
      <Suspense fallback={<div>is loading..</div>}>
        <InterviewContent />
      </Suspense>
    </ProtectedRoute>
  );
}
