"use client";

import {
  useCallback,
  useMemo,
  useState,
  useTransition,
  type MouseEvent,
  type ReactNode,
} from "react";
import JudgingEntriesTable, {
  formatDate,
  type JudgingTableRow,
} from "@/components/JudgingEntriesTable";
import {
  bulkMainJudgeMarkReceived,
  bulkMainJudgePrize,
  bulkMainJudgeReject,
  bulkMainJudgeReset,
  finaliseMainJudgeStage,
  saveMainJudgeReview,
  setMainJudgePrize,
  setMainJudgeReceived,
  setMainJudgeRejected,
} from "@/app/dashboard/judge-actions";
import {
  STAGE_PRIZE_TYPE,
  stageAllowsBookChange,
  stageAllowsReceiveAndReject,
  stageLockedMessage,
  stagePlacementTypes,
  type HeadJudgeStage,
} from "@/lib/headJudgeStage";
import {
  countAwardsByPrizeId,
  expandPlacementFilterPrizeIds,
  isPrizeAtCapacity,
  prizeDisplayCounts,
  stagePlacementProgress,
} from "@/lib/prizeCapacity";
import type {
  JudgeDashboardBook,
  JudgeDashboardData,
  SubJudgeSubmissionStatus,
} from "@/types/judge-dashboard";
import type { BookStatus } from "@prisma/client";

import RowActionButton from "./RowActionButton";

type JudgeDashboardProps = {
  userName: string;
  userEmail: string;
  data: JudgeDashboardData;
  onSignOut: () => void;
  /** Hide title / sign-out chrome when embedded in the admin view switcher. */
  hideHeader?: boolean;
  /** "Competition being judged" dropdown, shown under the header. */
  competitionSelect?: ReactNode;
};

type StatusFilter =
  | "all"
  | "not_received"
  | "being_judged_by_filter"
  | "selected_by_filter"
  | "received_by_me"
  | "rejected"
  | "longlisted"
  | "shortlisted"
  | "winner";

const inputClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A]";

const selectClassName =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A] appearance-none bg-[length:16px_16px] bg-[position:right_8px_center] bg-no-repeat pr-8 disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed";

const selectChevronStyle = {
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`,
} as const;

const textareaClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A] min-h-[112px] resize-y";

const STAGE_COPY: Record<
  Exclude<HeadJudgeStage, "finalised">,
  {
    button: string;
    incompleteTitle: string;
    incompleteBody: (total: number) => string;
    confirmTitle: string;
    confirmBody: (total: number) => string;
    confirmButton: string;
  }
> = {
  longlist: {
    button: "Finalise longlist",
    incompleteTitle: "Longlist incomplete",
    incompleteBody: (total) =>
      `You need to fill all ${total} longlist places before you can finalise it.`,
    confirmTitle: "Finalise your longlist?",
    confirmBody: (total) =>
      `This will lock your longlist of ${total} books. Every other book will be rejected, and you won't be able to change them afterwards.`,
    confirmButton: "Yes, finalise longlist",
  },
  shortlist: {
    button: "Finalise shortlist",
    incompleteTitle: "Shortlist incomplete",
    incompleteBody: (total) =>
      `You need to fill all ${total} shortlist places before you can finalise it.`,
    confirmTitle: "Finalise your shortlist?",
    confirmBody: (total) =>
      `This will lock your shortlist of ${total} books. You won't be able to change it afterwards.`,
    confirmButton: "Yes, finalise shortlist",
  },
  selection: {
    button: "Finalise selection",
    incompleteTitle: "Selection incomplete",
    incompleteBody: (total) =>
      `You need to award all ${total} winning placements before you can finalise your selection.`,
    confirmTitle: "Finalise your selection?",
    confirmBody: (total) =>
      `This will lock your ${total} winning placements to be sent to the competition administrator. You won't be able to change them afterwards.`,
    confirmButton: "Yes, finalise selection",
  },
};

function statusLabelForBook(
  book: JudgeDashboardBook,
  prizeName?: string | null
): string {
  if (book.inSelection) {
    if (book.status === "MAIN_RECEIVED") return "Received";
    if (book.status === "MAIN_REJECTED") return "Rejected";
    if (book.status === "MAIN_ACCEPTED") {
      return prizeName?.trim() || "Prizewinner";
    }
    return book.selectionStatus === "POSTED"
      ? "Filter posted"
      : "Filter forwarded";
  }

  switch (book.status) {
    case "SUBMITTED":
      return "Not received";
    case "SUB_RECEIVED":
      return "Filter received";
    case "SUB_ACCEPTED":
      return "Filter selected";
    case "SUB_REJECTED":
      return "Filter rejected";
    default:
      return book.status;
  }
}

function statusToneForBook(
  status: BookStatus,
  inSelection: boolean
): JudgingTableRow["statusTone"] {
  if (status === "SUB_REJECTED" || status === "MAIN_REJECTED") return "rejected";
  if (status === "MAIN_ACCEPTED") return "prizewinner";
  if (!inSelection) return "awaiting_selection";
  return "default";
}

function isMainReceivedStatus(status: BookStatus): boolean {
  return (
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "MAIN_ACCEPTED"
  );
}

function bookMatchesStatusFilter(
  book: JudgeDashboardBook,
  filter: StatusFilter,
  prizeNameById: Map<string, string>
): boolean {
  if (filter === "all") return true;

  const prizeName = book.prizeId
    ? prizeNameById.get(book.prizeId) ?? null
    : null;

  switch (filter) {
    case "not_received":
      return book.status === "SUBMITTED";
    case "being_judged_by_filter":
      return (
        book.status === "SUB_RECEIVED" ||
        (book.status === "SUB_ACCEPTED" && !book.inSelection)
      );
    case "selected_by_filter":
      return (
        book.inSelection &&
        book.status !== "SUB_REJECTED" &&
        book.status !== "MAIN_REJECTED"
      );
    case "received_by_me":
      return (
        book.status === "MAIN_RECEIVED" || book.status === "MAIN_ACCEPTED"
      );
    case "rejected":
      return (
        book.status === "SUB_REJECTED" || book.status === "MAIN_REJECTED"
      );
    case "longlisted":
      return book.status === "MAIN_ACCEPTED" && prizeName === "Longlist";
    case "shortlisted":
      return book.status === "MAIN_ACCEPTED" && prizeName === "Shortlist";
    case "winner":
      return (
        book.status === "MAIN_ACCEPTED" &&
        prizeName !== "Longlist" &&
        prizeName !== "Shortlist"
      );
    default:
      return true;
  }
}

function formatEntryReference(
  submissionReference: string,
  bookNumber: string
): string {
  const parsed = Number.parseInt(bookNumber, 10);
  const padded =
    Number.isFinite(parsed) && parsed >= 0
      ? String(parsed).padStart(2, "0")
      : bookNumber.padStart(2, "0");
  return `${submissionReference}-${padded}`;
}

function finalisedStatusGroup(book: JudgeDashboardBook): 0 | 1 | 2 {
  if (book.status === "MAIN_ACCEPTED") return 0;
  if (book.status === "SUB_REJECTED") return 2;
  return 1;
}

function compareFinalisedBooks(
  a: JudgeDashboardBook,
  b: JudgeDashboardBook,
  prizeDisplayOrderById: Map<string, number>
): number {
  const groupA = finalisedStatusGroup(a);
  const groupB = finalisedStatusGroup(b);
  if (groupA !== groupB) return groupA - groupB;

  if (groupA === 0) {
    const orderA =
      a.prizeId != null ? (prizeDisplayOrderById.get(a.prizeId) ?? 0) : 0;
    const orderB =
      b.prizeId != null ? (prizeDisplayOrderById.get(b.prizeId) ?? 0) : 0;
    if (orderA !== orderB) return orderA - orderB;
  }

  return a.bookTitle.localeCompare(b.bookTitle, undefined, {
    sensitivity: "base",
  });
}

function bookToRow(
  book: JudgeDashboardBook,
  prizeNameById: Map<string, string>,
  prizeDisplayOrderById: Map<string, number>,
  editable: boolean
): JudgingTableRow {
  const prizeName = book.prizeId
    ? prizeNameById.get(book.prizeId) ?? null
    : null;

  return {
    id: book.id,
    applicantName: book.applicantName,
    bookTitle: book.bookTitle,
    reference: formatEntryReference(book.reference, book.bookNumber),
    enteredDate: book.dateReceived,
    stageLabel: "",
    statusLabel: statusLabelForBook(book, prizeName),
    statusTone: statusToneForBook(book.status, book.inSelection),
    judgeName: book.filterJudgeName,
    checkboxDisabled: !editable,
    sortGroup: book.inSelection
      ? 0
      : book.status === "SUB_REJECTED"
        ? 2
        : 1,
    prizeDisplayOrder:
      book.prizeId != null
        ? (prizeDisplayOrderById.get(book.prizeId) ?? 0)
        : null,
    judgementAccepted: book.accepted,
  };
}

function subJudgeStatusLabel(status: SubJudgeSubmissionStatus): string {
  switch (status) {
    case "selected":
      return "Selected";
    case "posted":
      return "Posted";
    case "pending":
    default:
      return "Pending";
  }
}

function subJudgeStatusClassName(status: SubJudgeSubmissionStatus): string {
  switch (status) {
    case "selected":
      return "font-semibold text-orange-600";
    case "posted":
      return "font-semibold text-emerald-700";
    case "pending":
    default:
      return "font-semibold text-amber-800";
  }
}

export default function JudgeDashboard({
  userName,
  userEmail,
  data,
  onSignOut,
  hideHeader = false,
  competitionSelect,
}: JudgeDashboardProps) {
  const title = "Dashboard";
  const { competitionId } = data;
  const [searchQuery, setSearchQuery] = useState("");
  const [judgeFilter, setJudgeFilter] = useState<string[]>([]);
  const [placementFilter, setPlacementFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const { stage, finalized } = data;
  const [incompletePlacementsOpen, setIncompletePlacementsOpen] =
    useState(false);
  const [confirmFinaliseOpen, setConfirmFinaliseOpen] = useState(false);
  const [finalisePending, startFinaliseTransition] = useTransition();
  const [finaliseError, setFinaliseError] = useState("");
  const [reorderLockedOpen, setReorderLockedOpen] = useState(false);
  const [actionsLockedKind, setActionsLockedKind] = useState<
    "button" | "control" | null
  >(null);
  const [capWarning, setCapWarning] = useState<string | null>(null);
  const [mainReviewDrafts, setMainReviewDrafts] = useState<
    Record<string, string>
  >({});
  const [pendingBookIds, setPendingBookIds] = useState<Set<string>>(
    () => new Set()
  );
  const [bulkPendingAction, setBulkPendingAction] = useState<
    "reset" | "received" | "reject" | "prize" | null
  >(null);
  const [bulkTransitionPending, startBulkTransition] = useTransition();
  const activeBulkAction = bulkTransitionPending ? bulkPendingAction : null;
  const bulkPending = activeBulkAction !== null;
  const [tickedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPrizeChoice, setBulkPrizeChoice] = useState("");
  const [actionError, setActionError] = useState("");

  const prizes = data.prizes;
  const subJudges = data.subJudges;
  const allBooks = data.books;

  const prizeTypeById = useMemo(
    () => new Map(prizes.map((prize) => [prize.id, prize.prizeType])),
    [prizes]
  );
  const isBookEditable = useCallback(
    (book: JudgeDashboardBook) =>
      book.inSelection &&
      stageAllowsBookChange(
        stage,
        book.prizeId ? (prizeTypeById.get(book.prizeId) ?? null) : null
      ),
    [stage, prizeTypeById]
  );
  const canReceiveAndReject = stageAllowsReceiveAndReject(stage);
  const stagePrizeTypes = stagePlacementTypes(stage);
  const stagePrizes = prizes.filter((prize) =>
    stagePrizeTypes.includes(prize.prizeType)
  );
  const stageCopy = stage === "finalised" ? null : STAGE_COPY[stage];

  const awardedByPrizeId = useMemo(
    () => countAwardsByPrizeId(allBooks.map((book) => book.prizeId)),
    [allBooks]
  );
  const { count: placementsAdded, total: totalPlacements } =
    stage === "finalised"
    ? { count: 0, total: 0 }
    : stagePlacementProgress(
        allBooks.map((book) => book.prizeId),
        prizes,
        STAGE_PRIZE_TYPE[stage]
      );
  const placementsReady =
    totalPlacements > 0 && placementsAdded >= totalPlacements;

  const prizeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const prize of prizes) map.set(prize.id, prize.name);
    return map;
  }, [prizes]);

  const prizeDisplayOrderById = useMemo(() => {
    const map = new Map<string, number>();
    for (const prize of prizes) map.set(prize.id, prize.displayOrder);
    return map;
  }, [prizes]);

  const placementFilterPrizeIds = useMemo(
    () => expandPlacementFilterPrizeIds(placementFilter, prizes),
    [placementFilter, prizes]
  );

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = allBooks.filter((book) => {
      if (judgeFilter.length > 0) {
        if (
          !book.filterJudgeId ||
          !judgeFilter.includes(book.filterJudgeId)
        ) {
          return false;
        }
      }

      if (!bookMatchesStatusFilter(book, statusFilter, prizeNameById)) {
        return false;
      }

      if (placementFilter.length > 0) {
        if (!book.prizeId || !placementFilterPrizeIds.has(book.prizeId)) {
          return false;
        }
      }

      if (!q) return true;
      if (book.applicantName.toLowerCase().includes(q)) return true;
      if (book.reference.toLowerCase().includes(q)) return true;
      if (book.bookTitle.toLowerCase().includes(q)) return true;
      if (book.filterJudgeName?.toLowerCase().includes(q)) return true;
      return false;
    });

    list = [...list].sort((a, b) => {
      if (finalized) {
        return compareFinalisedBooks(a, b, prizeDisplayOrderById);
      }
      const groupA = a.inSelection ? 0 : a.status === "SUB_REJECTED" ? 2 : 1;
      const groupB = b.inSelection ? 0 : b.status === "SUB_REJECTED" ? 2 : 1;
      if (groupA !== groupB) return groupA - groupB;
      return a.bookTitle.localeCompare(b.bookTitle, undefined, {
        sensitivity: "base",
      });
    });

    return list;
  }, [
    allBooks,
    searchQuery,
    judgeFilter,
    placementFilter,
    placementFilterPrizeIds,
    statusFilter,
    prizeNameById,
    prizeDisplayOrderById,
    finalized,
  ]);

  /** Ticked books that are still listed and editable. */
  const selectedIds = useMemo(() => {
    const visibleSelectable = new Set(
      filteredBooks.filter(isBookEditable).map((book) => book.id)
    );
    const visible = tickedIds.filter((id) => visibleSelectable.has(id));
    return visible.length === tickedIds.length ? tickedIds : visible;
  }, [tickedIds, filteredBooks, isBookEditable]);

  const bulkSelectedPrizeIds = selectedIds.map(
    (id) => allBooks.find((book) => book.id === id)?.prizeId ?? null
  );
  /** Prizes no ticked book can move into. */
  const bulkBlockedPrizeIds = new Set(
    prizes
      .filter((prize) =>
        bulkSelectedPrizeIds.length > 0
          ? bulkSelectedPrizeIds.every((ignorePrizeId) =>
              isPrizeAtCapacity(prize, prizes, awardedByPrizeId, {
                ignorePrizeId,
              })
            )
          : isPrizeAtCapacity(prize, prizes, awardedByPrizeId)
      )
      .map((prize) => prize.id)
  );

  const tableRows = useMemo(
    () =>
      filteredBooks.map((book) =>
        bookToRow(
          book,
          prizeNameById,
          prizeDisplayOrderById,
          isBookEditable(book)
        )
      ),
    [filteredBooks, prizeNameById, prizeDisplayOrderById, isBookEditable]
  );

  const bookById = useMemo(() => {
    const map = new Map<string, JudgeDashboardBook>();
    for (const book of allBooks) map.set(book.id, book);
    return map;
  }, [allBooks]);

  function runAction(
    action: () => Promise<void>,
    options?: {
      bookId?: string;
      bulkAction?: "reset" | "received" | "reject" | "prize";
    }
  ) {
    setActionError("");
    const bookId = options?.bookId;
    const bulkAction = options?.bulkAction;

    if (bookId) {
      setPendingBookIds((prev) => {
        const next = new Set(prev);
        next.add(bookId);
        return next;
      });
    }
    if (bulkAction) {
      setBulkPendingAction(bulkAction);
      return new Promise<void>((resolve) => {
        startBulkTransition(async () => {
          try {
            await action();
          } catch (error) {
            setActionError(
              error instanceof Error ? error.message : "Something went wrong."
            );
          }
          resolve();
        });
      });
    }

    return action()
      .catch((error: unknown) => {
        setActionError(
          error instanceof Error ? error.message : "Something went wrong."
        );
      })
      .finally(() => {
        if (bookId) {
          setPendingBookIds((prev) => {
            const next = new Set(prev);
            next.delete(bookId);
            return next;
          });
        }
      });
  }

  function runBulkAction(
    key: "reset" | "received" | "reject" | "prize",
    action: (ids: string[]) => Promise<void>
  ) {
    if (finalized || bulkPending || selectedIds.length === 0) return;
    const ids = [...selectedIds];
    setActionError("");
    runAction(
      async () => {
        await Promise.all([
          action(ids),
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, 500);
          }),
        ]);
      },
      { bulkAction: key }
    );
  }

  function bulkReset() {
    runBulkAction("reset", async (ids) => {
      await bulkMainJudgeReset(ids, competitionId);
    });
  }

  function bulkMarkReceived() {
    runBulkAction("received", async (ids) => {
      await bulkMainJudgeMarkReceived(ids, competitionId);
    });
  }

  function bulkReject() {
    runBulkAction("reject", async (ids) => {
      await bulkMainJudgeReject(ids, competitionId);
    });
  }

  function bulkPlace() {
    if (!bulkPrizeChoice) return;
    const prizeId = bulkPrizeChoice;
    runBulkAction("prize", async (ids) => {
      await bulkMainJudgePrize(ids, prizeId, competitionId);
    });
  }

  const bulkActionButtonClass =
    "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-slate-300 text-slate-600 hover:border-[#23100A] hover:text-[#23100A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

  function getMainReviewText(book: JudgeDashboardBook) {
    return mainReviewDrafts[book.id] ?? book.mainReview;
  }

  function openLockedNoticeUnlessReceiveAllowed(
    event: MouseEvent<HTMLButtonElement>
  ) {
    if (canReceiveAndReject) return;
    event.preventDefault();
    setActionsLockedKind("button");
  }

  function renderExpanded(row: JudgingTableRow) {
    const book = bookById.get(row.id);
    if (!book) return null;

    const multiBook = book.booksFromApplicant > 1;
    const inSelection = book.inSelection;
    const mainReceived = isMainReceivedStatus(book.status);
    const rejected = book.status === "MAIN_REJECTED";
    const placementEditable = isBookEditable(book);
    const mainReviewText = getMainReviewText(book);

    const actionButtonClass = (active: boolean) =>
      `inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
        active
          ? "border-[#23100A] bg-[#FFE169] text-[#23100A]"
          : "border-slate-300 text-slate-600 hover:border-[#23100A] hover:text-[#23100A]"
      }`;
    const receivedButtonClass = mainReceived
      ? "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-slate-600 bg-slate-600 text-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      : actionButtonClass(false);
    const rejectButtonClass = rejected
      ? "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-red-800 bg-red-50 text-red-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      : actionButtonClass(false);

    const entryMeta = (
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-left text-sm">
        <dt className="md:hidden text-slate-600">Applicant:</dt>
        <dd className="md:hidden text-left font-medium text-slate-900">
          {row.applicantName}
        </dd>
        <dt className="md:hidden text-slate-600">Entry date:</dt>
        <dd className="md:hidden text-left font-medium text-slate-900">
          {formatDate(row.enteredDate)}
        </dd>
        <dt className="md:hidden text-slate-600">Filter judge:</dt>
        <dd className="md:hidden text-left font-medium text-slate-900">
          {book.filterJudgeName ?? "Unassigned"}
        </dd>
        <dt className="text-slate-600">Reference:</dt>
        <dd className="text-left font-semibold tracking-wide text-slate-900">
          {formatEntryReference(book.reference, book.bookNumber)}
        </dd>
      </dl>
    );

    const filterJudgeNotes = (
      <div>
        <label
          htmlFor={`filter-review-${book.id}`}
          className="block text-sm font-medium text-slate-600 mb-1"
        >
          Notes and/or review from{" "}
          {book.filterJudgeName ?? "filter judge"}
        </label>
        <textarea
          id={`filter-review-${book.id}`}
          value={book.subReview}
          disabled
          className={`${textareaClassName} disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed`}
        />
      </div>
    );

    const selectionNotice = !inSelection
      ? book.status === "SUB_REJECTED"
        ? `Rejected by ${book.filterJudgeName ?? "filter judge"}.`
        : book.status === "MAIN_REJECTED"
          ? "Rejected by you."
          : "Not yet part of a filter judge's selection."
      : null;

    return (
      <div className="space-y-4 max-w-2xl">
        {(selectionNotice || multiBook) && (
          <div className="space-y-1">
            {selectionNotice && (
              <p className="text-sm font-medium text-slate-600">
                {selectionNotice}
              </p>
            )}
            {multiBook && (
              <p className="text-sm font-medium text-slate-600">
                {book.bookIndexFromApplicant} of {book.booksFromApplicant} from
                this applicant.
              </p>
            )}
          </div>
        )}

        {inSelection && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <RowActionButton
                onClick={openLockedNoticeUnlessReceiveAllowed}
                action={() => {
                  if (pendingBookIds.has(book.id)) return;
                  return runAction(
                    async () => {
                      await setMainJudgeReceived(book.id, !mainReceived, competitionId);
                    },
                    { bookId: book.id }
                  );
                }}
                aria-pressed={mainReceived}
                className={receivedButtonClass}
              >
                {mainReceived ? "Received" : "Mark as received"}
              </RowActionButton>
              {mainReceived && (
                <>
                  {(canReceiveAndReject || rejected) && (
                    <RowActionButton
                      onClick={openLockedNoticeUnlessReceiveAllowed}
                      action={() => {
                        if (pendingBookIds.has(book.id)) return;
                        return runAction(
                          async () => {
                            await setMainJudgeRejected(book.id, !rejected, competitionId);
                          },
                          { bookId: book.id }
                        );
                      }}
                      className={rejectButtonClass}
                    >
                      {rejected ? "Rejected" : "Reject"}
                    </RowActionButton>
                  )}
                  {!rejected && (
                    <select
                      id={`prize-${book.id}`}
                      value={book.prizeId ?? ""}
                      disabled={pendingBookIds.has(book.id)}
                      onMouseDown={(e) => {
                        if (placementEditable) return;
                        e.preventDefault();
                        setActionsLockedKind("control");
                      }}
                      onChange={(e) => {
                        if (!placementEditable) return;
                        const value = e.target.value;
                        runAction(
                          async () => {
                            await setMainJudgePrize(book.id, value || null, competitionId);
                          },
                          { bookId: book.id }
                        );
                      }}
                      className={`${selectClassName} min-w-[12rem] border-2 h-[2.5rem] box-border`}
                      style={selectChevronStyle}
                      aria-label="Prize"
                    >
                      <option value="" disabled={stage !== "longlist"}>
                        No placement
                      </option>
                      {prizes.map((prize) => {
                        const unavailable =
                          prize.id !== book.prizeId &&
                          (!stagePrizeTypes.includes(prize.prizeType) ||
                            isPrizeAtCapacity(prize, prizes, awardedByPrizeId, {
                              ignorePrizeId: book.prizeId,
                            }));
                        return (
                          <option
                            key={prize.id}
                            value={prize.id}
                            disabled={unavailable}
                          >
                            {prize.name}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </>
              )}
            </div>
            {actionError && (
              <p className="text-sm text-red-800" role="alert">
                {actionError}
              </p>
            )}
          </div>
        )}

        <div className="space-y-4">
          {inSelection && mainReceived && (
            <div>
              <label
                htmlFor={`main-review-${book.id}`}
                className="block text-sm font-medium text-slate-600 mb-1"
              >
                Notes and/or review
              </label>
              <textarea
                id={`main-review-${book.id}`}
                value={mainReviewText}
                onChange={(e) =>
                  setMainReviewDrafts((prev) => ({
                    ...prev,
                    [book.id]: e.target.value,
                  }))
                }
                onBlur={() => {
                  if (finalized || pendingBookIds.has(book.id)) return;
                  const draft = mainReviewDrafts[book.id] ?? book.mainReview;
                  if (draft.trim() === book.mainReview.trim()) return;
                  runAction(
                    async () => {
                      await saveMainJudgeReview(book.id, draft, competitionId);
                    },
                    { bookId: book.id }
                  );
                }}
                disabled={finalized || pendingBookIds.has(book.id)}
                className={`${textareaClassName} disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed`}
              />
            </div>
          )}
          {(inSelection || book.status === "SUB_REJECTED") &&
          book.subReview.trim()
            ? filterJudgeNotes
            : null}
          {entryMeta}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!hideHeader && (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
            <button
              type="button"
              onClick={onSignOut}
              className="-translate-y-[2px] text-base text-slate-600 font-bold underline hover:no-underline hover:text-slate-600"
            >
              Sign out
            </button>
          </div>
          <p className="text-base text-slate-600 mt-1">
            {userName} · {userEmail}
          </p>
        </div>
      )}

      {competitionSelect}

      {stageCopy && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={finalisePending}
            aria-busy={finalisePending || undefined}
            aria-disabled={!placementsReady || undefined}
            onClick={() => {
              if (!placementsReady) {
                setIncompletePlacementsOpen(true);
                return;
              }
              setConfirmFinaliseOpen(true);
            }}
            className={
              placementsReady
                ? "border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:opacity-40 disabled:cursor-not-allowed text-[#23100A] font-bold py-2.5 px-5 rounded-lg text-base transition-colors"
                : "border-2 border-slate-300 bg-slate-200 text-slate-600 cursor-pointer font-bold py-2.5 px-5 rounded-lg text-base transition-colors"
            }
          >
            <BulkControlLabel
              pending={finalisePending}
              label={
                <>
                  {stageCopy.button} &middot; {placementsAdded}/
                  {totalPlacements}
                </>
              }
            />
          </button>
          {finaliseError && (
            <p className="text-sm text-red-800" role="alert">
              {finaliseError}
            </p>
          )}
        </div>
      )}

      {finalized && (
        <div
          className="border-2 border-emerald-400 rounded-xl bg-emerald-50 px-4 py-3 font-bold text-base text-emerald-800 mb-4"
          role="status"
        >
          Thank you {userName.trim().split(/\s+/)[0] || userName}, your work
          here is done.
        </div>
      )}

      {/* All competition entries */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 md:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Entries</h2>
          </div>
        </div>

        {capWarning && (
          <div
            className="rounded-lg border-2 border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 flex flex-wrap items-start justify-between gap-2"
            role="alert"
          >
            <p>{capWarning}</p>
            <button
              type="button"
              onClick={() => setCapWarning(null)}
              className="text-sm font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label htmlFor="head-judge-search" className="sr-only">
              Search entries
            </label>
            <input
              id="head-judge-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, reference, book title, or judge"
              className={inputClassName}
            />
          </div>

          <div className="max-w-xs">
            <label
              htmlFor="filter-status"
              className="block text-sm font-semibold text-slate-600 mb-1"
            >
              Status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as StatusFilter)
              }
              className={`${selectClassName} w-full`}
              style={selectChevronStyle}
            >
              <option value="all">All</option>
              <option value="not_received">Not received</option>
              <option value="being_judged_by_filter">
                Being judged by filter
              </option>
              <option value="selected_by_filter">Selected by filter</option>
              <option value="received_by_me">Received by me</option>
              <option value="rejected">Rejected</option>
              <option value="longlisted">Longlisted</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="winner">Winner</option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <p className="block text-sm font-semibold text-slate-600">
            Filter judges
          </p>
          <div
            className="flex flex-wrap gap-2 text-sm font-semibold"
            role="group"
            aria-label="Filter judges"
          >
          {subJudges.map((judge) => {
            const selected = judgeFilter.includes(judge.id);
            const assignedCount = allBooks.filter(
              (book) => book.filterJudgeId === judge.id
            ).length;
            const buttonClassName = (() => {
              if (judge.status === "posted") {
                return selected
                  ? "inline-flex h-[2.5rem] items-center gap-2 rounded-md bg-emerald-200 px-2.5 text-emerald-950 ring-2 ring-emerald-700 box-border"
                  : "inline-flex h-[2.5rem] items-center gap-2 rounded-md bg-emerald-100 px-2.5 text-emerald-900 box-border";
              }
              if (judge.status === "selected") {
                return selected
                  ? "inline-flex h-[2.5rem] items-center gap-2 rounded-md bg-orange-200 px-2.5 text-orange-950 ring-2 ring-orange-700 box-border"
                  : "inline-flex h-[2.5rem] items-center gap-2 rounded-md bg-orange-100 px-2.5 text-orange-900 box-border";
              }
              return selected
                ? "inline-flex h-[2.5rem] items-center gap-2 rounded-md bg-slate-200 px-2.5 text-slate-900 ring-2 ring-[#23100A] box-border"
                : "inline-flex h-[2.5rem] items-center gap-2 rounded-md bg-slate-100 px-2.5 text-slate-700 box-border";
            })();
            return (
              <button
                key={judge.id}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  setJudgeFilter((current) =>
                    current.includes(judge.id)
                      ? current.filter((id) => id !== judge.id)
                      : [...current, judge.id]
                  )
                }
                className={buttonClassName}
              >
                {judge.name} · {assignedCount} ·{" "}
                <span className={subJudgeStatusClassName(judge.status)}>
                  {subJudgeStatusLabel(judge.status)}
                </span>
              </button>
            );
          })}
          </div>
        </div>

        <div className="space-y-1">
          <p className="block text-sm font-semibold text-slate-600">
            Placement
          </p>
          <div
            className="flex flex-wrap gap-2 text-sm font-semibold"
            role="group"
            aria-label="Placement"
          >
          {prizes.map((prize) => {
            const { current: awarded, max: cap } = prizeDisplayCounts(
              prize,
              prizes,
              awardedByPrizeId
            );
            const full = awarded >= cap;
            const partial = awarded > 0 && !full;
            const selected = placementFilter.includes(prize.id);
            const buttonClassName = (() => {
              if (full) {
                return selected
                  ? "inline-flex h-[2.5rem] items-center rounded-md bg-emerald-200 px-2.5 text-emerald-950 ring-2 ring-emerald-700 box-border"
                  : "inline-flex h-[2.5rem] items-center rounded-md bg-emerald-100 px-2.5 text-emerald-900 box-border";
              }
              if (partial) {
                return selected
                  ? "inline-flex h-[2.5rem] items-center rounded-md bg-orange-200 px-2.5 text-orange-950 ring-2 ring-orange-700 box-border"
                  : "inline-flex h-[2.5rem] items-center rounded-md bg-orange-100 px-2.5 text-orange-900 box-border";
              }
              return selected
                ? "inline-flex h-[2.5rem] items-center rounded-md bg-slate-200 px-2.5 text-slate-900 ring-2 ring-[#23100A] box-border"
                : "inline-flex h-[2.5rem] items-center rounded-md bg-slate-100 px-2.5 text-slate-700 box-border";
            })();
            return (
              <button
                key={prize.id}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  setPlacementFilter((current) =>
                    current.includes(prize.id)
                      ? current.filter((id) => id !== prize.id)
                      : [...current, prize.id]
                  )
                }
                className={buttonClassName}
              >
                {prize.name} · {awarded}/{cap}
              </button>
            );
          })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 min-h-[2.625rem]">
          {selectedIds.length > 0 && !finalized && (
            <div className="flex flex-wrap gap-2 items-center">
              {canReceiveAndReject && (
              <>
              <button
                type="button"
                onClick={bulkReset}
                disabled={bulkPending}
                aria-busy={activeBulkAction === "reset"}
                className={bulkActionButtonClass}
              >
                <BulkControlLabel
                  pending={activeBulkAction === "reset"}
                  label="Reset"
                />
              </button>
              <button
                type="button"
                onClick={bulkMarkReceived}
                disabled={bulkPending}
                aria-busy={activeBulkAction === "received"}
                className={bulkActionButtonClass}
              >
                <BulkControlLabel
                  pending={activeBulkAction === "received"}
                  label="Mark as received"
                />
              </button>
              <button
                type="button"
                onClick={bulkReject}
                disabled={bulkPending}
                aria-busy={activeBulkAction === "reject"}
                className={bulkActionButtonClass}
              >
                <BulkControlLabel
                  pending={activeBulkAction === "reject"}
                  label="Reject"
                />
              </button>
              </>
              )}
              <div className="inline-flex flex-nowrap items-center gap-2 shrink-0">
                <select
                  id="bulk-prize"
                  value={bulkPrizeChoice}
                  disabled={bulkPending}
                  onChange={(e) => {
                    setBulkPrizeChoice(e.target.value);
                  }}
                  className={`${selectClassName} min-w-[12rem] border-2 h-[2.5rem] box-border`}
                  style={selectChevronStyle}
                  aria-label="Prize"
                >
                  <option value="">Select placement...</option>
                  {prizes.map((prize) => (
                    <option
                      key={prize.id}
                      value={prize.id}
                      disabled={
                        !stagePrizeTypes.includes(prize.prizeType) ||
                        bulkBlockedPrizeIds.has(prize.id)
                      }
                    >
                      {prize.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={bulkPlace}
                  disabled={
                    bulkPending ||
                    !stagePrizes.some((prize) => prize.id === bulkPrizeChoice) ||
                    bulkBlockedPrizeIds.has(bulkPrizeChoice)
                  }
                  aria-busy={activeBulkAction === "prize"}
                  className={bulkActionButtonClass}
                >
                  <BulkControlLabel
                    pending={activeBulkAction === "prize"}
                    label="Place"
                  />
                </button>
              </div>
            </div>
          )}
          <p className="text-sm text-slate-600">
            {selectedIds.length > 0
              ? filteredBooks.length === allBooks.length ||
                selectedIds.length === filteredBooks.length
                ? `${selectedIds.length} selected out of ${allBooks.length} books`
                : `${selectedIds.length} selected out of ${filteredBooks.length} listed out of ${allBooks.length} books`
              : `Listing ${filteredBooks.length} of ${allBooks.length} books`}
          </p>
        </div>

        <JudgingEntriesTable
          rows={tableRows}
          variant="main_judge"
          emptyMessage="No entries match your filters"
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          selectionDisabled={finalized}
          sortLocked={finalized}
          onSortLockedAttempt={() => setReorderLockedOpen(true)}
          renderExpanded={renderExpanded}
        />
      </div>

      {reorderLockedOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setReorderLockedOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reorder-locked-title"
          >
            <h3
              id="reorder-locked-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              Reorder disabled
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              Now that the placements have been finalised, the order of the
              books can&apos;t be changed.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setReorderLockedOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {actionsLockedKind && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setActionsLockedKind(null)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="actions-locked-title"
          >
            <h3
              id="actions-locked-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              {actionsLockedKind === "control"
                ? "Control disabled"
                : "Button disabled"}
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              {stageLockedMessage(stage)}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setActionsLockedKind(null)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {incompletePlacementsOpen && stageCopy && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setIncompletePlacementsOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="incomplete-placements-title"
          >
            <h3
              id="incomplete-placements-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              {stageCopy.incompleteTitle}
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              {stageCopy.incompleteBody(totalPlacements)}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setIncompletePlacementsOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmFinaliseOpen && stageCopy && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setConfirmFinaliseOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-finalise-placements-title"
          >
            <h3
              id="confirm-finalise-placements-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              {stageCopy.confirmTitle}
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              {stageCopy.confirmBody(totalPlacements)}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={finalisePending}
                onClick={() => {
                  if (finalisePending) return;
                  setConfirmFinaliseOpen(false);
                  setFinaliseError("");
                  startFinaliseTransition(async () => {
                    try {
                      await finaliseMainJudgeStage(competitionId);
                      setSelectedIds([]);
                      setBulkPrizeChoice("");
                    } catch (error) {
                      setFinaliseError(
                        error instanceof Error
                          ? error.message
                          : "Something went wrong."
                      );
                    }
                  });
                }}
                className="flex-1 border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:opacity-40 disabled:cursor-not-allowed text-[#23100A] font-bold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                {stageCopy.confirmButton}
              </button>
              <button
                type="button"
                disabled={finalisePending}
                onClick={() => setConfirmFinaliseOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function BulkControlSpinner() {
  return (
    <span
      className="h-4 w-4 shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin"
      aria-hidden
    />
  );
}

function BulkControlLabel({
  pending,
  label,
}: {
  pending: boolean;
  label: ReactNode;
}) {
  return (
    <span className="relative inline-flex items-center justify-center gap-1.5">
      <span className={pending ? "invisible" : undefined}>{label}</span>
      {pending && (
        <span className="absolute inset-0 flex items-center justify-center">
          <BulkControlSpinner />
        </span>
      )}
    </span>
  );
}
