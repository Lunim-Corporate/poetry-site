"use client";

import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Star } from "lucide-react";

import ShippingAddressPanel from "@/components/ShippingAddressPanel";
import JudgingEntriesTable, {
  formatDate,
  type JudgingTableRow,
} from "@/components/JudgingEntriesTable";
import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";
import {
  bulkSubJudgeMarkReceived,
  bulkSubJudgeReject,
  bulkSubJudgeReset,
  bulkSubJudgeSelect,
  markSubJudgeShortlistPosted,
  saveSubJudgeReview,
  setSubJudgePassed,
  setSubJudgeReceived,
  setSubJudgeSelected,
  submitJudgeSelection,
} from "@/app/dashboard/subjudge-actions";

import RowActionButton from "./RowActionButton";

type EntriesFilter =
  | "all"
  | "not_received"
  | "received"
  | "rejected"
  | "selected";

type SubJudgeDashboardProps = {
  data: SubJudgeDashboardData;
  onSignOut: () => void;
  /** Hide title / sign-out chrome when embedded in the admin view switcher. */
  hideHeader?: boolean;
  /** When set (admin impersonation), server actions act as this filter judge. */
  actingAsUserId?: string;
  /** "Competition being judged" dropdown, shown under the header. */
  competitionSelect?: ReactNode;
};

const selectClassName =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A]";

const textareaClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A] min-h-[112px] resize-y";

function statusLabelForBook(
  book: SubJudgeDashboardData["books"][number]
): string {
  if (book.inSelection) {
    return book.selectionPosted ? "Posted" : "Forwarded";
  }

  switch (book.status) {
    case "SUBMITTED":
      return "Not received";
    case "SUB_RECEIVED":
      return "Received";
    case "SUB_ACCEPTED":
      return "Selected";
    case "SUB_REJECTED":
      return "Rejected";
    default:
      return book.status;
  }
}

function statusToneForBook(
  book: SubJudgeDashboardData["books"][number]
): JudgingTableRow["statusTone"] {
  if (book.status === "SUB_REJECTED") return "rejected";
  if (book.status === "SUB_ACCEPTED" || book.inSelection) {
    return "selected";
  }
  return "default";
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
  book: SubJudgeDashboardData["books"][number]
): JudgingTableRow {
  return {
    id: book.id,
    applicantName: book.applicantName,
    bookTitle: book.bookTitle,
    reference: book.reference,
    enteredDate: book.dateReceived,
    stageLabel: "",
    statusLabel: statusLabelForBook(book),
    statusTone: statusToneForBook(book),
  };
}

export default function SubJudgeDashboard({
  data,
  onSignOut,
  hideHeader = false,
  actingAsUserId,
  competitionSelect,
}: SubJudgeDashboardProps) {
  const actorOptions = {
    competitionId: data.competitionId,
    ...(actingAsUserId ? { asJudgeUserId: actingAsUserId } : {}),
  };
  const {
    books,
    booksPerSelection,
    submitted,
    headJudgeShipping,
    shortlistParcelReference,
  } = data;
  const [pendingBookIds, setPendingBookIds] = useState<Set<string>>(
    () => new Set()
  );
  const [bulkPendingAction, setBulkPendingAction] = useState<
    "reset" | "received" | "reject" | "select" | "submit" | "posted" | null
  >(null);
  const [bulkTransitionPending, startBulkTransition] = useTransition();
  const activeBulkAction = bulkTransitionPending ? bulkPendingAction : null;
  const bulkPending = activeBulkAction !== null;
  const [actionError, setActionError] = useState("");
  const [rowWarning, setRowWarning] = useState<{
    bookId: string;
    message: string;
  } | null>(null);
  const [rowWarningFading, setRowWarningFading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [incompleteOpen, setIncompleteOpen] = useState(false);
  const [forwardedLockedOpen, setForwardedLockedOpen] = useState(false);
  const [postedLockedOpen, setPostedLockedOpen] = useState(false);
  const [reorderLockedOpen, setReorderLockedOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [entriesFilter, setEntriesFilter] = useState<EntriesFilter>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(books.map((book) => [book.id, book.subReview]))
  );
  const [qrDataUrl, setQrDataUrl] = useState("");
  const anyPending = pendingBookIds.size > 0 || bulkPending;

  useEffect(() => {
    setReviewDrafts((prev) => {
      const next = { ...prev };
      let changed = false;
      const bookIds = new Set(books.map((book) => book.id));

      for (const book of books) {
        if (!(book.id in next)) {
          next[book.id] = book.subReview;
          changed = true;
        }
      }

      for (const id of Object.keys(next)) {
        if (!bookIds.has(id)) {
          delete next[id];
          changed = true;
        }
      }

      return changed ? next : prev;
    });
  }, [books]);

  useEffect(() => {
    if (submitted) {
      setSelectedIds([]);
    }
  }, [submitted]);

  useEffect(() => {
    if (!rowWarning) {
      setRowWarningFading(false);
      return;
    }

    const fadeMs = 500;
    setRowWarningFading(false);
    const fadeTimer = window.setTimeout(() => {
      setRowWarningFading(true);
    }, 10_000);
    // Clear by timer (not transitionend) so it still runs if the row is collapsed.
    const clearTimer = window.setTimeout(() => {
      setRowWarning(null);
    }, 10_000 + fadeMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [rowWarning]);

  const passedIds = useMemo(
    () => new Set(books.filter((book) => book.passed).map((book) => book.id)),
    [books]
  );
  const starredIds = useMemo(
    () => books.filter((book) => book.shortlisted).map((book) => book.id),
    [books]
  );

  const shortlistTarget = Math.min(booksPerSelection, books.length);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = books.filter((book) => {
      if (entriesFilter === "not_received" && book.status !== "SUBMITTED") {
        return false;
      }
      if (entriesFilter === "received" && book.status === "SUBMITTED") {
        return false;
      }
      if (entriesFilter === "rejected" && book.status !== "SUB_REJECTED") {
        return false;
      }
      if (
        entriesFilter === "selected" &&
        (book.status === "SUBMITTED" ||
          book.status === "SUB_RECEIVED" ||
          book.status === "SUB_REJECTED")
      ) {
        return false;
      }

      if (!q) return true;
      if (book.bookTitle.toLowerCase().includes(q)) return true;
      if (book.applicantName.toLowerCase().includes(q)) return true;
      if (book.reference.toLowerCase().includes(q)) return true;
      return false;
    });

    return [...list].sort((a, b) => {
      if (submitted && a.inSelection !== b.inSelection) {
        return a.inSelection ? -1 : 1;
      }
      return a.bookTitle.localeCompare(b.bookTitle, undefined, {
        sensitivity: "base",
      });
    });
  }, [books, searchQuery, entriesFilter, submitted]);

  useEffect(() => {
    const visible = new Set(filteredBooks.map((book) => book.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => visible.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredBooks]);

  const shortlisted = useMemo(
    () =>
      starredIds
        .map((id) => books.find((book) => book.id === id))
        .filter((book): book is SubJudgeDashboardData["books"][number] =>
          Boolean(book)
        ),
    [books, starredIds]
  );

  const tableRows = useMemo(
    () => filteredBooks.map(bookToRow),
    [filteredBooks]
  );

  const top10Full = starredIds.length >= shortlistTarget && shortlistTarget > 0;
  const selectionReady =
    shortlistTarget > 0 && starredIds.length === shortlistTarget;
  const posted = books.some(
    (book) => book.inSelection && book.selectionPosted
  );

  function getReviewText(bookId: string): string {
    return reviewDrafts[bookId] ?? "";
  }

  function runAction(
    action: () => Promise<void>,
    options?: {
      bookId?: string;
      bulkAction?:
        | "reset"
        | "received"
        | "reject"
        | "select"
        | "submit"
        | "posted";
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

  function openLockedNoticeIfSubmitted(event: MouseEvent<HTMLButtonElement>) {
    if (!submitted) return;
    event.preventDefault();
    setForwardedLockedOpen(true);
  }

  function toggleReceived(id: string) {
    if (submitted || pendingBookIds.has(id) || bulkPending) return;
    setActionError("");
    setRowWarning(null);

    const book = books.find((item) => item.id === id);
    if (!book) return;

    return runAction(
      async () => {
        await setSubJudgeReceived(id, !book.received, actorOptions);
      },
      { bookId: id }
    );
  }

  function togglePassed(id: string) {
    if (submitted || pendingBookIds.has(id) || bulkPending) return;
    setActionError("");
    setRowWarning(null);

    const alreadyPassed = passedIds.has(id);

    return runAction(
      async () => {
        await setSubJudgePassed(id, !alreadyPassed, actorOptions);
      },
      { bookId: id }
    );
  }

  function toggleStar(id: string) {
    if (submitted || pendingBookIds.has(id) || bulkPending) return;
    setActionError("");
    setRowWarning(null);

    const alreadyStarred = starredIds.includes(id);
    if (!alreadyStarred && starredIds.length >= shortlistTarget) {
      setRowWarning({
        bookId: id,
        message: `You have already selected ${booksPerSelection} books, which is the maximum allowed`,
      });
      return;
    }

    return runAction(
      async () => {
        await saveSubJudgeReview(id, getReviewText(id), actorOptions);
        await setSubJudgeSelected(id, !alreadyStarred, actorOptions);
      },
      { bookId: id }
    );
  }

  function handleReviewChange(id: string, value: string) {
    setReviewDrafts((prev) => ({ ...prev, [id]: value }));
  }

  function handleReviewBlur(id: string) {
    if (submitted) return;
    const draft = reviewDrafts[id] ?? "";
    const saved = books.find((book) => book.id === id)?.subReview ?? "";
    if (draft.trim() === saved.trim()) return;

    runAction(
      async () => {
        await saveSubJudgeReview(id, draft, actorOptions);
      },
      { bookId: id }
    );
  }

  function confirmSubmit() {
    setConfirmOpen(false);
    runAction(
      async () => {
        await submitJudgeSelection(actorOptions);
        setEntriesFilter("selected");
      },
      { bulkAction: "submit" }
    );
  }

  function markAsPosted() {
    if (anyPending) return;
    if (posted) {
      setPostedLockedOpen(true);
      return;
    }
    runAction(
      async () => {
        await markSubJudgeShortlistPosted(actorOptions);
      },
      { bulkAction: "posted" }
    );
  }

  function runBulkAction(
    key: "reset" | "received" | "reject" | "select",
    action: (ids: string[]) => Promise<void>
  ) {
    if (submitted) {
      setForwardedLockedOpen(true);
      return;
    }
    if (anyPending || selectedIds.length === 0) return;
    const ids = [...selectedIds];
    setActionError("");
    setRowWarning(null);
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
      await bulkSubJudgeReset(ids, actorOptions);
    });
  }

  function bulkMarkReceived() {
    runBulkAction("received", async (ids) => {
      await bulkSubJudgeMarkReceived(ids, actorOptions);
    });
  }

  function bulkReject() {
    runBulkAction("reject", async (ids) => {
      await bulkSubJudgeReject(ids, actorOptions);
    });
  }

  function bulkSelect() {
    runBulkAction("select", async (ids) => {
      await bulkSubJudgeSelect(ids, actorOptions);
    });
  }

  const bulkActionButtonClass =
    "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-slate-300 text-slate-600 hover:border-[#23100A] hover:text-[#23100A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

  useEffect(() => {
    if (!submitted || !shortlistParcelReference) return;
    let cancelled = false;
    async function generateQr() {
      const QRCode = (await import("qrcode")).default;
      const dataUrl = await QRCode.toDataURL(shortlistParcelReference!, {
        width: 224,
        margin: 1,
        color: { dark: "#0f172a", light: "#ffffff" },
      });
      if (!cancelled) setQrDataUrl(dataUrl);
    }
    void generateQr();
    return () => {
      cancelled = true;
    };
  }, [submitted, shortlistParcelReference]);

  function renderBookDetail(row: JudgingTableRow) {
    const book = books.find((item) => item.id === row.id);
    if (!book) return null;

    const received = book.received;
    const passed = book.passed;
    const starred = book.shortlisted;
    const reviewText = getReviewText(book.id);
    const selectionFull = !starred && top10Full;
    const multiBook = book.booksFromApplicant > 1;
    const actionButtonClass = (active: boolean) =>
      `inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
        active
          ? "border-[#23100A] bg-[#FFE169] text-[#23100A]"
          : "border-slate-300 text-slate-600 hover:border-[#23100A] hover:text-[#23100A]"
      }`;
    const receivedButtonClass = received
      ? "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-slate-600 bg-slate-600 text-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      : actionButtonClass(false);
    const rejectButtonClass = passed
      ? "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-red-800 bg-red-50 text-red-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      : actionButtonClass(false);
    const selectButtonClass = `${actionButtonClass(starred)}${
      selectionFull ? " opacity-40 cursor-not-allowed hover:border-slate-300 hover:text-slate-600" : ""
    }`;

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
        <dt className="text-slate-600">Reference:</dt>
        <dd className="text-left font-semibold tracking-wide text-slate-900">
          {formatEntryReference(book.reference, book.bookNumber)}
        </dd>
      </dl>
    );

    return (
      <div className="space-y-4 max-w-2xl">
        {multiBook && (
          <p className="text-sm font-medium text-slate-600">
            {book.bookIndexFromApplicant} of {book.booksFromApplicant} from this applicant.
          </p>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <RowActionButton
              onClick={openLockedNoticeIfSubmitted}
              action={() => toggleReceived(book.id)}
              aria-pressed={received}
              className={receivedButtonClass}
            >
              {received ? "Received" : "Mark as received"}
            </RowActionButton>
            {received && (
              <>
                {(!submitted || passed) && (
                  <RowActionButton
                    onClick={openLockedNoticeIfSubmitted}
                    action={() => togglePassed(book.id)}
                    className={rejectButtonClass}
                  >
                    {passed ? "Rejected" : "Reject"}
                  </RowActionButton>
                )}
                {(!submitted || starred) && (
                  <RowActionButton
                    onClick={openLockedNoticeIfSubmitted}
                    action={() => toggleStar(book.id)}
                    aria-disabled={selectionFull || undefined}
                    title={
                      starred
                        ? "Remove from selection"
                        : selectionFull
                          ? "Selection is full"
                          : "Add to selection"
                    }
                    aria-pressed={starred}
                    aria-label={
                      starred
                        ? `Remove ${book.bookTitle} from selection`
                        : `Add ${book.bookTitle} to selection`
                    }
                    className={selectButtonClass}
                  >
                    <Star
                      className="w-5 h-5"
                      fill={starred ? "currentColor" : "none"}
                      strokeWidth={2}
                    />
                    {starred ? "Selected" : "Select"}
                  </RowActionButton>
                )}
              </>
            )}
          </div>
          {rowWarning?.bookId === book.id && (
            <p
              className={`text-sm text-red-800 transition-opacity duration-500 ${
                rowWarningFading ? "opacity-0" : "opacity-100"
              }`}
              role="alert"
            >
              {rowWarning.message}
            </p>
          )}
        </div>

        {received && (
          <div>
            <label
              htmlFor={`review-${book.id}`}
              className="block text-sm font-medium text-slate-600 mb-1"
            >
              Notes and/or review
            </label>
            <textarea
              id={`review-${book.id}`}
              value={reviewText}
              onChange={(e) => handleReviewChange(book.id, e.target.value)}
              onBlur={() => handleReviewBlur(book.id)}
              disabled={submitted}
              className={`${textareaClassName} disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed`}
            />
            <div className="mt-3">{entryMeta}</div>
          </div>
        )}

        {!received && entryMeta}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!hideHeader && (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
            <button
              type="button"
              onClick={onSignOut}
              className="-translate-y-[2px] text-base text-slate-600 font-bold underline hover:no-underline hover:text-slate-600"
            >
              Sign out
            </button>
          </div>
          <p className="text-base text-slate-600 mt-1">
            {data.judgeName} · {data.judgeEmail}
          </p>
        </div>
      )}

      {competitionSelect}

      {!submitted && (
        <div>
          <button
            type="button"
            disabled={anyPending}
            aria-disabled={!selectionReady || undefined}
            onClick={() => {
              if (anyPending) return;
              if (!selectionReady) {
                setIncompleteOpen(true);
                return;
              }
              setConfirmOpen(true);
            }}
            className={
              selectionReady
                ? "border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:opacity-40 disabled:cursor-not-allowed text-[#23100A] font-bold py-2.5 px-5 rounded-lg text-base transition-colors"
                : "border-2 border-slate-300 bg-slate-200 text-slate-600 cursor-pointer font-bold py-2.5 px-5 rounded-lg text-base transition-colors"
            }
          >
            Submit selection &middot; {starredIds.length}/{booksPerSelection}
          </button>
        </div>
      )}

      {submitted && posted && (
        <div
          className="border-2 border-emerald-400 rounded-xl bg-emerald-50 px-4 py-3 font-bold text-base text-emerald-800 mb-4"
          role="status"
        >
          Thank you {data.judgeName.trim().split(/\s+/)[0] || data.judgeName},
          your work here is done.
        </div>
      )}

      {submitted && (
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">
            Print label and post
          </h2>
          <p className="text-base text-slate-600">
            Click &ldquo;Print label&rdquo;, stick the label on the parcel, and
            send all {shortlisted.length} books to the head judge. Include each
            book&apos;s entry reference on the parcel.
          </p>
          {headJudgeShipping && shortlistParcelReference ? (
            <ShippingAddressPanel
              shipping={headJudgeShipping}
              reference={shortlistParcelReference}
              qrDataUrl={qrDataUrl}
              showPrintButton={Boolean(qrDataUrl)}
              printLabelId="print-label-head-judge"
            />
          ) : (
            <p className="text-base text-slate-600">
              {headJudgeShipping
                ? "Selection reference is not available yet."
                : "Head judge posting address is not available yet. Contact the organisers before posting."}
            </p>
          )}
          <button
            type="button"
            onClick={markAsPosted}
            aria-busy={activeBulkAction === "posted"}
            aria-pressed={posted}
            className={
              posted
                ? "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-slate-600 bg-slate-600 text-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                : "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border-2 border-slate-300 text-slate-600 hover:border-[#23100A] hover:text-[#23100A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            }
          >
            <BulkControlLabel
              pending={activeBulkAction === "posted"}
              label={posted ? "Posted" : "Mark as posted"}
            />
          </button>
        </div>
      )}

      {actionError && (
        <div
          className="rounded-lg border-2 border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
          role="alert"
        >
          {actionError}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Entries</h2>
        </div>

        {books.length === 0 ? (
          <p className="text-base text-slate-600">
            No books are assigned to you yet.
          </p>
        ) : (
          <>
            <div className="space-y-3">
              <div>
                <label htmlFor="sub-judge-search" className="sr-only">
                  Search books
                </label>
                <input
                  id="sub-judge-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, reference number, or book title"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A]"
                />
              </div>
              <div className="min-w-[11rem] max-w-xs">
                <label
                  htmlFor="sub-judge-entries-filter"
                  className="block text-sm font-semibold text-slate-600 mb-1"
                >
                  Filter by status
                </label>
                <select
                  id="sub-judge-entries-filter"
                  value={entriesFilter}
                  onChange={(e) =>
                    setEntriesFilter(e.target.value as EntriesFilter)
                  }
                  className={`${selectClassName} w-full appearance-none bg-[length:16px_16px] bg-[position:right_8px_center] bg-no-repeat pr-8`}
                  style={{
                    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`,
                  }}
                >
                  <option value="all">All</option>
                  <option value="not_received">Not received</option>
                  <option value="received">Received</option>
                  <option value="rejected">Rejected</option>
                  <option value="selected">Selected</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 min-h-[2.625rem]">
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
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
                  <button
                    type="button"
                    onClick={bulkSelect}
                    disabled={bulkPending}
                    aria-busy={activeBulkAction === "select"}
                    className={`${bulkActionButtonClass} relative whitespace-nowrap`}
                  >
                    <Star
                      className={`w-5 h-5 shrink-0${
                        activeBulkAction === "select" ? " invisible" : ""
                      }`}
                      fill="none"
                      strokeWidth={2}
                      aria-hidden
                    />
                    <span
                      className={
                        activeBulkAction === "select" ? "invisible" : undefined
                      }
                    >
                      Select
                    </span>
                    {activeBulkAction === "select" && (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <BulkControlSpinner />
                      </span>
                    )}
                  </button>
                </div>
              )}
              <p className="text-sm text-slate-600">
                {selectedIds.length > 0
                  ? filteredBooks.length === books.length ||
                    selectedIds.length === filteredBooks.length
                    ? `${selectedIds.length} selected out of ${books.length} books`
                    : `${selectedIds.length} selected out of ${filteredBooks.length} listed out of ${books.length} books`
                  : `Listing ${filteredBooks.length} of ${books.length} books`}
              </p>
            </div>

            <JudgingEntriesTable
              rows={tableRows}
              variant="sub_judge"
              emptyMessage="No books match your filters"
              selectedIds={selectedIds}
              onSelectedIdsChange={setSelectedIds}
              selectionDisabled={submitted}
              sortLocked={submitted}
              onSortLockedAttempt={() => setReorderLockedOpen(true)}
              renderExpanded={renderBookDetail}
            />
          </>
        )}
      </div>

      {incompleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setIncompleteOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="incomplete-selection-title"
          >
            <h3
              id="incomplete-selection-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              Selection incomplete
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              You need to select {booksPerSelection} books before you can
              submit your selection
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setIncompleteOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {forwardedLockedOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setForwardedLockedOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="forwarded-locked-title"
          >
            <h3
              id="forwarded-locked-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              Button disabled
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              Now that your selection has been forwarded, the status of the books can&apos;t be changed.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setForwardedLockedOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {postedLockedOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setPostedLockedOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="posted-locked-title"
          >
            <h3
              id="posted-locked-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              Button disabled
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              Now that the selection has been posted, the status of the
              selection can&apos;t be changed. (If you haven&apos;t actually
              posted the books, please do so ASAP!)
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setPostedLockedOpen(false)}
                className="flex-1 border-2 border-[#23100A] bg-transparent hover:bg-[#23100A]/5 text-[#23100A] font-semibold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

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
              Now that the selection has been posted, the order of the books
              can&apos;t be changed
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

      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-shortlist-title"
          >
            <h3
              id="submit-shortlist-title"
              className="text-lg font-semibold text-slate-900 mb-2"
            >
              Submit your selection?
            </h3>
            <p className="text-base text-slate-600 leading-relaxed mb-5">
              This will send your selection of {shortlistTarget} books to the
              head judge. You won&apos;t be able to change it afterwards.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={confirmSubmit}
                className="flex-1 border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] text-[#23100A] font-bold py-2.5 px-4 rounded-lg text-base transition-colors"
              >
                Yes, submit selection
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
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
