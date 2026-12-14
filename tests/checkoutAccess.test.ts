import { test } from "node:test";
import assert from "node:assert/strict";

import {
  getCheckoutAccessCookieName,
  hashGuestAccessToken,
  createGuestCheckoutAccess,
  getCheckoutAccessCookieOptions,
  verifyGuestCheckoutAccess,
  canAccessCheckout,
} from "../src/lib/checkoutAccess";

function createTestCheckout() {
  const access = createGuestCheckoutAccess();

  const checkout = {
    id: "checkout-1",
    userId: "entrant-1",
    guestAccessTokenHash: access.tokenHash,
    guestAccessExpiresAt: access.expiresAt,
  };

  return { checkout, access };
}

test("generates a secure guest access token", () => {
  const access = createGuestCheckoutAccess();

  assert.match(access.token, /^[a-f0-9]{64}$/);
  assert.match(access.tokenHash, /^[a-f0-9]{64}$/);

  assert.notEqual(access.token, access.tokenHash);

  assert.equal(
    access.tokenHash,
    hashGuestAccessToken(access.token)
  );
});

test("generates different tokens for separate checkouts", () => {
  const first = createGuestCheckoutAccess();
  const second = createGuestCheckoutAccess();

  assert.notEqual(first.token, second.token);
  assert.notEqual(first.tokenHash, second.tokenHash);
});

test("sets a seven-day token expiration period", () => {
  const before = Date.now();
  const access = createGuestCheckoutAccess();
  const after = Date.now();

  const duration = 7 * 24 * 60 * 60 * 1000;

  assert.ok(
    access.expiresAt.getTime() >= before + duration
  );

  assert.ok(
    access.expiresAt.getTime() <= after + duration
  );
});

test("generates checkout-specific cookie names", () => {
  assert.equal(
    getCheckoutAccessCookieName("checkout-1"),
    "maya_checkout_checkout-1"
  );

  assert.notEqual(
    getCheckoutAccessCookieName("checkout-1"),
    getCheckoutAccessCookieName("checkout-2")
  );
});

test("configures secure guest access cookie options", () => {
  const access = createGuestCheckoutAccess();

  const options = getCheckoutAccessCookieOptions(
    access.expiresAt
  );

  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, "lax");
  assert.equal(options.path, "/");
  assert.equal(options.expires, access.expiresAt);

  assert.equal(
    options.secure,
    process.env.NODE_ENV === "production"
  );
});

test("accepts a valid guest access token", () => {
  const { checkout, access } = createTestCheckout();

  assert.equal(
    verifyGuestCheckoutAccess(checkout, access.token),
    true
  );
});

test("rejects an incorrect guest access token", () => {
  const { checkout } = createTestCheckout();
  const otherAccess = createGuestCheckoutAccess();

  assert.equal(
    verifyGuestCheckoutAccess(checkout, otherAccess.token),
    false
  );
});

test("rejects a missing guest access token", () => {
  const { checkout } = createTestCheckout();

  assert.equal(
    verifyGuestCheckoutAccess(checkout, undefined),
    false
  );
});

test("rejects a malformed guest access token", () => {
  const { checkout } = createTestCheckout();

  assert.equal(
    verifyGuestCheckoutAccess(checkout, "invalid-token"),
    false
  );
});

test("rejects an expired guest access token", () => {
  const { checkout, access } = createTestCheckout();

  checkout.guestAccessExpiresAt = new Date(
    Date.now() - 1000
  );

  assert.equal(
    verifyGuestCheckoutAccess(checkout, access.token),
    false
  );
});

test("rejects guest access when no token hash is stored", () => {
  const { checkout, access } = createTestCheckout();

  assert.equal(
    verifyGuestCheckoutAccess(
      {
        ...checkout,
        guestAccessTokenHash: null,
      },
      access.token
    ),
    false
  );
});

test("rejects guest access when no expiration is stored", () => {
  const { checkout, access } = createTestCheckout();

  assert.equal(
    verifyGuestCheckoutAccess(
      {
        ...checkout,
        guestAccessExpiresAt: null,
      },
      access.token
    ),
    false
  );
});

test("rejects a malformed stored token hash", () => {
  const { checkout, access } = createTestCheckout();

  assert.equal(
    verifyGuestCheckoutAccess(
      {
        ...checkout,
        guestAccessTokenHash: "invalid-hash",
      },
      access.token
    ),
    false
  );
});

test("allows an authenticated checkout owner", () => {
  const { checkout } = createTestCheckout();

  assert.equal(
    canAccessCheckout(checkout, "entrant-1"),
    true
  );
});

test("allows an authenticated owner without a guest token", () => {
  const { checkout } = createTestCheckout();

  assert.equal(
    canAccessCheckout(
      {
        ...checkout,
        guestAccessTokenHash: null,
        guestAccessExpiresAt: null,
      },
      "entrant-1"
    ),
    true
  );
});

test("denies a different authenticated user without a token", () => {
  const { checkout } = createTestCheckout();

  assert.equal(
    canAccessCheckout(checkout, "entrant-2"),
    false
  );
});

test("allows a guest with a valid checkout token", () => {
  const { checkout, access } = createTestCheckout();

  assert.equal(
    canAccessCheckout(
      checkout,
      undefined,
      access.token
    ),
    true
  );
});

test("denies an unauthenticated visitor without a token", () => {
  const { checkout } = createTestCheckout();

  assert.equal(
    canAccessCheckout(checkout),
    false
  );
});

test("prevents a guest token from accessing another checkout", () => {
  const first = createTestCheckout();
  const second = createTestCheckout();

  assert.equal(
    canAccessCheckout(
      {
        ...second.checkout,
        id: "checkout-2",
      },
      undefined,
      first.access.token
    ),
    false
  );
});

test("allows a valid guest token independently of the current session", () => {
  const { checkout, access } = createTestCheckout();

  assert.equal(
    canAccessCheckout(
      checkout,
      "entrant-2",
      access.token
    ),
    true
  );
});