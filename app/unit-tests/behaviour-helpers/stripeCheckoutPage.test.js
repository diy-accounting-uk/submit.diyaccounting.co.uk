// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi } from "vitest";
import { waitForStripeSubmitButton } from "../../../behaviour-tests/helpers/stripeCheckoutPage.js";

const CHECKOUT = "https://checkout.stripe.com/c/pay/cs_test_1";

// Each load of the page is { button, text }: whether the submit button is there, and the words on the page.
function fakePage(url, loads) {
  let load = 0;
  const locator = (selector) => {
    const self = {
      count: async () => (loads[load].button ? 1 : 0),
      first: () => self,
      innerText: async () => loads[load].text,
      waitFor: async () => {
        if (!loads[load].button) throw new Error(`Timeout waiting for ${selector}`);
      },
    };
    return self;
  };
  const reload = vi.fn(async () => {
    load += 1;
  });
  return { url: () => url, frames: () => [{ locator }], locator, reload, waitForTimeout: async () => {} };
}

const waitOn = (page) => waitForStripeSubmitButton(page, { timeout: 0 });

describe("behaviour-tests/helpers/stripeCheckoutPage", () => {
  test("takes the button of a page that loads, with no reload", async () => {
    const page = fakePage(CHECKOUT, [{ button: true, text: "Pay" }]);
    expect(await (await waitOn(page)).count()).toBe(1);
    expect(page.reload).not.toHaveBeenCalled();
  });

  test("loads a blank Stripe page again and takes its button", async () => {
    const page = fakePage(CHECKOUT, [
      { button: false, text: " \n" },
      { button: true, text: "Pay" },
    ]);
    expect(await (await waitOn(page)).count()).toBe(1);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  test("fails when the page is still blank after one reload", async () => {
    const blank = { button: false, text: "" };
    const page = fakePage(CHECKOUT, [blank, blank, { button: true, text: "Pay" }]);
    await expect(waitOn(page)).rejects.toThrow(/Timeout/);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["Stripe's page says why there is no form", CHECKOUT, "This checkout session has expired"],
    ["our redirect went to another address", "https://submit.diyaccounting.co.uk/bundles.html", ""],
  ])("fails with no reload when %s", async (_reason, url, text) => {
    const page = fakePage(url, [
      { button: false, text },
      { button: true, text: "Pay" },
    ]);
    await expect(waitOn(page)).rejects.toThrow(/Timeout/);
    expect(page.reload).not.toHaveBeenCalled();
  });
});
