"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { PASSWORD_RESET_SENT_KEY } from "../AccountAuthPanel";

/** Survives Strict Mode remounts once the sessionStorage flag is consumed. */
let consumedEmail: string | null = null;

export default function CheckEmailPanel() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = sessionStorage.getItem(PASSWORD_RESET_SENT_KEY);
      if (stored) sessionStorage.removeItem(PASSWORD_RESET_SENT_KEY);
    } catch {
      // sessionStorage unavailable.
    }

    if (stored) consumedEmail = stored;

    if (consumedEmail) {
      setEmail(consumedEmail);
      return;
    }

    router.replace("/account");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!email) return null;

  return (
    <div className="bg-white border-2 border-dashed border-slate-400/60 rounded-lg p-5 md:p-8 shadow-sm">
      <h1 className="text-xl font-semibold text-slate-900 mb-4">
        Password reset sent
      </h1>
      <div className="space-y-4 text-base text-slate-600">
        <p>
          If there&apos;s an account for <strong className="text-slate-900">{email}</strong>,
          we&apos;ve sent it a message containing a password reset link. Please
          click on that link to reset your password. The link expires in 2
          hours.
        </p>
        <p>
          If you can&apos;t find the email (including checking your spam folder
          just in case) or you have any difficulty at all with resetting your
          password,{" "}
          <Link
            href="/#contact-form"
            className="font-semibold text-[#23100A] underline"
          >
            contact us
          </Link>
          .
        </p>
      </div>
      <div className="mt-6 text-center text-sm">
        <Link href="/account" className="font-semibold text-[#23100A] underline">
          Back to log in
        </Link>
      </div>
    </div>
  );
}
