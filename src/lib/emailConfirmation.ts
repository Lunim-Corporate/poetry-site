import { createHash, randomBytes } from "crypto";

import { prisma } from "@/lib/prisma";
import { sendAccountConfirmationEmail } from "@/lib/email";

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashConfirmationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function getAppOrigin(): string {
  const fromEnv =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();

  if (fromEnv) {
    return fromEnv.replace(/\/$/, "");
  }

  return "http://localhost:3000";
}

export async function createConfirmationToken(input: {
  userId: string;
  pendingPasswordHash: string;
  pendingName: string;
  pendingPhoneNumber?: string | null;
}): Promise<string> {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashConfirmationToken(rawToken);
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  await prisma.$transaction([
    prisma.emailConfirmationToken.deleteMany({
      where: {
        userId: input.userId,
        usedAt: null,
      },
    }),
    prisma.emailConfirmationToken.create({
      data: {
        userId: input.userId,
        tokenHash,
        pendingPasswordHash: input.pendingPasswordHash,
        pendingName: input.pendingName,
        pendingPhoneNumber: input.pendingPhoneNumber || null,
        expiresAt,
      },
    }),
  ]);

  return rawToken;
}

export async function issueAccountConfirmation(input: {
  userId: string;
  email: string;
  name: string;
  pendingPasswordHash: string;
  phoneNumber?: string | null;
}): Promise<void> {
  const rawToken = await createConfirmationToken({
    userId: input.userId,
    pendingPasswordHash: input.pendingPasswordHash,
    pendingName: input.name,
    pendingPhoneNumber: input.phoneNumber,
  });

  // Hit the API route directly so Auth.js can set the session cookie.
  // /account/confirm also forwards here for nicer links.
  const confirmUrl = `${getAppOrigin()}/api/auth/confirm-email?token=${encodeURIComponent(rawToken)}`;

  await sendAccountConfirmationEmail({
    to: input.email,
    name: input.name,
    confirmUrl,
  });
}

export type ConfirmEmailResult = {
  id: string;
  name: string;
  email: string;
  role: "ENTRANT" | "SUBJUDGE" | "JUDGE" | "ADMIN";
  hasSubmissions: boolean;
};

export type ConfirmationTokenStatus = "valid" | "used" | "expired" | "missing";

export async function getConfirmationTokenStatus(
  rawToken: string
): Promise<ConfirmationTokenStatus> {
  const tokenHash = hashConfirmationToken(rawToken);
  const record = await prisma.emailConfirmationToken.findUnique({
    where: { tokenHash },
    select: { usedAt: true, expiresAt: true },
  });

  if (!record) {
    return "missing";
  }

  if (record.usedAt) {
    return "used";
  }

  if (record.expiresAt.getTime() < Date.now()) {
    return "expired";
  }

  return "valid";
}

/**
 * Redeem a confirmation token: claim the ghost account and mark the token used.
 * Returns null when the token is missing, expired, or already used.
 */
export async function redeemConfirmationToken(
  rawToken: string
): Promise<ConfirmEmailResult | null> {
  const tokenHash = hashConfirmationToken(rawToken);

  return prisma.$transaction(async (tx) => {
    const record = await tx.emailConfirmationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            _count: { select: { submissions: true } },
          },
        },
      },
    });

    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      return null;
    }

    const claimed = await tx.emailConfirmationToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (claimed.count !== 1) {
      return null;
    }

    const user = await tx.user.update({
      where: { id: record.userId },
      data: {
        name: record.pendingName,
        passwordHash: record.pendingPasswordHash,
        phoneNumber: record.pendingPhoneNumber,
        isGhost: false,
        role: "ENTRANT",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    await tx.emailConfirmationToken.deleteMany({
      where: {
        userId: record.userId,
        usedAt: null,
        id: { not: record.id },
      },
    });

    return {
      ...user,
      hasSubmissions: record.user._count.submissions > 0,
    };
  });
}
