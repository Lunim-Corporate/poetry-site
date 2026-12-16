import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);

test("database-backed judge allocation", async (t) => {
  const databaseUrl = new URL(process.env.DATABASE_URL!);

  // Prevent accidental execution against a remote database.
  assert.equal(databaseUrl.hostname, "localhost");
  assert.equal(databaseUrl.pathname, "/poetry_site");

  assert.equal(process.env.BOOKS_PER_ROUND, "10");
  assert.equal(process.env.MAX_BOOKS_PER_BUCKET, "100");

  const { prisma } = await import("../src/lib/prisma");

  const { assignJudgeToSubmission } = await import(
    "../src/lib/judgeAllocation"
  );

  const { getAssignedJudgeShipping } = await import(
  "../src/lib/judgeShipping"
    );

  const runId = randomUUID();

  let competitionId: string | undefined;
  let entrantId: string | undefined;

  try {
    const judges = await prisma.judgeProfile.findMany({
      select: {
        id: true,
        assignmentOrder: true,
        user: {
          select: {
            email: true,
            role: true,
          },
        },
      },
    });

    const filterJudges = judges.filter(
      (judge) => judge.user.role === "SUBJUDGE"
    );

    const headJudges = judges.filter(
      (judge) => judge.user.role === "JUDGE"
    );

    assert.equal(filterJudges.length, 2);
    assert.equal(headJudges.length, 1);

    const judgeA = filterJudges.find(
      (judge) => judge.assignmentOrder === 1
    );

    const judgeB = filterJudges.find(
      (judge) => judge.assignmentOrder === 2
    );

    assert.ok(judgeA);
    assert.ok(judgeB);

    assert.equal(
      judgeA.user.email,
      "filterjudge.a@example.com"
    );

    assert.equal(
      judgeB.user.email,
      "filterjudge.b@example.com"
    );

    const headJudge = headJudges[0];

    assert.equal(
      headJudge.user.email,
      "judge@example.com"
    );

    // Create an isolated test competition.
    const competition = await prisma.competition.create({
      data: {
        name: `Judge Allocation Test ${runId}`,
        startDate: new Date("2027-01-01"),
        endDate: new Date("2027-12-31"),
        entryFee: 40,
      },
    });

    competitionId = competition.id;

    // Create a temporary entrant.
    const entrant = await prisma.user.create({
      data: {
        name: "Judge Allocation Test Entrant",
        email: `allocation-${runId}@example.com`,
        role: "ENTRANT",
      },
    });

    entrantId = entrant.id;

    async function createSubmission(bookCount: number) {
      return prisma.submission.create({
        data: {
          competitionId: competition.id,
          entrantId: entrant.id,
          reference: `TEST-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`,
          books: {
            create: Array.from(
              { length: bookCount },
              (_, index) => ({
                title: `Test Book ${index + 1}`,
                reference: String(index + 1),
                status: "SUBMITTED" as const,
              })
            ),
          },
        },
        include: {
          books: true,
        },
      });
    }

    async function countAssignedBooks(judgeId: string) {
      return prisma.book.count({
        where: {
          submission: {
            competitionId: competition.id,
            assignedJudgeId: judgeId,
          },
        },
      });
    }

    async function createAndAssign(
      bookCount: number,
      expectedJudgeId: string
    ) {
      const submission = await createSubmission(bookCount);

      const result = await assignJudgeToSubmission(
        submission.id
      );

      assert.equal(result.judgeId, expectedJudgeId);
      assert.equal(result.alreadyAssigned, false);

      const saved = await prisma.submission.findUniqueOrThrow({
        where: {
          id: submission.id,
        },
        include: {
          books: true,
        },
      });

      assert.equal(saved.assignedJudgeId, expectedJudgeId);
      assert.equal(saved.books.length, bookCount);

      return submission;
    }

    async function verifyJudgeShipping(
        submissionId: string,
        expectedJudgeId: string
        ) {
        const expectedAddresses = {
            [judgeA!.id]: {
            name: "Demo Filter Judge A",
            street: "10 Demo Street",
            town: "Coventry",
            postcode: "CV1 1AA",
            country: "United Kingdom",
            },
            [judgeB!.id]: {
            name: "Demo Filter Judge B",
            street: "20 Demo Street",
            town: "Birmingham",
            postcode: "B1 1AA",
            country: "United Kingdom",
            },
            [headJudge.id]: {
            name: "Demo Judge",
            street: "1 Demo Street",
            town: "London",
            postcode: "SW1A 1AA",
            country: "United Kingdom",
            },
        };

        const result = await getAssignedJudgeShipping(
            submissionId
        );

        assert.ok(expectedAddresses[expectedJudgeId]);

        assert.deepEqual(result, {
            judgeId: expectedJudgeId,
            shipping: expectedAddresses[expectedJudgeId],
        });
    }


    await t.test(
      "persists cumulative round-based assignments",
      async () => {
        const judgeASubmission = await createAndAssign(6,judgeA.id);

        assert.equal(await countAssignedBooks(judgeA.id), 6);

        await verifyJudgeShipping(judgeASubmission.id,judgeA.id);

        await createAndAssign(3, judgeA.id);
        assert.equal(await countAssignedBooks(judgeA.id), 9);

        await createAndAssign(3, judgeA.id);
        assert.equal(await countAssignedBooks(judgeA.id), 12);

        const judgeBSubmission = await createAndAssign(4,judgeB.id);

        assert.equal(await countAssignedBooks(judgeB.id), 4);

        await verifyJudgeShipping(judgeBSubmission.id,judgeB.id);

        await createAndAssign(6, judgeB.id);
        assert.equal(await countAssignedBooks(judgeB.id), 10);

        await createAndAssign(3, judgeA.id);
        assert.equal(await countAssignedBooks(judgeA.id), 15);
      }
    );

    await t.test(
      "retains the original judge on repeated assignment",
      async () => {
        const submission = await createAndAssign(
          4,
          judgeA.id
        );

        const repeated = await assignJudgeToSubmission(
          submission.id
        );

        assert.equal(repeated.judgeId, judgeA.id);
        assert.equal(repeated.alreadyAssigned, true);

        assert.equal(
          await countAssignedBooks(judgeA.id),
          19
        );
      }
    );

    await t.test(
      "handles concurrent submissions correctly",
      async () => {
        const first = await createSubmission(3);
        const second = await createSubmission(3);

        const results = await Promise.all([
          assignJudgeToSubmission(first.id),
          assignJudgeToSubmission(second.id),
        ]);

        assert.deepEqual(
          results.map((result) => result.judgeId).sort(),
          [judgeA.id, judgeB.id].sort()
        );

        assert.equal(
          await countAssignedBooks(judgeA.id),
          22
        );

        assert.equal(
          await countAssignedBooks(judgeB.id),
          13
        );
      }
    );

    await t.test(
      "handles concurrent requests for the same submission",
      async () => {
        const submission = await createSubmission(2);

        const results = await Promise.all([
          assignJudgeToSubmission(submission.id),
          assignJudgeToSubmission(submission.id),
        ]);

        assert.equal(results[0].judgeId, judgeB.id);
        assert.equal(results[1].judgeId, judgeB.id);

        assert.equal(
          results.filter(
            (result) => !result.alreadyAssigned
          ).length,
          1
        );

        assert.equal(
          await countAssignedBooks(judgeB.id),
          15
        );
      }
    );

    await t.test(
      "assigns to the head judge after filter judges are full",
      async () => {
        let iterations = 0;

        while (
          (await countAssignedBooks(judgeA.id)) < 100 ||
          (await countAssignedBooks(judgeB.id)) < 100
        ) {
          assert.ok(
            iterations++ < 100,
            "Allocation failed to reach maximum capacity."
          );

          const submission = await createSubmission(6);

          const result = await assignJudgeToSubmission(
            submission.id
          );

          assert.ok(
            [judgeA.id, judgeB.id].includes(result.judgeId)
          );
        }

        const judgeACount = await countAssignedBooks(judgeA.id);
        const judgeBCount = await countAssignedBooks(judgeB.id);

        assert.ok(judgeACount >= 100 && judgeACount <= 105);
        assert.ok(judgeBCount >= 100 && judgeBCount <= 105);

        const headJudgeSubmission = await createAndAssign(3,headJudge.id);

        await verifyJudgeShipping(headJudgeSubmission.id,headJudge.id);

        await createAndAssign(2, headJudge.id);

        assert.equal(await countAssignedBooks(headJudge.id), 5);

        assert.equal(
          await countAssignedBooks(judgeA.id),
          judgeACount
        );

        assert.equal(
          await countAssignedBooks(judgeB.id),
          judgeBCount
        );
      }
    );

    await t.test(
      "rejects submissions without books",
      async () => {
        const submission = await createSubmission(0);

        await assert.rejects(
          () => assignJudgeToSubmission(submission.id),
          /Submission contains no books/
        );

        const saved =
          await prisma.submission.findUniqueOrThrow({
            where: {
              id: submission.id,
            },
          });

        assert.equal(saved.assignedJudgeId, null);
      }
    );

    await t.test(
    "returns no shipping details for an unassigned submission",
    async () => {
        const submission = await createSubmission(2);

        const result = await getAssignedJudgeShipping(
        submission.id
        );

        assert.equal(result, null);
    }
    );

    await t.test(
    "returns no shipping details for a nonexistent submission",
    async () => {
        const result = await getAssignedJudgeShipping(
        randomUUID()
        );

        assert.equal(result, null);
    }
    );
  } finally {
    try {
      // Remove only records created by this test.
      if (competitionId) {
        await prisma.$transaction([
          prisma.book.deleteMany({
            where: {
              submission: {
                competitionId,
              },
            },
          }),

          prisma.submission.deleteMany({
            where: {
              competitionId,
            },
          }),

          prisma.competition.delete({
            where: {
              id: competitionId,
            },
          }),
        ]);
      }

      if (entrantId) {
        await prisma.user.delete({
          where: {
            id: entrantId,
          },
        });
      }

      console.log("Temporary test records removed.");
    } finally {
      await prisma.$disconnect();
    }
  }
});