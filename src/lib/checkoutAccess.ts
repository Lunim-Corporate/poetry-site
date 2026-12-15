import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const GUEST_ACCESS_DURATION_SECONDS = 7 * 24 * 60 * 60;

type CheckoutAccessRecord = {
  id: string;
  userId: string;
  guestAccessTokenHash: string | null;
  guestAccessExpiresAt: Date | null;
};

/**
 * Generate a unique cookie name for each checkout.
 */
export function getCheckoutAccessCookieName(
  checkoutId: string
): string {
  return `maya_checkout_${checkoutId}`;
}

/**
 * Hash a guest access token before storing it.
 */
export function hashGuestAccessToken(
  token: string
): string {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

/**
 * Generate a secure guest checkout access token.
 */
export function createGuestCheckoutAccess() {
  const token = randomBytes(32).toString("hex");

  const tokenHash = hashGuestAccessToken(token);

  const expiresAt = new Date(
    Date.now() + GUEST_ACCESS_DURATION_SECONDS * 1000
  );

  return {
    token,
    tokenHash,
    expiresAt,
  };
}

/**
 * Return secure cookie configuration for guest access.
 */
export function getCheckoutAccessCookieOptions(
  expiresAt: Date
) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}

/**
 * Verify a guest token against the stored checkout hash.
 */
export function verifyGuestCheckoutAccess(
  checkout: CheckoutAccessRecord,
  token: string | undefined
): boolean {
  if (
    !token ||
    !checkout.guestAccessTokenHash ||
    !checkout.guestAccessExpiresAt
  ) {
    return false;
  }

  if (
    checkout.guestAccessExpiresAt.getTime() <= Date.now()
  ) {
    return false;
  }

  if (
    !/^[a-f0-9]{64}$/.test(token) ||
    !/^[a-f0-9]{64}$/.test(checkout.guestAccessTokenHash)
  ) {
    return false;
  }

  const suppliedHash = Buffer.from(
    hashGuestAccessToken(token),
    "hex"
  );

  const storedHash = Buffer.from(
    checkout.guestAccessTokenHash,
    "hex"
  );

  return timingSafeEqual(suppliedHash, storedHash);
}

/**
 * Determine whether the visitor can access a checkout.
 */
export function canAccessCheckout(
  checkout: CheckoutAccessRecord,
  authenticatedUserId?: string,
  guestToken?: string
): boolean {
  // Authenticated owners can access their own checkout.
  if (
    authenticatedUserId &&
    authenticatedUserId === checkout.userId
  ) {
    return true;
  }

  // Otherwise, require a valid checkout-specific token.
  return verifyGuestCheckoutAccess(
    checkout,
    guestToken
  );
}