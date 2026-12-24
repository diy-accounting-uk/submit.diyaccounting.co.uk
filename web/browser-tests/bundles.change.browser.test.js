// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/bundles.change.browser.test.js
//
// A person who pays for a bundle that Resident Pro includes reads, before the payment, what ends,
// what is credited and who shows the charge, and is given no figure of ours for either.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const AXE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

const paidBundle = (bundleId) => ({
  bundleId,
  allocated: true,
  stripeSubscriptionId: `sub_${bundleId}`,
  tokensGranted: 100,
  tokensRemaining: 88,
  expiry: "2027-06-01T00:00:00.000Z",
});

const ENDING_VAT = { ...paidBundle("resident-vat"), cancelAtPeriodEnd: true, currentPeriodEnd: "2027-06-01T12:00:00.000Z" };

async function openBundles(page, { bundles, prefix = "", query = "", checkout = { status: 200, body: {} }, environment = "test" }) {
  const asked = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "localhost") return route.fulfill({ contentType: "application/javascript", body: "" });
    if (url.pathname === "/submit.environment-name.txt") return route.fulfill({ contentType: "text/plain", body: environment });
    if (url.pathname === "/api/v1/billing/checkout") {
      asked.push(request.postDataJSON());
      return route.fulfill({ status: checkout.status, contentType: "application/json", body: JSON.stringify(checkout.body) });
    }
    if (url.pathname.startsWith("/api/")) {
      const bodies = { "/api/v1/bundle": { bundles }, "/api/v1/pass/my-passes": { passes: [] } };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(bodies[url.pathname] ?? { state: "none" }) });
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("consent.analytics", "declined");
  });
  await page.goto(`http://localhost:3000${prefix}/bundles.html${query}`, { waitUntil: "load" });
  await expect(page.locator('#catalogBundles button[data-bundle-id="day-guest"]')).toBeVisible();
  return asked;
}

const card = (page, bundleId) =>
  page.locator("#catalogBundles .service-item", { has: page.locator(`button[data-subscribe][data-bundle-id="${bundleId}"]`) });

test.describe("a change to a bundle that includes one the person pays for", () => {
  test("the card says what ends, what is credited and that Stripe shows the charge, with no figure for either", async ({ page }) => {
    const asked = await openBundles(page, {
      bundles: [paidBundle("resident-vat")],
      checkout: { status: 200, body: { checkoutUrl: "http://localhost:3000/bundles.html?checkout=success" } },
    });
    const pro = card(page, "resident-pro");
    const notes = pro.locator(".bundle-change");
    await expect(notes.locator("p")).toHaveText([
      "Resident Pro includes Resident VAT. When your payment for Resident Pro goes through, Resident VAT ends, and its unused part is credited towards Resident Pro.",
      "Before you pay, Stripe shows you the credit and what you are charged now.",
      "If the payment does not go through, your bundles stay as they are.",
    ]);
    expect(await notes.innerText()).not.toMatch(/£|\d/);
    const button = pro.locator('button[data-interval="annual"]');
    await expect(button).toHaveText("Change to Resident Pro, £39.99/yr");
    const [notesBox, buttonBox] = [await notes.boundingBox(), await button.boundingBox()];
    expect(notesBox.y + notesBox.height).toBeLessThanOrEqual(buttonBox.y);

    await button.click();
    await expect.poll(() => asked).toMatchObject([{ bundleId: "resident-pro", interval: "annual" }]);
  });

  test("a second included bundle is named with what becomes of it", async ({ page }) => {
    await openBundles(page, { bundles: [paidBundle("resident-ltd"), paidBundle("resident-vat")] });
    await expect(card(page, "resident-pro").locator(".bundle-change p").nth(1)).toHaveText(
      "Resident Ltd ends too. Its unused part comes off your next payment for Resident Pro.",
    );
  });

  test("a person with no included subscription reads the ordinary card", async ({ page }) => {
    await openBundles(page, { bundles: [{ bundleId: "resident-vat", allocated: true }] });
    await expect(page.locator(".bundle-change")).toHaveCount(0);
    await expect(card(page, "resident-pro").locator('button[data-interval="annual"]')).toHaveText("Subscribe £39.99/yr — Resident Pro");
  });

  test("a bundle that the change ended is no longer listed as held", async ({ page }) => {
    const ended = {
      ...paidBundle("resident-vat"),
      stripeSubscriptionId: null,
      subscriptionStatus: "canceled",
      expiry: "2026-01-01T00:00:00.000Z",
    };
    await openBundles(page, { bundles: [ended, paidBundle("resident-ltd")] });
    await expect(page.locator("#currentBundles")).toContainText("Resident Ltd");
    await expect(page.locator("#currentBundles")).not.toContainText("Resident VAT");
  });

  for (const [prefix, words] of [
    ["", "Resident VAT is set to end on 1 June 2027. This change renews your subscription: Resident Pro goes on until you cancel it."],
    [
      "/cy",
      "Mae Resident VAT i fod i ddod i ben ar 1 Mehefin 2027. Mae’r newid hwn yn adnewyddu’ch tanysgrifiad: bydd Resident Pro yn parhau nes i chi ei ganslo.",
    ],
  ]) {
    test(`the card says that the change renews a subscription that is set to end (${prefix || "en"})`, async ({ page }) => {
      await openBundles(page, { bundles: [ENDING_VAT], prefix });
      await expect(card(page, "resident-pro").locator(".bundle-change p").nth(1)).toContainText(words);
    });
  }

  test("a person back from a declined card still holds the old bundle and can press the button again", async ({ page }) => {
    const asked = await openBundles(page, {
      bundles: [{ ...paidBundle("resident-vat"), subscriptionStatus: "active" }],
      query: "?checkout=canceled",
      checkout: { status: 200, body: { checkoutUrl: "http://localhost:3000/bundles.html" } },
    });
    await expect(page.locator("#currentBundles")).toContainText("Resident VAT");
    await expect(page.locator("#currentBundles")).toContainText("88 remaining");
    await expect(page.locator("#currentBundles")).not.toContainText("Resident Pro");
    const button = card(page, "resident-pro").locator('button[data-interval="annual"]');
    await expect(button).toHaveText("Change to Resident Pro, £39.99/yr");
    await button.click();
    await expect.poll(() => asked).toMatchObject([{ bundleId: "resident-pro" }]);
  });

  test("a person whose old bundle was set to end reads of no end after the change", async ({ page }) => {
    const ended = { ...ENDING_VAT, stripeSubscriptionId: null, subscriptionStatus: "canceled", cancelAtPeriodEnd: false };
    const bundles = [
      { ...ended, expiry: "2026-01-01T00:00:00.000Z" },
      { ...paidBundle("resident-pro"), cancelAtPeriodEnd: false },
    ];
    await openBundles(page, { bundles });
    await expect(page.locator("#currentBundles")).toContainText("Resident Pro");
    await expect(page.locator("#currentBundles")).not.toContainText("Resident VAT");
    await expect(page.locator("main")).not.toContainText("set to end");
  });

  test("a page that was open before the purchase says that the person has the subscription", async ({ page }) => {
    await openBundles(page, {
      bundles: [],
      checkout: { status: 409, body: { message: "already-subscribed", code: "already-subscribed" } },
    });
    await card(page, "resident-pro").locator('button[data-interval="annual"]').click();
    await expect(page.locator("main")).toContainText("You already have a subscription for this bundle.");
    await expect(page.locator("main")).not.toContainText("The fee for this filing is already paid");
  });

  test("a change refused for a payment that was refunded or is disputed says when it can be made", async ({ page }) => {
    await openBundles(page, {
      bundles: [paidBundle("resident-vat")],
      checkout: { status: 409, body: { message: "included-payment-returned", code: "included-payment-returned" } },
    });
    await card(page, "resident-pro").locator('button[data-interval="annual"]').click();
    await expect(page.locator("main")).toContainText(
      "You can change it after your next payment for it. To change it sooner, write to support.",
    );
    await expect(page.locator("main").getByRole("link", { name: "Help" }).first()).toHaveAttribute("href", "/help.html");
  });

  for (const [prefix, words, manage] of [
    ["", "A payment for Resident VAT is due. Pay it first, and then you can change to Resident Pro.", "Manage Subscription — Resident VAT"],
    [
      "/cy",
      "Mae taliad am Resident VAT yn ddyledus. Talwch ef yn gyntaf, ac yna gallwch newid i Resident Pro.",
      "Rheoli’r tanysgrifiad — Resident VAT",
    ],
  ])
    test(`a person who owes a payment is led to it and offered no change (${prefix || "en"})`, async ({ page }) => {
      const owed = { ...paidBundle("resident-vat"), subscriptionStatus: "past_due" };
      await openBundles(page, { bundles: [paidBundle("resident-ltd"), owed], prefix });
      const pro = page.locator("#catalogBundles .service-item", { has: page.locator('[data-bundle-change="resident-pro"]') });
      await expect(pro.locator(".bundle-change p")).toHaveText([words]);
      await expect(pro.getByRole("button")).toHaveText([manage]);
      const asked = page.waitForRequest((request) => request.url().includes("/api/v1/billing/portal"));
      await pro.getByRole("button").click();
      expect(new URL((await asked).url()).searchParams.get("bundleId")).toBe("resident-vat");
    });

  for (const [environment, count] of [
    ["prod", 0],
    ["ci", 1],
  ])
    test(`the Resident Pro card names Income Tax where the environment lists it, and not elsewhere: ${environment}`, async ({ page }) => {
      await openBundles(page, { bundles: [], environment });
      await expect(card(page, "resident-pro")).toContainText("Submit VAT returns to HMRC");
      await expect(card(page, "resident-pro").getByText("It also sends Income Tax quarterly updates")).toHaveCount(count);
    });

  test("a checkout that is left says that nothing was charged", async ({ page }) => {
    await openBundles(page, { bundles: [], query: "?checkout=canceled" });
    await expect(page.locator("#statusMessagesContainer")).toContainText("The checkout was cancelled, and nothing was charged.");
  });

  test("Resident Ltd says what it gives in the list of held bundles", async ({ page }) => {
    await openBundles(page, { bundles: [paidBundle("resident-ltd")] });
    await expect(page.locator("#currentBundles .bundle-summary")).toHaveText(
      "File accounts and confirmation statements to Companies House.",
    );
  });

  test("a change refused for a payment that is due says how to pay it", async ({ page }) => {
    await openBundles(page, {
      bundles: [paidBundle("resident-vat")],
      checkout: { status: 409, body: { message: "included-subscription-unpaid", code: "included-subscription-unpaid" } },
    });
    await card(page, "resident-pro").locator('button[data-interval="annual"]').click();
    await expect(page.locator("main")).toContainText("A payment for the bundle that you have now is still due. Choose Manage Subscription");
    await expect(page.locator("main")).not.toContainText("The fee for this filing is already paid");
  });

  for (const [language, prefix, words] of [
    ["en", "", "If the payment does not go through, your bundles stay as they are."],
    ["cy", "/cy", "Os nad yw’r taliad yn mynd drwodd, bydd eich Bundles yn aros fel y maent."],
  ]) {
    for (const colorScheme of ["light", "dark"]) {
      for (const width of [1440, 390, 320]) {
        test(`the card reads in ${language}, fits and passes axe at ${width} pixels in ${colorScheme}`, async ({ page }) => {
          await page.emulateMedia({ colorScheme });
          await page.setViewportSize({ width, height: 900 });
          await openBundles(page, { bundles: [ENDING_VAT, paidBundle("resident-ltd")], prefix });
          const pro = card(page, "resident-pro");
          await expect(pro).toContainText(words);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
          await pro
            .locator("button")
            .first()
            .evaluate((button) => button.setAttribute("data-look", ""));
          await page.addScriptTag({ path: AXE_PATH });
          const violations = await page.evaluate(async () => {
            const context = document.querySelector("[data-look]").closest(".service-item");
            const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
            const answer = await window.axe.run(context, { runOnly: { type: "tag", values: tags } });
            return answer.violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)]);
          });
          expect(violations).toEqual([]);
        });
      }
    }
  }
});

test.describe("a held subscription says what its date means", () => {
  const held = (fields) => ({ ...paidBundle("resident-vat"), subscriptionStatus: "active", cancelAtPeriodEnd: false, ...fields });
  const row = (page) => page.locator("#currentBundles .bundle-row", { hasText: "Resident VAT" });
  const manageCard = (page) =>
    page
      .locator("#catalogBundles .service-item", { has: page.locator('[data-manage-subscription][data-bundle-id="resident-vat"]') })
      .first();

  for (const [state, fields, prefix, words] of [
    ["one that goes on renews", {}, "", "subscription renews 1 June 2027"],
    ["one that goes on renews", {}, "/cy", "y tanysgrifiad yn adnewyddu 1 Mehefin 2027"],
    ["one set to end ends", { cancelAtPeriodEnd: true }, "", "subscription ends 1 June 2027 and does not renew"],
    ["one set to end ends", { cancelAtPeriodEnd: true }, "/cy", "y tanysgrifiad yn dod i ben 1 Mehefin 2027 ac nid yw’n adnewyddu"],
  ])
    test(`${state} (${prefix || "en"})`, async ({ page }) => {
      await openBundles(page, { bundles: [held(fields)], prefix });
      await expect(row(page)).toContainText(words);
      await expect(row(page)).not.toContainText("expires");
    });

  for (const [prefix, how, short] of [
    ["", "A payment for this bundle is due. Choose Manage Subscription to pay it at Stripe.", "A payment is due"],
    ["/cy", "Mae taliad am y Bundle hwn yn ddyledus. Dewiswch “Rheoli’r tanysgrifiad” i’w dalu yn Stripe.", "Mae taliad yn ddyledus"],
  ])
    test(`one with a payment that is owed says so, with no date, and is not called active (${prefix || "en"})`, async ({ page }) => {
      await openBundles(page, { bundles: [held({ subscriptionStatus: "past_due" })], prefix });
      await expect(row(page)).toContainText(how);
      await expect(row(page)).not.toContainText("2027");
      await expect(manageCard(page).locator(".bundle-note")).toHaveText(short);
    });
});

test.describe("Remove on a bundle that the person pays for", () => {
  const vat = (fields = {}) => ({ ...paidBundle("resident-vat"), subscriptionStatus: "active", cancelAtPeriodEnd: false, ...fields });
  const removeButton = (page) => page.locator('[data-remove-bundle-id="resident-vat"]');

  async function openAndRemove(page, options) {
    const deletes = [];
    page.on("request", (request) => {
      if (request.method() === "DELETE") deletes.push(request.postDataJSON());
    });
    await openBundles(page, options);
    await removeButton(page).click();
    return deletes;
  }

  for (const [prefix, words, keep, yes] of [
    ["", "This does not cancel your subscription, and your payments go on.", "Keep", "Yes, remove"],
    ["/cy", "Nid yw hyn yn canslo’ch tanysgrifiad, ac mae’ch taliadau’n parhau.", "Cadw", "Ydw, dileu"],
  ])
    test(`says that the payments go on, and removes nothing until the person agrees (${prefix || "en"})`, async ({ page }) => {
      const deletes = await openAndRemove(page, { bundles: [vat()], prefix });
      const panel = page.locator("#paidRemoveConfirm");
      await expect(panel).toContainText(words);
      await panel.getByRole("button", { name: keep, exact: true }).click();
      await expect(panel).toHaveCount(0);
      await expect(removeButton(page)).toBeFocused();
      expect(deletes).toEqual([]);

      await removeButton(page).click();
      await panel.getByRole("button", { name: yes }).click();
      await expect.poll(() => deletes).toEqual([{ bundleId: "resident-vat" }]);
    });

  test("asks the person who owes a payment too", async ({ page }) => {
    const deletes = await openAndRemove(page, { bundles: [vat({ subscriptionStatus: "past_due" })] });
    await expect(page.locator("#paidRemoveConfirm")).toBeVisible();
    expect(deletes).toEqual([]);
  });

  for (const [state, bundle] of [
    ["is set to end", vat({ cancelAtPeriodEnd: true })],
    ["came with a pass", { bundleId: "resident-vat", allocated: true }],
  ])
    test(`removes at once a bundle that ${state}, which takes no more payments`, async ({ page }) => {
      const deletes = await openAndRemove(page, { bundles: [bundle] });
      await expect.poll(() => deletes).toEqual([{ bundleId: "resident-vat" }]);
      await expect(page.locator("#paidRemoveConfirm")).toHaveCount(0);
    });

  for (const colorScheme of ["light", "dark"])
    for (const width of [1440, 320])
      test(`the question fits and passes axe at ${width} pixels in ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width, height: 900 });
        await openAndRemove(page, { bundles: [vat()], prefix: "/cy" });
        await expect(page.locator("#paidRemoveConfirm")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
        await page.addScriptTag({ path: AXE_PATH });
        const violations = await page.evaluate(async () => {
          const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
          const answer = await window.axe.run("#currentBundles", { runOnly: { type: "tag", values: tags } });
          return answer.violations.map(({ id }) => id);
        });
        expect(violations).toEqual([]);
      });
});
