"use client";

import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowDown, ArrowUp, ChevronDown, Star } from "lucide-react";

type SortKey =
  | "bookTitle"
  | "applicantName"
  | "reference"
  | "enteredDate"
  | "stageLabel"
  | "judgeName"
  | "statusLabel"
  | "paymentAmountGBP";

type SortDirection = "asc" | "desc";

export type JudgingTableRow = {
  id: string;
  applicantName: string;
  bookTitle: string;
  reference: string;
  /** ISO datetime — sorted in full; shown as Entry date (date only). */
  enteredDate: string;
  stageLabel: string;
  /** Sub-judge / main-judge status column */
  statusLabel?: string;
  /** Sub-judge / main-judge row highlight */
  statusTone?:
    | "rejected"
    | "selected"
    | "prizewinner"
    | "awaiting_selection"
    | "default";
  /** Assigned filter (sub) judge */
  judgeName?: string | null;
  paymentAmountGBP?: number;
  /** When true, this row's checkbox is disabled. */
  checkboxDisabled?: boolean;
  /**
   * Main-judge primary list group. Lower comes first.
   * 0 = in Selection (column sort applies here only)
   * 1 = not in Selection, not filter-rejected
   * 2 = not in Selection, filter-rejected
   */
  sortGroup?: 0 | 1 | 2;
  /** Prize.displayOrder when this row has a prize; used by Status sort. */
  prizeDisplayOrder?: number | null;
  /** Main-judge Judgement.accepted; used by Status sort within Selection. */
  judgementAccepted?: boolean | null;
};

export type JudgingEntriesTableVariant = "sub_judge" | "main_judge" | "head_judge";

export type JudgingEntriesTableProps = {
  rows: JudgingTableRow[];
  variant?: JudgingEntriesTableVariant;
  renderExpanded: (row: JudgingTableRow) => ReactNode;
  emptyMessage?: string;
  /** Controlled selection; omit both to manage selection internally. */
  selectedIds?: string[];
  onSelectedIdsChange?: (ids: string[]) => void;
  /** When true, checkboxes are cleared visually and cannot be changed. */
  selectionDisabled?: boolean;
  /** When true, the selection checkbox column is omitted entirely. */
  hideSelection?: boolean;
  /** When true, the Filter judge column is omitted entirely. */
  hideFilterJudge?: boolean;
  /** When true, show a Charge column (entry fee for the book). */
  showCharge?: boolean;
  /** When true, column sort clicks are blocked and rows keep the given order. */
  sortLocked?: boolean;
  /** Called when a sort header is clicked while sortLocked. */
  onSortLockedAttempt?: () => void;
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatGBP(amount: number): string {
  return `£${amount.toLocaleString("en-GB")}`;
}

function rowBackgroundClass(
  expanded: boolean,
  tone: JudgingTableRow["statusTone"],
  variant: JudgingEntriesTableVariant
): string {
  if (variant === "sub_judge") {
    if (tone === "rejected") {
      return "bg-red-50 hover:bg-red-100/70";
    }
    if (tone === "selected") {
      return "bg-amber-50 hover:bg-amber-100/70";
    }
  }

  if (variant === "main_judge") {
    if (tone === "rejected") {
      return "bg-red-50 hover:bg-red-100/70";
    }
    if (tone === "prizewinner") {
      return "bg-orange-50 hover:bg-orange-100/70";
    }
    if (tone === "awaiting_selection") {
      return "bg-slate-100 hover:bg-slate-200/80";
    }
  }

  return expanded
    ? "bg-slate-50/80 hover:bg-slate-100/70"
    : "bg-white hover:bg-slate-50";
}

function expandedRowBackgroundClass(
  tone: JudgingTableRow["statusTone"],
  variant: JudgingEntriesTableVariant
): string {
  if (variant === "main_judge" && tone === "awaiting_selection") {
    return "bg-slate-200/70";
  }
  return "bg-slate-50/60";
}

function columnCount(variant: JudgingEntriesTableVariant): number {
  switch (variant) {
    case "head_judge":
      return 9;
    case "main_judge":
      return 7;
    case "sub_judge":
    default:
      return 6;
  }
}

/**
 * Shared expandable entries table for sub-judge and head-judge dashboards.
 * One expand control per row reveals an inline detail panel underneath.
 */
export default function JudgingEntriesTable({
  rows,
  variant = "sub_judge",
  renderExpanded,
  emptyMessage = "No entries to show",
  selectedIds: selectedIdsProp,
  onSelectedIdsChange,
  selectionDisabled = false,
  hideSelection = false,
  hideFilterJudge = false,
  showCharge = false,
  sortLocked = false,
  onSortLockedAttempt,
}: JudgingEntriesTableProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [uncontrolledSelectedIds, setUncontrolledSelectedIds] = useState<
    Set<string>
  >(() => new Set());
  const [sortKey, setSortKey] = useState<SortKey>("bookTitle");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const selectAllRef = useRef<HTMLInputElement>(null);
  const isSelectionControlled = selectedIdsProp !== undefined;
  const selectedIds = selectionDisabled || hideSelection
    ? new Set<string>()
    : isSelectionControlled
      ? new Set(selectedIdsProp)
      : uncontrolledSelectedIds;
  const showHeadCols = variant === "head_judge";
  const showFilterJudge = variant === "main_judge" && !hideFilterJudge;
  const showStatusCols = variant === "sub_judge" || variant === "main_judge";
  const colCount =
    columnCount(variant) -
    (hideSelection ? 1 : 0) -
    (hideFilterJudge && variant === "main_judge" ? 1 : 0) +
    (showCharge ? 1 : 0);

  const sortedRows = useMemo(
    () =>
      sortLocked ? rows : sortJudgingRows(rows, sortKey, sortDirection),
    [rows, sortKey, sortDirection, sortLocked]
  );

  const visibleIds = sortedRows.map((row) => row.id);
  const selectableVisibleIds = sortedRows
    .filter((row) => !row.checkboxDisabled)
    .map((row) => row.id);

  function handleSort(key: SortKey) {
    if (sortLocked) {
      onSortLockedAttempt?.();
      return;
    }
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDirection("asc");
  }
  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = selectableVisibleIds.some((id) =>
    selectedIds.has(id)
  );
  const headerCheckboxDisabled =
    selectionDisabled || selectableVisibleIds.length === 0;

  useEffect(() => {
    const el = selectAllRef.current;
    if (!el) return;
    el.indeterminate = someVisibleSelected && !allVisibleSelected;
  }, [someVisibleSelected, allVisibleSelected]);

  function commitSelectedIds(next: Set<string>) {
    if (!isSelectionControlled) {
      setUncontrolledSelectedIds(next);
    }
    onSelectedIdsChange?.(Array.from(next));
  }

  function toggle(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function setVisibleSelected(checked: boolean) {
    if (selectionDisabled) return;
    const next = new Set(selectedIds);
    if (checked) {
      for (const id of selectableVisibleIds) next.add(id);
    } else {
      for (const id of visibleIds) next.delete(id);
    }
    commitSelectedIds(next);
  }

  function setRowSelected(id: string, checked: boolean) {
    if (selectionDisabled) return;
    const row = rows.find((item) => item.id === id);
    if (row?.checkboxDisabled) return;
    const next = new Set(selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    commitSelectedIds(next);
  }

  if (rows.length === 0) {
    return (
      <p className="text-base text-slate-600 py-8 text-center border border-dashed border-slate-200 rounded-lg">
        {emptyMessage}
      </p>
    );
  }

  return (
    <div className="border border-slate-200 rounded-lg overflow-x-auto">
      <table
        className={`w-full table-fixed text-left text-sm ${
          showHeadCols
            ? "min-w-[720px]"
            : showFilterJudge
              ? "min-w-[560px] md:min-w-[640px]"
              : "min-w-[420px] md:min-w-[560px]"
        }`}
      >
        <JudgingTableColGroup
          hideSelection={hideSelection}
          showHeadCols={showHeadCols}
          showFilterJudge={showFilterJudge}
          showStatusCols={showStatusCols}
          showCharge={showCharge}
        />
        <thead className="bg-slate-50 border-b border-slate-200">
          <tr>
            {!hideSelection && (
            <th className="w-10 p-0" scope="col">
              <label
                className={`flex h-full min-h-[2.75rem] w-full items-center justify-center px-2 py-2.5 ${
                  headerCheckboxDisabled
                    ? "cursor-not-allowed"
                    : "cursor-pointer"
                }`}
              >
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={headerCheckboxDisabled}
                  onChange={(e) => setVisibleSelected(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-slate-700 focus:ring-slate-500/30 disabled:opacity-40 disabled:cursor-not-allowed"
                />
                <span className="sr-only">Select all visible entries</span>
              </label>
            </th>
            )}
            <SortableHeader
              label="Book title"
              columnKey="bookTitle"
              sortKey={sortKey}
              sortDirection={sortDirection}
              sortLocked={sortLocked}
              onSort={handleSort}
            />
            <SortableHeader
              label="Applicant"
              columnKey="applicantName"
              sortKey={sortKey}
              sortDirection={sortDirection}
              sortLocked={sortLocked}
              onSort={handleSort}
              className={showHeadCols ? undefined : "hidden md:table-cell"}
            />
            {showHeadCols ? (
              <>
                <SortableHeader
                  label="Reference"
                  columnKey="reference"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  sortLocked={sortLocked}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Entry date"
                  columnKey="enteredDate"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  sortLocked={sortLocked}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Stage"
                  columnKey="stageLabel"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  sortLocked={sortLocked}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Judge"
                  columnKey="judgeName"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  sortLocked={sortLocked}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Payment"
                  columnKey="paymentAmountGBP"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  sortLocked={sortLocked}
                  onSort={handleSort}
                />
              </>
            ) : null}
            {showFilterJudge ? (
              <SortableHeader
                label="Filter judge"
                columnKey="judgeName"
                sortKey={sortKey}
                sortDirection={sortDirection}
                sortLocked={sortLocked}
                onSort={handleSort}
                className="hidden md:table-cell"
              />
            ) : null}
            {showStatusCols ? (
              <>
                <SortableHeader
                  label="Status"
                  columnKey="statusLabel"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  sortLocked={sortLocked}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Entry date"
                  columnKey="enteredDate"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  sortLocked={sortLocked}
                  onSort={handleSort}
                  className="hidden md:table-cell"
                />
              </>
            ) : null}
            {showCharge ? (
              <SortableHeader
                label="Charge"
                columnKey="paymentAmountGBP"
                sortKey={sortKey}
                sortDirection={sortDirection}
                sortLocked={sortLocked}
                onSort={handleSort}
              />
            ) : null}
            <th className="w-[3.125rem] p-0" scope="col">
              <span className="sr-only">Expand</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sortedRows.map((row) => {
            const expanded = expandedIds.has(row.id);
            return (
              <TableRowGroup
                key={row.id}
                row={row}
                expanded={expanded}
                selected={selectedIds.has(row.id)}
                selectionDisabled={
                  selectionDisabled || Boolean(row.checkboxDisabled)
                }
                hideSelection={hideSelection}
                variant={variant}
                showHeadCols={showHeadCols}
                showFilterJudge={showFilterJudge}
                showStatusCols={showStatusCols}
                showCharge={showCharge}
                colCount={colCount}
                onToggle={() => toggle(row.id)}
                onSelectedChange={(checked) =>
                  setRowSelected(row.id, checked)
                }
                renderExpanded={renderExpanded}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function compareSortValues(
  left: string | number,
  right: string | number,
  direction: SortDirection
): number {
  const factor = direction === "asc" ? 1 : -1;
  if (typeof left === "number" && typeof right === "number") {
    return (left - right) * factor;
  }
  return (
    String(left).localeCompare(String(right), undefined, {
      sensitivity: "base",
      numeric: true,
    }) * factor
  );
}

function statusSortTier(row: JudgingTableRow): 0 | 1 | 2 {
  if (typeof row.prizeDisplayOrder === "number") return 0;
  if (row.judgementAccepted === true) return 1;
  return 2;
}

function compareSelectionStatusRows(
  a: JudgingTableRow,
  b: JudgingTableRow,
  direction: SortDirection
): number {
  const tierA = statusSortTier(a);
  const tierB = statusSortTier(b);
  if (tierA !== tierB) return tierA - tierB;

  if (tierA === 0) {
    const orderCmp = compareSortValues(
      a.prizeDisplayOrder ?? 0,
      b.prizeDisplayOrder ?? 0,
      direction
    );
    if (orderCmp !== 0) return orderCmp;
  }

  const statusCmp = compareSortValues(
    a.statusLabel ?? "",
    b.statusLabel ?? "",
    direction
  );
  if (statusCmp !== 0) return statusCmp;

  return compareSortValues(a.bookTitle, b.bookTitle, "asc");
}

function sortRowsByKey(
  rows: JudgingTableRow[],
  key: SortKey,
  direction: SortDirection
): JudgingTableRow[] {
  if (key === "statusLabel") {
    const usesSelectionStatusOrder = rows.some(
      (row) =>
        typeof row.prizeDisplayOrder === "number" ||
        row.judgementAccepted !== undefined
    );
    if (usesSelectionStatusOrder) {
      return [...rows].sort((a, b) =>
        compareSelectionStatusRows(a, b, direction)
      );
    }
  }

  return [...rows].sort((a, b) =>
    compareSortValues(sortValue(a, key), sortValue(b, key), direction)
  );
}

function sortJudgingRows(
  rows: JudgingTableRow[],
  key: SortKey,
  direction: SortDirection
): JudgingTableRow[] {
  const usesSortGroups = rows.some((row) => row.sortGroup !== undefined);
  if (!usesSortGroups) {
    return sortRowsByKey(rows, key, direction);
  }

  const inSelection: JudgingTableRow[] = [];
  const notRejected: JudgingTableRow[] = [];
  const rejected: JudgingTableRow[] = [];

  for (const row of rows) {
    if (row.sortGroup === 0) inSelection.push(row);
    else if (row.sortGroup === 2) rejected.push(row);
    else notRejected.push(row);
  }

  return [
    ...sortRowsByKey(inSelection, key, direction),
    ...sortRowsByKey(notRejected, "bookTitle", "asc"),
    ...sortRowsByKey(rejected, "bookTitle", "asc"),
  ];
}

function sortValue(
  row: JudgingTableRow,
  key: SortKey
): string | number {
  switch (key) {
    case "bookTitle":
      return row.bookTitle;
    case "applicantName":
      return row.applicantName;
    case "reference":
      return row.reference;
    case "enteredDate":
      return row.enteredDate;
    case "stageLabel":
      return row.stageLabel;
    case "judgeName":
      return row.judgeName?.trim() || "";
    case "statusLabel":
      return row.statusLabel ?? "";
    case "paymentAmountGBP":
      return row.paymentAmountGBP ?? Number.NEGATIVE_INFINITY;
  }
}

function JudgingTableColGroup({
  hideSelection,
  showHeadCols,
  showFilterJudge,
  showStatusCols,
  showCharge,
}: {
  hideSelection: boolean;
  showHeadCols: boolean;
  showFilterJudge: boolean;
  showStatusCols: boolean;
  showCharge: boolean;
}) {
  if (showHeadCols) {
    return (
      <colgroup>
        {!hideSelection ? <col className="w-10" /> : null}
        <col />
        <col className="w-[14%]" />
        <col className="w-[11%]" />
        <col className="w-[9%]" />
        <col className="w-[10%]" />
        <col className="w-[12%]" />
        <col className="w-[8%]" />
        <col className="w-[3.125rem]" />
      </colgroup>
    );
  }

  return (
    <colgroup>
      {!hideSelection ? <col className="w-10" /> : null}
      <col />
      <col
        className={
          showFilterJudge ? "w-[18%]" : "w-[calc(34%+2.2rem)]"
        }
      />
      {showFilterJudge ? <col className="w-[calc(16%+2.2rem)]" /> : null}
      {showStatusCols ? (
        <>
          <col className="w-[8.8rem]" />
          <col className="w-[7.5rem]" />
        </>
      ) : null}
      {showCharge ? <col className="w-[5.5rem]" /> : null}
      <col className="w-[3.125rem]" />
    </colgroup>
  );
}

function SortableHeader({
  label,
  columnKey,
  sortKey,
  sortDirection,
  sortLocked = false,
  onSort,
  className,
}: {
  label: string;
  columnKey: SortKey;
  sortKey: SortKey;
  sortDirection: SortDirection;
  sortLocked?: boolean;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = !sortLocked && sortKey === columnKey;
  return (
    <th
      className={`p-0 ${className ?? ""}`}
      scope="col"
      aria-sort={
        active
          ? sortDirection === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <button
        type="button"
        onClick={() => onSort(columnKey)}
        className="flex h-full min-h-[2.75rem] w-full items-center gap-1 px-3 py-2.5 text-left font-semibold text-slate-600 hover:bg-slate-100/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-slate-400"
      >
        <span className="truncate">{label}</span>
        {active ? (
          sortDirection === "asc" ? (
            <ArrowUp
              className="h-3.5 w-3.5 shrink-0"
              strokeWidth={2.5}
              aria-hidden
            />
          ) : (
            <ArrowDown
              className="h-3.5 w-3.5 shrink-0"
              strokeWidth={2.5}
              aria-hidden
            />
          )
        ) : null}
      </button>
    </th>
  );
}

function TableRowGroup({
  row,
  expanded,
  selected,
  selectionDisabled,
  hideSelection,
  variant,
  showHeadCols,
  showFilterJudge,
  showStatusCols,
  showCharge,
  colCount,
  onToggle,
  onSelectedChange,
  renderExpanded,
}: {
  row: JudgingTableRow;
  expanded: boolean;
  selected: boolean;
  selectionDisabled: boolean;
  hideSelection: boolean;
  variant: JudgingEntriesTableVariant;
  showHeadCols: boolean;
  showFilterJudge: boolean;
  showStatusCols: boolean;
  showCharge: boolean;
  colCount: number;
  onToggle: () => void;
  onSelectedChange: (checked: boolean) => void;
  renderExpanded: (row: JudgingTableRow) => ReactNode;
}) {
  const rowClass = rowBackgroundClass(expanded, row.statusTone, variant);
  const expandLabel = expanded
    ? `Collapse details for ${row.bookTitle}`
    : `Expand details for ${row.bookTitle}`;

  return (
    <>
      <tr
        className={`${rowClass} cursor-pointer`}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onToggle();
          }
        }}
        tabIndex={0}
        role="button"
        aria-expanded={expanded}
        aria-label={expandLabel}
      >
        {!hideSelection && (
        <td
          className="p-0 align-middle"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <label
            className={`flex h-full min-h-[2.75rem] w-full items-center justify-center px-2 py-2.5 ${
              selectionDisabled ? "cursor-not-allowed" : "cursor-pointer"
            }`}
          >
            <input
              type="checkbox"
              checked={selected}
              disabled={selectionDisabled}
              onChange={(e) => onSelectedChange(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-slate-700 focus:ring-slate-500/30 disabled:opacity-40 disabled:cursor-not-allowed"
            />
            <span className="sr-only">Select {row.bookTitle}</span>
          </label>
        </td>
        )}
        <td className="max-w-0 px-3 py-2.5 font-medium text-slate-900 align-middle">
          <span className="block truncate" title={row.bookTitle}>
            {row.bookTitle}
          </span>
        </td>
        <td
          className={`max-w-0 px-3 py-2.5 text-slate-900 align-middle ${
            showHeadCols ? "" : "hidden md:table-cell"
          }`}
        >
          <span className="block truncate" title={row.applicantName}>
            {row.applicantName}
          </span>
        </td>
        {showHeadCols ? (
          <>
            <td className="max-w-0 px-3 py-2.5 font-semibold tracking-wide text-slate-600 align-middle">
              <span className="block truncate" title={row.reference}>
                {row.reference}
              </span>
            </td>
            <td className="px-3 py-2.5 text-slate-600 align-middle whitespace-nowrap">
              {formatDate(row.enteredDate)}
            </td>
            <td className="max-w-0 px-3 py-2.5 text-slate-600 align-middle">
              <span className="block truncate" title={row.stageLabel}>
                {row.stageLabel}
              </span>
            </td>
            <td className="max-w-0 px-3 py-2.5 text-slate-600 align-middle">
              {row.judgeName ? (
                <span className="block truncate" title={row.judgeName}>
                  {row.judgeName}
                </span>
              ) : (
                <span className="block truncate font-medium text-amber-800">
                  Unassigned
                </span>
              )}
            </td>
            <td className="px-3 py-2.5 text-slate-600 align-middle tabular-nums whitespace-nowrap">
              {typeof row.paymentAmountGBP === "number"
                ? formatGBP(row.paymentAmountGBP)
                : "—"}
            </td>
          </>
        ) : null}
        {showFilterJudge ? (
          <td className="hidden md:table-cell max-w-0 px-3 py-2.5 text-slate-600 align-middle">
            {row.judgeName ? (
              <span className="block truncate" title={row.judgeName}>
                {row.judgeName}
              </span>
            ) : (
              <span className="block truncate font-medium text-amber-800">
                Unassigned
              </span>
            )}
          </td>
        ) : null}
        {showStatusCols ? (
          <>
            <td className="max-w-0 px-3 py-2.5 text-slate-600 align-middle">
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                {((variant === "sub_judge" && row.statusTone === "selected") ||
                  (variant === "main_judge" &&
                    row.statusTone === "prizewinner")) && (
                  <Star
                    className="h-4 w-4 shrink-0 text-[#23100A]"
                    fill="currentColor"
                    strokeWidth={2}
                    aria-hidden
                  />
                )}
                <span className="truncate" title={row.statusLabel}>
                  {row.statusLabel}
                </span>
              </span>
            </td>
            <td className="hidden md:table-cell px-3 py-2.5 text-slate-600 align-middle whitespace-nowrap">
              {formatDate(row.enteredDate)}
            </td>
          </>
        ) : null}
        {showCharge ? (
          <td className="px-3 py-2.5 text-slate-600 align-middle tabular-nums whitespace-nowrap">
            {typeof row.paymentAmountGBP === "number"
              ? formatGBP(row.paymentAmountGBP)
              : "—"}
          </td>
        ) : null}
        <td className="p-0 align-middle">
          <span className="flex h-full min-h-[2.75rem] w-full items-center justify-center pl-3 pr-1.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600"
              aria-hidden
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`}
                strokeWidth={2}
              />
            </span>
          </span>
        </td>
      </tr>
      {expanded && (
        <tr className={expandedRowBackgroundClass(row.statusTone, variant)}>
          <td colSpan={colCount} className="px-3 py-4 border-t border-slate-100">
            {renderExpanded(row)}
          </td>
        </tr>
      )}
    </>
  );
}

export { formatDate, formatGBP };
