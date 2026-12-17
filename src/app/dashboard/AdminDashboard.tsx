"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  LONGLIST_CAP,
  PRIZE_CAP,
  SHORTLIST_CAP,
  countPlacementMembership,
  getMockHeadJudgeState,
  isPrizePlacement,
  persistMockHeadJudgeState,
  placementLabel,
  type HeadJudgePlacement,
  type HeadJudgePrizePlacement,
} from "@/lib/mockHeadJudgeData";
import {
  MOCK_ORGANISER_ENTRIES,
  isAdvancedToHeadJudge,
  totalPaymentsCollectedGBP,
  type MockOrganiserEntry,
} from "@/lib/mockOrganiserData";
import JudgingEntriesTable, {
  formatDate,
  formatGBP,
  type JudgingTableRow,
} from "@/components/JudgingEntriesTable";
import {
  bulkMainJudgeMarkReceived,
  bulkMainJudgePrize,
  bulkMainJudgeReject,
  bulkMainJudgeReset,
  saveMainJudgeReview,
  setMainJudgePrize,
  setMainJudgeReceived,
  setMainJudgeRejected,
} from "@/app/dashboard/judge-actions";
import type {
  JudgeDashboardBook,
  JudgeDashboardData,
  SubJudgeSubmissionStatus,
} from "@/types/judge-dashboard";
import type { BookStatus } from "@prisma/client";

type AdminDashboardProps = {
  userName: string;
  userEmail: string;
  data: JudgeDashboardData;
  onSignOut: () => void;
};

type PendingPrizeReplace = {
  entryId: string;
  prize: HeadJudgePrizePlacement;
  previousEntryId: string;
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

function statusLabelForBook(
  book: JudgeDashboardBook,
  prizeName?: string | null
): string {
  if (book.inSelection) {
    if (book.status === "MAIN_RECEIVED") return "Received";
    if (book.status === "MAIN_REJECTED") return "Rejected";
    if (book.status === "PRIZEWINNER") {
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
    case "SUB_SELECTED":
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
  if (status === "PRIZEWINNER") return "prizewinner";
  if (!inSelection) return "awaiting_selection";
  return "default";
}

function isMainReceivedStatus(status: BookStatus): boolean {
  return (
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "PRIZEWINNER"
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
        book.status === "SUB_RECEIVED" || book.status === "SUB_SELECTED"
      );
    case "selected_by_filter":
      return (
        book.inSelection &&
        book.status !== "SUB_REJECTED" &&
        book.status !== "MAIN_REJECTED"
      );
    case "received_by_me":
      return (
        book.status === "MAIN_RECEIVED" || book.status === "PRIZEWINNER"
      );
    case "rejected":
      return (
        book.status === "SUB_REJECTED" || book.status === "MAIN_REJECTED"
      );
    case "longlisted":
      return book.status === "PRIZEWINNER" && prizeName === "Longlist";
    case "shortlisted":
      return book.status === "PRIZEWINNER" && prizeName === "Shortlist";
    case "winner":
      return (
        book.status === "PRIZEWINNER" &&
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

function bookToRow(
  book: JudgeDashboardBook,
  prizeNameById: Map<string, string>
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
    checkboxDisabled: !book.inSelection,
    sortGroup: book.inSelection
      ? 0
      : book.status === "SUB_REJECTED"
        ? 2
        : 1,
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

export default function AdminDashboard({
  userName,
  userEmail,
  data,
  onSignOut,
}: AdminDashboardProps) {
  const title = "Admin dashboard";
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [judgeFilter, setJudgeFilter] = useState<string[]>([]);
  const [placementFilter, setPlacementFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [placements, setPlacements] = useState<Record<string, HeadJudgePlacement>>({});
  const [receivedIds, setReceivedIds] = useState<Set<string>>(new Set());
  const [headNotes, setHeadNotes] = useState<Record<string, string>>({});
  const [finalized, setFinalized] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);
  const [pendingPrizeReplace, setPendingPrizeReplace] =
    useState<PendingPrizeReplace | null>(null);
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
  const bulkPending = bulkPendingAction !== null;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPrizeChoice, setBulkPrizeChoice] = useState("");
  const [actionError, setActionError] = useState("");

  const allEntries = MOCK_ORGANISER_ENTRIES;
  const prizes = data.prizes;
  const advancedEntries = useMemo(
    () => allEntries.filter(isAdvancedToHeadJudge),
    [allEntries]
  );
  const subJudges = data.subJudges;
  const allBooks = data.books;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = getMockHeadJudgeState();
      setPlacements(saved.placements);
      setReceivedIds(new Set(saved.receivedIds));
      setHeadNotes(saved.headNotes);
      setFinalized(saved.finalized);
      setLoading(false);
    }, 450);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (loading) return;
    persistMockHeadJudgeState({
      placements,
      finalized,
      receivedIds: Array.from(receivedIds),
      headNotes,
    });
  }, [placements, finalized, receivedIds, headNotes, loading]);

  const collectedGBP = useMemo(
    () => totalPaymentsCollectedGBP(allEntries),
    [allEntries]
  );

  const membership = useMemo(
    () => countPlacementMembership(placements),
    [placements]
  );

  const submittedCount = subJudges.filter(
    (j) => j.status === "selected" || j.status === "posted"
  ).length;
  const totalSubJudges = subJudges.length;
  const allSubmitted = totalSubJudges > 0 && submittedCount === totalSubJudges;
  const incompleteSubmissions = !allSubmitted;
  const booksSelectedCount = allBooks.filter((book) => book.inSelection).length;
  const placedCount = Object.values(placements).filter((p) => p !== "none").length;

  const prizeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const prize of prizes) map.set(prize.id, prize.name);
    return map;
  }, [prizes]);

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
        if (!book.prizeId || !placementFilter.includes(book.prizeId)) {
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
    statusFilter,
    prizeNameById,
  ]);

  useEffect(() => {
    const visibleSelectable = new Set(
      filteredBooks.filter((book) => book.inSelection).map((book) => book.id)
    );
    setSelectedIds((prev) => {
      const next = prev.filter((id) => visibleSelectable.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredBooks]);

  const tableRows = useMemo(
    () => filteredBooks.map((book) => bookToRow(book, prizeNameById)),
    [filteredBooks, prizeNameById]
  );

  const bookById = useMemo(() => {
    const map = new Map<string, JudgeDashboardBook>();
    for (const book of allBooks) map.set(book.id, book);
    return map;
  }, [allBooks]);

  const entryById = useMemo(() => {
    const map = new Map<string, MockOrganiserEntry>();
    for (const e of allEntries) map.set(e.id, e);
    return map;
  }, [allEntries]);

  const placedByTier = useMemo(() => {
    const groups: Record<
      Exclude<HeadJudgePlacement, "none">,
      MockOrganiserEntry[]
    > = {
      first_prize: [],
      second_prize: [],
      third_prize: [],
      childrens_prize: [],
      shortlist: [],
      longlist: [],
    };
    for (const entry of advancedEntries) {
      const p = placements[entry.id];
      if (p && p !== "none") groups[p].push(entry);
    }
    return groups;
  }, [advancedEntries, placements]);

  function applyPlacement(entryId: string, next: HeadJudgePlacement) {
    setPlacements((prev) => {
      const updated = { ...prev };
      if (next === "none") {
        delete updated[entryId];
      } else {
        if (isPrizePlacement(next)) {
          for (const [id, p] of Object.entries(updated)) {
            if (p === next && id !== entryId) {
              updated[id] = "shortlist";
            }
          }
        }
        updated[entryId] = next;
      }
      return updated;
    });
  }

  function confirmReplacePrize() {
    if (!pendingPrizeReplace) return;
    applyPlacement(pendingPrizeReplace.entryId, pendingPrizeReplace.prize);
    setPendingPrizeReplace(null);
  }

  function finalizeResults() {
    setFinalized(true);
    setConfirmFinalizeOpen(false);
    setReviewOpen(false);
  }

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
    if (bulkAction) setBulkPendingAction(bulkAction);

    void action()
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
        if (bulkAction) setBulkPendingAction(null);
      });
  }

  function runBulkAction(
    key: "reset" | "received" | "reject" | "prize",
    action: (ids: string[]) => Promise<void>
  ) {
    if (bulkPending || selectedIds.length === 0) return;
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
      await bulkMainJudgeReset(ids);
    });
  }

  function bulkMarkReceived() {
    runBulkAction("received", async (ids) => {
      await bulkMainJudgeMarkReceived(ids);
    });
  }

  function bulkReject() {
    runBulkAction("reject", async (ids) => {
      await bulkMainJudgeReject(ids);
    });
  }

  function bulkPlace() {
    if (!bulkPrizeChoice) return;
    const prizeId = bulkPrizeChoice;
    runBulkAction("prize", async (ids) => {
      await bulkMainJudgePrize(ids, prizeId);
      setBulkPrizeChoice("");
    });
  }

  const bulkActionButtonClass =
    "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-slate-300 text-slate-600 hover:border-[#23100A] hover:text-[#23100A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

  function getMainReviewText(book: JudgeDashboardBook) {
    return mainReviewDrafts[book.id] ?? book.mainReview;
  }

  function renderExpanded(row: JudgingTableRow) {
    const book = bookById.get(row.id);
    if (!book) return null;

    const multiBook = book.booksFromApplicant > 1;
    const inSelection = book.inSelection;
    const mainReceived = isMainReceivedStatus(book.status);
    const rejected = book.status === "MAIN_REJECTED";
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
              <button
                type="button"
                onClick={() => {
                  if (pendingBookIds.has(book.id)) return;
                  runAction(
                    async () => {
                      await setMainJudgeReceived(book.id, !mainReceived);
                    },
                    { bookId: book.id }
                  );
                }}
                disabled={pendingBookIds.has(book.id)}
                aria-pressed={mainReceived}
                className={receivedButtonClass}
              >
                {mainReceived ? "Received" : "Mark as received"}
              </button>
              {mainReceived && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (pendingBookIds.has(book.id)) return;
                      runAction(
                        async () => {
                          await setMainJudgeRejected(book.id, !rejected);
                        },
                        { bookId: book.id }
                      );
                    }}
                    disabled={pendingBookIds.has(book.id)}
                    className={rejectButtonClass}
                  >
                    {rejected ? "Rejected" : "Reject"}
                  </button>
                  {!rejected && (
                    <select
                      id={`prize-${book.id}`}
                      value={book.prizeId ?? ""}
                      disabled={pendingBookIds.has(book.id)}
                      onChange={(e) => {
                        const value = e.target.value;
                        runAction(
                          async () => {
                            await setMainJudgePrize(book.id, value || null);
                          },
                          { bookId: book.id }
                        );
                      }}
                      className={`${selectClassName} min-w-[12rem] border-2 h-[2.5rem] box-border`}
                      style={selectChevronStyle}
                      aria-label="Prize"
                    >
                      <option value="">No placement</option>
                      {prizes.map((prize) => {
                        const awarded = allBooks.filter(
                          (b) => b.prizeId === prize.id
                        ).length;
                        const usedUp =
                          awarded >= prize.quantity &&
                          book.prizeId !== prize.id;
                        return (
                          <option
                            key={prize.id}
                            value={prize.id}
                            disabled={usedUp}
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
                  if (pendingBookIds.has(book.id)) return;
                  const draft = mainReviewDrafts[book.id] ?? book.mainReview;
                  if (draft.trim() === book.mainReview.trim()) return;
                  runAction(
                    async () => {
                      await saveMainJudgeReview(book.id, draft);
                    },
                    { bookId: book.id }
                  );
                }}
                disabled={pendingBookIds.has(book.id)}
                className={`${textareaClassName} disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed`}
              />
            </div>
          )}
          {inSelection && book.subReview.trim() ? filterJudgeNotes : null}
          {entryMeta}
        </div>
      </div>
    );
  }

  if (loading) {
    return <AdminDashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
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

      {finalized && (
        <div
          className="border-2 border-emerald-400 rounded-xl bg-emerald-50 px-4 py-3 font-medium text-base text-emerald-800"
          role="status"
        >
          Final results are locked. Placements can no longer be changed.
        </div>
      )}

      {/* All competition entries */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 md:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Entries</h2>
            <p className="text-base text-slate-600 mt-0.5">
              {allBooks.length} {allBooks.length === 1 ? "book" : "books"}{" "}
              entered. {booksSelectedCount}{" "}
              {booksSelectedCount === 1 ? "book" : "books"} selected.
            </p>
          </div>
          <p
            className="text-base font-semibold text-slate-900 tabular-nums"
            role="status"
          >
            {formatGBP(collectedGBP)} collected so far
          </p>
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
            const awarded = allBooks.filter(
              (book) => book.prizeId === prize.id
            ).length;
            const full = awarded >= prize.quantity;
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
                {prize.name} · {awarded}/{prize.quantity}
              </button>
            );
          })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 min-h-[2.625rem]">
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap gap-2 items-center">
              <button
                type="button"
                onClick={bulkReset}
                disabled={bulkPending}
                aria-busy={bulkPendingAction === "reset"}
                className={bulkActionButtonClass}
              >
                <BulkControlLabel
                  pending={bulkPendingAction === "reset"}
                  label="Reset"
                />
              </button>
              <button
                type="button"
                onClick={bulkMarkReceived}
                disabled={bulkPending}
                aria-busy={bulkPendingAction === "received"}
                className={bulkActionButtonClass}
              >
                <BulkControlLabel
                  pending={bulkPendingAction === "received"}
                  label="Mark as received"
                />
              </button>
              <button
                type="button"
                onClick={bulkReject}
                disabled={bulkPending}
                aria-busy={bulkPendingAction === "reject"}
                className={bulkActionButtonClass}
              >
                <BulkControlLabel
                  pending={bulkPendingAction === "reject"}
                  label="Reject"
                />
              </button>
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
                  {prizes.map((prize) => {
                    const awarded = allBooks.filter(
                      (book) => book.prizeId === prize.id
                    ).length;
                    const usedUp = awarded >= prize.quantity;
                    return (
                      <option
                        key={prize.id}
                        value={prize.id}
                        disabled={usedUp && bulkPrizeChoice !== prize.id}
                      >
                        {prize.name}
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  onClick={bulkPlace}
                  disabled={bulkPending || !bulkPrizeChoice}
                  aria-busy={bulkPendingAction === "prize"}
                  className={bulkActionButtonClass}
                >
                  <BulkControlLabel
                    pending={bulkPendingAction === "prize"}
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
          renderExpanded={renderExpanded}
        />
      </div>

      {/* Finalize */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 md:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Finalize decisions</h2>
          <p className="text-base text-slate-600 mt-0.5">
            {placedCount === 0
              ? "No placements set yet."
              : `${placedCount} ${placedCount === 1 ? "entry has" : "entries have"} a placement.`}
          </p>
        </div>

        {incompleteSubmissions && !finalized && (
          <div
            className="rounded-lg border-2 border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="status"
          >
            Finalize is unavailable until all {totalSubJudges} sub-judges have
            submitted. Deciding on incomplete data risks overlooking strong entries.
          </div>
        )}

        {!finalized && (
          <button
            type="button"
            disabled={!allSubmitted || placedCount === 0}
            onClick={() => setReviewOpen(true)}
            className="border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:bg-slate-200 disabled:border-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-[#23100A] font-bold py-2.5 px-5 rounded-lg text-base transition-colors"
          >
            Review and finalize results
          </button>
        )}
      </div>

      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setReviewOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-lg w-full max-h-[85vh] overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-results-title"
          >
            <h3 id="review-results-title" className="text-lg font-semibold text-slate-900 mb-1">
              Review placements
            </h3>
            <p className="text-base text-slate-600 mb-5">
              Confirm the placements below before locking in the final results.
            </p>

            <PlacementGroup title="1st Prize" entries={placedByTier.first_prize} />
            <PlacementGroup title="2nd Prize" entries={placedByTier.second_prize} />
            <PlacementGroup title="3rd Prize" entries={placedByTier.third_prize} />
            <PlacementGroup
              title="Children's Prize"
              entries={placedByTier.childrens_prize}
            />
            <PlacementGroup
              title="Shortlist (exact — not also a prize)"
              entries={placedByTier.shortlist}
            />
            <PlacementGroup
              title="Longlist (exact — not also shortlisted)"
              entries={placedByTier.longlist}
            />
            <p className="text-sm text-slate-600 mb-4">
              Nested totals: Longlist {membership.longlist}/{LONGLIST_CAP} · Shortlist{" "}
              {membership.shortlist}/{SHORTLIST_CAP}
            </p>

            <div className="mt-6 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  setReviewOpen(false);
                  setConfirmFinalizeOpen(true);
                }}
                className="flex-1 border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] text-[#23100A] font-bold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Continue to confirm
              </button>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Back
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmFinalizeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setConfirmFinalizeOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-finalize-title"
          >
            <h3 id="confirm-finalize-title" className="text-lg font-semibold text-slate-900 mb-2">
              Are you sure?
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              This will lock in the final results. Placements won&apos;t be editable
              afterwards.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={finalizeResults}
                className="flex-1 border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] text-[#23100A] font-bold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Yes, finalize results
              </button>
              <button
                type="button"
                onClick={() => setConfirmFinalizeOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingPrizeReplace && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setPendingPrizeReplace(null)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="replace-prize-title"
          >
            <h3 id="replace-prize-title" className="text-lg font-semibold text-slate-900 mb-2">
              Replace current {placementLabel(pendingPrizeReplace.prize)}?
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              Only one book can hold {placementLabel(pendingPrizeReplace.prize)}. This will
              move{" "}
              <strong>
                {entryById.get(pendingPrizeReplace.previousEntryId)?.applicantName ??
                  "the previous entry"}
              </strong>{" "}
              down to Shortlist.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={confirmReplacePrize}
                className="flex-1 border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] text-[#23100A] font-bold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Yes, replace
              </button>
              <button
                type="button"
                onClick={() => setPendingPrizeReplace(null)}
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

function PlacementGroup({
  title,
  entries,
}: {
  title: string;
  entries: MockOrganiserEntry[];
}) {
  return (
    <div className="mb-4">
      <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-600 mb-2">
        {title}
      </h4>
      {entries.length === 0 ? (
        <p className="text-sm text-slate-600 italic">None selected</p>
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <span className="font-semibold text-slate-900">{entry.applicantName}</span>
              <span className="text-slate-600 mx-1.5">·</span>
              <span className="italic text-slate-600">{entry.bookTitle}</span>
              <span className="block text-slate-600 mt-0.5 tracking-wide">
                {entry.reference}
              </span>
            </li>
          ))}
        </ul>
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

function AdminDashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-3">
        <span
          className="h-5 w-5 rounded-full border-2 border-[#23100A] border-t-transparent animate-spin"
          aria-hidden
        />
        <span className="text-base text-slate-600">Loading admin dashboard…</span>
      </div>
      <div className="h-8 w-64 rounded-lg bg-slate-200/80 animate-pulse" />
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 shadow-sm">
        <div className="h-5 w-40 rounded bg-slate-200/80 animate-pulse" />
        <div className="grid grid-cols-2 gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-11 rounded-lg bg-slate-50 border border-slate-100 animate-pulse"
            />
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
        <div className="h-5 w-48 rounded bg-slate-200/80 animate-pulse" />
        <div className="h-11 rounded-lg bg-slate-100 animate-pulse" />
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-12 rounded-lg bg-slate-50 border border-slate-100 animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}
