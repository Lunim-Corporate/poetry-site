"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

type Tab = "login" | "signup";

/** Read by /account/check-email; gates that page to a just-submitted reset request. */
export const PASSWORD_RESET_SENT_KEY = "password_reset_sent";

type RegisterResponse = {
  success: boolean;
  message: string;
  errors?: Record<string, string[] | undefined>;
};

const inputClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#23100A]/20 focus:border-[#23100A]";

const primaryButtonClassName =
  "w-full border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:opacity-60 disabled:cursor-not-allowed text-[#23100A] font-bold py-3 px-4 rounded-lg text-base transition-colors";

export default function AccountAuthPanel() {
  const [tab, setTab] = useState<Tab>("login");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const router = useRouter();

  function switchTab(next: Tab) {
    setTab(next);
    setError("");
    setSuccess("");
    setPendingConfirmation(false);
    setShowForgotPassword(false);
    setPassword("");
    setName("");
  }

  function openForgotPassword(open: boolean) {
    setShowForgotPassword(open);
    setError("");
    setSuccess("");
    setPassword("");
  }

  async function handleForgotPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const resetEmail = email.trim().toLowerCase();
    if (!resetEmail) {
      setError("Please enter your email address.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resetEmail }),
      });
      const result = await response.json();

      if (!response.ok) {
        setError(result.message || "Unable to send a password reset email.");
        setSubmitting(false);
        return;
      }

      try {
        sessionStorage.setItem(PASSWORD_RESET_SENT_KEY, resetEmail);
      } catch {
        // sessionStorage unavailable: the check-email page falls back to /account.
      }
      router.push("/account/check-email");
    } catch (error) {
      console.error("Password reset request error:", error);
      setError("Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }


  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (tab === "signup" && !name.trim()) {
      setError("Please enter your full name.");
      return;
    }

    setSubmitting(true);

    try {
      if (tab === "login") {
        const result = await signIn("credentials", {
          email: email.trim().toLowerCase(),
          password,
          redirect: false,
        });
        console.log("Login result:", result);
        if (!result || result.error) {
          setError("Incorrect email or password. Please try again.");
          return;
        }

        router.push("/dashboard");
        router.refresh();
        return;
      }

      // Registration
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        const firstError = result.errors
          ? Object.values(result.errors)
              .flat()
              .find((message) => typeof message === "string")
          : null;

        setError(
          typeof firstError === "string"
            ? firstError
            : result.message || "Unable to create your account."
        );
        return;
      }

      setPassword("");
      setPendingConfirmation(true);
    } catch (error) {
      console.error("Authentication error:", error);

      setError(
        "Something went wrong. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }


  return (
    <div className="bg-white border-2 border-dashed border-slate-400/60 rounded-lg p-5 md:p-8 shadow-sm">
      {/* Login / Signup tabs */}
      {!showForgotPassword && (
      <div
        className="flex rounded-lg border border-slate-200 p-1 mb-6 bg-slate-50"
        role="tablist"
        aria-label="Account"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "login"}
          onClick={() => switchTab("login")}
          className={`flex-1 rounded-md px-4 py-2.5 text-base font-semibold transition-colors ${
            tab === "login"
              ? "bg-white text-slate-900 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-600 border border-transparent"
          }`}
        >
          Log in
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "signup"}
          onClick={() => switchTab("signup")}
          className={`flex-1 rounded-md px-4 py-2.5 text-base font-semibold transition-colors ${
            tab === "signup"
              ? "bg-white text-slate-900 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-600 border border-transparent"
          }`}
        >
          Sign up
        </button>
      </div>
      )}

      {/* Heading */}
      <h1 className="text-xl font-semibold text-slate-900 mb-1">
        {showForgotPassword
          ? "Reset your password"
          : tab === "login"
            ? "Log in to your account"
            : "Create your account"}
      </h1>

      {showForgotPassword ? (
        <p className="text-base text-slate-600 mb-5">
          Enter your email address and we&apos;ll send instructions on how to
          reset your password.
        </p>
      ) : tab === "signup" && pendingConfirmation ? (
        <p className="text-base text-slate-600 mb-5">
          You have been sent an email to confirm your email address. Please
          follow the instructions in that message.
        </p>
      ) : (
        <p className="text-base text-slate-600 mb-5">
          {tab === "login"
            ? "Track your entry status, judge progress and results."
            : "Create your Maya account to manage your competition entries."}
        </p>
      )}

      {/* Error message */}
      {error && (
        <div
          className="mb-4 rounded-lg border-2 border-red-400 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Success message */}
      {success && (
        <div
          className="mb-4 rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-800"
          role="status"
        >
          {success}
        </div>
      )}

      {showForgotPassword && (
        <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="reset-email"
              className="block text-base font-medium text-slate-600 mb-1"
            >
              Email <span className="text-red-500">*</span>
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className={inputClassName}
              placeholder="you@example.com"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className={primaryButtonClassName}
          >
            {submitting ? "Sending…" : "Send reset link"}
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => openForgotPassword(false)}
              className="text-sm font-semibold text-[#23100A] underline"
            >
              Back to log in
            </button>
          </div>
        </form>
      )}

      {!showForgotPassword && !(tab === "signup" && pendingConfirmation) && (
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Full name — signup only */}
        {tab === "signup" && (
          <div>
            <label
              htmlFor="auth-name"
              className="block text-base font-medium text-slate-600 mb-1"
            >
              Full name <span className="text-red-500">*</span>
            </label>

            <input
              id="auth-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
              minLength={2}
              maxLength={255}
              className={inputClassName}
              placeholder="Enter your full name"
            />
          </div>
        )}

        {/* Email */}
        <div>
          <label
            htmlFor="auth-email"
            className="block text-base font-medium text-slate-600 mb-1"
          >
            Email <span className="text-red-500">*</span>
          </label>

          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={inputClassName}
            placeholder="you@example.com"
          />
        </div>

        {/* Password */}
        <div>
          <label
            htmlFor="auth-password"
            className="block text-base font-medium text-slate-600 mb-1"
          >
            Password <span className="text-red-500">*</span>
          </label>

          <input
            id="auth-password"
            type="password"
            autoComplete={
              tab === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={tab === "signup" ? 8 : undefined}
            className={inputClassName}
            placeholder={
              tab === "login"
                ? "Your password"
                : "Choose a password"
            }
          />

          {tab === "signup" && (
            <p className="mt-1.5 text-sm text-slate-600">
              Use at least 8 characters.
            </p>
          )}
        </div>

        {/* Submit button */}
        <button
          type="submit"
          disabled={submitting}
          className={primaryButtonClassName}
        >
          {submitting
            ? tab === "login"
              ? "Logging in…"
              : "Creating account…"
            : tab === "login"
              ? "Log in"
              : "Create account"
          }
        </button>
      </form>
      )}

      {/* Forgot password */}
      {tab === "login" && !showForgotPassword && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => openForgotPassword(true)}
            className="text-sm font-semibold text-[#23100A] underline"
          >
            Forgot your password?
          </button>
        </div>
      )}

      {/* Switch between login and signup */}
      {!showForgotPassword && !(tab === "signup" && pendingConfirmation) && (
      <div className="mt-6 text-center text-sm text-slate-600">
        {tab === "login" ? (
          <p>
            Don&apos;t have an account?{" "}
            <button
              type="button"
              onClick={() => switchTab("signup")}
              className="font-semibold text-[#23100A] underline"
            >
              Sign up
            </button>
          </p>
        ) : (
          <p>
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => switchTab("login")}
              className="font-semibold text-[#23100A] underline"
            >
              Log in
            </button>
          </p>
        )}
      </div>
      )}
    </div>
  );
}