"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function setJudgingCompetition(competitionId: string) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    throw new Error("You must be signed in.");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!user || user.role === "ENTRANT") {
    throw new Error("Only judges and admins can choose a competition.");
  }

  const competition = await prisma.competition.findUnique({
    where: { id: competitionId },
    select: { id: true },
  });

  if (!competition) {
    throw new Error("Competition not found.");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { judgingCompetitionId: competition.id },
  });

  revalidatePath("/dashboard");
}
