import "server-only";

import { prisma } from "@/lib/prisma";
import type {
  JudgeDashboardData,
  SubJudgeSubmissionStatus,
} from "@/types/judge-dashboard";

function statusFromSelection(
  selectionStatus: "FORWARDED" | "POSTED" | undefined
): SubJudgeSubmissionStatus {
  if (selectionStatus === "POSTED") return "posted";
  if (selectionStatus === "FORWARDED") return "selected";
  return "pending";
}

export async function getJudgeDashboardData(): Promise<JudgeDashboardData> {
  const subJudges = await prisma.judgeProfile.findMany({
    where: {
      user: { role: "SUBJUDGE" },
    },
    select: {
      id: true,
      assignmentOrder: true,
      user: {
        select: { name: true },
      },
      selections: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true },
      },
    },
    orderBy: [{ assignmentOrder: "asc" }, { createdAt: "asc" }],
  });

  return {
    subJudges: subJudges.map((judge) => ({
      id: judge.id,
      name: judge.user.name,
      status: statusFromSelection(judge.selections[0]?.status),
    })),
  };
}
