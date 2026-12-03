import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * Poll target for the enter wizard after Stripe confirms payment.
 * `ready` flips true only once the Stripe webhook has registered the
 * entry: checkout marked PAID with a submission and at least one book.
 */
export async function GET(request: NextRequest) {
  const paymentIntentId =
    request.nextUrl.searchParams.get("payment_intent_id") ??
    request.nextUrl.searchParams.get("paymentIntentId");

  if (
    !paymentIntentId ||
    !paymentIntentId.startsWith("pi_") ||
    paymentIntentId.length > 255
  ) {
    return NextResponse.json(
      { ready: false, error: "Invalid payment_intent_id." },
      { status: 400 },
    );
  }

  const checkout = await prisma.pendingCheckout.findUnique({
    where: { stripePaymentIntentId: paymentIntentId },
    select: {
      status: true,
      submission: {
        select: {
          id: true,
          books: { select: { id: true } },
        },
      },
    },
  });

  const ready =
    checkout?.status === "PAID" &&
    Boolean(checkout.submission) &&
    (checkout.submission?.books.length ?? 0) > 0;

  return NextResponse.json(
    { ready, status: checkout?.status ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST() {
  return NextResponse.json(
    {
      error: "Payment status updates are handled by Stripe webhooks.",
    },
    { status: 410 },
  );
}
