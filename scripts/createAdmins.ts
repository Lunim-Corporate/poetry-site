import "dotenv/config";

import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

import { ask, describeDatabase, isValidPassword } from "./lib/prompt";

const ADMINS = [
  {
    name: "Pete Francomb",
    email: "pete@tabb.cc",
    phoneNumber: "07717 826274",
  },
  {
    name: "Dave Lewis",
    email: "djlewis1966@yahoo.co.uk",
    phoneNumber: "+44 7890 888585",
  },
];

const prisma = new PrismaClient();

async function main() {
  const admins = ADMINS.map((admin) => ({
    ...admin,
    email: admin.email.trim().toLowerCase(),
  }));
  const emails = admins.map((admin) => admin.email);

  console.log(`Target database: ${describeDatabase()}`);
  for (const admin of admins) {
    console.log(`  ${admin.name} <${admin.email}>`);
  }

  const existingUsers = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { email: true, role: true },
  });

  const wrongRole = existingUsers.filter((user) => user.role !== "ADMIN");
  if (wrongRole.length > 0) {
    throw new Error(
      "These emails already belong to non-admin accounts, so nothing was changed:\n" +
        wrongRole.map((user) => `  ${user.email} (${user.role})`).join("\n")
    );
  }

  const existingEmails = new Set(existingUsers.map((user) => user.email));
  const passwords = new Map<string, string | null>();

  for (const admin of admins) {
    const exists = existingEmails.has(admin.email);
    const hint = exists ? " (blank keeps current)" : "";

    for (;;) {
      const password = await ask(`Paste password for ${admin.name}${hint} (hidden): `, {
        hidden: true,
      });

      if (exists && password === "") {
        passwords.set(admin.email, null);
        break;
      }
      if (isValidPassword(password)) {
        passwords.set(admin.email, password);
        break;
      }
      console.log("Password must be 8–72 characters. Try again.");
    }
  }

  const confirm = await ask(`Type "yes" to write ${admins.length} admins to ${describeDatabase()}: `);
  if (confirm.trim().toLowerCase() !== "yes") {
    console.log("Cancelled. Nothing was written.");
    return;
  }

  const passwordHashes = new Map<string, string | null>();
  for (const [email, password] of passwords) {
    passwordHashes.set(email, password === null ? null : await hash(password, 12));
  }

  await prisma.$transaction(async (tx) => {
    for (const admin of admins) {
      const passwordHash = passwordHashes.get(admin.email) ?? null;

      await tx.user.upsert({
        where: { email: admin.email },
        update: {
          name: admin.name,
          phoneNumber: admin.phoneNumber,
          role: "ADMIN",
          isGhost: false,
          ...(passwordHash ? { passwordHash } : {}),
        },
        create: {
          name: admin.name,
          email: admin.email,
          phoneNumber: admin.phoneNumber,
          passwordHash,
          role: "ADMIN",
        },
      });
    }
  });

  console.log(`Done. ${admins.length} admins are ready to log in.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
