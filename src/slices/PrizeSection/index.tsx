import { PrismicRichText } from "@prismicio/react";
import Link from "next/link";
import type { PrizeSectionSliceData, SliceComponentProps } from "@/types";
import FadeIn from "@/components/FadeIn";

export default function PrizeSection({ slice }: SliceComponentProps<PrizeSectionSliceData>) {
  const {
    section_title,
    intro_text,
    prizes,
    childrens_prize_title,
    childrens_prize_amount,
    childrens_prize_description,
    benefits_title,
    benefits,
    note,
  } = slice.primary;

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
                    <td className={`px-5 py-3 text-base font-bold w-1/2 border-r border-[#FFE169] ${i === 0 ? "text-[#FFE169]" : "text-[#FFF0DD]"}`}>
                      {prize.prize_title}
                    </td>
                    <td className={`font-sans px-5 py-3 text-base font-bold w-1/2 text-left ${i === 0 ? "text-[#FFE169]" : "text-[#FFF0DD]"}`}>
                      £{prize.prize_amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadeIn>
      )}

      {/* Children's Prize Description */}
      {childrens_prize_description && (
        <FadeIn>
          <div className="prose prose-base max-w-none text-[#333333]">
            <PrismicRichText field={childrens_prize_description} />
          </div>
        </FadeIn>
      )}

      {/* Children's Prize Row */}
      {childrens_prize_title && (
        <FadeIn>
          <div className="rounded-lg overflow-hidden border border-[#FFE169]">
            <table className="w-full border-collapse">
              <tbody>
                <tr className="bg-[#23100A]">
                  <td className="px-5 py-3 text-base font-bold text-[#FFF0DD] w-1/2 border-r border-[#FFE169]">
                    {childrens_prize_title}
                  </td>
                  <td className="font-sans px-5 py-3 text-base font-bold text-[#FFF0DD] w-1/2 text-left">
                    {childrens_prize_amount != null ? `£${childrens_prize_amount}` : ""}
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
