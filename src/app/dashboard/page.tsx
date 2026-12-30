
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { getCurrentCompetition } from "@/lib/competition";
import { formatJudgeShippingAddress } from "@/lib/judgeShipping";
import {
  resolveJudgingCompetition,
  type JudgingCompetitionContext,
} from "@/lib/judgingCompetition";
import { prisma } from "@/lib/prisma";
import { getEntrantSubmissions } from "@/lib/queries/entrant";
import { getJudgeDashboardData } from "@/lib/queries/judge";
import { getSubJudgeDashboardData } from "@/lib/queries/subjudge";

import DashboardGate from "./DashboardGate";
import DashboardSessionProvider from "./DashboardSessionProvider";

import type { AdminDashboardViews } from "@/types/admin-dashboard";
import type { EntrantDashboardData } from "@/types/entrant-dashboard";
import type { JudgeDashboardData } from "@/types/judge-dashboard";
import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const competition = await getCurrentCompetition();
  const competitionName =
    competition?.name?.trim() || "Maya Poetry Book Awards";

  return {
    title: "Your Dashboard",
    description: `Track your ${competitionName} entry.`,
  };
}

export default async function DashboardPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/account");
  }

  const user = await prisma.user.findUnique({
    where: {
      id: session.user.id,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });

  if (!user) {
    redirect("/account");
  }

  let entrantData: EntrantDashboardData | null = null;
  let subJudgeData: SubJudgeDashboardData | null = null;
  let judgeData: JudgeDashboardData | null = null;
  let adminViews: AdminDashboardViews | null = null;
  let judging: JudgingCompetitionContext | null = null;

  if (user.role !== "ENTRANT") {
    judging = await resolveJudgingCompetition(user.id);
  }
  const judgingCompetitionId = judging?.competition.id ?? null;

  if (user.role === "ENTRANT") {
    const submissions = await getEntrantSubmissions(user.id);

    entrantData = {
      name: user.name,
      email: user.email,
      submissions: submissions.map((submission) => {
        const shipping =
          submission.assignedJudge
            ? formatJudgeShippingAddress(
                submission.assignedJudge.user.name,
                submission.assignedJudge.address
              )
            : null;

        return {
          id: submission.id,
          reference: submission.reference,
          createdAt: submission.createdAt.toISOString(),
          competition: {
            id: submission.competition.id,
            name: submission.competition.name,
          },
          shipping,
          books: submission.books.map((book) => ({
            id: book.id,
            reference: book.reference,
            title: book.title,
            status: book.status,
            prize: book.judgements[0]?.prize ?? null,
          })),
        };
      }),
    };
  }

  if (user.role === "SUBJUDGE" && judgingCompetitionId) {
    subJudgeData = await getSubJudgeDashboardData(user.id, judgingCompetitionId);
  }

  if ((user.role === "JUDGE" || user.role === "ADMIN") && judgingCompetitionId) {
    judgeData = await getJudgeDashboardData(judgingCompetitionId);
  }

  if (user.role === "ADMIN" && judgingCompetitionId) {
    const [mainJudgeUser, filterJudgeUsers] = await Promise.all([
      prisma.user.findFirst({
        where: { role: "JUDGE" },
        select: { name: true, email: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.user.findMany({
        where: { role: "SUBJUDGE" },
        select: {
          id: true,
          name: true,
          judgeProfile: {
            select: { assignmentOrder: true },
          },
        },
        orderBy: { name: "asc" },
      }),
    ]);

    const filterJudges = (
      await Promise.all(
        filterJudgeUsers.map(async (filterJudge) => {
          const data = await getSubJudgeDashboardData(
            filterJudge.id,
            judgingCompetitionId
          );
          if (!data) return null;
          return {
            userId: filterJudge.id,
            name: filterJudge.name,
            assignmentOrder: filterJudge.judgeProfile?.assignmentOrder ?? null,
            data,
          };
        })
      )
    ).filter(
      (view): view is NonNullable<typeof view> => view !== null
    );

    adminViews = {
      mainJudge: mainJudgeUser
        ? { name: mainJudgeUser.name, email: mainJudgeUser.email }
        : null,
      filterJudges,
    };
  }

  return (
    <DashboardSessionProvider>
      <DashboardGate
        role={user.role}
        userName={user.name}
        userEmail={user.email}
        entrantData={entrantData}
        subJudgeData={subJudgeData}
        judgeData={judgeData}
        adminViews={adminViews}
        judgingCompetitionId={judgingCompetitionId}
        judgingCompetitions={judging?.competitions ?? []}
      />
    </DashboardSessionProvider>
  );
}
