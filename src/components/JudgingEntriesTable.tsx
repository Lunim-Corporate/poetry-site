"use client";

import { type ReactNode, useState } from "react";
import { ChevronDown, Star } from "lucide-react";

export type JudgingTableRow = {
  id: string;
  applicantName: string;
  bookTitle: string;
  reference: string;
  /** ISO date — shown as Entry date */
  enteredDate: string;
  stageLabel: string;
  /** Sub-judge status column */
  statusLabel?: string;
  /** Sub-judge row highlight */
  statusTone?: "rejected" | "selected" | "default";
  /** Head-judge columns */
  judgeName?: string | null;
  paymentAmountGBP?: number;
};

export type JudgingEntriesTableProps = {
  rows: JudgingTableRow[];
  /** Extra columns for the head-judge competition overview */
  variant?: "sub_judge" | "head_judge";
  renderExpanded: (row: JudgingTableRow) => ReactNode;
  emptyMessage?: string;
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
  variant: "sub_judge" | "head_judge"
): string {
  if (variant === "sub_judge") {
    if (tone === "rejected") {
      return "bg-red-50 hover:bg-red-100/70";
    }
    if (tone === "selected") {
      return "bg-amber-50 hover:bg-amber-100/70";
    }
  }

  return expanded
    ? "bg-slate-50/80 hover:bg-slate-100/70"
    : "bg-white hover:bg-slate-50";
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
}: JudgingEntriesTableProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const showHeadCols = variant === "head_judge";
  /** Expand control + data columns */
  const colCount = showHeadCols ? 8 : 5;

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
          showHeadCols ? "min-w-[640px]" : "min-w-0 md:min-w-[480px]"
        }`}
      >
        <thead className="bg-slate-50 border-b border-slate-200">
          <tr>
            <th className="w-10 px-2 py-2.5" scope="col">
              <span className="sr-only">Expand</span>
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
            ) : (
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
            )}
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
                variant={variant}
                showHeadCols={showHeadCols}
                colCount={colCount}
                onToggle={() => toggle(row.id)}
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
  variant,
  showHeadCols,
  colCount,
  onToggle,
  renderExpanded,
}: {
  row: JudgingTableRow;
  expanded: boolean;
  variant: "sub_judge" | "head_judge";
  showHeadCols: boolean;
  colCount: number;
  onToggle: () => void;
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
        ) : (
          <>
            <td className="px-3 py-2.5 text-slate-600 align-middle whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5">
                {row.statusTone === "selected" && (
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
        )}
      </tr>
      {expanded && (
        <tr className="bg-slate-50/60">
          <td colSpan={colCount} className="pl-2 pr-4 py-4 border-t border-slate-100">
            {renderExpanded(row)}
          </td>
        </tr>
      )}
    </>
  );
}

export { formatDate, formatGBP };
