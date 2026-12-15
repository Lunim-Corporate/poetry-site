import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { getEntryStatus } from "@/lib/entryStatus";

export const runtime = "nodejs";

/**
 * Poll target for the enter wizard after Stripe confirms payment.
 *
 * Only authorised checkout owners or guests with a valid
 * checkout access token can retrieve payment status.
 */
export async function GET(request: NextRequest) {
  const paymentIntentId =
    request.nextUrl.searchParams.get("payment_intent_id") ??
    request.nextUrl.searchParams.get("paymentIntentId");

  const session = await auth();

  const result = await getEntryStatus(paymentIntentId, {
    authenticatedUserId: session?.user?.id,
    getCookie: (name) => request.cookies.get(name)?.value,
  });

  return NextResponse.json(result.body, {
    status: result.statusCode,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export async function POST() {
  return NextResponse.json(
    {
      error: "Payment status updates are handled by Stripe webhooks.",
    },
    { status: 410 },
  );
}