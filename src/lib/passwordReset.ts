import { randomBytes } from "crypto";
import { hash } from "bcryptjs";

import { sendPasswordResetEmail } from "@/lib/email";
import { getAppOrigin, hashConfirmationToken } from "@/lib/emailConfirmation";
import { prisma } from "@/lib/prisma";

const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_HOURS = TOKEN_TTL_MS / (60 * 60 * 1000);

export type PasswordResetTokenStatus = "valid" | "used" | "expired" | "missing";

/**
 * Email a reset link when the address belongs to a confirmed account with a
 * password. Unknown, ghost and password-less addresses get no email, and the
 * caller reports success either way so the form doesn't reveal which emails
 * have accounts.
 */
export async function requestPasswordReset(rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, isGhost: true, passwordHash: true },
  });

  if (!user || user.isGhost || !user.passwordHash) {
    return;
  }

  const rawToken = randomBytes(32).toString("hex");

  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashConfirmationToken(rawToken),
        expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
      },
    }),
  ]);

  await sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetUrl: `${getAppOrigin()}/account/reset-password?token=${encodeURIComponent(rawToken)}`,
  });
}

export async function getPasswordResetTokenStatus(
  rawToken: string
): Promise<PasswordResetTokenStatus> {
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashConfirmationToken(rawToken) },
    select: { usedAt: true, expiresAt: true },
  });

  if (!record) return "missing";
  if (record.usedAt) return "used";
  if (record.expiresAt.getTime() < Date.now()) return "expired";
  return "valid";
}

/**
 * Set a new password from a reset token. Returns the account email (so the
 * client can sign straight in), or null when the token is missing, expired
 * or already used.
 */
export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string
): Promise<{ email: string } | null> {
  const tokenHash = hashConfirmationToken(rawToken);
  const passwordHash = await hash(newPassword, 12);

  return prisma.$transaction(async (tx) => {
    const record = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, usedAt: true, expiresAt: true },
    });

    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      return null;
    }

    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (claimed.count !== 1) {
      return null;
    }

    const user = await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash },
      select: { email: true },
    });

    await tx.passwordResetToken.deleteMany({
      where: { userId: record.userId, usedAt: null },
    });

    return { email: user.email };
  });
}
