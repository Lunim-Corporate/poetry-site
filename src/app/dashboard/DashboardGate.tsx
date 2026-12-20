"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

import type { Role } from "@prisma/client";
import type { JudgingCompetitionOption } from "@/lib/judgingCompetition";
import type { AdminDashboardViews } from "@/types/admin-dashboard";
import type { EntrantDashboardData } from "@/types/entrant-dashboard";
import type { JudgeDashboardData } from "@/types/judge-dashboard";
import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";

import AdminDashboard from "./AdminDashboard";
import ApplicantDashboard from "./ApplicantDashboard";
import JudgeDashboard from "./JudgeDashboard";
import JudgingCompetitionSelect from "./JudgingCompetitionSelect";
import SubJudgeDashboard from "./SubJudgeDashboard";

type DashboardGateProps = {
  role: Role;
  userName: string;
  userEmail: string;
  entrantData: EntrantDashboardData | null;
  subJudgeData: SubJudgeDashboardData | null;
  judgeData: JudgeDashboardData | null;
  adminViews?: AdminDashboardViews | null;
  judgingCompetitionId?: string | null;
  judgingCompetitions?: JudgingCompetitionOption[];
};

export default function DashboardGate({
  role,
  userName,
  userEmail,
  entrantData,
  subJudgeData,
  judgeData,
  adminViews = null,
  judgingCompetitionId = null,
  judgingCompetitions = [],
}: DashboardGateProps) {
  const handleSignOut = async () => {
    await signOut({
      callbackUrl: "/account",
    });
  };

  const competitionSelect = judgingCompetitionId ? (
    <JudgingCompetitionSelect
      competitions={judgingCompetitions}
      value={judgingCompetitionId}
    />
  ) : null;

  if (role === "ENTRANT" && entrantData) {
    return (
      <section className="py-10 md:py-12 font-sans">
        <div className="max-w-5xl mx-auto px-3 sm:px-6">
          <ApplicantDashboard
            data={entrantData}
            onSignOut={handleSignOut}
          />
        </div>
      </section>
    );
  }

  if (role === "SUBJUDGE" && subJudgeData) {
    return (
      <section className="py-10 md:py-12 font-sans">
        <div className="max-w-5xl mx-auto px-3 sm:px-6">
          <SubJudgeDashboard
            data={subJudgeData}
            onSignOut={handleSignOut}
            competitionSelect={competitionSelect}
          />
        </div>
      </section>
    );
  }

  if (role === "JUDGE" && judgeData) {
    return (
      <section className="py-10 md:py-12 font-sans">
        <div className="max-w-6xl mx-auto px-3 sm:px-6">
          <JudgeDashboard
            userName={userName}
            userEmail={userEmail}
            data={judgeData}
            onSignOut={handleSignOut}
            competitionSelect={competitionSelect}
          />
        </div>
      </section>
    );
  }

  if (role === "ADMIN" && judgeData) {
    return (
      <section className="py-10 md:py-12 font-sans">
        <div className="max-w-6xl mx-auto px-3 sm:px-6">
          <AdminDashboard
            userName={userName}
            userEmail={userEmail}
            data={judgeData}
            views={adminViews}
            onSignOut={handleSignOut}
            competitionSelect={competitionSelect}
          />
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 font-sans">
      <div className="mx-auto max-w-2xl px-3 sm:px-6">
        <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Dashboard
          </h1>

          <p className="mt-3 text-slate-600">
            Your role-specific dashboard is being connected
            to the new authentication system.
          </p>

          <Link
            href="/"
            className="mt-5 inline-block text-sm font-semibold underline"
          >
            Return home
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            className="ml-5 text-sm font-semibold underline"
          >
            Log out
          </button>
        </div>
      </div>
    </section>
  );
}
