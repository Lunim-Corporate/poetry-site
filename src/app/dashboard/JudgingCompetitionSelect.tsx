"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { JudgingCompetitionOption } from "@/lib/judgingCompetition";

import { setJudgingCompetition } from "./judging-competition-actions";

const selectClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A] appearance-none bg-[length:16px_16px] bg-[position:right_8px_center] bg-no-repeat pr-8 disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed";

const selectChevronStyle = {
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`,
} as const;

type JudgingCompetitionSelectProps = {
  competitions: JudgingCompetitionOption[];
  value: string;
};

export default function JudgingCompetitionSelect({
  competitions,
  value,
}: JudgingCompetitionSelectProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (competitions.length <= 1) return null;

  return (
    <div className="max-w-md">
      <label
        htmlFor="judging-competition"
        className="block text-sm font-semibold text-slate-600 mb-1"
      >
        Competition being judged:
      </label>
      <select
        id="judging-competition"
        value={value}
        disabled={pending}
        onChange={(event) => {
          const competitionId = event.target.value;
          setError(null);
          startTransition(async () => {
            try {
              await setJudgingCompetition(competitionId);
              router.refresh();
            } catch (err) {
              setError(
                err instanceof Error ? err.message : "Could not change competition."
              );
            }
          });
        }}
        className={selectClassName}
        style={selectChevronStyle}
      >
        {competitions.map((competition) => (
          <option key={competition.id} value={competition.id}>
            {competition.name}
          </option>
        ))}
      </select>
      {error && (
        <p className="mt-1 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
