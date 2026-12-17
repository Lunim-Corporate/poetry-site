"use client";

import type { JudgeDashboardData } from "@/types/judge-dashboard";

import JudgeWorkspaceDashboard from "./JudgeWorkspaceDashboard";

type AdminDashboardProps = {
  userName: string;
  userEmail: string;
  data: JudgeDashboardData;
  onSignOut: () => void;
};

export default function AdminDashboard({
  userName,
  userEmail,
  data,
  onSignOut,
}: AdminDashboardProps) {
  return (
    <JudgeWorkspaceDashboard
      title="Admin dashboard"
      userName={userName}
      userEmail={userEmail}
      data={data}
      onSignOut={onSignOut}
    />
  );
}
