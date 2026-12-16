import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { hash } from "bcryptjs";

import { issueAccountConfirmation } from "@/lib/emailConfirmation";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

const EXISTING_ENTRANT_MESSAGE =
  "An entrant with that email address already exists. Please sign in.";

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

    const result = registerSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation failed",
          errors: result.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { name, email, password, phoneNumber } = result.data;
    const normalizedEmail = email.toLowerCase();
    const passwordHash = await hash(password, 12);

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        isGhost: true,
        passwordHash: true,
        role: true,
      },
    });

    // Existing real account (or ghost already claimed with a password).
    if (existingUser && (!existingUser.isGhost || existingUser.passwordHash)) {
      return NextResponse.json(
        { success: false, message: EXISTING_ENTRANT_MESSAGE },
        { status: 409 }
      );
    }

    let userId: string;

    // Ghost with prior checkout/entries: keep as ghost until email confirm.
    if (existingUser?.isGhost) {
      await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          name,
          phoneNumber: phoneNumber || null,
          role: "ENTRANT",
        },
      });
      userId = existingUser.id;
    } else {
      // New email: create a ghost account pending confirmation.
      const user = await prisma.user.create({
        data: {
          name,
          email: normalizedEmail,
          phoneNumber: phoneNumber || null,
          role: "ENTRANT",
          isGhost: true,
        },
        select: { id: true },
      });
      userId = user.id;
    }

    await issueAccountConfirmation({
      userId,
      email: normalizedEmail,
      name,
      pendingPasswordHash: passwordHash,
      phoneNumber,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Confirmation email sent",
        pendingConfirmation: true,
      },
      { status: existingUser ? 200 : 201 }
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { success: false, message: EXISTING_ENTRANT_MESSAGE },
        { status: 409 }
      );
    }

    console.error("Registration failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "An unexpected error occurred",
      },
      { status: 500 }
    );
  }
}
