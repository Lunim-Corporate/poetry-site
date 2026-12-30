"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import JudgingEntriesTable, {
  formatDate,
  formatGBP,
  type JudgingTableRow,
} from "@/components/JudgingEntriesTable";
import {
  countAwardsByPrizeId,
  expandPlacementFilterPrizeIds,
  prizeDisplayCounts,
} from "@/lib/prizeCapacity";
import type { AdminDashboardViews } from "@/types/admin-dashboard";
import type {
  JudgeDashboardBook,
  JudgeDashboardData,
  SubJudgeSubmissionStatus,
} from "@/types/judge-dashboard";
import type { BookStatus } from "@prisma/client";

import JudgeDashboard from "./JudgeDashboard";
import SubJudgeDashboard from "./SubJudgeDashboard";

type AdminDashboardProps = {
  userName: string;
  userEmail: string;
  data: JudgeDashboardData;
  views?: AdminDashboardViews | null;
  onSignOut: () => void;
  /** "Competition being judged" dropdown, shown above the view switcher. */
  competitionSelect?: ReactNode;
};

const ADMIN_VIEW_KEY = "admin";
const MAIN_JUDGE_VIEW_KEY = "main_judge";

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

function bookToRow(
  book: JudgeDashboardBook,
  prizeNameById: Map<string, string>,
  prizeDisplayOrderById: Map<string, number>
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
    paymentAmountGBP: book.chargeAmountGBP ?? undefined,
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
  views = null,
  onSignOut,
  competitionSelect,
}: AdminDashboardProps) {
  const title = "Dashboard";
  const [loading, setLoading] = useState(true);
  const [selectedView, setSelectedView] = useState(ADMIN_VIEW_KEY);
  const [searchQuery, setSearchQuery] = useState("");
  const [judgeFilter, setJudgeFilter] = useState<string[]>([]);
  const [placementFilter, setPlacementFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const prizes = data.prizes;
  const subJudges = data.subJudges;
  const allBooks = data.books;
  const mainJudge = views?.mainJudge ?? null;
  const filterJudges = views?.filterJudges;
  const selectedFilterJudge =
    selectedView.startsWith("filter:")
      ? (filterJudges ?? []).find(
          (judge) => `filter:${judge.userId}` === selectedView
        ) ?? null
      : null;
  const sortedFilterJudges = useMemo(
    () =>
      [...(filterJudges ?? [])].sort((a, b) => {
        if (a.assignmentOrder === null && b.assignmentOrder === null) {
          return a.name.localeCompare(b.name);
        }
        if (a.assignmentOrder === null) return 1;
        if (b.assignmentOrder === null) return -1;
        return a.assignmentOrder - b.assignmentOrder;
      }),
    [filterJudges]
  );
  const booksSubmittedToMainJudge = useMemo(
    () => allBooks.filter((book) => book.inSelection).length,
    [allBooks]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLoading(false);
    }, 450);
    return () => window.clearTimeout(timer);
  }, []);

  const collectedGBP = useMemo(
    () =>
      allBooks.reduce(
        (sum, book) => sum + (book.chargeAmountGBP ?? 0),
        0
      ),
    [allBooks]
  );

  const awardedByPrizeId = useMemo(
    () => countAwardsByPrizeId(allBooks.map((book) => book.prizeId)),
    [allBooks]
  );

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
  ]);

  const tableRows = useMemo(
    () =>
      filteredBooks.map((book) =>
        bookToRow(book, prizeNameById, prizeDisplayOrderById)
      ),
    [filteredBooks, prizeNameById, prizeDisplayOrderById]
  );

  const bookById = useMemo(() => {
    const map = new Map<string, JudgeDashboardBook>();
    for (const book of allBooks) map.set(book.id, book);
    return map;
  }, [allBooks]);

  function renderExpanded(row: JudgingTableRow) {
    const book = bookById.get(row.id);
    if (!book) return null;

    const multiBook = book.booksFromApplicant > 1;
    const inSelection = book.inSelection;
    const mainReceived = isMainReceivedStatus(book.status);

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
        <dt className="text-slate-600">Filter judge:</dt>
        <dd className="text-left font-medium text-slate-900">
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

        <div className="space-y-4">
          {inSelection &&
            mainReceived &&
            book.mainReview.trim() !== "" && (
              <div>
                <label
                  htmlFor={`main-review-${book.id}`}
                  className="block text-sm font-medium text-slate-600 mb-1"
                >
                  Notes and/or review
                </label>
                <textarea
                  id={`main-review-${book.id}`}
                  value={book.mainReview}
                  disabled
                  className={`${textareaClassName} disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed`}
                />
              </div>
            )}
          {(inSelection || book.status === "SUB_REJECTED") &&
          book.subReview.trim() !== ""
            ? filterJudgeNotes
            : null}
          {entryMeta}
        </div>
      </div>
    );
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

      {competitionSelect}

      <div className="max-w-md">
        <label
          htmlFor="admin-select-view"
          className="block text-sm font-semibold text-slate-600 mb-1"
        >
          Select view
        </label>
        <select
          id="admin-select-view"
          value={selectedView}
          onChange={(e) => setSelectedView(e.target.value)}
          className={`${selectClassName} w-full`}
          style={selectChevronStyle}
        >
          <option value={ADMIN_VIEW_KEY}>My admin view</option>
          {mainJudge ? (
            <option value={MAIN_JUDGE_VIEW_KEY}>
              Main judge, {mainJudge.name} ({booksSubmittedToMainJudge})
            </option>
          ) : null}
          {sortedFilterJudges.map((judge) => (
            <option
              key={judge.userId}
              value={`filter:${judge.userId}`}
              disabled={judge.assignmentOrder === null}
            >
              Filter judge, {judge.name} ({judge.data.books.length})
            </option>
          ))}
        </select>
      </div>

      {selectedView === MAIN_JUDGE_VIEW_KEY && mainJudge ? (
        <JudgeDashboard
          userName={mainJudge.name}
          userEmail={mainJudge.email}
          data={data}
          onSignOut={onSignOut}
          hideHeader
        />
      ) : null}

      {selectedFilterJudge ? (
        <SubJudgeDashboard
          data={selectedFilterJudge.data}
          onSignOut={onSignOut}
          hideHeader
          actingAsUserId={selectedFilterJudge.userId}
        />
      ) : null}

      {selectedView === ADMIN_VIEW_KEY && loading ? (
        <AdminDashboardSkeleton />
      ) : null}

      {selectedView === ADMIN_VIEW_KEY && !loading ? (
      <div className="bg-white border border-slate-200 rounded-xl p-5 md:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Entries</h2>
          </div>
          <p
            className="text-base font-semibold text-slate-900 tabular-nums"
            role="status"
          >
            {formatGBP(collectedGBP)} collected
          </p>
        </div>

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

        <p className="text-sm text-slate-600">
          Listing {filteredBooks.length} of {allBooks.length} books
        </p>

        <JudgingEntriesTable
          rows={tableRows}
          variant="main_judge"
          emptyMessage="No entries match your filters"
          hideSelection
          hideFilterJudge
          showCharge
          renderExpanded={renderExpanded}
        />
      </div>
      ) : null}
    </div>
  );
}

function AdminDashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-3">
        <span
          className="h-5 w-5 rounded-full border-2 border-[#23100A] border-t-transparent animate-spin"
          aria-hidden
        />
        <span className="text-base text-slate-600">Loading admin dashboard…</span>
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
