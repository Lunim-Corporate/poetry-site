import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "password123";

async function upsertUser(input: {
  email: string;
  name: string;
  role: Role;
  phoneNumber?: string;
  passwordHash: string;
}) {
  return prisma.user.upsert({
    where: { email: input.email },
    update: {
      name: input.name,
      role: input.role,
      phoneNumber: input.phoneNumber ?? null,
      passwordHash: input.passwordHash,
    },
    create: {
      email: input.email,
      name: input.name,
      role: input.role,
      phoneNumber: input.phoneNumber ?? null,
      passwordHash: input.passwordHash,
    },
  });
}

async function main() {
  const passwordHash = await hash(DEMO_PASSWORD, 12);

  const competition = await prisma.competition.upsert({
    where: { id: "00000000-0000-4000-8000-000000000001" },
    update: {
      name: "Poetic Poems",
      description: "Local development seed for the Maya Poetry Book Awards.",
      startDate: new Date("2027-01-01"),
      endDate: new Date("2027-06-27"),
      entryFee: 40,
    },
    create: {
      id: "00000000-0000-4000-8000-000000000001",
      name: "Poetic Poems",
      description: "Local development seed for the Maya Poetry Book Awards.",
      startDate: new Date("2027-01-01"),
      endDate: new Date("2027-06-27"),
      entryFee: 40,
    },
  });

  const prizes = [
    {
      name: "Winner",
      description: "Overall winner of the competition.",
      displayOrder: 1,
    },
    {
      name: "Runner-up",
      description: "Second place.",
      displayOrder: 2,
    },
    {
      name: "Third place",
      description: "Third place.",
      displayOrder: 3,
    },
  ];

  for (const prize of prizes) {
    await prisma.prize.upsert({
      where: { name: prize.name },
      update: {
        description: prize.description,
        displayOrder: prize.displayOrder,
      },
      create: prize,
    });
  }

  const admin = await upsertUser({
    email: "admin@example.com",
    name: "Demo Admin",
    role: "ADMIN",
    passwordHash,
  });

  const judge = await upsertUser({
    email: "judge@example.com",
    name: "Demo Judge",
    role: "JUDGE",
    passwordHash,
  });

  await prisma.judgeProfile.upsert({
    where: { userId: judge.id },
    update: {
      title: "Head Judge",
      address: "1 Demo Street\nLondon\nSW1A 1AA\nUnited Kingdom",
      assignmentOrder: null,
    },
    create: {
      userId: judge.id,
      title: "Head Judge",
      address: "1 Demo Street\nLondon\nSW1A 1AA\nUnited Kingdom",
      assignmentOrder: null,
    },
  });

  const filterJudges = [
    {
      email: "filterjudge.a@example.com",
      name: "Demo Filter Judge A",
      title: "Filter Judge",
      address: "10 Demo Street\nCoventry\nCV1 1AA\nUnited Kingdom",
      assignmentOrder: 1,
    },
    {
      email: "filterjudge.b@example.com",
      name: "Demo Filter Judge B",
      title: "Filter Judge",
      address: "20 Demo Street\nBirmingham\nB1 1AA\nUnited Kingdom",
      assignmentOrder: 2,
    },
  ];

  for (const filterJudge of filterJudges) {
    const user = await upsertUser({
      email: filterJudge.email,
      name: filterJudge.name,
      role: "SUBJUDGE",
      passwordHash,
    });

    await prisma.judgeProfile.upsert({
      where: { userId: user.id },
      update: {
        title: filterJudge.title,
        address: filterJudge.address,
        assignmentOrder: filterJudge.assignmentOrder,
      },
      create: {
        userId: user.id,
        title: filterJudge.title,
        address: filterJudge.address,
        assignmentOrder: filterJudge.assignmentOrder,
      },
    });
  }

  const entrant = await upsertUser({
    email: "entrant@example.com",
    name: "Demo Entrant",
    role: "ENTRANT",
    phoneNumber: "+447700900123",
    passwordHash,
  });

  const existingSubmission = await prisma.submission.findFirst({
    where: {
      competitionId: competition.id,
      entrantId: entrant.id,
      title: "Riverlight",
    },
    include: { books: true },
  });

  if (!existingSubmission) {
    await prisma.submission.create({
      data: {
        competitionId: competition.id,
        entrantId: entrant.id,
        title: "Riverlight",
        books: {
          create: {
            reference: "DEMO-0001",
            title: "Riverlight",
            status: "SUB_RECEIVED",
          },
        },
      },
    });
  }

  console.log("Seeded local development data:");
  console.log(`  competition: ${competition.name} (${competition.id})`);
  console.log(`  window: ${competition.startDate.toISOString().slice(0, 10)} → ${competition.endDate.toISOString().slice(0, 10)}`);
  console.log("  users (password: password123):");
  console.log(`    ${admin.email} (${admin.role})`);
  console.log(`    ${judge.email} (${judge.role})`);

  for (const filterJudge of filterJudges) {
    console.log(
      `    ${filterJudge.email} (SUBJUDGE) - Assignment order: ${filterJudge.assignmentOrder}`
    );
  }

  console.log(`    ${entrant.email} (${entrant.role})`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
