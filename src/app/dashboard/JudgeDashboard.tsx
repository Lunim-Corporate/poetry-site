"use client";

import type { JudgeDashboardData } from "@/types/judge-dashboard";

import JudgeWorkspaceDashboard from "./JudgeWorkspaceDashboard";

type JudgeDashboardProps = {
  userName: string;
  userEmail: string;
  data: JudgeDashboardData;
  onSignOut: () => void;
};

export default function JudgeDashboard({
  userName,
  userEmail,
  data,
  onSignOut,
}: JudgeDashboardProps) {
  return (
    <JudgeWorkspaceDashboard
      title="Dashboard"
      userName={userName}
      userEmail={userEmail}
      data={data}
      onSignOut={onSignOut}
    />
  );
}
