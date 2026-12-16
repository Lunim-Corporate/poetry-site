
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { getCurrentCompetition } from "@/lib/competition";
import { formatJudgeShippingAddress } from "@/lib/judgeShipping";
import { prisma } from "@/lib/prisma";
import { getEntrantSubmissions } from "@/lib/queries/entrant";

import DashboardGate from "./DashboardGate";
import DashboardSessionProvider from "./DashboardSessionProvider";

import type { EntrantDashboardData } from "@/types/entrant-dashboard";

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

  if (user.role === "ENTRANT") {
    const [submissions, competition] = await Promise.all([
      getEntrantSubmissions(user.id),
      getCurrentCompetition(),
    ]);

    entrantData = {
      name: user.name,
      email: user.email,
      competitionName:
        competition?.name?.trim() || "Maya Poetry Book Awards",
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
          title: submission.title,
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
            qrCodeUrl: book.qrCodeUrl,
            prize: book.prize,
          })),
        };
      }),
    };
  }

  return (
    <DashboardSessionProvider>
      <DashboardGate
        role={user.role}
        entrantData={entrantData}
      />
    </DashboardSessionProvider>
  );
}
