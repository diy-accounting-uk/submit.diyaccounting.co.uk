// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountingPage.browser.test.js
// The Accounting page lists the signed-in person's DIYA-GL books from the account, from Submit's store in
// this browser and from the DIYA-GL pages' store in it, one row for each book, with links that open,
// download and start a book. The DIYA-GL pages' script is a small copy here.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/accounting-page";
const WIDTHS = [1440, 801, 660, 390, 320];
const TODAY = new Date("2026-12-22T10:00:00Z");

const RESIDENT = { reason: "active-subscription", residentTier: true, retention: "resident", expiry: null, refusal: null };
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

// The two calls that the page makes of the DIYA-GL pages' autosave.js, over the records given.
function autosaveCopy(records) {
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
    };
  })(${JSON.stringify(records)});`;
}

async function openAccounting(page, options = {}) {
  const { signedIn = true, entitlement = RESIDENT, account = [], submitStore = [], diyaGlStore = [], welsh = false } = options;
  await page.clock.setFixedTime(TODAY);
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
      : route.fulfill({ contentType: "application/javascript", body: autosaveCopy(diyaGlStore) }),
  );
  await page.route(/\/accounting\/(se|ltd|bst|taxi)\.html/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>DIYA-GL</title>" }),
  );
  if (options.accountStatus) {
    await page.route("**/api/v1/diya-gl", (route) => route.fulfill({ status: options.accountStatus, json: { message: "storage-error" } }));
  }
  if (submitStore.length > 0) {
    await page.goto(`${SITE_ORIGIN}/about.html`);
    await page.evaluate(async (records) => {
      const { saveBook } = await import("/lib/book-store.js");
      for (const record of records) await saveBook(record);
    }, submitStore);
  }
  await page.goto(`${SITE_ORIGIN}${welsh ? "/cy/accounting/index.html" : "/accounting/"}`, { waitUntil: "load" });
  if (signedIn) await expect(page.locator("#booksStatus")).toBeEmpty();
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
        "Your account / Saved by your assistant",
        "18 Dec 2026",
        "Open / Download as spreadsheet / Download DIYA-GL book",
      ],
      [
        "Holt Carpentry / Self Employed",
        "6 Apr 2026 to 5 Apr 2027",
        "Your account / Saved on diya-gl.co.uk",
        "2 Nov 2026",
        "Open / Download as spreadsheet / Download DIYA-GL book",
      ],
    ]);
    await expect(row(page, CAFE_ID).getByRole("link")).toHaveCount(3);
    await expect(page.getByRole("link", { name: "Open: Café year two" })).toHaveAttribute("href", `/accounting/ltd.html?open=${CAFE_ID}`);
    await expect(page.getByRole("link", { name: "Download as spreadsheet: Café year two" })).toHaveAttribute(
      "href",
      `/accounting/ltd.html?open=${CAFE_ID}&download=package`,
    );
    await expect(page.getByRole("link", { name: "Download DIYA-GL book: Café year two" })).toHaveAttribute(
      "href",
      `/accounting/ltd.html?open=${CAFE_ID}&download=book`,
    );
    await expect(page.locator("#residentProLine")).toBeHidden();
    await expect(page.locator("#browserCopyNote")).toBeHidden();
    await expect(page.locator("#noBooks")).toBeHidden();
  });

  test("a book in the account and in this browser is one row that names both places", async ({ page }) => {
    await openAccounting(page, { account: [CAFE_IN_ACCOUNT], submitStore: [CAFE_IN_SUBMIT_STORE] });

    await expect(page.locator("#booksTable tbody tr")).toHaveCount(1);
    expect((await visibleRows(page))[0][0]).toBe("Café year two / Harbour Café Ltd / Limited company");
    await expect(row(page, CAFE_ID).locator(".accounting-places > li")).toHaveText([/^Your account/, "This browser"]);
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
    expect(Math.round(lines)).toBe(2);
  });

  test("the books of both browser stores show, with the warning that a browser can delete its copy", async ({ page }) => {
    await openAccounting(page, {
      entitlement: NOT_RESIDENT,
      submitStore: [CAFE_IN_SUBMIT_STORE],
      diyaGlStore: [TAXI_IN_DIYA_GL_STORE],
    });

    const rows = await visibleRows(page);
    expect(rows.map((cells) => cells.slice(0, 3))).toEqual([
      ["Harbour Café Ltd / Limited company", "1 Apr 2026 to 31 Mar 2027", "This browser"],
      ["Marsh Cabs / Taxi Driver", "6 Apr 2026 to 5 Apr 2027", "This browser"],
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

    expect((await visibleRows(page))[0].slice(0, 3)).toEqual(["Old book / Basic Sole Trader", "", "Your account"]);
    await expect(page.getByRole("link", { name: "Open: Old book" })).toHaveAttribute("href", `/accounting/bst.html?open=${CAFE_ID}`);
  });

  test("text in a book's name shows as text", async ({ page }) => {
    await openAccounting(page, { account: [{ ...CAFE_IN_ACCOUNT, title: '<img src=x onerror="document.title=1">' }] });

    await expect(row(page, CAFE_ID).locator("strong")).toHaveText('<img src=x onerror="document.title=1">');
    await expect(page.locator("#booksTable img")).toHaveCount(0);
  });

  test("with no books the page says so and offers a new one", async ({ page }) => {
    await openAccounting(page);

    await expect(page.locator("#noBooks")).toContainText("You have no DIYA-GL books yet.");
    await expect(page.locator("#booksTable")).toBeHidden();
    await expect(page.getByRole("heading", { name: "Start a new DIYA-GL book" })).toBeVisible();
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
    await expect(row(page, CAFE_ID).locator(".accounting-places > li")).toHaveText([/^Eich cyfrif/, "Y porwr hwn"]);
    await expect(page.locator('.main-nav a[aria-current="page"]')).toHaveText(["Cyfrifyddu"]);
    await expect(row(page, CAFE_ID).getByRole("link").first()).toHaveAttribute("href", `/accounting/ltd.html?open=${CAFE_ID}`);
  });
});

test.describe("each state of the page fits the screen and passes axe-core", () => {
  const LONG_NAME = { ...CARPENTER_IN_ACCOUNT, title: `Holt${"carpentryandjoinery".repeat(4)}`, companyName: null };
  const STATES = {
    "no-books": { entitlement: NOT_RESIDENT },
    "resident-pro": {
      account: [CAFE_IN_ACCOUNT, CARPENTER_IN_ACCOUNT],
      submitStore: [CAFE_IN_SUBMIT_STORE],
      diyaGlStore: [TAXI_IN_DIYA_GL_STORE],
    },
    "long-name": { account: [LONG_NAME, CAFE_IN_ACCOUNT] },
    "browser-only": { entitlement: NOT_RESIDENT, submitStore: [CAFE_IN_SUBMIT_STORE], diyaGlStore: [TAXI_IN_DIYA_GL_STORE] },
    "unread": { accountStatus: 500, submitStore: [CAFE_IN_SUBMIT_STORE], diyaGlStore: null },
    "signed-out": { signedIn: false },
    "welsh": {
      welsh: true,
      account: [CAFE_IN_ACCOUNT, CARPENTER_IN_ACCOUNT],
      submitStore: [CAFE_IN_SUBMIT_STORE],
      entitlement: NOT_RESIDENT,
    },
  };
  for (const [state, options] of Object.entries(STATES))
    for (const width of WIDTHS)
      test(`${state} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openAccounting(page, options);

        const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
        expect(scrollWidth ?? 0).toBeLessThanOrEqual(clientWidth ?? 0);
        const overflowing = await page.evaluate(() => {
          const card = document.querySelector("#mainContent > :not([style*='none'])").getBoundingClientRect();
          return [...document.querySelectorAll("#mainContent > :first-child *, #signedOutPanel *")]
            .filter((element) => element.getClientRects().length && !element.closest(".visually-hidden, thead"))
            .filter((element) => element.getBoundingClientRect().right > card.right - 8)
            .map((element) => element.outerHTML.slice(0, 80));
        });
        expect(overflowing).toEqual([]);

        await page.screenshot({ path: `${SCREENSHOT_DIR}/${state}-${width}.png`, fullPage: true });
        await page.addScriptTag({ path: AXE_CORE_PATH });
        const violations = await page.evaluate(
          async (tags) => (await window.axe.run(document, { runOnly: tags })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
          WCAG_TAGS,
        );
        expect(violations).toEqual([]);
      });
});
