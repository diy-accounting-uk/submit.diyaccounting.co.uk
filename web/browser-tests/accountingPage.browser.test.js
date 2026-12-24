// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountingPage.browser.test.js
// The Accounting page lists the signed-in person's DIYA-GL books from the account, from Submit's store in
// this browser and from the DIYA-GL pages' store in it, one row for each book. A row opens its book and
// deletes it from the places the person chooses, and shows the time left of a copy that the account will
// delete. A new book starts from the form or from a file. The DIYA-GL pages' script is a small copy here.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { loadTaxDataForBook, savePackageZip, saveWorkbook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/accounting-page";
const WIDTHS = [1440, 801, 660, 390, 320];
const TODAY = new Date("2026-12-22T10:00:00Z");

const RESIDENT = { reason: "active-subscription", residentTier: true, retention: "resident", expiry: null, refusal: null };
const EARLY_WARNING =
  "Keep this book until 31 March 2033 (HMRC: company records, 6 years from the end of the accounting period). Deleting it now deletes records you must keep.";
const NOT_RESIDENT = {
  reason: "no-subscription",
  residentTier: true,
  retention: "sandbox",
  expiry: null,
  refusal: { code: "records-need-resident-pro", message: "Keeping a DIYA-GL book comes with Resident Pro.", subscribeUrl: "/bundles.html" },
};

const CAFE_ID = "0b1f3c52-6a0e-4a6e-9d0b-2f1f0f3a7c11";
const CARPENTER_ID = "7d3e9a10-1c55-4f0f-8a53-5b0c1d2e3f44";
const TAXI_ID = "c5a8f7e2-93d4-4b7a-b1c6-8e9f0a1b2c33";

const CAFE_IN_ACCOUNT = {
  bookId: CAFE_ID,
  title: "Café year two",
  product: "ltd",
  companyName: "Harbour Café Ltd",
  periodCoveredStart: "2026-04-01",
  periodCoveredEnd: "2027-03-31",
  savedFrom: "mcp",
  retention: "resident",
  expiresAt: null,
  updatedAt: "2026-12-18T09:30:00.000Z",
};
const CARPENTER_IN_ACCOUNT = {
  bookId: CARPENTER_ID,
  title: "Holt Carpentry",
  product: "se",
  companyName: "Holt Carpentry",
  periodCoveredStart: "2026-04-06",
  periodCoveredEnd: "2027-04-05",
  savedFrom: "books",
  retention: "resident",
  expiresAt: null,
  updatedAt: "2026-11-02T15:00:00.000Z",
};

function documentOf(name, start, end) {
  return { documentInfo: { periodCoveredStart: start, periodCoveredEnd: end }, entityInformation: { organizationIdentifier: name } };
}

const CAFE_IN_SUBMIT_STORE = {
  bookId: CAFE_ID,
  product: "ltd",
  source: "package",
  book: { format: "diya-gl", version: 1, product: "ltd", book: documentOf("Harbour Café Ltd", "2026-04-01", "2027-03-31"), lines: [] },
};
const TAXI_IN_DIYA_GL_STORE = {
  bookId: TAXI_ID,
  source: { product: "taxi" },
  book: documentOf("Marsh Cabs", "2026-04-06", "2027-04-05"),
  lines: [],
  savedAt: "2026-12-20T12:00:00.000Z",
};

// The calls that the page makes of the DIYA-GL pages' autosave.js, over the records given.
function autosaveCopy(records, { keepsBooks = false } = {}) {
  return `(function (records) {
    window.DiyaGlAutosave = {
      listBooks: () => Promise.resolve(records.map((record) => ({
        bookId: record.bookId,
        name: record.book.entityInformation.organizationIdentifier || "Untitled book",
        product: record.source.product || "",
        yearEnd: record.book.documentInfo.periodCoveredEnd,
        savedAt: record.savedAt,
      }))),
      loadBook: (bookId) => Promise.resolve(records.find((record) => record.bookId === bookId) || null),
      deleteBook: (bookId) => {
        (window.deletedFromPagesStore ??= []).push(bookId);
        return Promise.resolve(${!keepsBooks});
      },
    };
  })(${JSON.stringify(records)});`;
}

async function openAccounting(page, options = {}) {
  const { signedIn = true, entitlement = RESIDENT, account = [], submitStore = [], diyaGlStore = [], welsh = false } = options;
  if (options.runningClock) await page.clock.install({ time: options.runningClock });
  else if (!options.ownClock) await page.clock.setFixedTime(TODAY);
  await serveRealSite(page, {
    signedIn,
    apiHandler: (url) => (url.pathname === "/api/v1/diya-gl" ? { entitlement, books: account } : undefined),
  });
  await page.addInitScript(
    ({ language }) => {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("consent.rum", "declined");
      if (language) localStorage.setItem("siteLanguage", language);
    },
    { language: welsh ? "cy" : null },
  );
  await page.route(/\/(cy\/)?accounting\/(index\.html)?$/, (route) => {
    const copy = new URL(route.request().url()).pathname.startsWith("/cy/") ? "cy/accounting/index.html" : "accounting/index.html";
    return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join("web/public", copy), "utf-8") });
  });
  await page.route("**/accounting/autosave.js", (route) =>
    diyaGlStore === null
      ? route.fulfill({ status: 403, contentType: "application/xml", body: "<Error/>" })
      : route.fulfill({ contentType: "application/javascript", body: autosaveCopy(diyaGlStore, options) }),
  );
  await page.route(/\/accounting\/(se|ltd|bst|taxi)\.html/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>DIYA-GL</title>" }),
  );
  if (options.accountStatus) {
    await page.route("**/api/v1/diya-gl", (route) => route.fulfill({ status: options.accountStatus, json: { message: "storage-error" } }));
  }
  // The account's answers to a delete, in order; an answer of null does not come back.
  const deleteAnswers = [...(options.deleteAnswers ?? [])];
  const deletes = [];
  await page.route(/\/api\/v1\/diya-gl\/[^/]+$/, (route) => {
    const { pathname, search } = new URL(route.request().url());
    deletes.push(`${route.request().method()} ${pathname}${search}`);
    const answer = deleteAnswers.length > 0 ? deleteAnswers.shift() : { status: 200, json: { deletedObjects: 2 } };
    return answer ? route.fulfill(answer) : route.abort();
  });
  if (submitStore.length > 0) {
    await page.goto(`${SITE_ORIGIN}/about.html`);
    await page.evaluate(async (records) => {
      const { saveBook } = await import("/lib/book-store.js");
      for (const record of records) await saveBook(record);
    }, submitStore);
  }
  await page.goto(`${SITE_ORIGIN}${welsh ? "/cy/accounting/index.html" : "/accounting/"}`, { waitUntil: "load" });
  if (signedIn) await expect(page.locator("#booksStatus")).toBeEmpty();
  return { deletes };
}

const row = (page, bookId) => page.locator(`#booksTable tr[data-book-id="${bookId}"]`);

// The table's text as it reads on screen, one array for each row.
function visibleRows(page) {
  return page.locator("#booksTable tbody tr").evaluateAll((rows) =>
    rows.map((each) =>
      [...each.cells].map((cell) =>
        cell.innerText
          .replace(/[^\S\n]+/g, " ")
          .replace(/\s*\n\s*/g, " / ")
          .trim(),
      ),
    ),
  );
}

test.describe("the DIYA-GL books listed", () => {
  test("a book in the account shows its name, company, type, period, place and links", async ({ page }) => {
    await openAccounting(page, { account: [CAFE_IN_ACCOUNT, CARPENTER_IN_ACCOUNT] });

    expect(await visibleRows(page)).toEqual([
      [
        "Café year two / Harbour Café Ltd / Limited company",
        "1 Apr 2026 to 31 Mar 2027",
        "Your account / Saved by your assistant / Kept until you delete it",
        "18 Dec 2026",
        "Open / Delete",
      ],
      [
        "Holt Carpentry / Self Employed",
        "6 Apr 2026 to 5 Apr 2027",
        "Your account / Saved on diya-gl.co.uk / Kept until you delete it",
        "2 Nov 2026",
        "Open / Delete",
      ],
    ]);
    await expect(row(page, CAFE_ID).getByRole("link")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Open: Café year two" })).toHaveAttribute("href", `/accounting/ltd.html?open=${CAFE_ID}`);
    await expect(page.getByRole("button", { name: "Delete: Café year two" })).toBeVisible();
    await expect(page.locator("#residentProLine")).toBeHidden();
    await expect(page.locator("#browserCopyNote")).toBeHidden();
    await expect(page.locator("#noBooks")).toBeHidden();
  });

  test("a book in the account and in this browser is one row that names both places", async ({ page }) => {
    await openAccounting(page, { account: [CAFE_IN_ACCOUNT], submitStore: [CAFE_IN_SUBMIT_STORE] });

    await expect(page.locator("#booksTable tbody tr")).toHaveCount(1);
    expect((await visibleRows(page))[0][0]).toBe("Café year two / Harbour Café Ltd / Limited company");
    await expect(row(page, CAFE_ID).locator(".accounting-places > li")).toHaveText([/^Your account/, /^This browser/]);
    await expect(page.locator("#browserCopyNote")).toBeHidden();
  });

  test("the site a book was saved on stays on one line, and so does each period's date", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAccounting(page, { account: [CAFE_IN_ACCOUNT, CARPENTER_IN_ACCOUNT] });

    const address = row(page, CARPENTER_ID).getByText("diya-gl.co.uk", { exact: true });
    expect(await address.evaluate((element) => element.getClientRects().length)).toBe(1);
    const period = row(page, CARPENTER_ID).locator("td").nth(1).locator("div");
    const lines = await period.evaluate(
      (element) => element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight),
    );
    expect(Math.round(lines)).toBeLessThanOrEqual(2);
  });

  test("the books of both browser stores show, with the warning that a browser can delete its copy", async ({ page }) => {
    await openAccounting(page, {
      entitlement: NOT_RESIDENT,
      submitStore: [CAFE_IN_SUBMIT_STORE],
      diyaGlStore: [TAXI_IN_DIYA_GL_STORE],
    });

    const rows = await visibleRows(page);
    expect(rows.map((cells) => cells.slice(0, 3))).toEqual([
      ["Harbour Café Ltd / Limited company", "1 Apr 2026 to 31 Mar 2027", "This browser / Kept until this browser's data is cleared"],
      ["Marsh Cabs / Taxi Driver", "6 Apr 2026 to 5 Apr 2027", "This browser / Kept until this browser's data is cleared"],
    ]);
    await expect(page.locator("#browserCopyNote")).toContainText("can be deleted by the browser");
    await expect(page.locator("#residentProLine")).toContainText("Resident Pro keeps your DIYA-GL books in your account");
    await expect(page.locator("#residentProLine a")).toHaveAttribute("href", "../bundles.html");
  });

  test("a book the account keeps for a time after a subscription ends says until when", async ({ page }) => {
    await openAccounting(page, {
      entitlement: { ...NOT_RESIDENT, reason: "expired" },
      account: [{ ...CARPENTER_IN_ACCOUNT, retention: "sandbox", expiresAt: "2027-01-12T00:00:00.000Z" }],
    });

    await expect(row(page, CARPENTER_ID)).toContainText("Kept until 12 Jan 2027");
    await expect(page.locator("#residentProLine")).toBeVisible();
  });

  test("a book saved with no company and no period still shows and opens", async ({ page }) => {
    await openAccounting(page, {
      account: [{ bookId: CAFE_ID, title: "Old book", product: "bst", updatedAt: "2026-05-01T09:00:00.000Z" }],
    });

    expect((await visibleRows(page))[0].slice(0, 3)).toEqual([
      "Old book / Basic Sole Trader",
      "",
      "Your account / Kept until you delete it",
    ]);
    await expect(page.getByRole("link", { name: "Open: Old book" })).toHaveAttribute("href", `/accounting/bst.html?open=${CAFE_ID}`);
  });

  test("text in a book's name shows as text", async ({ page }) => {
    await openAccounting(page, { account: [{ ...CAFE_IN_ACCOUNT, title: '<img src=x onerror="document.title=1">' }] });

    await expect(row(page, CAFE_ID).locator("strong")).toHaveText('<img src=x onerror="document.title=1">');
    await expect(page.locator("#booksTable img")).toHaveCount(0);
  });

  test("with no books the page says so and offers a new one and a file", async ({ page }) => {
    await openAccounting(page);

    await expect(page.locator("#noBooks")).toContainText("You have no DIYA-GL books yet.");
    await expect(page.locator("#noBooks")).toContainText(
      "Start one here, or bring in a spreadsheet, a package zip or a DIYA-GL book file.",
    );
    await expect(page.locator("#booksTable")).toBeHidden();
    await expect(page.getByRole("heading", { name: "Start a new DIYA-GL book" })).toBeVisible();
    await page.getByRole("button", { name: "Start a new DIYA-GL book" }).click();
    await expect(page.getByLabel("Type of business")).toBeFocused();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator("#noBooks").getByRole("button", { name: "Start from a file" }).click(),
    ]);
    expect(chooser.isMultiple()).toBe(false);
  });
});

test.describe("a place that cannot be read", () => {
  test("without the DIYA-GL pages' script the other books show and the page says one may be missing", async ({ page }) => {
    await openAccounting(page, { account: [CAFE_IN_ACCOUNT], submitStore: [CAFE_IN_SUBMIT_STORE], diyaGlStore: null });

    await expect(row(page, CAFE_ID)).toBeVisible();
    await expect(page.locator("#browserUnread")).toBeVisible();
    await expect(page.locator("#accountUnread")).toBeHidden();
  });

  test("an account that does not answer is said, and this browser's books show", async ({ page }) => {
    await openAccounting(page, { accountStatus: 500, diyaGlStore: [TAXI_IN_DIYA_GL_STORE] });

    await expect(page.locator("#accountUnread")).toBeVisible();
    await expect(row(page, TAXI_ID)).toBeVisible();
    await expect(page.locator("#browserUnread")).toBeHidden();
  });

  test("an account that does not answer never reads as no books", async ({ page }) => {
    await openAccounting(page, { accountStatus: 500 });

    await expect(page.locator("#accountUnread")).toBeVisible();
    await expect(page.locator("#noBooks")).toBeHidden();
  });

  test("the page makes no database for the DIYA-GL pages", async ({ page }) => {
    await openAccounting(page, { diyaGlStore: null });

    const names = await page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name));
    expect(names).not.toContain("diya-books-autosave");
  });
});

const LAPSING = { ...CARPENTER_IN_ACCOUNT, retention: "sandbox", expiresAt: "2027-01-12T09:30:05.000Z" };
const LAPSING_SOON = { ...LAPSING, expiresAt: "2026-12-24T12:00:00.000Z" };
const LAPSED = { ...NOT_RESIDENT, reason: "expired" };

test.describe("the time left of a copy that the account will delete", () => {
  test("the days, hours, minutes and seconds count down, and the row offers a download", async ({ page }) => {
    await openAccounting(page, { entitlement: LAPSED, account: [LAPSING, CAFE_IN_ACCOUNT], runningClock: TODAY });

    const clock = row(page, CARPENTER_ID).locator(".accounting-clock");
    await page.clock.pauseAt(new Date("2026-12-22T10:01:00Z"));
    await expect(clock).toHaveText("20 days 23:29:05");
    await page.clock.runFor(6000);
    await expect(clock).toHaveText("20 days 23:28:59");
    await expect(row(page, CARPENTER_ID).locator(".accounting-urgent")).toBeHidden();
    await expect(page.getByRole("link", { name: "Download a copy: Holt Carpentry" })).toHaveAttribute(
      "href",
      `/accounting/se.html?open=${CARPENTER_ID}&download=book`,
    );
    await expect(row(page, CAFE_ID).locator(".accounting-countdown")).toHaveCount(0);
    await expect(row(page, CAFE_ID).getByRole("link")).toHaveCount(1);
  });

  test("a screen reader gets one sentence that does not change, and the ticking clock is hidden from it", async ({ page }) => {
    await openAccounting(page, { entitlement: LAPSED, account: [LAPSING], runningClock: TODAY });

    const spoken = row(page, CARPENTER_ID).locator(".accounting-countdown > .visually-hidden");
    await expect(spoken).toHaveText("Time left until deletion: 20 days.");
    await expect(row(page, CARPENTER_ID).locator('[aria-hidden="true"] .accounting-clock')).toHaveCount(1);
    await expect(row(page, CARPENTER_ID).locator("[aria-live], [role=timer], [role=status]")).toHaveCount(0);
    await page.evaluate(() => {
      window.spokenChanges = 0;
      new MutationObserver((changes) => (window.spokenChanges += changes.length)).observe(
        document.querySelector(".accounting-countdown > .visually-hidden"),
        { childList: true, characterData: true, subtree: true },
      );
    });
    await page.clock.runFor(5000);
    expect(await page.evaluate(() => window.spokenChanges)).toBe(0);
  });

  test("in the last 7 days it is urgent in words, and it turns so while the page is open", async ({ page }) => {
    const justOverSevenDays = { ...LAPSING, expiresAt: "2026-12-29T10:00:30.000Z" };
    await openAccounting(page, { entitlement: LAPSED, account: [justOverSevenDays], runningClock: TODAY });

    const urgent = row(page, CARPENTER_ID).locator(".accounting-urgent");
    await expect(urgent).toBeHidden();
    await page.clock.runFor(31_000);
    await expect(urgent).toHaveText("Your account deletes this copy soon. Download a copy to keep it.");
  });

  test("with reduced motion the clock shows no seconds", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openAccounting(page, { entitlement: LAPSED, account: [LAPSING], runningClock: TODAY });

    await expect(row(page, CARPENTER_ID).locator(".accounting-clock")).toHaveText(/^20\s+days\s+23:(30|29)$/);
  });

  test("a time that has passed stops at nothing left", async ({ page }) => {
    await openAccounting(page, { entitlement: LAPSED, account: [{ ...LAPSING, expiresAt: "2026-12-22T09:59:00.000Z" }] });

    await expect(row(page, CARPENTER_ID).locator(".accounting-clock")).toHaveText("0 days 00:00:00");
    await expect(row(page, CARPENTER_ID).locator(".accounting-countdown > .visually-hidden")).toHaveText(
      "Time left until deletion: less than 1 day.",
    );
  });
});

const dialog = (page) => page.getByRole("dialog");
const inSubmitStore = (page) =>
  page.evaluate(async () => (await (await import("/lib/book-store.js")).listBooks()).map(({ bookId }) => bookId));
const inPagesStoreDeleted = (page) => page.evaluate(() => window.deletedFromPagesStore ?? []);
const CAFE_IN_BOTH = { account: [CAFE_IN_ACCOUNT, CARPENTER_IN_ACCOUNT], submitStore: [CAFE_IN_SUBMIT_STORE] };

async function askToDelete(page, name) {
  await page.getByRole("button", { name: `Delete: ${name}` }).click();
  await expect(dialog(page)).toBeVisible();
}
const pressDelete = (page) => dialog(page).getByRole("button", { name: "Delete", exact: true }).click();

test.describe("a delete from the list", () => {
  test("the dialog names the book and both places, and deletes from both", async ({ page }) => {
    const { deletes } = await openAccounting(page, CAFE_IN_BOTH);

    await askToDelete(page, "Café year two");
    await expect(dialog(page)).toHaveAccessibleName("Delete Café year two");
    await expect(dialog(page)).toHaveAccessibleDescription("Limited company, 1 Apr 2026 to 31 Mar 2027");
    await expect(page.locator("#deleteHeading")).toBeFocused();
    await expect(page.getByLabel("Your account, with every saved version")).toBeChecked();
    await expect(page.getByLabel("This browser")).toBeChecked();
    await pressDelete(page);

    await expect(page.locator("#booksMessage")).toHaveText("Café year two is deleted from your account and this browser.");
    await expect(row(page, CAFE_ID)).toHaveCount(0);
    await expect(row(page, CARPENTER_ID)).toBeVisible();
    await expect(page.getByRole("link", { name: "Open: Holt Carpentry" })).toBeFocused();
    expect(deletes).toEqual([`DELETE /api/v1/diya-gl/${CAFE_ID}`]);
    expect(await inSubmitStore(page)).toEqual([]);
    expect(await inPagesStoreDeleted(page)).toEqual([CAFE_ID]);
  });

  test("from this browser alone the account's copy stays, and is not asked", async ({ page }) => {
    const { deletes } = await openAccounting(page, CAFE_IN_BOTH);

    await askToDelete(page, "Café year two");
    await page.getByLabel("Your account, with every saved version").uncheck();
    await pressDelete(page);

    await expect(page.locator("#booksMessage")).toHaveText("Café year two is deleted from this browser.");
    await expect(row(page, CAFE_ID).locator(".accounting-places > li")).toHaveText([/^Your account/]);
    await expect(page.getByRole("link", { name: "Open: Café year two" })).toBeFocused();
    expect(deletes).toEqual([]);
    expect(await inSubmitStore(page)).toEqual([]);
  });

  test("from the account alone this browser's copy stays", async ({ page }) => {
    const { deletes } = await openAccounting(page, CAFE_IN_BOTH);

    await askToDelete(page, "Café year two");
    await page.getByLabel("This browser").uncheck();
    await pressDelete(page);

    await expect(page.locator("#booksMessage")).toHaveText("Café year two is deleted from your account.");
    await expect(page.locator(`#booksTable tr[data-book-id="${CAFE_ID}"] .accounting-places > li`)).toHaveText([/^This browser/]);
    expect(deletes).toHaveLength(1);
    expect(await inSubmitStore(page)).toEqual([CAFE_ID]);
    expect(await inPagesStoreDeleted(page)).toEqual([]);
  });

  test("a book in one place has no places to choose, and the dialog says where it is", async ({ page }) => {
    await openAccounting(page, { account: [CAFE_IN_ACCOUNT], diyaGlStore: [TAXI_IN_DIYA_GL_STORE] });

    await askToDelete(page, "Café year two");
    await expect(page.locator("#deletePlaces")).toBeHidden();
    await expect(dialog(page)).toContainText("It is in your account, with every saved version. This page finds no copy in this browser.");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Delete: Café year two" })).toBeFocused();

    await askToDelete(page, "Marsh Cabs");
    await expect(dialog(page)).toContainText("It is in this browser. This page finds no copy in your account.");
    await pressDelete(page);
    await expect(row(page, TAXI_ID)).toHaveCount(0);
    expect(await inPagesStoreDeleted(page)).toEqual([TAXI_ID]);
  });

  test("the last book deleted leaves the empty page, with the focus on its first button", async ({ page }) => {
    await openAccounting(page, { account: [CAFE_IN_ACCOUNT] });

    await askToDelete(page, "Café year two");
    await pressDelete(page);
    await expect(page.locator("#noBooks")).toBeVisible();
    await expect(page.locator("#noBooksNew")).toBeFocused();
  });

  test("Escape pressed again and again while the account answers keeps the dialog on its book", async ({ page }) => {
    await openAccounting(page, CAFE_IN_BOTH);
    let answer;
    await page.route(/\/api\/v1\/diya-gl\/[^/]+$/, async (route) => {
      await new Promise((resolve) => (answer = resolve));
      await route.fulfill({ status: 409, json: { message: EARLY_WARNING, error: { code: "early-delete" } } });
    });
    await askToDelete(page, "Café year two");
    await pressDelete(page);
    await expect.poll(() => typeof answer).toBe("function");

    for (let press = 0; press < 6; press += 1) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
    await expect(dialog(page)).toHaveAccessibleName("Delete Café year two");
    // Modal: the page behind it, with the other book's Delete button, takes no click.
    expect(await page.locator("#deleteDialog").evaluate((element) => element.matches(":modal"))).toBe(true);

    answer();
    await expect(dialog(page)).toContainText(EARLY_WARNING);
    await expect(dialog(page)).toHaveAccessibleName("Delete Café year two");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
  });

  test("Cancel and no chosen place delete nothing", async ({ page }) => {
    const { deletes } = await openAccounting(page, CAFE_IN_BOTH);

    await askToDelete(page, "Café year two");
    await page.getByLabel("Your account, with every saved version").uncheck();
    await page.getByLabel("This browser").uncheck();
    await pressDelete(page);
    await expect(page.locator("#deleteProblem")).toHaveText("Choose where to delete it from");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(dialog(page)).toBeHidden();
    expect(deletes).toEqual([]);
    expect(await inSubmitStore(page)).toEqual([CAFE_ID]);
  });

  test("a book the law says to keep shows the account's warning, and nothing is deleted until the second answer", async ({ page }) => {
    const refusal = { status: 409, json: { message: EARLY_WARNING, error: { code: "early-delete", keepUntil: "2033-03-31" } } };
    const { deletes } = await openAccounting(page, { ...CAFE_IN_BOTH, deleteAnswers: [refusal, refusal] });

    await askToDelete(page, "Café year two");
    await pressDelete(page);
    await expect(page.locator("#deleteEarly")).toContainText("Nothing has been deleted.");
    await expect(page.locator("#deleteEarlyWarning")).toHaveText(EARLY_WARNING);
    await expect(page.locator("#deleteQuestion")).toBeHidden();
    expect(await inSubmitStore(page)).toEqual([CAFE_ID]);
    expect(await inPagesStoreDeleted(page)).toEqual([]);

    await dialog(page).getByRole("button", { name: "Keep the DIYA-GL book" }).click();
    await expect(row(page, CAFE_ID).locator(".accounting-places > li")).toHaveCount(2);

    await askToDelete(page, "Café year two");
    await expect(page.locator("#deleteEarly")).toBeHidden();
    await pressDelete(page);
    await dialog(page).getByRole("button", { name: "Delete anyway" }).click();
    await expect(row(page, CAFE_ID)).toHaveCount(0);
    expect(deletes).toEqual([
      `DELETE /api/v1/diya-gl/${CAFE_ID}`,
      `DELETE /api/v1/diya-gl/${CAFE_ID}`,
      `DELETE /api/v1/diya-gl/${CAFE_ID}?confirm=early`,
    ]);
    expect(await inSubmitStore(page)).toEqual([]);
  });

  for (const [what, answer] of [
    ["fails", { status: 500, json: { message: "storage-error" } }],
    ["does not answer", null],
  ])
    test(`an account that ${what} leaves this browser's copy, and the dialog says so`, async ({ page }) => {
      await openAccounting(page, { ...CAFE_IN_BOTH, deleteAnswers: [answer] });

      await askToDelete(page, "Café year two");
      await pressDelete(page);
      await expect(page.locator("#deleteProblem")).toHaveText(
        "Your account did not confirm that it deleted the DIYA-GL book. This browser still has its copy. Try again.",
      );
      expect(await inSubmitStore(page)).toEqual([CAFE_ID]);
      expect(await inPagesStoreDeleted(page)).toEqual([]);
      await expect(row(page, CAFE_ID).locator(".accounting-places > li")).toHaveCount(2);
      await pressDelete(page);
      await expect(row(page, CAFE_ID)).toHaveCount(0);
    });

  test("a book that another tab deleted from the account goes from the list", async ({ page }) => {
    await openAccounting(page, {
      account: [CAFE_IN_ACCOUNT],
      deleteAnswers: [{ status: 404, json: { message: "book-not-found" } }],
    });

    await askToDelete(page, "Café year two");
    await pressDelete(page);
    await expect(row(page, CAFE_ID)).toHaveCount(0);
  });

  test("a browser copy that does not delete is said, and its row stays", async ({ page }) => {
    await openAccounting(page, { account: [], diyaGlStore: [TAXI_IN_DIYA_GL_STORE], keepsBooks: true });

    await askToDelete(page, "Marsh Cabs");
    await pressDelete(page);
    await expect(page.locator("#booksProblem")).toHaveText("This browser could not delete Marsh Cabs. Reload the page and try again.");
    await expect(row(page, TAXI_ID)).toBeVisible();
    await expect(page.locator("#booksMessage")).toBeEmpty();
  });

  test("with a place unread the dialog says that a copy can be there", async ({ page }) => {
    await openAccounting(page, { accountStatus: 500, diyaGlStore: [TAXI_IN_DIYA_GL_STORE] });

    await askToDelete(page, "Marsh Cabs");
    await expect(dialog(page)).toContainText("Your account could not be read, so it can hold a copy too.");
  });
});

// The taxi driver's book as each kind of file a person can bring.
async function taxiFiles() {
  const marshCabs = { product: "taxi", businessName: "Marsh Cabs", yearEnd: "2027-04-05" };
  const book = buildNewBook(marshCabs, await loadTaxDataForBook(buildNewBook(marshCabs)));
  const [account] = Object.keys(book.accounts.sales);
  const takings = { entryNumber: "S1", postingDate: "2026-05-04", sourceJournalID: "sales", accountMainID: account, amount: 210 };
  const lines = [takings, { ...takings, entryNumber: "S2", postingDate: "2026-05-05", amount: 185.5 }].map((line) => ({
    ...line,
    detailComment: "Fares",
    amountCurrency: "GBP",
  }));
  return {
    workbook: { name: "Taxi Driver.xlsx", buffer: Buffer.from((await saveWorkbook(book, lines)).workbook) },
    packageZip: { name: "Taxi Driver.zip", buffer: Buffer.from((await savePackageZip(book, lines)).zip) },
    book: { name: "marsh-cabs.diya-gl.json", buffer: Buffer.from(writeBookJson(book, lines)) },
  };
}

async function companyBookZip() {
  const zip = new JSZip();
  for (const file of ["book.toml", "lines.jsonl"])
    zip.file(file, fs.readFileSync(path.join("mcp/test/fixtures/brickwork-pro-ltd-vat", file)));
  return { name: "brickwork.diya-gl.zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) };
}

const chooseFile = (page, { name, buffer }) =>
  page.locator("#fromFileInput").setInputFiles({ name, mimeType: "application/octet-stream", buffer });

// The reader of workbooks tells a date by its class, which a fixed clock replaces, so these run on the browser's own.
test.describe("a DIYA-GL book started from a file", () => {
  for (const kind of ["workbook", "packageZip", "book"])
    test(`a ${kind} is read in the browser, named, and opened`, async ({ page }) => {
      const sent = [];
      page.on("request", (request) => request.method() !== "GET" && sent.push(new URL(request.url()).pathname));
      await openAccounting(page, { ownClock: true });

      await chooseFile(page, (await taxiFiles())[kind]);
      await expect(page.locator("#fromFileName")).toHaveText("Marsh Cabs", { timeout: 30_000 });
      await expect(page.locator("#fromFileName")).toBeFocused();
      await expect(page.locator("#fromFileDetails")).toHaveText("Taxi Driver, 6 Apr 2026 to 5 Apr 2027, 2 lines");
      expect(await inSubmitStore(page)).toEqual([]);
      await page.getByRole("button", { name: "Open this DIYA-GL book" }).click();
      await page.waitForURL("**/accounting/taxi.html?open=*");

      const opened = new URL(page.url()).searchParams.get("open");
      await page.goto(`${SITE_ORIGIN}/about.html`);
      const [kept] = await page.evaluate(async () => (await import("/lib/book-store.js")).listBooks());
      expect(kept).toMatchObject({ bookId: opened, product: "taxi", source: kind === "book" ? "book-file" : "package" });
      expect(kept.book).toMatchObject({ format: "diya-gl", product: "taxi" });
      expect(sent.filter((pathname) => /diya-gl|books/.test(pathname))).toEqual([]);
    });

  test("a company's DIYA-GL book zip opens the company's page", async ({ page }) => {
    await openAccounting(page, { ownClock: true });

    await chooseFile(page, await companyBookZip());
    await expect(page.locator("#fromFileDetails")).toContainText("Limited company", { timeout: 30_000 });
    await expect(page.locator("#fromFileDetails")).toContainText("171 lines");
    await page.getByRole("button", { name: "Open this DIYA-GL book" }).click();
    await page.waitForURL("**/accounting/ltd.html?open=*");
  });

  test("a file that holds no book is said by name, and the next file is read", async ({ page }) => {
    await openAccounting(page, { ownClock: true });

    await chooseFile(page, { name: "holiday.zip", buffer: Buffer.from("not a zip") });
    await expect(page.locator("#fromFileProblem")).toContainText("holiday.zip was not read:", { timeout: 30_000 });
    await expect(page.locator("#fromFileFound")).toBeHidden();
    await expect(page.locator("#fromFileStatus")).toBeEmpty();
    await expect(page.locator("#fromFileChoose")).toBeFocused();
    await chooseFile(page, (await taxiFiles()).book);
    await expect(page.locator("#fromFileName")).toHaveText("Marsh Cabs");
    await expect(page.locator("#fromFileProblem")).toBeHidden();
  });

  test("a browser that keeps nothing says so and opens nothing", async ({ page }) => {
    await openAccounting(page, { ownClock: true });
    await chooseFile(page, (await taxiFiles()).book);
    await expect(page.locator("#fromFileName")).toHaveText("Marsh Cabs", { timeout: 30_000 });
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("blocked", "QuotaExceededError");
      };
    });
    await page.getByRole("button", { name: "Open this DIYA-GL book" }).click();
    await expect(page.locator("#fromFileProblem")).toContainText("This browser could not keep the DIYA-GL book");
    expect(new URL(page.url()).pathname).toBe("/accounting/");
  });
});

test.describe("a new DIYA-GL book", () => {
  test("a sole trader's book opens for the tax year that is running", async ({ page }) => {
    await openAccounting(page);

    await expect(page.locator("#newBookYearEnd")).toHaveValue("2027-04-05");
    await expect(page.locator("#newBookPeriod")).toHaveText("The book covers 6 Apr 2026 to 5 Apr 2027.");
    await expect(page.locator("#newBookCompanyGroup")).toBeHidden();
    await page.getByRole("button", { name: "Start the DIYA-GL book" }).click();
    await page.waitForURL("**/accounting/se.html?new=1&yearEnd=2027-04-05");
  });

  test("a company's book takes its year end and its company number", async ({ page }) => {
    await openAccounting(page);

    await page.getByLabel("Type of business").selectOption({ label: "Limited company" });
    await expect(page.locator("#newBookYearEnd")).toHaveValue("2027-03-31");
    await page.getByLabel("Year end").fill("2026-09-30");
    await expect(page.locator("#newBookPeriod")).toHaveText("The book covers 1 Oct 2025 to 30 Sept 2026.");
    await page.getByLabel("Company number (optional)").fill("6846849");
    await page.getByRole("button", { name: "Start the DIYA-GL book" }).click();
    await page.waitForURL("**/accounting/ltd.html?new=1&yearEnd=2026-09-30&company=06846849");
  });

  test("a year end that the person chose stays when the type changes, and no company goes with a sole trader", async ({ page }) => {
    await openAccounting(page);

    await page.getByLabel("Year end").fill("2026-12-31");
    await page.getByLabel("Type of business").selectOption({ label: "Limited company" });
    await expect(page.locator("#newBookYearEnd")).toHaveValue("2026-12-31");
    await page.getByLabel("Company number (optional)").fill("SC123456");
    await page.getByLabel("Type of business").selectOption({ label: "Taxi Driver" });
    await page.getByRole("button", { name: "Start the DIYA-GL book" }).click();
    await page.waitForURL("**/accounting/taxi.html?new=1&yearEnd=2026-12-31");
  });

  test("a missing year end and a wrong company number are said beside the field", async ({ page }) => {
    await openAccounting(page);

    await page.getByLabel("Year end").fill("");
    await page.getByRole("button", { name: "Start the DIYA-GL book" }).click();
    await expect(page.locator("#newBookYearEnd-error")).toContainText("Enter the last day of the year");
    await page.getByLabel("Year end").fill("2027-03-31");
    await page.getByLabel("Type of business").selectOption({ label: "Limited company" });
    await page.getByLabel("Company number (optional)").fill("12-34");
    await page.getByRole("button", { name: "Start the DIYA-GL book" }).click();
    await expect(page.locator("#newBookCompany-error")).toContainText("The company number must be 8 characters");
    expect(new URL(page.url()).pathname).toBe("/accounting/");
  });
});

test.describe("the page's place on the site", () => {
  test("signed out, the page asks for the sign-in, which returns here, and reads nothing", async ({ page }) => {
    const read = [];
    page.on("request", (request) => read.push(new URL(request.url()).pathname));
    await openAccounting(page, { signedIn: false });

    await expect(page.getByRole("heading", { name: "Sign in to see your DIYA-GL books" })).toBeVisible();
    await expect(page.locator("#signedOutPanel a")).toHaveAttribute("href", "/auth/login.html?next=%2Faccounting%2F");
    await expect(page.locator("#newBookForm")).toBeHidden();
    expect(read).not.toContain("/api/v1/diya-gl");
    expect(read).not.toContain("/accounting/autosave.js");
  });

  test("the nav link sits between Spreadsheets and MTD calendar, and is the one current link here", async ({ page }) => {
    await openAccounting(page);

    const labels = await page.locator(".main-nav a:visible").allTextContents();
    expect(labels.slice(labels.indexOf("Spreadsheets"), labels.indexOf("Spreadsheets") + 3)).toEqual([
      "Spreadsheets",
      "Accounting",
      "MTD calendar",
    ]);
    await expect(page.locator('.main-nav a[aria-current="page"]')).toHaveText(["Accounting"]);
    await page.goto(`${SITE_ORIGIN}/`);
    await expect(page.locator('.main-nav a[aria-current="page"]')).toHaveText(["Activities"]);
  });

  test("in Welsh the page, its rows and its nav link read in Welsh", async ({ page }) => {
    await openAccounting(page, { welsh: true, account: [CAFE_IN_ACCOUNT], submitStore: [CAFE_IN_SUBMIT_STORE] });

    await expect(page.locator("h1")).toHaveText("Eich llyfrau DIYA-GL");
    await expect(row(page, CAFE_ID)).toContainText("Cwmni cyfyngedig");
    await expect(row(page, CAFE_ID)).toContainText("1 Ebr 2026 hyd at 31 Maw 2027");
    await expect(row(page, CAFE_ID).locator(".accounting-places > li")).toHaveText([/^Eich cyfrif/, /^Y porwr hwn/]);
    await expect(page.locator('.main-nav a[aria-current="page"]')).toHaveText(["Cyfrifyddu"]);
    await expect(row(page, CAFE_ID).getByRole("link").first()).toHaveAttribute("href", `/accounting/ltd.html?open=${CAFE_ID}`);
  });

  test("in Welsh the delete, its warning, the time left and the file read in Welsh", async ({ page }) => {
    const refusal = { status: 409, json: { message: EARLY_WARNING, error: { code: "early-delete", keepUntil: "2033-03-31" } } };
    await openAccounting(page, {
      welsh: true,
      account: [CAFE_IN_ACCOUNT, LAPSING_SOON],
      submitStore: [CAFE_IN_SUBMIT_STORE],
      deleteAnswers: [refusal],
    });

    await expect(row(page, CARPENTER_ID).locator(".accounting-clock")).toHaveText("2 ddiwrnod 02:00:00");
    await expect(row(page, CARPENTER_ID).locator(".accounting-urgent")).toContainText("Bydd eich cyfrif yn dileu’r copi hwn yn fuan.");
    await chooseFile(page, (await taxiFiles()).book);
    await expect(page.locator("#fromFileDetails")).toContainText("6 Ebr 2026 hyd at 5 Ebr 2027", { timeout: 30_000 });
    await page.getByRole("button", { name: "Dileu: Café year two" }).click();
    await expect(dialog(page)).toHaveAccessibleName("Dileu Café year two");
    await expect(page.getByLabel("Eich cyfrif, gyda phob fersiwn a gadwyd")).toBeChecked();
    await dialog(page).getByRole("button", { name: "Dileu", exact: true }).click();
    await expect(page.locator("#deleteEarly")).toContainText("Nid oes dim wedi’i ddileu.");
    await expect(page.locator("#deleteEarlyWarning")).toHaveAttribute("lang", "en");
    await dialog(page).getByRole("button", { name: "Dileu beth bynnag" }).click();
    await expect(page.locator("#booksMessage")).toHaveText("Mae Café year two wedi’i ddileu. Lle: eich cyfrif a’r porwr hwn.");
  });
});

test.describe("each state of the page fits the screen and passes axe-core", () => {
  const LONG_NAME = { ...CARPENTER_IN_ACCOUNT, title: `Holt${"carpentryandjoinery".repeat(4)}`, companyName: null };
  const EVERY_PLACE = {
    account: [CAFE_IN_ACCOUNT, CARPENTER_IN_ACCOUNT],
    submitStore: [CAFE_IN_SUBMIT_STORE],
    diyaGlStore: [TAXI_IN_DIYA_GL_STORE],
  };
  const ENDED = {
    entitlement: LAPSED,
    account: [LAPSING_SOON, { ...CAFE_IN_ACCOUNT, retention: "sandbox", expiresAt: LAPSING.expiresAt }],
  };
  const refusal = { status: 409, json: { message: EARLY_WARNING, error: { code: "early-delete", keepUntil: "2033-03-31" } } };
  const askAboutCafe = async (page) => {
    await row(page, CAFE_ID).locator(".accounting-delete").click();
    await expect(dialog(page)).toBeVisible();
  };
  const askTwice = async (page) => {
    await askAboutCafe(page);
    await page.locator("#deleteConfirm").click();
    await expect(page.locator("#deleteEarly")).toBeVisible();
  };
  const readTaxi = async (page) => {
    await chooseFile(page, (await taxiFiles()).book);
    await expect(page.locator("#fromFileFound")).toBeVisible({ timeout: 30_000 });
  };
  const readNothing = async (page) => {
    await chooseFile(page, { name: "holiday.zip", buffer: Buffer.from("not a zip") });
    await expect(page.locator("#fromFileProblem")).toBeVisible({ timeout: 30_000 });
  };
  const STATES = {
    "no-books": { entitlement: NOT_RESIDENT },
    "resident-pro": EVERY_PLACE,
    "long-name": { account: [LONG_NAME, CAFE_IN_ACCOUNT] },
    "browser-only": { entitlement: NOT_RESIDENT, submitStore: [CAFE_IN_SUBMIT_STORE], diyaGlStore: [TAXI_IN_DIYA_GL_STORE] },
    "ended": ENDED,
    "unread": { accountStatus: 500, submitStore: [CAFE_IN_SUBMIT_STORE], diyaGlStore: null },
    "signed-out": { signedIn: false },
    "delete": { ...EVERY_PLACE, act: askAboutCafe },
    "delete-early": { ...EVERY_PLACE, deleteAnswers: [refusal], act: askTwice },
    "file-found": { ownClock: true, act: readTaxi },
    "file-refused": { ownClock: true, act: readNothing },
  };
  for (const [state, { act, ...options }] of Object.entries(STATES))
    for (const welsh of [false, true])
      for (const width of WIDTHS)
        test(`${state} at ${width}px in ${welsh ? "Welsh" : "English"}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await openAccounting(page, { ...options, welsh });
          await act?.(page);

          const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
          expect(scrollWidth ?? 0).toBeLessThanOrEqual(clientWidth ?? 0);
          const overflowing = await page.evaluate(() => {
            const open = document.querySelector("dialog[open]");
            const card = (open ?? document.querySelector("#mainContent > :not([style*='none'])")).getBoundingClientRect();
            return [...document.querySelectorAll(open ? "dialog[open] *" : "#mainContent > :first-child *, #signedOutPanel *")]
              .filter((element) => element.getClientRects().length && !element.closest(".visually-hidden, thead"))
              .filter((element) => element.getBoundingClientRect().right > card.right - 8)
              .map((element) => element.outerHTML.slice(0, 80));
          });
          expect(overflowing).toEqual([]);

          await page.addScriptTag({ path: AXE_CORE_PATH });
          for (const colorScheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme });
            await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
            await page.screenshot({
              path: `${SCREENSHOT_DIR}/${state}-${width}-${welsh ? "cy" : "en"}-${colorScheme}.png`,
              fullPage: !act || state.startsWith("file"),
            });
            const violations = await page.evaluate(
              async (tags) =>
                (await window.axe.run(document, { runOnly: tags })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
              WCAG_TAGS,
            );
            expect(violations, colorScheme).toEqual([]);
          }
        });
});
