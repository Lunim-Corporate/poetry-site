import { NextResponse } from "next/server";

import { auth } from "@/auth";

export const runtime = "nodejs";

/**
 * After /api/auth/confirm-email sets the session, route by prior entries.
 * Implemented as a Route Handler so we don't depend on a full RSC page render
 * just to read the session and redirect.
 */
export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/account", request.url));
  }

  const dest = session.user.hasSubmissions
    ? "/dashboard?toast=account-confirmed-dashboard"
    : "/?toast=account-confirmed";

  return NextResponse.redirect(new URL(dest, request.url));
}
