import { prisma } from "@/lib/prisma";

/** Latest "Poetic Poems" competition row (entry window dates). */
export async function getPoeticPoemsCompetition() {
  return prisma.competition.findFirst({
    where: {
      name: {
        equals: "Poetic Poems",
        mode: "insensitive",
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}
