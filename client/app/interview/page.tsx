"use client"
import InterviewContent from "@/components/InterviewContent";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import React, { Suspense } from "react";

const page = () => {
  return (
    <ProtectedRoute requiredPermissions={["interview:create"]}>
      <Suspense fallback={<div>is loading..</div>}>
        <InterviewContent />
      </Suspense>
    </ProtectedRoute>
  );
};

export default page;
