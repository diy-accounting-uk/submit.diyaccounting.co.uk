// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountingResidentPro.browser.test.js
// Resident Pro is offered when a person asks to save a DIYA-GL book: what the Accounting page shows to each
// of the five kinds of person, and the way to the Bundles page, to Stripe and back, where the page saves the
// books that were asked for. The pages are the real ones; the API and Stripe's page are answered here.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/accounting-resident-pro";

const REFUSAL = {
  code: "records-need-resident-pro",
  message: "Keeping a DIYA-GL book comes with Resident Pro.",
  subscribeUrl: "/bundles.html",
};
const ACTIVE = { reason: "active-subscription", residentTier: true, retention: "resident", expiry: null, refusal: null };
const NONE = { reason: "no-subscription", residentTier: true, retention: "sandbox", expiry: null, refusal: REFUSAL };
const ENDED = { ...NONE, reason: "expired", expiry: "2026-12-20T09:00:00.000Z" };
const PRO_HELD = { bundleId: "resident-pro", allocated: true, stripeSubscriptionId: "sub_1", expiry: "2099-01-01T00:00:00.000Z" };
const VAT_HELD = { bundleId: "resident-vat", allocated: true, stripeSubscriptionId: "sub_vat", expiry: "2099-01-01T00:00:00.000Z" };

const TAX_DATA = await loadTaxDataForBook(buildNewBook({ product: "se", businessName: "Any", yearEnd: "2027-04-05" }));
function bookOf(product, businessName, yearEnd) {
  const book = buildNewBook({ product, businessName, yearEnd }, TAX_DATA);
  const [account] = Object.keys(book.accounts.sales);
  const sale = { postingDate: "2026-05-04", sourceJournalID: "sales", accountMainID: account, amount: 210, amountCurrency: "GBP" };
  return { book, lines: [{ entryNumber: "S1", ...sale, detailComment: "Takings" }] };
}
const recordOf = (bookId, businessName) => ({
  bookId,
  source: { product: "se" },
  ...bookOf("se", businessName, "2027-04-05"),
  savedAt: "2026-12-20T12:00:00.000Z",
});
const SHOP = recordOf("1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", "Pennine Cycle Repairs");
const PHOTO = recordOf("2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a", "Marlow Street Photography");
const OLD_ID = { ...recordOf("Zm9vYmFyYmF6cXV4", "Harbour Lane Knits") };

const inAccount = ({ bookId, book }, fields = {}) => ({
  bookId,
  title: book.entityInformation.organizationIdentifier,
  product: "se",
  companyName: book.entityInformation.organizationIdentifier,
  periodCoveredStart: "2026-04-06",
  periodCoveredEnd: "2027-04-05",
  savedFrom: "submit",
  retention: "resident",
  expiresAt: null,
  updatedAt: "2026-12-20T12:00:00.000Z",
  latestVersion: 1,
  latestETag: `etag-${bookId}`,
  ...fields,
});

// The calls that the page makes of the DIYA-GL pages' autosave.js. Notes stay in the tab, as the browser's database keeps them.
const pagesStoreScript = (records, notes) => `(function (records, first) {
  const notes = JSON.parse(sessionStorage.getItem("test.notes") || "null") || first;
  const fingerprintOf = async ({ book, lines }) => book.entityInformation.organizationIdentifier + "/" + lines.length;
  window.DiyaGlAutosave = {
    listBooks: async () => records.map((record) => ({ bookId: record.bookId, name: record.book.entityInformation.organizationIdentifier, product: "se", savedAt: record.savedAt })),
    loadBook: async (bookId) => records.find((record) => record.bookId === bookId) || null,
    deleteBook: async () => true,
    fingerprintOf,
    noteOf: (bookId) => notes[bookId] ?? { account: null, download: null },
    noteInAccount: async (bookId, copy, { version, savedAt }) => {
      notes[bookId] = { download: null, account: { fingerprint: await fingerprintOf(copy), version, savedAt } };
      sessionStorage.setItem("test.notes", JSON.stringify(notes));
    },
  };
})(${JSON.stringify(records)}, ${JSON.stringify(notes)});`;

/**
 * The site for one person. The person's state is what the API answers, and a test changes it as Stripe's notice would.
 */
async function openSite(
  page,
  { signedIn = true, entitlement = NONE, bundles = [], account = [], records = [], notes = {}, ...options } = {},
) {
  const person = { entitlement, bundles, account: [...account], puts: [], checkouts: [], putStatus: 200, ...options.person };
  await serveRealSite(page, {
    signedIn,
    apiHandler: (url) => {
      if (url.pathname === "/api/v1/diya-gl") return { entitlement: person.entitlement, books: person.account };
      if (url.pathname === "/api/v1/bundle") return { bundles: person.bundles };
      if (url.pathname === "/api/v1/pass/my-passes") return { passes: [] };
      if (url.pathname === "/api/v1/affiliate/application") return { state: "none" };
      return undefined;
    },
  });
  await page.addInitScript(
    (language) => {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("consent.rum", "declined");
      if (language) localStorage.setItem("siteLanguage", language);
    },
    options.welsh ? "cy" : null,
  );
  await page.route(/\/(cy\/)?accounting\/(index\.html)?(\?.*)?$/, (route) => {
    const copy = new URL(route.request().url()).pathname.startsWith("/cy/") ? "cy/accounting/index.html" : "accounting/index.html";
    return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join("web/public", copy), "utf-8") });
  });
  await page.route("**/accounting/autosave.js", (route) =>
    route.fulfill({ contentType: "application/javascript", body: pagesStoreScript(records, notes) }),
  );
  await page.route("**/submit.environment-name.txt", (route) =>
    route.fulfill({ contentType: "text/plain", body: options.environment ?? "prod" }),
  );
  if (options.catalogue) {
    const text = fs.readFileSync("web/public/submit.catalogue.toml", "utf-8");
    await page.route("**/submit.catalogue.toml", (route) => route.fulfill(options.catalogue(text)));
  }
  await page.route("**/api/v1/billing/checkout", (route) => {
    person.checkouts.push(route.request().postDataJSON());
    return route.fulfill({ json: { checkoutUrl: `${SITE_ORIGIN}/bundles.html?${person.stripeAnswer(person)}` } });
  });
  await page.route(/\/api\/v1\/diya-gl\/[^/?]+$/, (route) => {
    const bookId = new URL(route.request().url()).pathname.split("/").at(-1);
    person.puts.push(bookId);
    if (person.putStatus !== 200) return route.fulfill({ status: person.putStatus, json: { message: "storage-error" } });
    const metadata = inAccount(
      [SHOP, PHOTO].find((record) => record.bookId === bookId),
      { updatedAt: "2026-12-22T10:00:00.000Z" },
    );
    person.account = [...person.account.filter((book) => book.bookId !== bookId), metadata];
    return route.fulfill({ json: { metadata } });
  });
  await page.goto(`${SITE_ORIGIN}${options.welsh ? "/cy/accounting/index.html" : "/accounting/"}`, { waitUntil: "load" });
  if (signedIn) await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
  return person;
}

const becomeResident = (person) => Object.assign(person, { entitlement: ACTIVE, bundles: [PRO_HELD] });
const paid = "checkout=success&session_id=cs_1";
const offer = (page) => page.getByRole("dialog");
const row = (page, { bookId }) => page.locator(`#booksTable tr[data-book-id="${bookId}"]`);
const purchase = (page) => page.locator("#purchaseBox");

async function goToStripe(page) {
  await offer(page).getByRole("button", { name: "Get Resident Pro" }).click();
  await page.waitForURL("**/bundles.html?next=*");
  await page.locator('#catalogBundles button[data-bundle-id="resident-pro"][data-interval="annual"]').click();
}

test.describe("what each kind of person sees", () => {
  test("signed out: how many DIYA-GL books this browser holds, with no name, and no call of the account", async ({ page }) => {
    const read = [];
    page.on("request", (request) => read.push(new URL(request.url()).pathname));
    await openSite(page, { signedIn: false, records: [SHOP, PHOTO] });
    await expect(page.locator("#signedOutText")).toHaveText(
      "This browser holds 2 DIYA-GL books. Sign in to open them, download them or save them to your account.",
    );
    await expect(page.locator("main")).not.toContainText("Pennine");
    expect(read).not.toContain("/api/v1/diya-gl");
  });

  test("signed out with no book in this browser: the ordinary words", async ({ page }) => {
    await openSite(page, { signedIn: false });
    await expect(page.locator("#signedOutText")).toHaveText("Sign in to see your DIYA-GL books, open them and start a new one.");
  });

  test("no bundle: the dialog gives the price, the way back, the end and the free way, in buttons of one size", async ({ page }) => {
    const person = await openSite(page, { records: [SHOP] });
    await expect(page.locator("#saveBoxOffer")).toHaveText("Resident Pro saves it to your account, for £39.99 a year or £3.99 a month.");
    const opener = page.getByRole("button", { name: "Save to my account: Pennine Cycle Repairs" });
    await opener.click();

    await expect(offer(page).getByRole("heading", { level: 2 })).toHaveText("Save Pennine Cycle Repairs to your account");
    await expect(offer(page).getByRole("heading", { level: 2 })).toBeFocused();
    for (const words of [
      "£39.99 a year, or £3.99 a month. Cancel at any time.",
      "Resident Pro also lets you submit VAT returns to HMRC and file accounts with Companies House.",
      "After you pay, we bring you back here and save this DIYA-GL book to your account.",
      "your account keeps your DIYA-GL books for 35 more days",
      "The DIYA-GL book stays in this browser, and you can go on working in it.",
    ])
      await expect(offer(page)).toContainText(words);
    const download = offer(page).getByRole("link", { name: "Download a copy: Pennine Cycle Repairs" });
    await expect(download).toHaveAttribute("href", `/accounting/se.html?open=${SHOP.bookId}&download=book`);
    const [buy, free] = [await offer(page).getByRole("button", { name: "Get Resident Pro" }).boundingBox(), await download.boundingBox()];
    expect(free.height).toBe(buy.height);
    expect(Math.abs(free.width - buy.width)).toBeLessThanOrEqual(1);

    await page.keyboard.press("Escape");
    await expect(offer(page)).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(page).toHaveURL(/\/accounting\/$/);
    expect(person.puts).toEqual([]);
  });

  test("the dialog names Income Tax in an environment that lists it", async ({ page }) => {
    await openSite(page, { records: [SHOP], environment: "ci" });
    await page.locator("#saveBoxButton").click();
    await expect(offer(page)).toContainText("submit VAT returns and Income Tax updates to HMRC, and file accounts with Companies House.");
  });

  for (const welsh of [false, true])
    test(`three books and a change of two bundles: the way to buy is in view on a phone (${welsh ? "cy" : "en"})`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const LTD_HELD = { ...VAT_HELD, bundleId: "resident-ltd", stripeSubscriptionId: "sub_ltd" };
      const third = recordOf("3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b", "Harbour Lane Knits");
      await openSite(page, { bundles: [VAT_HELD, LTD_HELD], records: [SHOP, PHOTO, third], welsh });
      await page.locator("#saveBoxButton").click();
      const buy = offer(page).getByRole("button", { name: welsh ? "Cael Resident Pro" : "Get Resident Pro" });
      await expect(buy).toBeInViewport({ ratio: 1 });
      const [buyBox, dialogBox] = [await buy.boundingBox(), await offer(page).boundingBox()];
      expect(buyBox.y + buyBox.height).toBeLessThanOrEqual(dialogBox.y + dialogBox.height);
      await expect(offer(page).getByRole("link", { name: welsh ? /^Lawrlwytho copi: / : /^Download a copy: / })).toHaveCount(3);
    });

  test("a payment owed on the bundle held: the dialog says that it comes first", async ({ page }) => {
    await openSite(page, { bundles: [{ ...VAT_HELD, subscriptionStatus: "past_due" }], records: [SHOP] });
    await page.locator("#saveBoxButton").click();
    await expect(offer(page).locator(".accounting-change p")).toHaveText([
      "A payment for Resident VAT is due. Pay it first, and then you can change to Resident Pro.",
    ]);
    await offer(page).getByRole("button", { name: "Get Resident Pro" }).click();
    await expect(page.locator('[data-bundle-change="resident-pro"]')).toBeInViewport();
  });

  test("another bundle: the dialog says what the Bundles page's card says of the change", async ({ page }) => {
    await openSite(page, { bundles: [VAT_HELD], records: [SHOP, PHOTO] });
    await page.getByRole("button", { name: "Save both to my account" }).click();
    await expect(offer(page).getByRole("heading", { level: 2 })).toHaveText("Save your 2 DIYA-GL books to your account");
    const said = await offer(page).locator(".accounting-change p").allInnerTexts();
    expect(said[0]).toContain("Resident Pro includes Resident VAT. When your payment for Resident Pro goes through, Resident VAT ends");
    await expect(offer(page)).not.toContainText("Resident Pro also lets you");
    await expect(offer(page).getByRole("link", { name: /^Download a copy: / })).toHaveCount(2);

    await offer(page).getByRole("button", { name: "Get Resident Pro" }).click();
    await expect(page.locator('[data-bundle-change="resident-pro"] p')).toHaveText(said);
    await expect(page.locator('button[data-interval="annual"][data-bundle-id="resident-pro"]')).toBeInViewport({ ratio: 1 });
  });

  test("Resident Pro: a save is a save, with no offer", async ({ page }) => {
    const person = await openSite(page, { entitlement: ACTIVE, bundles: [PRO_HELD], records: [SHOP] });
    await expect(page.locator("#saveBoxOffer")).toBeHidden();
    await page.getByRole("button", { name: "Save to my account: Pennine Cycle Repairs" }).click();
    await expect(row(page, SHOP).locator(".accounting-tag")).toHaveText("In your account");
    await expect(offer(page)).toHaveCount(0);
    expect(person.puts).toEqual([SHOP.bookId]);
  });

  const LAPSING = { retention: "sandbox", expiresAt: "2099-01-24T09:00:00.000Z" };
  test("Resident Pro ended: the box says until when, the row has its download, and a renewal comes back", async ({ page }) => {
    const notes = { [SHOP.bookId]: { account: { fingerprint: "Pennine Cycle Repairs/0", version: 1 }, download: null } };
    const person = await openSite(page, { entitlement: ENDED, account: [inAccount(SHOP, LAPSING), inAccount(PHOTO, LAPSING)], notes });
    await expect(page.locator("#saveBoxHeading")).toHaveText("Resident Pro ended on 20\u00a0Dec\u00a02026");
    await expect(page.locator("#saveBoxText")).toContainText(
      "Your account keeps 2 DIYA-GL books until 24\u00a0Jan\u00a02099, then deletes them.",
    );
    await expect(page.locator("#saveBoxText")).toContainText("Changes you make now are saved in this browser only.");
    await expect(row(page, SHOP).getByRole("link", { name: "Download a copy: Pennine Cycle Repairs" })).toBeVisible();

    person.stripeAnswer = () => {
      becomeResident(person);
      person.account = [inAccount(SHOP), inAccount(PHOTO)];
      return paid;
    };
    await page.getByRole("button", { name: "Renew Resident Pro" }).click();
    await page.locator('#catalogBundles button[data-bundle-id="resident-pro"][data-interval="annual"]').click();
    await page.waitForURL("**/accounting/");
    await expect(purchase(page)).toContainText("Resident Pro is active");
    await expect(page.locator("#saveBox")).toBeHidden();
    await expect(row(page, SHOP)).not.toContainText("Kept until");
  });

  test("a subscription that waits for a payment is not said to have ended on a date to come", async ({ page }) => {
    await openSite(page, { entitlement: { ...ENDED, expiry: "2099-06-01T00:00:00.000Z" }, records: [SHOP] });
    await expect(page.locator("#saveBoxHeading")).toHaveText("Resident Pro is not active");
    await expect(page.locator("#saveBox")).not.toContainText("2099");
  });
});

test.describe("a purchase", () => {
  test("that ends brings the person back, and the page saves the books they asked for", async ({ page }) => {
    const person = await openSite(page, { records: [SHOP, PHOTO] });
    person.stripeAnswer = () => {
      becomeResident(person);
      return paid;
    };
    await page.getByRole("button", { name: "Save to my account: Pennine Cycle Repairs" }).click();
    await goToStripe(page);

    await page.waitForURL("**/accounting/");
    await expect(purchase(page).getByRole("heading")).toHaveText("Pennine Cycle Repairs is in your account");
    await expect(purchase(page)).toContainText("From now on, a change you make to this DIYA-GL book is saved to your account.");
    await expect(purchase(page).getByRole("link", { name: "Open Pennine Cycle Repairs" })).toHaveAttribute(
      "href",
      `/accounting/se.html?open=${SHOP.bookId}`,
    );
    expect(person.puts).toEqual([SHOP.bookId]);
    await expect(row(page, PHOTO).locator(".accounting-tag")).toHaveText("Only in this browser");

    await page.reload();
    await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
    await expect(purchase(page)).toBeHidden();
    expect(person.puts).toEqual([SHOP.bookId]);
  });

  test("that is late says so, offers no second purchase, and saves when the notice comes", async ({ page }) => {
    const person = await openSite(page, { records: [SHOP, PHOTO] });
    person.stripeAnswer = () => paid;
    await page.getByRole("button", { name: "Save both to my account" }).click();
    await goToStripe(page);

    await page.waitForURL("**/accounting/");
    await expect(purchase(page).getByRole("heading")).toHaveText("Your payment is going through");
    await expect(purchase(page)).toContainText("Until then they stay in this browser.");
    await expect(page.locator("#saveBox")).toBeHidden();
    await expect(page.getByRole("button", { name: /^Save to my account/ })).toHaveCount(0);
    await page.reload();
    await expect(purchase(page).getByRole("heading")).toHaveText("Your payment is going through");

    becomeResident(person);
    await expect(purchase(page).getByRole("heading")).toHaveText("2 DIYA-GL books are now in your account", { timeout: 15_000 });
    expect([...person.puts].sort()).toEqual([SHOP.bookId, PHOTO.bookId].sort());
  });

  test("that is left at Stripe leaves the way back, and the list as it was", async ({ page }) => {
    const person = await openSite(page, { records: [SHOP] });
    person.stripeAnswer = () => "checkout=canceled";
    await page.getByRole("button", { name: "Save to my account: Pennine Cycle Repairs" }).click();
    await goToStripe(page);

    await expect(page.locator("#statusMessagesContainer")).toContainText("nothing was charged");
    await expect(page.locator("#nextFormNeeds")).toContainText("After you pay, you go back to your DIYA-GL books");
    expect(
      await page.locator("#nextFormNeeds .next-form-needs__name").evaluateAll((names) => names.map((name) => name.getClientRects().length)),
    ).toEqual([1, 1]);
    await page.getByRole("link", { name: "Go back without Resident Pro" }).click();
    await page.waitForURL("**/accounting/");
    await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
    await expect(purchase(page)).toBeHidden();
    await expect(offer(page)).toHaveCount(0);
    await expect(row(page, SHOP).locator(".accounting-tag")).toHaveText("Only in this browser");
    expect(person.puts).toEqual([]);
  });

  test("whose save fails says so, and Try again saves it", async ({ page }) => {
    const person = await openSite(page, { records: [SHOP] });
    person.stripeAnswer = () => {
      becomeResident(person);
      person.putStatus = 500;
      return paid;
    };
    await page.getByRole("button", { name: "Save to my account: Pennine Cycle Repairs" }).click();
    await goToStripe(page);
    await page.waitForURL("**/accounting/");
    await expect(purchase(page).getByRole("heading")).toHaveText("Pennine Cycle Repairs is not in your account yet");
    await expect(purchase(page)).toContainText("Resident Pro is active, but your account could not be reached.");
    person.putStatus = 200;
    await purchase(page).getByRole("button", { name: "Try again" }).click();
    await expect(purchase(page).getByRole("heading")).toHaveText("Pennine Cycle Repairs is in your account");
  });

  test("made more than an hour after the person asked saves nothing", async ({ page }) => {
    const person = await openSite(page, { records: [SHOP] });
    await page.evaluate((bookId) => {
      const note = { bookIds: [bookId], person: "user1", at: Date.now() - 61 * 60 * 1000, isPaid: false };
      sessionStorage.setItem("accountingSaveAfterPurchase", JSON.stringify(note));
    }, SHOP.bookId);
    becomeResident(person);
    await page.reload();
    await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
    await expect(purchase(page)).toBeHidden();
    expect(person.puts).toEqual([]);
  });
});

test.describe("the price and the counts", () => {
  test("a price that changes in the catalogue changes in the box, the dialog and the Bundles page's card", async ({ page }) => {
    const catalogue = (text) => ({ contentType: "text/x-toml", body: text.replace("amount = 3999", "amount = 4567") });
    await openSite(page, { records: [SHOP], catalogue });
    await expect(page.locator("#saveBoxOffer")).toContainText("£45.67 a year");
    await page.locator("#saveBoxButton").click();
    await expect(offer(page)).toContainText("£45.67 a year, or £3.99 a month.");
    await offer(page).getByRole("button", { name: "Get Resident Pro" }).click();
    const card = page.locator("#catalogBundles .service-item", { has: page.locator('[data-subscribe][data-bundle-id="resident-pro"]') });
    await expect(card).toContainText("save your DIYA-GL books to your account");
    await expect(card).toContainText("£45.67/yr / £3.99/mo");
    await expect(card).not.toContainText("39.99");
  });

  test("a catalogue that does not answer leaves the offer with no price", async ({ page }) => {
    await openSite(page, { records: [SHOP], catalogue: () => ({ status: 500, body: "" }) });
    await expect(page.locator("#saveBoxOffer")).toHaveText("Resident Pro saves it to your account.");
    await page.locator("#saveBoxButton").click();
    await expect(offer(page)).toContainText("The Bundles page gives the price.");
  });

  for (const [who, entitlement] of [
    ["with Resident Pro", ACTIVE],
    ["with no bundle", NONE],
  ])
    test(`a book under an old id says how to save it and is in no count, ${who}`, async ({ page }) => {
      await openSite(page, { entitlement, records: [SHOP, OLD_ID] });
      await expect(row(page, OLD_ID)).toContainText("Choose Open, then Save to my account on the page that opens.");
      await expect(row(page, OLD_ID).getByRole("button", { name: /^Save/ })).toHaveCount(0);
      await expect(page.locator("#saveBoxHeading")).toHaveText(/^1 /);
      await expect(page.locator("#saveBoxButton")).toHaveText("Save to my account");
    });

  test("with only a book under an old id there is no box", async ({ page }) => {
    await openSite(page, { records: [OLD_ID] });
    await expect(row(page, OLD_ID)).toBeVisible();
    await expect(page.locator("#saveBox")).toBeHidden();
  });
});

test.describe("each state fits the screen and passes axe-core", () => {
  const LAPSING = { retention: "sandbox", expiresAt: "2099-01-24T09:00:00.000Z" };
  const askOne = (page) => page.locator("#booksTable tr").nth(1).locator("button").first().click();
  const askAll = (page) => page.locator("#saveBoxButton").click();
  const payFor = (bookIds) => async (page) => {
    await page.evaluate((ids) => {
      const note = { bookIds: ids, person: "user1", at: Date.now(), isPaid: true };
      sessionStorage.setItem("accountingSaveAfterPurchase", JSON.stringify(note));
    }, bookIds);
    await page.reload();
    await expect(purchase(page)).toBeVisible({ timeout: 30_000 });
  };
  const STATES = {
    "signed-out": { signedIn: false, records: [SHOP, PHOTO] },
    "offer-one": { records: [SHOP], act: askOne },
    "offer-all-with-vat": { bundles: [VAT_HELD], records: [SHOP, PHOTO], act: askAll },
    "ended": { entitlement: ENDED, account: [inAccount(SHOP, LAPSING)], records: [PHOTO, OLD_ID] },
    "paid-late": { records: [SHOP, PHOTO], act: payFor([SHOP.bookId, PHOTO.bookId]) },
    "paid-saved": { entitlement: ACTIVE, records: [SHOP], act: payFor([SHOP.bookId]) },
    "paid-not-saved": { entitlement: ACTIVE, records: [SHOP], person: { putStatus: 500 }, act: payFor([SHOP.bookId]) },
  };
  for (const [state, { act, ...options }] of Object.entries(STATES))
    for (const welsh of [false, true])
      for (const width of [1440, 390, 320])
        test(`${state} at ${width}px in ${welsh ? "Welsh" : "English"}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await openSite(page, { ...options, welsh });
          await act?.(page);
          if (state.startsWith("offer")) await expect(offer(page)).toBeVisible();
          if (state === "signed-out") await expect(page.locator("#signedOutText")).toContainText("2");

          expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
          await page.addScriptTag({ path: AXE_CORE_PATH });
          for (const colorScheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme });
            await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
            const file = `${SCREENSHOT_DIR}/${state}-${width}-${welsh ? "cy" : "en"}-${colorScheme}.png`;
            await page.screenshot({ path: file, fullPage: !state.startsWith("offer") });
            const violations = await page.evaluate(
              async (tags) =>
                (await window.axe.run(document, { runOnly: tags })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
              WCAG_TAGS,
            );
            expect(violations, colorScheme).toEqual([]);
          }
        });
});
