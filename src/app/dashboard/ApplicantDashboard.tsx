"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Inbox,
  PackageCheck,
  BookOpenCheck,
  Trophy,
  type LucideIcon,
} from "lucide-react";

import PostingAddressSection from "@/components/PostingAddressSection";
import {
  PIPELINE_STAGES,
  bookStatusToPipeline,
  formatOutcome,
  formatOutcomeMessage,
  stageIndex,
  type PipelineStage,
} from "@/lib/entrantPipeline";
import type {
  EntrantDashboardBook,
  EntrantDashboardData,
  EntrantDashboardSubmission,
} from "@/types/entrant-dashboard";

type ApplicantDashboardProps = {
  data: EntrantDashboardData;
  onSignOut: () => void;
};

const STAGE_ICONS: Record<PipelineStage, LucideIcon> = {
  entered: Inbox,
  book_received: PackageCheck,
  in_judging: BookOpenCheck,
  final_result: Trophy,
};

function StageCircleIcon({
  stageId,
  size,
}: {
  stageId: PipelineStage;
  size: "sm" | "md";
}) {
  const Icon = STAGE_ICONS[stageId];
  return (
    <Icon
      className={size === "md" ? "w-4 h-4" : "w-3.5 h-3.5"}
      strokeWidth={2}
      aria-hidden
    />
  );
}

/** Compact four-stage tracker for a single book. */
function BookStatusTracker({ stage }: { stage: PipelineStage }) {
  const currentIdx = stageIndex(stage);

  return (
    <div>
      <div className="hidden md:block">
        <div className="relative flex items-start justify-between">
          {PIPELINE_STAGES.slice(0, -1).map((_, connectorIndex) => {
            const afterCompleted = connectorIndex < currentIdx;
            const stageCount = PIPELINE_STAGES.length;
            const pct = 100 / stageCount;
            return (
              <div
                key={connectorIndex}
                className={`absolute top-4 border-t-2 ${
                  afterCompleted
                    ? "border-solid border-[#23100A]"
                    : "border-dashed border-slate-300"
                }`}
                style={{
                  left: `calc(${connectorIndex * pct + pct / 2}% + 16px)`,
                  right: `calc(${(stageCount - 1 - connectorIndex) * pct - pct / 2}% + 16px)`,
                }}
                aria-hidden
              />
            );
          })}

          {PIPELINE_STAGES.map((pipelineStage, index) => {
            const isCompleted = index < currentIdx;
            const isCurrent = index === currentIdx;
            const isUpcoming = index > currentIdx;

            return (
              <div
                key={pipelineStage.id}
                className="flex flex-col items-center flex-1 relative z-10 px-0.5"
              >
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${
                    isCurrent
                      ? "bg-[#23100A] border-[#23100A] text-[#FFE169]"
                      : isCompleted
                        ? "bg-[#FFE169] border-[#23100A] text-[#23100A]"
                        : "bg-white border-slate-300 text-slate-600"
                  }`}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <StageCircleIcon stageId={pipelineStage.id} size="md" />
                </span>
                <p
                  className={`text-center mt-1.5 leading-tight text-sm ${
                    isCurrent
                      ? "font-bold text-slate-900"
                      : isUpcoming
                        ? "font-medium text-slate-600"
                        : "font-medium text-slate-600"
                  }`}
                >
                  {pipelineStage.label}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <ol className="md:hidden space-y-0">
        {PIPELINE_STAGES.map((pipelineStage, index) => {
          const isCompleted = index < currentIdx;
          const isCurrent = index === currentIdx;
          const isUpcoming = index > currentIdx;
          const isLast = index === PIPELINE_STAGES.length - 1;
          const connectorCompleted = index < currentIdx;

          return (
            <li key={pipelineStage.id} className="flex gap-2.5">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                    isCurrent
                      ? "bg-[#23100A] border-[#23100A] text-[#FFE169]"
                      : isCompleted
                        ? "bg-[#FFE169] border-[#23100A] text-[#23100A]"
                        : "bg-white border-slate-300 text-slate-600"
                  }`}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <StageCircleIcon stageId={pipelineStage.id} size="sm" />
                </span>
                {!isLast && (
                  <span
                    className={`w-0 flex-1 min-h-[1.25rem] my-0.5 border-l-2 ${
                      connectorCompleted
                        ? "border-solid border-[#23100A]"
                        : "border-dashed border-slate-300"
                    }`}
                    aria-hidden
                  />
                )}
              </div>
              <div className={isLast ? "pb-0" : "pb-3"}>
                <p
                  className={`text-sm leading-7 ${
                    isCurrent
                      ? "font-bold text-slate-900"
                      : isUpcoming
                        ? "font-medium text-slate-600"
                        : "font-medium text-slate-600"
                  }`}
                >
                  {pipelineStage.label}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function BookCard({
  book,
  submittedAt,
}: {
  book: EntrantDashboardBook;
  submittedAt: string;
}) {
  const { stage, outcome, prizeLabel } = bookStatusToPipeline({
    status: book.status,
    submittedAt,
    prizeName: book.prize?.name,
    hasPrize: Boolean(book.prize?.id),
  });
  const showResult = stage === "final_result" && outcome;
  const resultHeading =
    outcome === "not_selected"
      ? formatOutcome(outcome)
      : prizeLabel || (outcome ? formatOutcome(outcome) : "");
  const resultMessage =
    outcome === "not_selected"
      ? formatOutcomeMessage(outcome)
      : prizeLabel
        ? `Congratulations — your book won ${prizeLabel}!`
        : outcome
          ? formatOutcomeMessage(outcome)
          : "";

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm space-y-5">
      <h3 className="text-lg font-semibold text-slate-900">
        <span className="italic font-normal text-slate-800">
          {book.title}
        </span>
      </h3>

      <BookStatusTracker stage={stage} />

      {showResult && outcome && (
        <div
          className={
            outcome === "not_selected"
              ? "border-2 border-slate-300 rounded-xl bg-slate-50 px-4 py-3"
              : "border-2 border-emerald-400 rounded-xl bg-emerald-50 px-4 py-3"
          }
        >
          <p
            className={
              outcome === "not_selected"
                ? "text-sm font-semibold text-slate-600 mb-0.5"
                : "text-sm font-semibold text-emerald-900 mb-0.5"
            }
          >
            {resultHeading}
          </p>
          <p
            className={
              outcome === "not_selected"
                ? "text-base text-slate-600 leading-relaxed"
                : "text-base text-emerald-900 leading-relaxed"
            }
          >
            {resultMessage}
          </p>
        </div>
      )}
    </div>
  );
}

function SubmissionSection({
  submission,
  qrByBookId,
  multipleEntries,
}: {
  submission: EntrantDashboardSubmission;
  qrByBookId: Record<string, string>;
  multipleEntries: boolean;
}) {
  const bookCount = submission.books.length;
  const bookLabel = bookCount === 1 ? "book" : "books";
  const submittedLabel = new Date(submission.createdAt).toLocaleDateString(
    "en-GB",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
    }
  );
  const primaryBook = submission.books[0];
  const entryReference = submission.reference;
  const primaryQrDataUrl = primaryBook
    ? primaryBook.qrCodeUrl?.startsWith("data:")
      ? primaryBook.qrCodeUrl
      : qrByBookId[submission.id]
    : undefined;
  const entryHeading =
    multipleEntries && entryReference
      ? `Entry ${entryReference}`
      : "Entry details";

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm space-y-5">
      <h2 className="text-xl font-semibold text-slate-900">{entryHeading}</h2>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-base">
        <div>
          <dt className="text-slate-600">Competition</dt>
          <dd className="font-medium text-slate-900">
            {submission.competition.name}
          </dd>
        </div>
        <div>
          <dt className="text-slate-600">Date submitted</dt>
          <dd className="font-medium text-slate-900">{submittedLabel}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Books entered</dt>
          <dd className="font-medium text-slate-900">
            {bookCount} {bookLabel}
          </dd>
        </div>
        {entryReference && (
          <div>
            <dt className="text-slate-600">Reference</dt>
            <dd className="font-extrabold text-slate-900 tracking-wide">
              {entryReference}
            </dd>
          </div>
        )}
      </dl>

      <div className="border-t border-slate-100 pt-4 space-y-3">
        <h3 className="text-lg font-semibold text-slate-900">Postage details</h3>
        <PostingAddressSection
          book={{ shipping: submission.shipping }}
          reference={entryReference}
          qrDataUrl={primaryQrDataUrl}
          showPrintButton
          printLabelId={`print-label-${submission.id}`}
          variant="embedded"
        />
      </div>

      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Your books</h3>
          <p className="text-base text-slate-600 mt-0.5">
            Status and progress for each book in your entry.
          </p>
        </div>

        <div className="space-y-4">
          {submission.books.map((book) => (
            <BookCard
              key={book.id}
              book={book}
              submittedAt={submission.createdAt}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ApplicantDashboard({
  data,
  onSignOut,
}: ApplicantDashboardProps) {
  const [qrByBookId, setQrByBookId] = useState<Record<string, string>>({});

  const qrSourceKey = data.submissions
    .map(
      (submission) =>
        `${submission.id}:${submission.reference}:${submission.books[0]?.qrCodeUrl ?? ""}`
    )
    .join("|");

  useEffect(() => {
    let cancelled = false;

    async function generateQrs() {
      const QRCode = (await import("qrcode")).default;
      const next: Record<string, string> = {};

      for (const submission of data.submissions) {
        const primaryBook = submission.books[0];
        if (primaryBook?.qrCodeUrl?.startsWith("data:")) continue;
        next[submission.id] = await QRCode.toDataURL(submission.reference, {
          width: 224,
          margin: 1,
          color: { dark: "#0f172a", light: "#ffffff" },
        });
      }

      if (!cancelled) setQrByBookId(next);
    }

    void generateQrs();

    return () => {
      cancelled = true;
    };
    // qrSourceKey encodes submission ids/references/qr urls for this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stable fingerprint of submissions
  }, [qrSourceKey]);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">Your Dashboard</h1>
          <button
            type="button"
            onClick={onSignOut}
            className="-translate-y-[2px] text-base text-slate-600 font-bold underline hover:no-underline hover:text-slate-600"
          >
            Sign out
          </button>
        </div>
        <p className="text-base text-slate-600 mt-1">
          Track your Maya Poetry Book Awards entries.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm">
        <h2 className="text-xl font-semibold text-slate-900 mb-4">
          Account details
        </h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-base">
          <div>
            <dt className="text-slate-600">Name</dt>
            <dd className="font-medium text-slate-900">{data.name}</dd>
          </div>
          <div>
            <dt className="text-slate-600">Email</dt>
            <dd className="font-medium text-slate-900 break-all">
              {data.email}
            </dd>
          </div>
        </dl>
      </div>

      {data.submissions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-3 sm:px-6 py-12 text-center shadow-sm">
          <BookOpen
            className="mx-auto mb-4 h-12 w-12 text-slate-600"
            strokeWidth={1.5}
          />
          <h2 className="text-xl font-semibold text-slate-900">
            No entries yet
          </h2>
          <p className="mx-auto mt-3 max-w-md text-base text-slate-600">
            Once you complete a competition entry, your books and their
            progress will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {data.submissions.map((submission) => (
            <SubmissionSection
              key={submission.id}
              submission={submission}
              qrByBookId={qrByBookId}
              multipleEntries={data.submissions.length > 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}
