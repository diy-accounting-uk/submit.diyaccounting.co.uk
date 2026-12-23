// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/helpers/stripeCheckoutPage.js
//
// Finds the parts of Stripe's hosted checkout page, which this repository does not serve.

const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";
const SUBMIT_BUTTON = '[data-testid="hosted-payment-submit-button"], button[type="submit"]';

/**
 * Stripe's hosted checkout page draws its form in the page itself or in a frame of the page.
 * Returns a locator for the selector in the first frame that holds a match, the main frame
 * included. Waits up to `timeout` milliseconds for a match, then answers the page's own locator.
 */
export async function stripeLocator(page, selector, timeout = 0) {
  const deadline = Date.now() + timeout;
  for (;;) {
    for (const frame of page.frames()) {
      const locator = frame.locator(selector);
      const matches = await locator.count().catch(() => 0);
      if (matches > 0) return locator;
    }
    if (Date.now() >= deadline) return page.locator(selector);
    await page.waitForTimeout(500);
  }
}

// True only on Stripe's own checkout address with no word on it. An expired or unknown session has
// Stripe's message on the page, and a wrong redirect of ours is at another address.
async function isBlankStripeCheckout(page) {
  if (new URL(page.url()).hostname !== STRIPE_CHECKOUT_HOST) return false;
  return (await page.locator("body").innerText()).trim() === "";
}

/**
 * The checkout page's submit button, once a person can see it. A checkout page that Stripe leaves
 * blank is loaded again once; any other page without the button fails as it stands.
 */
export async function waitForStripeSubmitButton(page, { timeout = 60_000 } = {}) {
  let submitButton = await stripeLocator(page, SUBMIT_BUTTON, timeout);
  if ((await submitButton.count()) === 0 && (await isBlankStripeCheckout(page))) {
    console.log("Stripe test checkout: Stripe's page is blank, loading it again once");
    await page.reload({ waitUntil: "domcontentloaded", timeout });
    submitButton = await stripeLocator(page, SUBMIT_BUTTON, timeout);
  }
  await submitButton.first().waitFor({ state: "visible", timeout });
  return submitButton;
}
