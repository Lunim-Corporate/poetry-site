import { NextResponse } from "next/server";

import { requestPasswordReset } from "@/lib/passwordReset";
import { forgotPasswordSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

const SENT_MESSAGE =
  "If an account exists for that email address, we've sent a password reset link.";

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const result = forgotPasswordSchema.safeParse(body);

  if (!result.success) {
    return NextResponse.json(
      {
        success: false,
        message:
          result.error.flatten().fieldErrors.email?.[0] ??
          "Please enter a valid email address.",
      },
      { status: 400 }
    );
  }

  try {
    await requestPasswordReset(result.data.email);
  } catch (error) {
    console.error("[forgot-password] Failed to issue reset:", error);
    return NextResponse.json(
      {
        success: false,
        message: "We couldn't send a reset email just now. Please try again.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, message: SENT_MESSAGE });
}
