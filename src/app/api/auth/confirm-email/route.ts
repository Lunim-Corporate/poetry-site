import { AuthError } from "next-auth";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { NextResponse } from "next/server";

import { signIn } from "@/auth";
import { getConfirmationTokenStatus } from "@/lib/emailConfirmation";

export const runtime = "nodejs";

function homeToast(request: Request, toast: string) {
  return NextResponse.redirect(new URL(`/?toast=${toast}`, request.url));
}

/**
 * Email confirmation link target. Redeems the token via the confirm-email
 * Auth.js provider (claims the ghost, sets the session cookie) then redirects.
 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim();

  if (!token) {
    return homeToast(request, "confirm-link-error");
  }

  const status = await getConfirmationTokenStatus(token);

  if (status === "used") {
    return homeToast(request, "confirm-link-used");
  }

  if (status === "missing" || status === "expired") {
    return homeToast(request, "confirm-link-error");
  }

  try {
    await signIn("confirm-email", {
      token,
      redirectTo: "/account/confirm/continue",
    });
  } catch (error) {
    if (isRedirectError(error)) {
      throw error;
    }

    // Race: another request may have consumed the token between the status
    // check and signIn.
    if (error instanceof AuthError) {
      const again = await getConfirmationTokenStatus(token);
      if (again === "used") {
        return homeToast(request, "confirm-link-used");
      }

      return homeToast(request, "confirm-link-error");
    }

    console.error("[confirm-email] Unexpected error:", error);
    return homeToast(request, "confirm-link-error");
  }

  return NextResponse.redirect(
    new URL("/account/confirm/continue", request.url)
  );
}
