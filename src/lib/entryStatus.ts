import { prisma } from "./prisma";
import {
  canAccessCheckout,
  getCheckoutAccessCookieName,
} from "./checkoutAccess";

type EntryStatusAccess = {
  authenticatedUserId?: string;
  getCookie: (name: string) => string | undefined;
};

function checkoutNotFound() {
  return {
    statusCode: 404,
    body: {
      ready: false,
      error: "Checkout not found.",
    },
  };
}

/**
 * Retrieve entry readiness for an authorised checkout.
 */
export async function getEntryStatus(
  paymentIntentId: string | null,
  access: EntryStatusAccess,
) {
  // Validate the PaymentIntent ID.
  if (
    !paymentIntentId ||
    !paymentIntentId.startsWith("pi_") ||
    paymentIntentId.length > 255
  ) {
    return {
      statusCode: 400,
      body: {
        ready: false,
        error: "Invalid payment_intent_id.",
      },
    };
  }

  // Retrieve the checkout and submission details.
  const checkout = await prisma.pendingCheckout.findUnique({
    where: {
      stripePaymentIntentId: paymentIntentId,
    },
    select: {
      id: true,
      userId: true,
      guestAccessTokenHash: true,
      guestAccessExpiresAt: true,
      status: true,
      submission: {
        select: {
          id: true,
          assignedJudgeId: true,
          books: {
            select: {
              id: true,
            },
          },
        },
      },
    },
  });

  if (!checkout) {
    return checkoutNotFound();
  }

  // Retrieve the checkout-specific guest token.
  const guestToken = access.getCookie(
    getCheckoutAccessCookieName(checkout.id),
  );

  // Verify checkout authorisation.
  const authorised = canAccessCheckout(
    checkout,
    access.authenticatedUserId,
    guestToken,
  );

  if (!authorised) {
    return checkoutNotFound();
  }

  // Verify payment and judge assignment readiness.
  const ready =
    checkout.status === "PAID" &&
    Boolean(checkout.submission) &&
    (checkout.submission?.books.length ?? 0) > 0 &&
    Boolean(checkout.submission?.assignedJudgeId);

  return {
    statusCode: 200,
    body: {
      ready,
      status: checkout.status,
    },
  };
}