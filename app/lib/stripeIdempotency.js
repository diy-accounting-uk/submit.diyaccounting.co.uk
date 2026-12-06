// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/stripeIdempotency.js
// The idempotency key of a checkout session: a digest of the session's own parameters and the
// minute, so a second press that reaches the route within the minute with the same request gets
// Stripe's first session back instead of a second one. Stripe refuses a key that comes back with
// other parameters, so a different checkout (another page, language or price) gets its own key.

import { createHash } from "node:crypto";

/**
 * @param {{params: object, now?: Date}} checkout - params is the object passed to
 *   stripe.checkout.sessions.create, which holds the account, the price and what the payment is for
 * @returns {string} the key Stripe's idempotencyKey request option takes
 */
export function checkoutIdempotencyKey({ params, now = new Date() }) {
  const minute = now.toISOString().slice(0, 16);
  const digest = createHash("sha256").update(JSON.stringify(params)).digest("hex").slice(0, 40);
  return `checkout:${digest}:${minute}`;
}
