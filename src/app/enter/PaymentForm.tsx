"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";

const stripePromise = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!
);

export type PaymentBillingDetails = {
  name: string;
  email: string;
  phone?: string;
};

function AnimatedEllipsis() {
  return (
    <span aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className="animate-ellipsis-dot"
          style={{ animationDelay: `${index * 0.2}s` }}
        >
          .
        </span>
      ))}
    </span>
  );
}

function CheckoutForm({
  totalGBP,
  billingDetails,
}: {
  totalGBP: number;
  billingDetails: PaymentBillingDetails;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();

  const [isReady, setIsReady] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [awaitingPaymentIntentId, setAwaitingPaymentIntentId] =
    useState<string | null>(null);
  const [showAwaitingConfirmationMessage, setShowAwaitingConfirmationMessage] =
    useState(false);

  // After payment, stay on this stage and poll until the Stripe webhook
  // has registered the entry, then move to the final stage.
  useEffect(() => {
    if (!awaitingPaymentIntentId) return;

    let cancelled = false;

    const checkEntryStatus = async () => {
      try {
        const response = await fetch(
          `/api/entry-status?payment_intent_id=${encodeURIComponent(awaitingPaymentIntentId)}`,
          { cache: "no-store" },
        );

        if (!response.ok || cancelled) return;

        const data = (await response.json()) as { ready?: boolean };

        if (data.ready && !cancelled) {
          router.push(
            `/enter/success?payment_intent_id=${encodeURIComponent(awaitingPaymentIntentId)}`,
          );
        }
      } catch {
        // Keep polling; a transient failure is not fatal.
      }
    };

    void checkEntryStatus();
    const intervalId = setInterval(checkEntryStatus, 5000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [awaitingPaymentIntentId, router]);

  // Keep the waiting copy hidden unless confirmation is still outstanding
  // after one minute.
  useEffect(() => {
    if (!awaitingPaymentIntentId) {
      setShowAwaitingConfirmationMessage(false);
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setShowAwaitingConfirmationMessage(true);
    }, 60_000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [awaitingPaymentIntentId]);

  const billingDetailsPayload = {
    name: billingDetails.name || undefined,
    email: billingDetails.email || undefined,
    phone: billingDetails.phone || undefined,
  };

  /** Stripe Payment Element already surfaces these inline — don't duplicate. */
  function shouldShowExternalError(message: string | undefined): boolean {
    if (!message) return true;
    return !/select a payment method/i.test(message);
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!stripe || !elements || isProcessing) return;

    setIsProcessing(true);
    setError(null);

    // Once we start awaiting webhook confirmation, keep the spinner up
    // until polling hands off to the final stage and this unmounts.
    let isAwaitingConfirmation = false;

    try {
      const { error: submitError } = await elements.submit();

      if (submitError) {
        if (shouldShowExternalError(submitError.message)) {
          setError(
            submitError.message ??
              "Payment details are invalid. Please try again."
          );
        }
        return;
      }

      const { error: confirmError, paymentIntent } =
        await stripe.confirmPayment({
          elements,
          confirmParams: {
            return_url: `${window.location.origin}/enter/success`,
            payment_method_data: {
              billing_details: billingDetailsPayload,
            },
          },
          redirect: "if_required",
        });

      if (confirmError) {
        if (shouldShowExternalError(confirmError.message)) {
          setError(
            confirmError.message ??
              "Payment failed. Please try again."
          );
        }
        return;
      }

      if (
        paymentIntent?.status === "succeeded" ||
        paymentIntent?.status === "processing"
      ) {
        isAwaitingConfirmation = true;
        setAwaitingPaymentIntentId(paymentIntent.id);
        return;
      }

      setError(
        "Payment has not been completed. Please check your payment details."
      );
    } catch (err) {
      console.error("Stripe payment confirmation error:", err);

      setError(
        "We couldn't confirm the payment result. Please check your payment status before trying again."
      );
    } finally {
      if (!isAwaitingConfirmation) {
        setIsProcessing(false);
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {!isReady && (
        <div className="flex items-center justify-center py-10 text-slate-600 text-base gap-2">
          <span className="w-4 h-4 border-2 border-slate-300 border-t-slate-500 rounded-full animate-spin" />
          Loading payment form...
        </div>
      )}

      <div style={{ display: isReady ? "block" : "none" }}>
        <PaymentElement
          onReady={() => setIsReady(true)}
          options={{
            defaultValues: {
              billingDetails: billingDetailsPayload,
            },
          }}
        />
      </div>

      {error && (
        <p
          className="text-base text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
          role="alert"
        >
          {error}
        </p>
      )}

      {isReady && (
        <>
          <button
            type="submit"
            disabled={isProcessing || !stripe || !elements}
            className="w-full border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:bg-slate-300 disabled:border-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-[#23100A] font-bold py-3 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            {isProcessing && (
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            )}

            {isProcessing
              ? "Processing payment..."
              : `Pay £${totalGBP.toFixed(2)} securely`}
          </button>

          {showAwaitingConfirmationMessage && (
            <p
              className="text-base text-slate-600 text-center"
              role="status"
              aria-live="polite"
            >
              Your payment was successful, but we&apos;re awaiting
              confirmation of your competition entry from the payment gateway. If this message
              doesn&apos;t disappear within 2 minutes, please contact us
              <AnimatedEllipsis />
            </p>
          )}
        </>
      )}
    </form>
  );
}

type PaymentFormProps = {
  clientSecret: string;
  totalGBP: number;
  billingDetails: PaymentBillingDetails;
};

export default function PaymentForm({
  clientSecret,
  totalGBP,
  billingDetails,
}: PaymentFormProps) {
  return (
    <Elements
      stripe={stripePromise}
      options={{
        clientSecret,
        appearance: {
          theme: "stripe",
          variables: {
            borderRadius: "8px",
          },
        },
      }}
    >
      <CheckoutForm totalGBP={totalGBP} billingDetails={billingDetails} />
    </Elements>
  );
}
