import { redirect } from "next/navigation";

/**
 * Human-friendly confirm URL. Forwards to the API route that can set the
 * Auth.js session cookie (Server Components cannot).
 */
export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params.token?.trim();

  if (!token) {
    redirect("/?toast=confirm-link-error");
  }

  redirect(`/api/auth/confirm-email?token=${encodeURIComponent(token)}`);
}
