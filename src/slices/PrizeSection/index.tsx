import { PrismicRichText } from "@prismicio/react";
import Image from "next/image";
import Link from "next/link";
import type { PrizeSectionSliceData, SliceComponentProps } from "@/types";
import FadeIn from "@/components/FadeIn";
import {
  formatEntryPriceDate,
  formatEntryPriceMultiple,
  formatEntryPriceSingle,
  type CompetitionEntryPriceRow,
} from "@/lib/entryPrices";

type EntryFeesContext = {
  year: number;
  prices: CompetitionEntryPriceRow[];
};

export default function PrizeSection({
  slice,
  context,
}: SliceComponentProps<PrizeSectionSliceData>) {
  const {
    section_title,
    intro_text,
    prizes,
    runners_up_prize_title,
    runners_up_prize_amount,
    runners_up_prize_description,
    benefits_title,
    benefits,
    note,
  } = slice.primary;

  const entryFees = (context.entryFees as EntryFeesContext | null | undefined) ?? null;

  return (
    <div
      className="space-y-6"
      data-slice-type={slice.slice_type}
      data-slice-variation={slice.variation}
    >
      {/* Section Title */}
      {section_title && (
        <FadeIn>
          <h2 className="text-3xl font-bold text-slate-900">{section_title}</h2>
        </FadeIn>
      )}

      {/* Intro */}
      {intro_text && (
        <FadeIn delay={100}>
          <div className="prose prose-base max-w-none text-[#333333]">
            <PrismicRichText field={intro_text} />
          </div>
        </FadeIn>
      )}

      {/* Main Prizes */}
      {prizes && prizes.length > 0 && (
        <FadeIn delay={200}>
          <div className="rounded-lg overflow-hidden border border-[#FFE169]">
            <table className="w-full border-collapse">
              <tbody>
                {prizes.map((prize, i) => (
                  <tr key={i} className="bg-[#23100A] border-b border-[#FFE169]">
                    <td className={`font-sans px-5 py-3 text-base font-bold w-1/2 border-r border-[#FFE169] ${i === 0 ? "text-[#FFE169]" : "text-[#FFF0DD]"}`}>
                      {prize.prize_title}
                    </td>
                    <td className={`font-sans px-5 py-3 text-base font-bold w-1/2 text-left ${i === 0 ? "text-[#FFE169]" : "text-[#FFF0DD]"}`}>
                      £{Number(prize.prize_amount).toLocaleString("en-GB")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadeIn>
      )}

      {/* Runners-up prize description */}
      {runners_up_prize_description && (
        <FadeIn>
          <div className="prose prose-base max-w-none text-[#333333]">
            <PrismicRichText field={runners_up_prize_description} />
          </div>
        </FadeIn>
      )}

      {/* Runners-up prize row */}
      {runners_up_prize_title && (
        <FadeIn>
          <div className="rounded-lg overflow-hidden border border-[#FFE169]">
            <table className="w-full border-collapse">
              <tbody>
                <tr className="bg-[#23100A]">
                  <td className="font-sans px-5 py-3 text-base font-bold text-[#FFF0DD] w-1/2 border-r border-[#FFE169]">
                    {runners_up_prize_title}
                  </td>
                  <td className="font-sans px-5 py-3 text-base font-bold text-[#FFF0DD] w-1/2 text-left">
                    {runners_up_prize_amount != null
                      ? `£${Number(runners_up_prize_amount).toLocaleString("en-GB")}`
                      : ""}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </FadeIn>
      )}

      {/* Winner Benefits */}
      {benefits && benefits.length > 0 && (
        <FadeIn>
          <div>
            {benefits_title && (
              <p className="text-base text-[#333333] mb-3">{benefits_title}</p>
            )}
            <ul className="space-y-2">
              {benefits.map((item, i) => (
                <li key={i} className="flex items-start gap-2 text-base text-[#333333]">
                  <span className="mt-0.5 shrink-0">•</span>
                  <span>{item.benefit}</span>
                </li>
              ))}
            </ul>
          </div>
        </FadeIn>
      )}

      {/* Additional Note */}
      {note && (
        <FadeIn>
          <div className="prose prose-base max-w-none text-[#333333]">
            <PrismicRichText field={note} />
          </div>
        </FadeIn>
      )}

      {/* Entry fees */}
      {entryFees && (
        <>
          <div className="flex justify-center py-2">
            <Image src="/divider.svg" alt="" width={800} height={4} />
          </div>
          <FadeIn>
          <div className="space-y-3">
            <h2 className="text-3xl font-bold text-slate-900">
              {entryFees.year} Entry Fees
            </h2>
            <p className="text-base text-[#333333]">
              All fees are inclusive of VAT.
            </p>
            <div className="rounded-lg overflow-hidden border border-[#FFE169] max-w-full min-w-0 md:overflow-x-auto">
              <table className="w-full max-w-full border-collapse table-fixed md:table-auto md:min-w-[36rem]">
                <thead className="sr-only md:not-sr-only">
                  <tr className="md:bg-[#23100A] md:border-b md:border-[#FFE169]">
                    <th
                      scope="col"
                      className="w-[42%] md:w-auto md:px-4 md:py-3 md:text-left md:text-base md:font-bold md:text-[#FFE169] md:border-r md:border-[#FFE169]"
                    >
                      Name
                    </th>
                    <th
                      scope="col"
                      className="hidden md:table-cell md:px-4 md:py-3 md:text-left md:text-base md:font-bold md:text-[#FFE169] md:border-r md:border-[#FFE169]"
                    >
                      From
                    </th>
                    <th
                      scope="col"
                      className="hidden md:table-cell md:px-4 md:py-3 md:text-left md:text-base md:font-bold md:text-[#FFE169] md:border-r md:border-[#FFE169]"
                    >
                      To
                    </th>
                    <th
                      scope="col"
                      className="w-[58%] md:w-auto md:px-4 md:py-3 md:text-left md:text-base md:font-bold md:text-[#FFE169] md:border-r md:border-[#FFE169]"
                    >
                      <span className="md:hidden">Fee</span>
                      <span className="hidden md:inline">Single book</span>
                    </th>
                    <th
                      scope="col"
                      className="hidden md:table-cell md:px-4 md:py-3 md:text-left md:text-base md:font-bold md:text-[#FFE169]"
                    >
                      2+ books
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entryFees.prices.map((price) => (
                    <tr
                      key={price.name}
                      className="bg-[#23100A] border-b border-[#FFE169] last:border-b-0"
                    >
                      <td className="font-sans px-3 sm:px-4 py-3 text-base font-bold text-[#FFF0DD] border-r border-[#FFE169] align-top break-words">
                        <div>{price.name}</div>
                        <div className="font-sans font-normal mt-1 md:hidden break-words">
                          {formatEntryPriceDate(price.fromDate)} -{" "}
                          {formatEntryPriceDate(price.toDate)}
                        </div>
                      </td>
                      <td className="hidden md:table-cell font-sans px-4 py-3 text-base text-[#FFF0DD] border-r border-[#FFE169] whitespace-nowrap">
                        {formatEntryPriceDate(price.fromDate)}
                      </td>
                      <td className="hidden md:table-cell font-sans px-4 py-3 text-base text-[#FFF0DD] border-r border-[#FFE169] whitespace-nowrap">
                        {formatEntryPriceDate(price.toDate)}
                      </td>
                      <td className="font-sans px-3 sm:px-4 py-3 text-base font-bold text-[#FFF0DD] md:border-r md:border-[#FFE169] align-top break-words">
                        <div className="md:hidden space-y-1">
                          <div>
                            {formatEntryPriceSingle(price.priceSingleBook)}{" "}
                            <span className="font-normal">(single book)</span>
                          </div>
                          <div>
                            {formatEntryPriceMultiple(price.priceMultipleBooks)}{" "}
                            <span className="font-normal">(2+books)</span>
                          </div>
                        </div>
                        <div className="hidden md:block whitespace-nowrap">
                          {formatEntryPriceSingle(price.priceSingleBook)}
                        </div>
                      </td>
                      <td className="hidden md:table-cell font-sans px-4 py-3 text-base font-bold text-[#FFF0DD] whitespace-nowrap">
                        {formatEntryPriceSingle(price.priceMultipleBooks)}{" "}
                        <span className="font-normal">per book</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </FadeIn>
        </>
      )}

      {/* Mobile CTA — desktop users reach Enter via nav / later page CTAs */}
      <div className="lg:hidden pt-2">
        <Link
          href="/enter"
          className="font-sans inline-flex items-center justify-center px-6 py-3 rounded-lg font-bold text-base border-2 border-[#23100A] bg-[#FFE169] text-[#23100A] hover:bg-[#23100A] hover:text-[#FFE169] transition-all duration-300"
        >
          Enter Your Book
        </Link>
      </div>
    </div>
  );
}
