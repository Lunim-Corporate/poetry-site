import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "password123";

/** Submission createdAt values spaced one calendar day apart (oldest first). */
function submissionDateAtIndex(index: number): Date {
  const date = new Date();
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - index);
  return date;
}

const SEED_PRICE_SINGLE_GBP = 40;
const SEED_PRICE_MULTIPLE_GBP = 35;

function expectedAmountPenceForBookCount(bookCount: number): number {
  const count = Math.max(bookCount, 1);
  const totalGBP =
    count === 1 ? SEED_PRICE_SINGLE_GBP : SEED_PRICE_MULTIPLE_GBP * count;
  return Math.round(totalGBP * 100);
}

async function ensureSubmissionCheckout(submission: {
  id: string;
  entrantId: string;
  competitionId: string;
  checkoutId: string | null;
  reference: string;
  books: { title: string }[];
}) {
  const bookTitles = submission.books.map((book) => book.title);
  const expectedAmountPence = expectedAmountPenceForBookCount(bookTitles.length);

  if (submission.checkoutId) {
    await prisma.checkout.update({
      where: { id: submission.checkoutId },
      data: {
        userId: submission.entrantId,
        competitionId: submission.competitionId,
        bookTitles,
        expectedAmountPence,
        currency: "gbp",
        status: "PAID",
      },
    });
    return;
  }

  const checkout = await prisma.checkout.create({
    data: {
      userId: submission.entrantId,
      competitionId: submission.competitionId,
      entryToken: `seed-${submission.reference}`,
      stripePaymentIntentId: `seed_pi_${submission.reference}`,
      bookTitles,
      expectedAmountPence,
      currency: "gbp",
      status: "PAID",
    },
  });

  await prisma.submission.update({
    where: { id: submission.id },
    data: { checkoutId: checkout.id },
  });
}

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

function envFlag(name: string): string {
  return process.env[name]?.trim().toLowerCase() ?? "";
}

/**
 * Destructive truncate + demo data. Never run against production.
 * Requires ALLOW_DESTRUCTIVE_DB_SEED=true even in local/dev.
 */
function assertDestructiveSeedAllowed() {
  const nodeEnv = envFlag("NODE_ENV");
  const netlifyContext = envFlag("CONTEXT");
  const vercelEnv = envFlag("VERCEL_ENV");

  if (
    nodeEnv === "production" ||
    netlifyContext === "production" ||
    vercelEnv === "production"
  ) {
    throw new Error(
      "Refusing to run prisma/seed.ts in a production environment (NODE_ENV / CONTEXT / VERCEL_ENV)."
    );
  }

  if (envFlag("ALLOW_DESTRUCTIVE_DB_SEED") !== "true") {
    throw new Error(
      "Refusing to run prisma/seed.ts: set ALLOW_DESTRUCTIVE_DB_SEED=true in your local env to confirm this wipe-and-seed is intentional."
    );
  }
}

/** Wipe all app tables so seed always starts from an empty database. */
async function clearAllTables() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "judgements",
      "selections",
      "books",
      "submissions",
      "payment_fulfillments",
      "checkouts",
      "entry_fees",
      "email_confirmation_tokens",
      "judge_profiles",
      "prizes",
      "competitions",
      "users"
    RESTART IDENTITY CASCADE
  `);
}

async function main() {
  assertDestructiveSeedAllowed();
  await clearAllTables();

  const passwordHash = await hash(DEMO_PASSWORD, 12);

  const competition = await prisma.competition.upsert({
    where: { id: "00000000-0000-4000-8000-000000000001" },
    update: {
      name: "Poetic Poems",
      startDate: new Date("2027-01-01"),
      endDate: new Date("2027-06-27"),
    },
    create: {
      id: "00000000-0000-4000-8000-000000000001",
      name: "Poetic Poems",
      startDate: new Date("2027-01-01"),
      endDate: new Date("2027-06-27"),
    },
  });

  // Empty follow-up competition so judges get the "Competition being judged" dropdown.
  const nextCompetition = await prisma.competition.upsert({
    where: { id: "00000000-0000-4000-8000-000000000002" },
    update: {
      name: "Poetic Poems 2028",
      startDate: new Date("2028-01-01"),
      endDate: new Date("2028-06-27"),
    },
    create: {
      id: "00000000-0000-4000-8000-000000000002",
      name: "Poetic Poems 2028",
      startDate: new Date("2028-01-01"),
      endDate: new Date("2028-06-27"),
    },
  });

  // Entry fee windows. Multi-book = single × (35/40), matching Standard £40 / £35.
  // Final to_date uses 30 Jun — June has no 31st.
  const MULTI_BOOK_RATIO = 35 / 40;
  const entryFees = [
    {
      name: "Super Early",
      feeSingleBook: 30,
      fromDate: new Date("2027-01-04"),
      toDate: new Date("2027-01-31"),
      isDefault: false,
    },
    {
      name: "Early Bird",
      feeSingleBook: 35,
      fromDate: new Date("2027-02-01"),
      toDate: new Date("2027-03-31"),
      isDefault: false,
    },
    {
      name: "Standard",
      feeSingleBook: 40,
      fromDate: new Date("2027-04-01"),
      toDate: new Date("2027-05-31"),
      isDefault: true,
    },
    {
      name: "Final",
      feeSingleBook: 45,
      fromDate: new Date("2027-06-01"),
      toDate: new Date("2027-06-30"),
      isDefault: false,
    },
  ] as const;

  for (const fee of entryFees) {
    const feeMultipleBooks = Math.round(
      fee.feeSingleBook * MULTI_BOOK_RATIO
    );
    await prisma.entryFee.upsert({
      where: {
        competitionId_name: {
          competitionId: competition.id,
          name: fee.name,
        },
      },
      update: {
        feeSingleBook: fee.feeSingleBook,
        feeMultipleBooks,
        fromDate: fee.fromDate,
        toDate: fee.toDate,
        isDefault: fee.isDefault,
      },
      create: {
        competitionId: competition.id,
        name: fee.name,
        feeSingleBook: fee.feeSingleBook,
        feeMultipleBooks,
        fromDate: fee.fromDate,
        toDate: fee.toDate,
        isDefault: fee.isDefault,
      },
    });
  }

  const prizes = [
    {
      name: "First Prize",
      quantity: 1,
      displayOrder: 1,
      prizeType: "WINNER",
    },
    {
      name: "Second Prize",
      quantity: 1,
      displayOrder: 2,
      prizeType: "WINNER",
    },
    {
      name: "Third Prize",
      quantity: 1,
      displayOrder: 3,
      prizeType: "WINNER",
    },
    {
      name: "Runner-Up",
      quantity: 5,
      displayOrder: 4,
      prizeType: "WINNER",
    },
    {
      name: "Shortlist",
      quantity: 10,
      displayOrder: 5,
      prizeType: "SHORTLIST",
    },
    {
      name: "Longlist",
      quantity: 25,
      displayOrder: 6,
      prizeType: "LONGLIST",
    },
  ] as const;

  // Rename legacy "Runner Up" → "Runner-Up" when only the old name exists.
  const legacyRunnerUp = await prisma.prize.findUnique({
    where: { name: "Runner Up" },
  });
  const runnerUpPrize = await prisma.prize.findUnique({
    where: { name: "Runner-Up" },
  });
  if (legacyRunnerUp && !runnerUpPrize) {
    await prisma.prize.update({
      where: { name: "Runner Up" },
      data: { name: "Runner-Up" },
    });
  } else if (legacyRunnerUp && runnerUpPrize) {
    await prisma.prize.delete({ where: { name: "Runner Up" } });
  }

  for (const prize of prizes) {
    await prisma.prize.upsert({
      where: { name: prize.name },
      update: {
        quantity: prize.quantity,
        displayOrder: prize.displayOrder,
        prizeType: prize.prizeType,
      },
      create: prize,
    });
  }

  // Prizes ⊂ Shortlist ⊂ Longlist: child awards consume ancestor capacity.
  const longlistPrize = await prisma.prize.findUniqueOrThrow({
    where: { name: "Longlist" },
  });
  const shortlistPrize = await prisma.prize.findUniqueOrThrow({
    where: { name: "Shortlist" },
  });
  await prisma.prize.update({
    where: { name: "Longlist" },
    data: { parentPrizeId: null },
  });
  await prisma.prize.update({
    where: { name: "Shortlist" },
    data: { parentPrizeId: longlistPrize.id },
  });
  for (const name of [
    "First Prize",
    "Second Prize",
    "Third Prize",
    "Runner-Up",
  ] as const) {
    await prisma.prize.update({
      where: { name },
      data: { parentPrizeId: shortlistPrize.id },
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

  const filterJudgeProfiles: { email: string; profileId: string }[] = [];

  for (const filterJudge of filterJudges) {
    const user = await upsertUser({
      email: filterJudge.email,
      name: filterJudge.name,
      role: "SUBJUDGE",
      passwordHash,
    });

    const profile = await prisma.judgeProfile.upsert({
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

    filterJudgeProfiles.push({
      email: filterJudge.email,
      profileId: profile.id,
    });
  }

  const filterJudgeAProfileId = filterJudgeProfiles[0]?.profileId;
  const filterJudgeBProfileId = filterJudgeProfiles[1]?.profileId;

  let submissionDateIndex = 0;

  const entrant = await upsertUser({
    email: "entrant@example.com",
    name: "Demo Entrant",
    role: "ENTRANT",
    phoneNumber: "+447700900123",
    passwordHash,
  });

  const demoReceivedAt = submissionDateAtIndex(submissionDateIndex++);
  const existingSubmission = await prisma.submission.findFirst({
    where: {
      competitionId: competition.id,
      entrantId: entrant.id,
      reference: "DEMO-0001",
    },
    include: { books: true },
  });

  if (!existingSubmission) {
    await prisma.submission.create({
      data: {
        competitionId: competition.id,
        entrantId: entrant.id,
        reference: "DEMO-0001",
        assignedJudgeId: filterJudgeAProfileId,
        createdAt: demoReceivedAt,
        books: {
          create: {
            reference: "1",
            title: "Riverlight",
            status: "SUBMITTED",
            createdAt: demoReceivedAt,
          },
        },
      },
    });
  } else {
    await prisma.submission.update({
      where: { id: existingSubmission.id },
      data: {
        assignedJudgeId:
          existingSubmission.assignedJudgeId ?? filterJudgeAProfileId,
        createdAt: demoReceivedAt,
      },
    });
    await prisma.book.updateMany({
      where: { submissionId: existingSubmission.id },
      data: { createdAt: demoReceivedAt },
    });
  }

  // Prototype queue for filter judge A (mirrors the aksinia mock set).
  const subJudgeQueue = [
    {
      reference: "MAYA-2026-P8K2M1QX",
      applicantName: "Priya Sharma",
      bookTitles: ["Monsoon Letters"],
    },
    {
      reference: "MAYA-2026-R4T9N2LW",
      applicantName: "Marcus Webb",
      bookTitles: ["Saltwater Hymns", "Night Buses Home"],
    },
    {
      reference: "MAYA-2026-H7C3B5YD",
      applicantName: "Elena Vasquez",
      bookTitles: ["The Soft Architecture of Grief"],
    },
    {
      reference: "MAYA-2026-K1F6Z8AP",
      applicantName: "Tomás O’Brien",
      bookTitles: [
        "Harbour Lights",
        "Field Notes from Nowhere",
        "A Brief Inventory of Rain",
      ],
    },
    {
      reference: "MAYA-2026-M2Q9V4JE",
      applicantName: "Aisha Rahman",
      bookTitles: ["Glass Orchard"],
    },
    {
      reference: "MAYA-2026-D5W1X7ST",
      applicantName: "Jonah Keller",
      bookTitles: ["Maps Without Borders", "The Quiet Hours"],
    },
    {
      reference: "MAYA-2026-G8N4C2UR",
      applicantName: "Mei Lin Chen",
      bookTitles: ["Paper Lanterns, Still Burning"],
    },
    {
      reference: "MAYA-2026-B3H9L6FK",
      applicantName: "Daniel Okonkwo",
      bookTitles: ["Drumskin and Dust"],
    },
    {
      reference: "MAYA-2026-Y6P2A1NM",
      applicantName: "Sophie Laurent",
      bookTitles: ["Rue des Étoiles", "Winter Tables"],
    },
    {
      reference: "MAYA-2026-T9E5R3QW",
      applicantName: "Ibrahim Hassan",
      bookTitles: ["Olive Grove Psalms"],
    },
    {
      reference: "MAYA-2026-V4S8D7ZX",
      applicantName: "Clara Jensen",
      bookTitles: ["Northern Windows"],
    },
    {
      reference: "MAYA-2026-L7J1K9HC",
      applicantName: "Noah Patel",
      bookTitles: ["River Mouth", "What the Tide Keeps"],
    },
    {
      reference: "MAYA-2026-W2M6P4BG",
      applicantName: "Freya Nilsson",
      bookTitles: ["Frost Line"],
    },
    {
      reference: "MAYA-2026-C5A9T8YD",
      applicantName: "Luis Fernández",
      bookTitles: ["Plaza de los Olvidos"],
    },
  ];

  if (filterJudgeAProfileId) {
    let bookCount = 0;

    for (const [index, entry] of subJudgeQueue.entries()) {
      const queueEntrant = await upsertUser({
        email: `sj-entrant-${index + 1}@example.com`,
        name: entry.applicantName,
        role: "ENTRANT",
        passwordHash,
      });

      const receivedAt = submissionDateAtIndex(submissionDateIndex++);

      const existing = await prisma.submission.findUnique({
        where: { reference: entry.reference },
        include: { books: true },
      });

      if (existing) {
        await prisma.submission.update({
          where: { id: existing.id },
          data: {
            assignedJudgeId: filterJudgeAProfileId,
            createdAt: receivedAt,
          },
        });
        await prisma.book.updateMany({
          where: { submissionId: existing.id },
          data: { createdAt: receivedAt },
        });
        bookCount += existing.books.length;
        continue;
      }

      const submission = await prisma.submission.create({
        data: {
          competitionId: competition.id,
          entrantId: queueEntrant.id,
          reference: entry.reference,
          assignedJudgeId: filterJudgeAProfileId,
          createdAt: receivedAt,
          books: {
            create: entry.bookTitles.map((title, bookIndex) => ({
              reference: String(bookIndex + 1),
              title,
              status: "SUBMITTED" as const,
              createdAt: receivedAt,
            })),
          },
        },
        include: { books: true },
      });

      bookCount += submission.books.length;
    }

    console.log(
      `  sub-judge A queue: ${bookCount} books across ${subJudgeQueue.length} entries`
    );
  }

  // Test queue for filter judge B — 15 SUBMITTED books, one per submission.
  const subJudgeBQueue = [
    { reference: "TEST-B-2026-01", applicantName: "Test Entrant B01", bookTitle: "Amber Signal" },
    { reference: "TEST-B-2026-02", applicantName: "Test Entrant B02", bookTitle: "Blue Ledger" },
    { reference: "TEST-B-2026-03", applicantName: "Test Entrant B03", bookTitle: "Cedar Notes" },
    { reference: "TEST-B-2026-04", applicantName: "Test Entrant B04", bookTitle: "Driftwood Choir" },
    { reference: "TEST-B-2026-05", applicantName: "Test Entrant B05", bookTitle: "Ember Index" },
    { reference: "TEST-B-2026-06", applicantName: "Test Entrant B06", bookTitle: "Fogbound Atlas" },
    { reference: "TEST-B-2026-07", applicantName: "Test Entrant B07", bookTitle: "Glass Meridian" },
    { reference: "TEST-B-2026-08", applicantName: "Test Entrant B08", bookTitle: "Harbor Sketch" },
    { reference: "TEST-B-2026-09", applicantName: "Test Entrant B09", bookTitle: "Iron Orchard" },
    { reference: "TEST-B-2026-10", applicantName: "Test Entrant B10", bookTitle: "Juniper Draft" },
    { reference: "TEST-B-2026-11", applicantName: "Test Entrant B11", bookTitle: "Kiln Songs" },
    { reference: "TEST-B-2026-12", applicantName: "Test Entrant B12", bookTitle: "Linen Horizon" },
    { reference: "TEST-B-2026-13", applicantName: "Test Entrant B13", bookTitle: "Marble Current" },
    { reference: "TEST-B-2026-14", applicantName: "Test Entrant B14", bookTitle: "Night Orchard" },
    { reference: "TEST-B-2026-15", applicantName: "Test Entrant B15", bookTitle: "Oxide Hymn" },
  ];

  if (filterJudgeBProfileId) {
    let bookCount = 0;

    for (const [index, entry] of subJudgeBQueue.entries()) {
      const queueEntrant = await upsertUser({
        email: `test-b-entrant-${String(index + 1).padStart(2, "0")}@example.com`,
        name: entry.applicantName,
        role: "ENTRANT",
        passwordHash,
      });

      const receivedAt = submissionDateAtIndex(submissionDateIndex++);

      const existing = await prisma.submission.findUnique({
        where: { reference: entry.reference },
        include: { books: true },
      });

      if (existing) {
        await prisma.submission.update({
          where: { id: existing.id },
          data: {
            assignedJudgeId: filterJudgeBProfileId,
            createdAt: receivedAt,
          },
        });
        await prisma.book.updateMany({
          where: { submissionId: existing.id },
          data: { status: "SUBMITTED", createdAt: receivedAt },
        });
        bookCount += existing.books.length;
        continue;
      }

      const submission = await prisma.submission.create({
        data: {
          competitionId: competition.id,
          entrantId: queueEntrant.id,
          reference: entry.reference,
          assignedJudgeId: filterJudgeBProfileId,
          createdAt: receivedAt,
          books: {
            create: {
              reference: "1",
              title: entry.bookTitle,
              status: "SUBMITTED",
              createdAt: receivedAt,
            },
          },
        },
        include: { books: true },
      });

      bookCount += submission.books.length;
    }

    console.log(
      `  sub-judge B queue: ${bookCount} books across ${subJudgeBQueue.length} entries`
    );
  }

  const competitionSubmissions = await prisma.submission.findMany({
    where: { competitionId: competition.id },
    select: {
      id: true,
      entrantId: true,
      competitionId: true,
      checkoutId: true,
      reference: true,
      books: { select: { title: true }, orderBy: { createdAt: "asc" } },
    },
  });

  for (const submission of competitionSubmissions) {
    await ensureSubmissionCheckout(submission);
  }

  console.log("Seeded local development data:");
  console.log(`  competition: ${competition.name} (${competition.id})`);
  console.log(`  window: ${competition.startDate.toISOString().slice(0, 10)} → ${competition.endDate.toISOString().slice(0, 10)}`);
  console.log(
    `  checkouts: ${competitionSubmissions.length} paid checkouts linked to submissions`
  );
  console.log(
    `  next competition: ${nextCompetition.name} (${nextCompetition.startDate.toISOString().slice(0, 10)} → ${nextCompetition.endDate.toISOString().slice(0, 10)}, no entries)`
  );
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
