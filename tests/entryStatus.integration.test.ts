import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);

test("database-backed entry status service", async (t) => {
  const databaseUrl = new URL(process.env.DATABASE_URL!);

  // Prevent accidental execution against a remote database.
  assert.equal(databaseUrl.hostname, "localhost");
  assert.equal(databaseUrl.pathname, "/poetry_site");

  const { prisma } = await import("../src/lib/prisma");

  const { getEntryStatus } = await import(
    "../src/lib/entryStatus"
  );

  const { POST } = await import(
    "../src/app/api/entry-status/route"
  );

  const {
    createGuestCheckoutAccess,
    getCheckoutAccessCookieName,
  } = await import("../src/lib/checkoutAccess");

  const { assignJudgeToSubmission } = await import(
    "../src/lib/judgeAllocation"
  );

  const runId = randomUUID();

  let competitionId: string | undefined;
  let entrantId: string | undefined;

  try {
    // Create an isolated test competition.
    const competition = await prisma.competition.create({
      data: {
        name: `Entry Status Test ${runId}`,
        startDate: new Date("2027-01-01"),
        endDate: new Date("2027-12-31"),
        entryFee: 40,
      },
    });

    competitionId = competition.id;

    // Create a temporary entrant.
    const entrant = await prisma.user.create({
      data: {
        name: "Entry Status Test Entrant",
        email: `entry-status-${runId}@example.com`,
        role: "ENTRANT",
      },
    });

    entrantId = entrant.id;

    // Create a temporary checkout without contacting Stripe.
    async function createCheckout(
      status: "PENDING" | "PAID",
      guest = false
    ) {
      const access = guest
        ? createGuestCheckoutAccess()
        : null;

      const checkout = await prisma.checkout.create({
        data: {
          userId: entrant.id,
          competitionId: competition.id,
          stripePaymentIntentId: `pi_test_${randomUUID()}`,
          entryToken: randomUUID(),
          bookTitles: ["Temporary Test Book"],
          expectedAmountPence: 4000,
          currency: "gbp",
          status,
          guestAccessTokenHash: access?.tokenHash ?? null,
          guestAccessExpiresAt: access?.expiresAt ?? null,
        },
      });

      return {
        ...checkout,
        guestToken: access?.token,
      };
    }

    // Create a submission linked to a temporary checkout.
    async function createSubmission(
      checkoutId: string,
      bookCount: number
    ) {
      return prisma.submission.create({
        data: {
          competitionId: competition.id,
          entrantId: entrant.id,
          checkoutId: checkoutId,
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
      });
    }

    // Simulate trusted authentication and cookie inputs.
    async function requestEntryStatus(
      paymentIntentId: string,
      authenticatedUserId?: string,
      cookies: Record<string, string> = {}
    ) {
      return getEntryStatus(paymentIntentId, {
        authenticatedUserId,
        getCookie: (name) => cookies[name],
      });
    }

    const notFoundResponse = {
      statusCode: 404,
      body: {
        ready: false,
        error: "Checkout not found.",
      },
    };

    // -----------------------------------------
    // Payment and judge assignment readiness
    // -----------------------------------------

    await t.test(
      "rejects an invalid PaymentIntent ID",
      async () => {
        const result = await requestEntryStatus(
          "invalid-id"
        );

        assert.equal(result.statusCode, 400);
        assert.equal(result.body.ready, false);
      }
    );

    await t.test(
      "returns 404 for a nonexistent checkout",
      async () => {
        const result = await requestEntryStatus(
          `pi_test_${randomUUID()}`
        );

        assert.deepEqual(result, notFoundResponse);
      }
    );

    await t.test(
      "returns not ready for a pending checkout",
      async () => {
        const checkout = await createCheckout("PENDING");

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          entrant.id
        );

        assert.equal(result.statusCode, 200);

        assert.deepEqual(result.body, {
          ready: false,
          status: "PENDING",
        });
      }
    );

    await t.test(
      "returns not ready for a paid checkout without a submission",
      async () => {
        const checkout = await createCheckout("PAID");

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          entrant.id
        );

        assert.equal(result.statusCode, 200);

        assert.deepEqual(result.body, {
          ready: false,
          status: "PAID",
        });
      }
    );

    await t.test(
      "returns not ready for a paid submission without books",
      async () => {
        const checkout = await createCheckout("PAID");

        await createSubmission(checkout.id, 0);

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          entrant.id
        );

        assert.equal(result.statusCode, 200);

        assert.deepEqual(result.body, {
          ready: false,
          status: "PAID",
        });
      }
    );

    await t.test(
      "returns not ready before judge assignment",
      async () => {
        const checkout = await createCheckout("PAID");

        await createSubmission(checkout.id, 1);

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          entrant.id
        );

        assert.equal(result.statusCode, 200);

        assert.deepEqual(result.body, {
          ready: false,
          status: "PAID",
        });
      }
    );

    await t.test(
      "becomes ready only after judge assignment",
      async () => {
        const checkout = await createCheckout("PAID");

        const submission = await createSubmission(
          checkout.id,
          1
        );

        const beforeAssignment = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          entrant.id
        );

        assert.equal(beforeAssignment.statusCode, 200);
        assert.equal(beforeAssignment.body.ready, false);

        const assignment = await assignJudgeToSubmission(
          submission.id
        );

        assert.ok(assignment.judgeId);

        const afterAssignment = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          entrant.id
        );

        assert.equal(afterAssignment.statusCode, 200);

        assert.deepEqual(afterAssignment.body, {
          ready: true,
          status: "PAID",
        });
      }
    );

    // -----------------------------------------
    // Checkout authorisation
    // -----------------------------------------

    await t.test(
      "allows an authenticated checkout owner",
      async () => {
        const checkout = await createCheckout("PENDING");

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          entrant.id
        );

        assert.equal(result.statusCode, 200);
      }
    );

    await t.test(
      "denies a different authenticated user",
      async () => {
        const checkout = await createCheckout("PAID");

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          randomUUID()
        );

        assert.deepEqual(result, notFoundResponse);
      }
    );

    await t.test(
      "allows a guest with a valid checkout cookie",
      async () => {
        const checkout = await createCheckout(
          "PENDING",
          true
        );

        const cookieName = getCheckoutAccessCookieName(
          checkout.id
        );

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          undefined,
          {
            [cookieName]: checkout.guestToken!,
          }
        );

        assert.equal(result.statusCode, 200);

        assert.deepEqual(result.body, {
          ready: false,
          status: "PENDING",
        });
      }
    );

    await t.test(
      "denies a guest without an access cookie",
      async () => {
        const checkout = await createCheckout(
          "PAID",
          true
        );

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!
        );

        assert.deepEqual(result, notFoundResponse);
      }
    );

    await t.test(
      "denies a guest with an incorrect token",
      async () => {
        const checkout = await createCheckout(
          "PAID",
          true
        );

        const cookieName = getCheckoutAccessCookieName(
          checkout.id
        );

        const incorrectAccess = createGuestCheckoutAccess();

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          undefined,
          {
            [cookieName]: incorrectAccess.token,
          }
        );

        assert.deepEqual(result, notFoundResponse);
      }
    );

    await t.test(
      "denies a guest with an expired token",
      async () => {
        const checkout = await createCheckout(
          "PAID",
          true
        );

        await prisma.checkout.update({
          where: {
            id: checkout.id,
          },
          data: {
            guestAccessExpiresAt: new Date(
              Date.now() - 1000
            ),
          },
        });

        const cookieName = getCheckoutAccessCookieName(
          checkout.id
        );

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          undefined,
          {
            [cookieName]: checkout.guestToken!,
          }
        );

        assert.deepEqual(result, notFoundResponse);
      }
    );

    await t.test(
      "denies a guest token belonging to another checkout",
      async () => {
        const first = await createCheckout("PAID", true);
        const second = await createCheckout("PAID", true);

        const cookieName = getCheckoutAccessCookieName(
          second.id
        );

        const result = await requestEntryStatus(
          second.stripePaymentIntentId!,
          undefined,
          {
            [cookieName]: first.guestToken!,
          }
        );

        assert.deepEqual(result, notFoundResponse);
      }
    );

    await t.test(
      "denies access to a historical checkout without guest credentials",
      async () => {
        const checkout = await createCheckout("PAID");

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!
        );

        assert.deepEqual(result, notFoundResponse);
      }
    );

    await t.test(
      "returns identical responses for nonexistent and unauthorised checkouts",
      async () => {
        const checkout = await createCheckout("PAID");

        const unauthorised = await requestEntryStatus(
          checkout.stripePaymentIntentId!
        );

        const nonexistent = await requestEntryStatus(
          `pi_test_${randomUUID()}`
        );

        assert.deepEqual(unauthorised, nonexistent);
        assert.deepEqual(unauthorised, notFoundResponse);
      }
    );

    await t.test(
      "allows an authorised guest to retrieve a fully processed entry",
      async () => {
        const checkout = await createCheckout(
          "PAID",
          true
        );

        const submission = await createSubmission(
          checkout.id,
          1
        );

        await assignJudgeToSubmission(submission.id);

        const cookieName = getCheckoutAccessCookieName(
          checkout.id
        );

        const result = await requestEntryStatus(
          checkout.stripePaymentIntentId!,
          undefined,
          {
            [cookieName]: checkout.guestToken!,
          }
        );

        assert.equal(result.statusCode, 200);

        assert.deepEqual(result.body, {
          ready: true,
          status: "PAID",
        });
      }
    );

    // -----------------------------------------
    // Direct payment status updates
    // -----------------------------------------

    await t.test(
      "rejects direct payment status updates through POST",
      async () => {
        const response = await POST();
        const body = await response.json();

        assert.equal(response.status, 410);

        assert.equal(
          body.error,
          "Payment status updates are handled by Stripe webhooks."
        );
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

          prisma.paymentFulfillment.deleteMany({
            where: {
              checkout: {
                competitionId,
              },
            },
          }),

          prisma.checkout.deleteMany({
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