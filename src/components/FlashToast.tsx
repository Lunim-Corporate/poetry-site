"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type ToastTone = "success" | "error";

const TOASTS: Record<string, { message: string; tone: ToastTone }> = {
  "account-confirmed-dashboard": {
    message: "Account confirmed. Welcome to your dashboard.",
    tone: "success",
  },
  "account-confirmed": {
    message: "Account confirmed. You're now signed in.",
    tone: "success",
  },
  "confirm-link-used": {
    message: "This confirmation link has already been used.",
    tone: "success",
  },
  "confirm-link-error": {
    message: "Sorry, something went wrong with this confirmation link.",
    tone: "error",
  },
  "password-reset-signed-in": {
    message: "Password reset. You're signed in.",
    tone: "success",
  },
  "password-reset": {
    message: "Password reset. Please log in with your new password.",
    tone: "success",
  },
};

/** Success toasts are one-shot per browser session; others may repeat. */
const ONCE_PER_SESSION = new Set([
  "account-confirmed",
  "account-confirmed-dashboard",
  "password-reset-signed-in",
  "password-reset",
]);

const VISIBLE_MS = 8000;
const FADE_MS = 1000;

const TONE_CLASSES: Record<ToastTone, string> = {
  success:
    "border-emerald-200 bg-emerald-50 text-emerald-900",
  error: "border-red-300 bg-red-50 text-red-900",
};

/** Survives Strict Mode remounts so the toast isn't dropped mid-display. */
let liveToast: { key: string; message: string; tone: ToastTone } | null = null;

function toastStorageKey(toastKey: string) {
  return `flash-toast:shown:${toastKey}`;
}

function stripToastParam(
  pathname: string,
  searchParams: URLSearchParams,
  router: ReturnType<typeof useRouter>
) {
  const params = new URLSearchParams(searchParams.toString());
  if (!params.has("toast")) return;
  params.delete("toast");
  const next = params.toString();
  router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
}

function FlashToastInner() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const toastKey = searchParams.get("toast");
  const [message, setMessage] = useState<string | null>(
    () => liveToast?.message ?? null
  );
  const [tone, setTone] = useState<ToastTone>(
    () => liveToast?.tone ?? "success"
  );
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (toastKey) {
      const next = TOASTS[toastKey];
      if (!next) {
        stripToastParam(pathname, searchParams, router);
        return;
      }

      if (ONCE_PER_SESSION.has(toastKey)) {
        const storageKey = toastStorageKey(toastKey);
        try {
          // Already consumed earlier this session (e.g. back-button to ?toast=).
          if (sessionStorage.getItem(storageKey) && !liveToast) {
            stripToastParam(pathname, searchParams, router);
            return;
          }
          sessionStorage.setItem(storageKey, "1");
        } catch {
          // ignore
        }
      }

      liveToast = { key: toastKey, message: next.message, tone: next.tone };
      stripToastParam(pathname, searchParams, router);
    }

    if (!liveToast) {
      return;
    }

    setMessage(liveToast.message);
    setTone(liveToast.tone);
    setFading(false);

    const fadeTimer = window.setTimeout(() => setFading(true), VISIBLE_MS);
    const removeTimer = window.setTimeout(() => {
      setMessage(null);
      liveToast = null;
    }, VISIBLE_MS + FADE_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(removeTimer);
    };
  }, [toastKey, pathname, router, searchParams]);

  if (!message) {
    return null;
  }

  return (
    <div
      className={`fixed top-[76px] max-[1059px]:top-[68px] left-1/2 z-[100] w-[min(92vw,28rem)] -translate-x-1/2 rounded-lg border px-4 py-3 text-center text-base shadow-lg transition-opacity duration-1000 ease-out ${TONE_CLASSES[tone]} ${
        fading ? "opacity-0" : "opacity-100"
      }`}
      role="status"
      aria-live="polite"
    >
      {message}
    </div>
  );
}

export default function FlashToast() {
  return (
    <Suspense fallback={null}>
      <FlashToastInner />
    </Suspense>
  );
}
