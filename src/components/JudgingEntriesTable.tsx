"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { ChevronDown, Star } from "lucide-react";

export type JudgingTableRow = {
  id: string;
  applicantName: string;
  bookTitle: string;
  reference: string;
  /** ISO date — shown as Entry date */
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
}: JudgingEntriesTableProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [uncontrolledSelectedIds, setUncontrolledSelectedIds] = useState<
    Set<string>
  >(() => new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);
  const isSelectionControlled = selectedIdsProp !== undefined;
  const selectedIds = isSelectionControlled
    ? new Set(selectedIdsProp)
    : uncontrolledSelectedIds;
  const showHeadCols = variant === "head_judge";
  const showFilterJudge = variant === "main_judge";
  const showStatusCols = variant === "sub_judge" || variant === "main_judge";
  const colCount = columnCount(variant);
  const visibleIds = rows.map((row) => row.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));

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
    const next = new Set(selectedIds);
    for (const id of visibleIds) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    commitSelectedIds(next);
  }

  function setRowSelected(id: string, checked: boolean) {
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
        className={`w-full text-left text-sm ${
          showHeadCols
            ? "min-w-[640px]"
            : showFilterJudge
              ? "min-w-0 md:min-w-[560px]"
              : "min-w-0 md:min-w-[480px]"
        }`}
      >
        <thead className="bg-slate-50 border-b border-slate-200">
          <tr>
            <th className="w-10 p-0" scope="col">
              <label className="flex h-full min-h-[2.75rem] w-full cursor-pointer items-center justify-center px-2 py-2.5">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={(e) => setVisibleSelected(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-slate-700 focus:ring-slate-500/30"
                />
                <span className="sr-only">Select all visible entries</span>
              </label>
            </th>
            <th className="px-3 py-2.5 font-semibold text-slate-600" scope="col">
              Book title
            </th>
            <th
              className={`px-3 py-2.5 font-semibold text-slate-600 ${
                showHeadCols ? "" : "hidden md:table-cell"
              }`}
              scope="col"
            >
              Applicant
            </th>
            {showHeadCols ? (
              <>
                <th className="px-3 py-2.5 font-semibold text-slate-600" scope="col">
                  Reference
                </th>
                <th className="px-3 py-2.5 font-semibold text-slate-600" scope="col">
                  Entry date
                </th>
                <th className="px-3 py-2.5 font-semibold text-slate-600" scope="col">
                  Stage
                </th>
                <th className="px-3 py-2.5 font-semibold text-slate-600" scope="col">
                  Judge
                </th>
                <th className="px-3 py-2.5 font-semibold text-slate-600" scope="col">
                  Payment
                </th>
              </>
            ) : null}
            {showFilterJudge ? (
              <th
                className="hidden md:table-cell px-3 py-2.5 font-semibold text-slate-600"
                scope="col"
              >
                Filter judge
              </th>
            ) : null}
            {showStatusCols ? (
              <>
                <th className="px-3 py-2.5 font-semibold text-slate-600" scope="col">
                  Status
                </th>
                <th
                  className="hidden md:table-cell px-3 py-2.5 font-semibold text-slate-600"
                  scope="col"
                >
                  Entry date
                </th>
              </>
            ) : null}
            <th className="w-10 px-2 py-2.5" scope="col">
              <span className="sr-only">Expand</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => {
            const expanded = expandedIds.has(row.id);
            return (
              <TableRowGroup
                key={row.id}
                row={row}
                expanded={expanded}
                selected={selectedIds.has(row.id)}
                variant={variant}
                showHeadCols={showHeadCols}
                showFilterJudge={showFilterJudge}
                showStatusCols={showStatusCols}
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

function TableRowGroup({
  row,
  expanded,
  selected,
  variant,
  showHeadCols,
  showFilterJudge,
  showStatusCols,
  colCount,
  onToggle,
  onSelectedChange,
  renderExpanded,
}: {
  row: JudgingTableRow;
  expanded: boolean;
  selected: boolean;
  variant: JudgingEntriesTableVariant;
  showHeadCols: boolean;
  showFilterJudge: boolean;
  showStatusCols: boolean;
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
        <td
          className="p-0 align-middle"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <label className="flex h-full min-h-[2.75rem] w-full cursor-pointer items-center justify-center px-2 py-2.5">
            <input
              type="checkbox"
              checked={selected}
              onChange={(e) => onSelectedChange(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-slate-700 focus:ring-slate-500/30"
            />
            <span className="sr-only">Select {row.bookTitle}</span>
          </label>
        </td>
        <td className="px-3 py-2.5 font-medium text-slate-900 align-middle">
          {row.bookTitle}
        </td>
        <td
          className={`px-3 py-2.5 text-slate-900 align-middle ${
            showHeadCols ? "" : "hidden md:table-cell"
          }`}
        >
          {row.applicantName}
        </td>
        {showHeadCols ? (
          <>
            <td className="px-3 py-2.5 font-semibold tracking-wide text-slate-600 align-middle whitespace-nowrap">
              {row.reference}
            </td>
            <td className="px-3 py-2.5 text-slate-600 align-middle whitespace-nowrap">
              {formatDate(row.enteredDate)}
            </td>
            <td className="px-3 py-2.5 text-slate-600 align-middle whitespace-nowrap">
              {row.stageLabel}
            </td>
            <td className="px-3 py-2.5 text-slate-600 align-middle">
              {row.judgeName ?? (
                <span className="font-medium text-amber-800">Unassigned</span>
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
          <td className="hidden md:table-cell px-3 py-2.5 text-slate-600 align-middle">
            {row.judgeName ?? (
              <span className="font-medium text-amber-800">Unassigned</span>
            )}
          </td>
        ) : null}
        {showStatusCols ? (
          <>
            <td className="px-3 py-2.5 text-slate-600 align-middle whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5">
                {((variant === "sub_judge" && row.statusTone === "selected") ||
                  (variant === "main_judge" &&
                    row.statusTone === "prizewinner")) && (
                  <Star
                    className="h-4 w-4 text-[#23100A]"
                    fill="currentColor"
                    strokeWidth={2}
                    aria-hidden
                  />
                )}
                {row.statusLabel}
              </span>
            </td>
            <td className="hidden md:table-cell px-3 py-2.5 text-slate-600 align-middle whitespace-nowrap">
              {formatDate(row.enteredDate)}
            </td>
          </>
        ) : null}
        <td className="px-2 py-2.5 align-middle">
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600"
            aria-hidden
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`}
              strokeWidth={2}
            />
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
