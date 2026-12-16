"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Star } from "lucide-react";

import ShippingAddressPanel from "@/components/ShippingAddressPanel";
import JudgingEntriesTable, {
  type JudgingTableRow,
} from "@/components/JudgingEntriesTable";
import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";
import {
  saveSubJudgeReview,
  setSubJudgePassed,
  setSubJudgeReceived,
  setSubJudgeShortlisted,
  submitSubJudgeShortlist,
} from "@/app/dashboard/subjudge-actions";

type EntriesFilter =
  | "all"
  | "not_received"
  | "received"
  | "rejected"
  | "selected";

type SubJudgeDashboardProps = {
  data: SubJudgeDashboardData;
  onSignOut: () => void;
};

const selectClassName =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A]";

const textareaClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A] min-h-[112px] resize-y";

function statusLabelForBook(
  status: SubJudgeDashboardData["books"][number]["status"]
): string {
  switch (status) {
    case "SUBMITTED":
      return "Not received";
    case "SUB_RECEIVED":
      return "Received";
    case "SUB_SELECTED":
      return "Selected";
    case "SUB_REJECTED":
      return "Rejected";
    case "SUB_SENT":
    case "MAIN_RECEIVED":
    case "MAIN_REJECTED":
    case "PRIZEWINNER":
      return "Forwarded";
    default:
      return status;
  }
}

function statusToneForBook(
  status: SubJudgeDashboardData["books"][number]["status"]
): JudgingTableRow["statusTone"] {
  if (status === "SUB_REJECTED") return "rejected";
  if (
    status === "SUB_SELECTED" ||
    status === "SUB_SENT" ||
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "PRIZEWINNER"
  ) {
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
    statusLabel: statusLabelForBook(book.status),
    statusTone: statusToneForBook(book.status),
  };
}

export default function SubJudgeDashboard({
  data,
  onSignOut,
}: SubJudgeDashboardProps) {
  const {
    books,
    booksPerSelection,
    submitted,
    headJudgeShipping,
    shortlistParcelReference,
  } = data;
  const [isPending, startTransition] = useTransition();
  const [actionError, setActionError] = useState("");
  const [rowWarning, setRowWarning] = useState<{
    bookId: string;
    message: string;
  } | null>(null);
  const [rowWarningFading, setRowWarningFading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [entriesFilter, setEntriesFilter] = useState<EntriesFilter>("all");
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(books.map((book) => [book.id, book.feedback]))
  );
  const [qrDataUrl, setQrDataUrl] = useState("");

  useEffect(() => {
    setReviewDrafts(
      Object.fromEntries(books.map((book) => [book.id, book.feedback]))
    );
  }, [books]);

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

  const passedCount = passedIds.size;

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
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
  }, [books, searchQuery, entriesFilter]);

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
  const canSubmit =
    shortlistTarget > 0 &&
    starredIds.length === shortlistTarget &&
    !submitted &&
    !isPending;

  function getReviewText(bookId: string): string {
    return reviewDrafts[bookId] ?? "";
  }

  function runAction(action: () => Promise<void>) {
    setActionError("");
    startTransition(() => {
      void action().catch((error: unknown) => {
        setActionError(
          error instanceof Error ? error.message : "Something went wrong."
        );
      });
    });
  }

  function toggleReceived(id: string) {
    if (submitted || isPending) return;
    setActionError("");
    setRowWarning(null);

    const book = books.find((item) => item.id === id);
    if (!book) return;

    runAction(async () => {
      await setSubJudgeReceived(id, !book.received);
    });
  }

  function togglePassed(id: string) {
    if (submitted || isPending) return;
    setActionError("");
    setRowWarning(null);

    const alreadyPassed = passedIds.has(id);

    runAction(async () => {
      await setSubJudgePassed(id, !alreadyPassed);
    });
  }

  function toggleStar(id: string) {
    if (submitted || isPending) return;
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

    runAction(async () => {
      await saveSubJudgeReview(id, getReviewText(id));
      await setSubJudgeShortlisted(id, !alreadyStarred);
    });
  }

  function handleReviewChange(id: string, value: string) {
    setReviewDrafts((prev) => ({ ...prev, [id]: value }));
  }

  function handleReviewBlur(id: string) {
    if (submitted) return;
    const draft = reviewDrafts[id] ?? "";
    const saved = books.find((book) => book.id === id)?.feedback ?? "";
    if (draft.trim() === saved.trim()) return;

    runAction(async () => {
      await saveSubJudgeReview(id, draft);
    });
  }

  function confirmSubmit() {
    setConfirmOpen(false);
    runAction(async () => {
      await submitSubJudgeShortlist();
    });
  }

  useEffect(() => {
    if (!submitted || shortlisted.length === 0) return;
    let cancelled = false;
    async function generateQr() {
      const QRCode = (await import("qrcode")).default;
      const payload = shortlisted
        .map((book) => `${book.reference}:${book.id}`)
        .join("|");
      const dataUrl = await QRCode.toDataURL(payload, {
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
  }, [submitted, shortlisted]);

  if (submitted) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Post books to head judge
            </h1>
            <p className="text-base text-slate-600 mt-1">
              {data.judgeName} · next step after submitting your shortlist
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="text-sm text-slate-600 underline hover:text-slate-600"
          >
            Sign out
          </button>
        </div>

        <div
          className="border-2 border-emerald-400 rounded-xl bg-emerald-50 px-4 py-3 font-medium text-base text-emerald-800"
          role="status"
        >
          Your shortlist has been submitted. Please post these books to the
          head judge.
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">
            Print label and post
          </h2>
          <p className="text-base text-slate-600">
            Click &ldquo;Print label&rdquo;, stick the label on the parcel, and
            send all {shortlisted.length} books to the head judge. Include each
            book&apos;s entry reference on the parcel.
          </p>
          {headJudgeShipping ? (
            <ShippingAddressPanel
              shipping={headJudgeShipping}
              reference={shortlistParcelReference}
              qrDataUrl={qrDataUrl}
              showPrintButton={Boolean(qrDataUrl)}
              printLabelId="print-label-head-judge"
            />
          ) : (
            <p className="text-base text-slate-600">
              Head judge posting address is not available yet. Contact the
              organisers before posting.
            </p>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">Books to post</h2>
          <p className="text-base text-slate-600">
            Your shortlist of {shortlisted.length} books for the head judge.
          </p>
          <ol className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {shortlisted.map((book, index) => (
              <li
                key={book.id}
                className="flex items-start gap-3 px-4 py-3.5 bg-white"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FFE169] border-2 border-[#23100A] text-sm font-bold text-[#23100A]">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 italic">
                    {book.bookTitle}
                  </p>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {book.applicantName}
                  </p>
                  <p className="text-sm font-semibold text-slate-600 tracking-wide mt-0.5">
                    {book.reference}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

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

    return (
      <div className="space-y-4 max-w-2xl">
        {multiBook && (
          <p className="text-sm font-medium text-slate-600">
            {book.bookIndexFromApplicant} of {book.booksFromApplicant} from this
            applicant
          </p>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleReceived(book.id)}
              disabled={isPending}
              aria-pressed={received}
              className={receivedButtonClass}
            >
              {received ? "Received" : "Mark as received"}
            </button>
            {received && (
              <>
                <button
                  type="button"
                  onClick={() => togglePassed(book.id)}
                  disabled={isPending}
                  className={rejectButtonClass}
                >
                  {passed ? "Rejected" : "Reject"}
                </button>
                <button
                  type="button"
                  onClick={() => toggleStar(book.id)}
                  disabled={isPending}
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
                </button>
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
              className={textareaClassName}
            />
            <p className="mt-3 text-sm text-slate-600">
              Reference:{" "}
              <span className="font-semibold tracking-wide text-slate-900">
                {formatEntryReference(book.reference, book.bookNumber)}
              </span>
            </p>
          </div>
        )}

        {!received && (
          <p className="text-sm text-slate-600">
            Reference:{" "}
            <span className="font-semibold tracking-wide text-slate-900">
              {formatEntryReference(book.reference, book.bookNumber)}
            </span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Filter Dashboard
          </h1>
          <p className="text-base text-slate-600 mt-1">
            {data.judgeName} · {data.judgeEmail}
          </p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <button
            type="button"
            onClick={onSignOut}
            className="text-sm text-slate-600 underline hover:text-slate-600"
          >
            Sign out
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => setConfirmOpen(true)}
            className="border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:bg-slate-200 disabled:border-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-[#23100A] font-bold py-2.5 px-5 rounded-lg text-base transition-colors"
          >
            Submit selection
          </button>
        </div>
      </div>

      <p className="text-sm text-slate-600">
        Selection {starredIds.length}/{shortlistTarget || booksPerSelection}
        {shortlistTarget > 0 &&
        starredIds.length > 0 &&
        starredIds.length < shortlistTarget
          ? ` — select ${shortlistTarget - starredIds.length} more to enable submission`
          : null}
        {" · "}
        {passedCount} of {books.length} books rejected
      </p>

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
          <h2 className="text-lg font-semibold text-slate-900">My entries</h2>
          <p className="text-base text-slate-600 mt-0.5">
            Expand a row to mark received, reject, or shortlist.
          </p>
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A]"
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

            <p className="text-sm text-slate-600">
              Showing {filteredBooks.length} of {books.length} books
            </p>

            <JudgingEntriesTable
              rows={tableRows}
              variant="sub_judge"
              emptyMessage="No books match your filters"
              renderExpanded={renderBookDetail}
            />
          </>
        )}
      </div>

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
