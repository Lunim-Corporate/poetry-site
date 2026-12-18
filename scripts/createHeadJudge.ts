import "dotenv/config";

import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

import { ask, describeDatabase, isValidPassword } from "./lib/prompt";

const HEAD_JUDGE = {
  name: "Rae Howells",
  email: "raehowells@gmail.com",
  phoneNumber: "07974376631",
  title: "Head Judge",
  address: [
    "Killay Fawr Farmhouse",
    "Gower Rd",
    "Upper Killay",
    "Swansea",
    "SA2 7DP",
    "United Kingdom",
  ].join("\n"),
};

const prisma = new PrismaClient();

async function main() {
  const email = HEAD_JUDGE.email.trim().toLowerCase();

  console.log(`Target database: ${describeDatabase()}`);
  console.log(`Head judge:      ${HEAD_JUDGE.name} <${email}>`);

  const otherHeadJudge = await prisma.user.findFirst({
    where: { role: "JUDGE", email: { not: email } },
    select: { name: true, email: true },
  });

  if (otherHeadJudge) {
    throw new Error(
      `Another head judge already exists (${otherHeadJudge.name} <${otherHeadJudge.email}>). ` +
        "Judge allocation requires exactly one, so change or remove that user first."
    );
  }

  const password = await ask("Paste password (hidden): ", { hidden: true });

  if (!isValidPassword(password)) {
    throw new Error("Password must be 8–72 characters.");
  }

  const confirm = await ask(`Type "yes" to write to ${describeDatabase()}: `);
  if (confirm.trim().toLowerCase() !== "yes") {
    console.log("Cancelled. Nothing was written.");
    return;
  }

  const passwordHash = await hash(password, 12);

  const user = await prisma.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { email },
      update: {
        name: HEAD_JUDGE.name,
        phoneNumber: HEAD_JUDGE.phoneNumber,
        passwordHash,
        role: "JUDGE",
        isGhost: false,
      },
      create: {
        name: HEAD_JUDGE.name,
        email,
        phoneNumber: HEAD_JUDGE.phoneNumber,
        passwordHash,
        role: "JUDGE",
      },
    });

    await tx.judgeProfile.upsert({
      where: { userId: user.id },
      update: {
        title: HEAD_JUDGE.title,
        address: HEAD_JUDGE.address,
        assignmentOrder: null,
      },
      create: {
        userId: user.id,
        title: HEAD_JUDGE.title,
        address: HEAD_JUDGE.address,
        assignmentOrder: null,
      },
    });

    return user;
  });

  console.log(`Done. Head judge ${user.name} <${user.email}> (id ${user.id}) is ready to log in.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
