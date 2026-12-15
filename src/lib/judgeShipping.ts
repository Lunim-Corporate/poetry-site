import { prisma } from "./prisma";
import type { EmailEntry } from "./email";

export type JudgeShippingAddress = EmailEntry["shipping"];

export function formatJudgeShippingAddress(
  name: string,
  address: string
): JudgeShippingAddress | null {
  const recipientName = name.trim();

  const lines = address
    .split(/\r?\n/)
    .map((line) => line.trim());

  // Require a recipient and at least four address lines.
  if (
    !recipientName ||
    lines.length < 4 ||
    lines.some((line) => !line)
  ) {
    return null;
  }

  const country = lines[lines.length - 1];
  const postcode = lines[lines.length - 2];
  const town = lines[lines.length - 3];

  const street = lines
    .slice(0, -3)
    .join("\n");

  return {
    name: recipientName,
    street,
    town,
    postcode,
    country,
  };
}

export async function getAssignedJudgeShipping(
  submissionId: string
) {
  const submission = await prisma.submission.findUnique({
    where: {
      id: submissionId,
    },
    select: {
      assignedJudge: {
        select: {
          id: true,
          address: true,
          user: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });

  if (!submission?.assignedJudge) {
    return null;
  }

  const judge = submission.assignedJudge;

  const shipping = formatJudgeShippingAddress(
    judge.user.name,
    judge.address
  );

  if (!shipping) {
    return null;
  }

  return {
    judgeId: judge.id,
    shipping,
  };
}