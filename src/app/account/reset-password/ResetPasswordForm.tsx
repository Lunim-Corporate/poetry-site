"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

const inputClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A]";

const primaryButtonClassName =
  "w-full border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:opacity-60 disabled:cursor-not-allowed text-[#23100A] font-bold py-3 px-4 rounded-lg text-base transition-colors";

export default function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const formData = new FormData(e.currentTarget);
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");

    if (password.length < 8) {
      setError("Your new password must contain at least 8 characters.");
      return;
    }
    if (password.length > 72) {
      setError("Your new password must not exceed 72 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords don't match.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const result = await response.json();

      if (!response.ok) {
        setError(result.message || "Unable to reset your password.");
        setSubmitting(false);
        return;
      }

      const signedIn =
        typeof result.email === "string"
          ? await signIn("credentials", {
              email: result.email,
              password,
              redirect: false,
            })
          : null;

      if (!signedIn || signedIn.error) {
        router.push("/account?toast=password-reset");
        return;
      }

      router.push("/dashboard?toast=password-reset-signed-in");
      router.refresh();
    } catch (err) {
      console.error("Password reset error:", err);
      setError("Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <>
      <p className="text-base text-slate-600 mb-5">Enter your new password below.</p>

      {error && (
        <div
          className="mb-4 rounded-lg border-2 border-red-400 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="new-password"
            className="block text-base font-medium text-slate-600 mb-1"
          >
            New password <span className="text-red-500">*</span>
          </label>
          <input
            id="new-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            className={inputClassName}
            placeholder="Choose a new password"
          />
          <p className="mt-1.5 text-sm text-slate-600">Use at least 8 characters.</p>
        </div>

        <div>
          <label
            htmlFor="confirm-password"
            className="block text-base font-medium text-slate-600 mb-1"
          >
            Confirm new password <span className="text-red-500">*</span>
          </label>
          <input
            id="confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            className={inputClassName}
            placeholder="Type it again"
          />
        </div>

        <button type="submit" disabled={submitting} className={primaryButtonClassName}>
          {submitting ? "Resetting…" : "Reset password"}
        </button>

        <div className="text-center">
          <Link href="/account" className="text-sm font-semibold text-[#23100A] underline">
            Back to log in
          </Link>
        </div>
      </form>
    </>
  );
}
