import { redirect } from "next/navigation";

/**
 * Legacy path. Prefer /account/confirm — older emails and any clients that
 * still have a cached 301 for /confirm-email should use a fresh signup email.
 */
export default async function LegacyConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params.token?.trim();
  const qs = token ? `?token=${encodeURIComponent(token)}` : "";
  redirect(`/account/confirm${qs}`);
}
