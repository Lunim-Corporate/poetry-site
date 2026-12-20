import { NextResponse } from "next/server";

import { resetPasswordWithToken } from "@/lib/passwordReset";
import { resetPasswordSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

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

  const result = resetPasswordSchema.safeParse(body);

  if (!result.success) {
    const fieldErrors = result.error.flatten().fieldErrors;
    return NextResponse.json(
      {
        success: false,
        message:
          fieldErrors.password?.[0] ??
          fieldErrors.token?.[0] ??
          "Please check your new password.",
      },
      { status: 400 }
    );
  }

  try {
    const reset = await resetPasswordWithToken(
      result.data.token,
      result.data.password
    );

    if (!reset) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This password reset link is invalid, has expired or has already been used. Please request a new one.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, email: reset.email });
  } catch (error) {
    console.error("[reset-password] Failed to reset password:", error);
    return NextResponse.json(
      { success: false, message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
