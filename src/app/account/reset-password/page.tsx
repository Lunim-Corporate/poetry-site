import type { Metadata } from "next";
import Link from "next/link";

import { getPasswordResetTokenStatus } from "@/lib/passwordReset";

import ResetPasswordForm from "./ResetPasswordForm";

export const metadata: Metadata = {
  title: "Reset password",
  robots: { index: false },
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const token = (await searchParams).token?.trim() ?? "";
  const status = token ? await getPasswordResetTokenStatus(token) : "missing";

  return (
    <section className="py-12 md:py-16 font-sans">
      <div className="max-w-md mx-auto px-6">
        <div className="bg-white border-2 border-dashed border-slate-400/60 rounded-lg p-5 md:p-8 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900 mb-1">
            Reset your password
          </h1>

          {status === "valid" ? (
            <ResetPasswordForm token={token} />
          ) : (
            <>
              <p className="text-base text-slate-600 mb-5">
                {status === "used"
                  ? "This password reset link has already been used."
                  : status === "expired"
                    ? "This password reset link has expired."
                    : "This password reset link isn't valid."}{" "}
                Please request a new one from the log in page.
              </p>
              <Link
                href="/account"
                className="block w-full text-center border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] text-[#23100A] font-bold py-3 px-4 rounded-lg text-base transition-colors"
              >
                Back to log in
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
