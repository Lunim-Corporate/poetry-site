import type { HeadJudgeStage, PrizeTypeValue } from "@/lib/headJudgeStage";

export type StageResultBook = {
  entrantId: string;
  entrantName: string;
  entrantEmail: string;
  title: string;
  /** Head judge placement, or null when the book has none. */
  prize: { name: string; prizeType: PrizeTypeValue } | null;
};

type Recipient = { to: string; name: string };

export type StageRecipients =
  | {
      kind: "titles";
      successful: (Recipient & { bookTitles: string[] })[];
      unsuccessful: (Recipient & { bookTitles: string[] })[];
    }
  | {
      kind: "prizes";
      successful: (Recipient & {
        books: { title: string; prizeName: string }[];
      })[];
      unsuccessful: (Recipient & { bookTitles: string[] })[];
    };

/** Prize types that count as having made it through each stage. */
const PASSED: Record<Exclude<HeadJudgeStage, "finalised">, PrizeTypeValue[]> = {
  longlist: ["LONGLIST", "SHORTLIST", "WINNER"],
  shortlist: ["SHORTLIST", "WINNER"],
  selection: ["WINNER"],
};

/** Prize types of books still in contention when the stage was decided. */
const IN_CONTENTION: Record<
  Exclude<HeadJudgeStage, "finalised">,
  PrizeTypeValue[] | null
> = {
  longlist: null,
  shortlist: ["LONGLIST", "SHORTLIST", "WINNER"],
  selection: ["SHORTLIST", "WINNER"],
};

/**
 * One email per entrant per stage. An entrant with any book through the stage
 * gets the success email naming those books; otherwise, if any of their books
 * was still in contention (any book at the longlist stage), they get the
 * "not this time" email naming those books.
 */
export function stageResultRecipients(
  stage: Exclude<HeadJudgeStage, "finalised">,
  books: StageResultBook[]
): StageRecipients {
  const byEntrant = new Map<string, StageResultBook[]>();
  for (const book of books) {
    const list = byEntrant.get(book.entrantId) ?? [];
    list.push(book);
    byEntrant.set(book.entrantId, list);
  }

  const passedTypes = PASSED[stage];
  const contentionTypes = IN_CONTENTION[stage];
  const successful: { recipient: Recipient; books: StageResultBook[] }[] = [];
  const unsuccessful: (Recipient & { bookTitles: string[] })[] = [];

  for (const entrantBooks of byEntrant.values()) {
    const recipient = {
      to: entrantBooks[0].entrantEmail,
      name: entrantBooks[0].entrantName,
    };
    const passed = entrantBooks.filter(
      (book) => book.prize && passedTypes.includes(book.prize.prizeType)
    );
    if (passed.length > 0) {
      successful.push({ recipient, books: passed });
      continue;
    }
    const contending = contentionTypes
      ? entrantBooks.filter(
          (book) => book.prize && contentionTypes.includes(book.prize.prizeType)
        )
      : entrantBooks;
    if (contending.length > 0) {
      unsuccessful.push({
        ...recipient,
        bookTitles: contending.map((book) => book.title),
      });
    }
  }

  if (stage === "selection") {
    return {
      kind: "prizes",
      successful: successful.map(({ recipient, books: won }) => ({
        ...recipient,
        books: won.map((book) => ({
          title: book.title,
          prizeName: book.prize!.name,
        })),
      })),
      unsuccessful,
    };
  }

  return {
    kind: "titles",
    successful: successful.map(({ recipient, books: passed }) => ({
      ...recipient,
      bookTitles: passed.map((book) => book.title),
    })),
    unsuccessful,
  };
}
