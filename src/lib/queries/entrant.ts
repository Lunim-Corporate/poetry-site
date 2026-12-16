
import "server-only";

import { prisma } from "@/lib/prisma";

export async function getEntrantSubmissions(entrantId: string) {
  return prisma.submission.findMany({
    where: {
      entrantId,
    },
    select: {
      id: true,
      reference: true,
      createdAt: true,
      competition: {
        select: {
          id: true,
          name: true,
        },
      },
      assignedJudge: {
        select: {
          address: true,
          user: {
            select: {
              name: true,
            },
          },
        },
      },
      books: {
        select: {
          id: true,
          reference: true,
          title: true,
          status: true,
          createdAt: true,
          judgements: {
            where: { prizeId: { not: null } },
            select: {
              prize: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
            take: 1,
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}
