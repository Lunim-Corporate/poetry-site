import "dotenv/config";

import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

import { ask, describeDatabase, isValidPassword } from "./lib/prompt";

type SubJudge = {
  name: string;
  email: string;
  phoneNumber: string;
  address: string[];
};

// Listed in allocation order: the first subjudge gets assignmentOrder 1.
const SUBJUDGES: SubJudge[] = [
  {
    name: "Mike Jenkins",
    email: "mjenkins1927@gmail.com",
    phoneNumber: "07714219557",
    address: ["26 Andrews Close", "Heolgerrig", "Merthyr Tydfil", "CF48 1SS"],
  },
  {
    name: "Sheila Aldous",
    email: "sheilajosie.a@gmail.com",
    phoneNumber: "01626 873496 / 07510603106",
    address: ["Archbrook", "Teignharvey", "Devon", "TQ12 4RS"],
  },
  {
    name: "Mick Evans",
    email: "mickevans1952@gmail.com",
    phoneNumber: "07989 502259",
    address: ["Beehive", "Church St", "Llangadog", "SA19 9AA"],
  },
  {
    name: "David J Costello",
    email: "mailfordjc@gmail.com",
    phoneNumber: "07747632922",
    address: ["19 Chatsworth Avenue", "Wallasey", "Merseyside", "CH44 0AJ"],
  },
  {
    name: "Mark Lewis",
    email: "mj.lewis23@hotmail.com",
    phoneNumber: "07483294787",
    address: ["36 Park Avenue", "Kilgetty", "SA68 0UB"],
  },
  {
    name: "Rob McKain",
    email: "rmkainauthor@gmail.com",
    phoneNumber: "07758 773204",
    address: ["41 Howell Street", "Cilfynydd", "CF37 4NR"],
  },
];

const TITLE = "Filter Judge";
const COUNTRY = "United Kingdom";

const prisma = new PrismaClient();

async function main() {
  const subjudges = SUBJUDGES.map((subjudge, index) => ({
    ...subjudge,
    email: subjudge.email.trim().toLowerCase(),
    assignmentOrder: index + 1,
    address: [...subjudge.address, COUNTRY].join("\n"),
  }));
  const emails = subjudges.map((subjudge) => subjudge.email);

  console.log(`Target database: ${describeDatabase()}`);
  for (const subjudge of subjudges) {
    console.log(`  ${subjudge.assignmentOrder}. ${subjudge.name} <${subjudge.email}>`);
  }

  const existingUsers = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { email: true, role: true },
  });

  const wrongRole = existingUsers.filter((user) => user.role !== "SUBJUDGE");
  if (wrongRole.length > 0) {
    throw new Error(
      "These emails already belong to non-subjudge accounts, so nothing was changed:\n" +
        wrongRole.map((user) => `  ${user.email} (${user.role})`).join("\n")
    );
  }

  const otherSubJudges = await prisma.judgeProfile.findMany({
    where: {
      assignmentOrder: { not: null },
      user: { role: "SUBJUDGE", email: { notIn: emails } },
    },
    select: { assignmentOrder: true, user: { select: { name: true, email: true } } },
  });

  if (otherSubJudges.length > 0) {
    throw new Error(
      "Other subjudges are already in the allocation rotation, so nothing was changed:\n" +
        otherSubJudges
          .map((profile) => `  ${profile.assignmentOrder}. ${profile.user.name} <${profile.user.email}>`)
          .join("\n")
    );
  }

  const existingEmails = new Set(existingUsers.map((user) => user.email));
  const passwords = new Map<string, string | null>();

  for (const subjudge of subjudges) {
    const exists = existingEmails.has(subjudge.email);
    const hint = exists ? " (blank keeps current)" : "";

    for (;;) {
      const password = await ask(`Paste password for ${subjudge.name}${hint} (hidden): `, {
        hidden: true,
      });

      if (exists && password === "") {
        passwords.set(subjudge.email, null);
        break;
      }
      if (isValidPassword(password)) {
        passwords.set(subjudge.email, password);
        break;
      }
      console.log("Password must be 8–72 characters. Try again.");
    }
  }

  const confirm = await ask(`Type "yes" to write ${subjudges.length} subjudges to ${describeDatabase()}: `);
  if (confirm.trim().toLowerCase() !== "yes") {
    console.log("Cancelled. Nothing was written.");
    return;
  }

  const passwordHashes = new Map<string, string | null>();
  for (const [email, password] of passwords) {
    passwordHashes.set(email, password === null ? null : await hash(password, 12));
  }

  await prisma.$transaction(async (tx) => {
    // Clear existing orders first so reordering the list can't hit the unique constraint.
    await tx.judgeProfile.updateMany({
      where: { user: { email: { in: emails } } },
      data: { assignmentOrder: null },
    });

    for (const subjudge of subjudges) {
      const passwordHash = passwordHashes.get(subjudge.email) ?? null;

      const user = await tx.user.upsert({
        where: { email: subjudge.email },
        update: {
          name: subjudge.name,
          phoneNumber: subjudge.phoneNumber,
          role: "SUBJUDGE",
          isGhost: false,
          ...(passwordHash ? { passwordHash } : {}),
        },
        create: {
          name: subjudge.name,
          email: subjudge.email,
          phoneNumber: subjudge.phoneNumber,
          passwordHash,
          role: "SUBJUDGE",
        },
      });

      await tx.judgeProfile.upsert({
        where: { userId: user.id },
        update: {
          title: TITLE,
          address: subjudge.address,
          assignmentOrder: subjudge.assignmentOrder,
        },
        create: {
          userId: user.id,
          title: TITLE,
          address: subjudge.address,
          assignmentOrder: subjudge.assignmentOrder,
        },
      });
    }
  });

  console.log(`Done. ${subjudges.length} subjudges are ready to log in.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
