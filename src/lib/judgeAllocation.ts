import type { Prisma } from "@prisma/client";


import { prisma } from "./prisma";


import { selectJudgeForSubmission } from "./judgeAssignment";

export async function getNextJudge(
  tx: Prisma.TransactionClient,
  competitionId: string
) {
  const config = await tx.competition.findUniqueOrThrow({
    where: { id: competitionId },
    select: { booksPerRound: true, maxBooksPerBucket: true },
  });

  // Retrieve filter judges that are in the assignment rotation.
  const filterJudges = await tx.judgeProfile.findMany({
    where: {
      assignmentOrder: { not: null },
      user: {
        role: "SUBJUDGE",
      },
    },
    orderBy: {
      assignmentOrder: "asc",
    },
    select: {
      id: true,
      assignmentOrder: true,
    },
  });

  // Retrieve the head judge.
  const headJudges = await tx.judgeProfile.findMany({
    where: {
      user: {
        role: "JUDGE",
      },
    },
    select: {
      id: true,
    },
  });

  if (headJudges.length !== 1) {
    throw new Error(
      "Exactly one head judge must be configured."
    );
  }

  // Count the books already assigned to each filter judge.
  const allocations = await Promise.all(
    filterJudges.map(async (judge) => {
      const assignedBookCount = await tx.book.count({
        where: {
          submission: {
            competitionId,
            assignedJudgeId: judge.id,
          },
        },
      });

      return {
        id: judge.id,
        // Queried with assignmentOrder not null above.
        assignmentOrder: judge.assignmentOrder as number,
        assignedBookCount,
      };
    })
  );

  // Use the previously tested allocation algorithm.
  return selectJudgeForSubmission(
    allocations,
    headJudges[0].id,
    config
  );
}


export async function assignJudgeToSubmission(
  submissionId: string
) {
  return prisma.$transaction(
    async (tx) => {
      // Retrieve the submission and its competition.
      const submission = await tx.submission.findUnique({
        where: {
          id: submissionId,
        },
        select: {
          id: true,
          competitionId: true,
        },
      });

      if (!submission) {
        throw new Error("Submission not found.");
      }

      // Lock the competition for the duration of this transaction.
      const lockedCompetition = await tx.$queryRaw<
        { id: string }[]
      >`
        SELECT id
        FROM competitions
        WHERE id = ${submission.competitionId}::uuid
        FOR UPDATE
      `;

      if (lockedCompetition.length !== 1) {
        throw new Error("Competition not found.");
      }

      // Retrieve the latest assignment after acquiring the lock.
      const currentSubmission = await tx.submission.findUnique({
        where: {
          id: submissionId,
        },
        select: {
          assignedJudgeId: true,
          _count: {
            select: {
              books: true,
            },
          },
        },
      });

      if (!currentSubmission) {
        throw new Error("Submission not found.");
      }

      // Prevent repeated assignment of the same submission.
      if (currentSubmission.assignedJudgeId) {
        return {
          submissionId,
          judgeId: currentSubmission.assignedJudgeId,
          alreadyAssigned: true,
        };
      }

      if (currentSubmission._count.books === 0) {
        throw new Error("Submission contains no books.");
      }

      // Determine the next judge using the latest book counts.
      const allocation = await getNextJudge(
        tx,
        submission.competitionId
      );

      // Assign the entire submission to the selected judge.
      await tx.submission.update({
        where: {
          id: submissionId,
        },
        data: {
          assignedJudgeId: allocation.judgeId,
        },
      });

      return {
        submissionId,
        judgeId: allocation.judgeId,
        alreadyAssigned: false,
      };
    },
    {
      isolationLevel: "ReadCommitted",
      maxWait: 5000,
      timeout: 15000,
    }
  );
}