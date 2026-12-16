import { NextResponse } from "next/server";

import { auth } from "@/auth";

export const runtime = "nodejs";

/**
 * After /api/auth/confirm-email sets the session, send the user to the dashboard.
 */
export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/account", request.url));
  }

  return NextResponse.redirect(
    new URL("/dashboard?toast=account-confirmed-dashboard", request.url)
  );
}
