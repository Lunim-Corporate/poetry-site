import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { cookies } from "next/headers";
import { z } from "zod";

import { auth } from "@/auth";
import {
  canAccessCheckout,
  getCheckoutAccessCookieName,
} from "@/lib/checkoutAccess";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const claimGhostSchema = z.object({
  paymentIntentId: z
    .string()
    .trim()
    .startsWith("pi_")
    .max(255),
  password: z
    .string()
    .min(12, "Password must contain at least 12 characters")
    .max(72, "Password must not exceed 72 characters"),
});

/**
 * Convert a post-checkout ghost account into a real login
 * by setting a password. Authorised via the guest checkout
 * cookie (or an already-authenticated owner).
 */
export async function POST(request: Request) {
  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = claimGhostSchema.safeParse(body);

    if (!parsed.success) {
      const firstError = Object.values(
        parsed.error.flatten().fieldErrors
      )
        .flat()
        .find((message) => typeof message === "string");

      return NextResponse.json(
        {
          success: false,
          message:
            typeof firstError === "string"
              ? firstError
              : "Validation failed",
          errors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { paymentIntentId, password } = parsed.data;

    const checkout = await prisma.pendingCheckout.findUnique({
      where: { stripePaymentIntentId: paymentIntentId },
      select: {
        id: true,
        userId: true,
        guestAccessTokenHash: true,
        guestAccessExpiresAt: true,
        user: {
          select: {
            id: true,
            email: true,
            isGhost: true,
            passwordHash: true,
          },
        },
      },
    });

    if (!checkout) {
      return NextResponse.json(
        { success: false, message: "Checkout not found." },
        { status: 404 }
      );
    }

    const session = await auth();
    const cookieStore = await cookies();
    const guestToken = cookieStore.get(
      getCheckoutAccessCookieName(checkout.id)
    )?.value;

    if (
      !canAccessCheckout(
        checkout,
        session?.user?.id,
        guestToken
      )
    ) {
      return NextResponse.json(
        { success: false, message: "Checkout not found." },
        { status: 404 }
      );
    }

    if (!checkout.user.isGhost || checkout.user.passwordHash) {
      return NextResponse.json(
        {
          success: false,
          message:
            "An account already exists for this email. Please log in instead.",
        },
        { status: 409 }
      );
    }

    const passwordHash = await hash(password, 12);

    await prisma.user.update({
      where: { id: checkout.user.id },
      data: {
        passwordHash,
        isGhost: false,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Account created successfully",
      data: {
        email: checkout.user.email,
      },
    });
  } catch (error) {
    console.error("Ghost account claim failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "An unexpected error occurred",
      },
      { status: 500 }
    );
  }
}
