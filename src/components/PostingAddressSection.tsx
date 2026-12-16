"use client";

import { type ReactNode } from "react";
import ShippingAddressPanel, {
  type ShippingAddress,
} from "@/components/ShippingAddressPanel";

export type PostingBookView = {
  bookTitle?: string;
  shipping?: ShippingAddress | null;
};

export type PostingAddressSectionProps = {
  book: PostingBookView;
  /** Shared entry reference shown with the address / QR. */
  reference?: string;
  qrDataUrl?: string;
  /** Show the Print label control under the reference column. */
  showPrintButton?: boolean;
  /** Optional id for print CSS targeting when multiple labels are on one page. */
  printLabelId?: string;
  /** Compact card chrome for dashboard lists. */
  variant?: "embedded" | "card";
  /** Used to pluralise “book” in the posting instructions. Defaults to 1. */
  bookCount?: number;
};

function StatusShell({
  variant,
  title,
  children,
}: {
  variant: "embedded" | "card";
  title?: string;
  children: ReactNode;
}) {
  if (variant === "card") {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 md:p-6 shadow-sm space-y-3">
        {title ? (
          <h3 className="text-lg font-semibold text-slate-900">
            <span className="italic font-normal text-slate-800">{title}</span>
          </h3>
        ) : null}
        {children}
      </div>
    );
  }
  return <div className="space-y-3">{children}</div>;
}

/**
 * Single unconditional posting view: current judge address + QR + Print label.
 * Assignment is instant; no waiting / reassignment / self-report states.
 */
export default function PostingAddressSection({
  book,
  reference,
  qrDataUrl,
  showPrintButton = true,
  printLabelId,
  variant = "embedded",
  bookCount = 1,
}: PostingAddressSectionProps) {
  const heading = book.bookTitle || undefined;
  const shipping = book.shipping;
  const bookWord = bookCount === 1 ? "book" : "books";

  if (!shipping) {
    return (
      <StatusShell variant={variant} title={heading}>
        <p className="text-base text-slate-700">
          Posting address unavailable for this entry.
        </p>
      </StatusShell>
    );
  }

  return (
    <StatusShell variant={variant} title={heading}>
      <p className="text-base text-slate-700">
        Click the &ldquo;Print label&rdquo; button to print out the details
        shown below, then stick this on the parcel for the {bookWord}{" "}
        you&apos;re sending. Or, if you prefer, copy the details by hand.
        Make sure to include the reference number - this is your proof of payment.
      </p>
      <ShippingAddressPanel
        shipping={shipping}
        reference={reference}
        qrDataUrl={qrDataUrl}
        showPrintButton={showPrintButton && Boolean(reference && qrDataUrl)}
        printLabelId={printLabelId}
      />
    </StatusShell>
  );
}
