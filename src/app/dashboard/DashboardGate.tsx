"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

import type { Role } from "@prisma/client";
import type { EntrantDashboardData } from "@/types/entrant-dashboard";
import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";

import ApplicantDashboard from "./ApplicantDashboard";
import SubJudgeDashboard from "./SubJudgeDashboard";

type DashboardGateProps = {
  role: Role;
  entrantData: EntrantDashboardData | null;
  subJudgeData: SubJudgeDashboardData | null;
};

export default function DashboardGate({
  role,
  entrantData,
  subJudgeData,
}: DashboardGateProps) {
  const handleSignOut = async () => {
    await signOut({
      callbackUrl: "/account",
    });
  };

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
