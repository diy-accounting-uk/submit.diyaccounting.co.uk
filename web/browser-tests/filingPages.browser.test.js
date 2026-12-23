// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/filingPages.browser.test.js
// The filing landing pages: one h1, screenshots that load, a due date with its source, the action,
// and the footer links to every page.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { addMonths, registerCompany, registerDates } from "@app/http-simulator/fixtures/register.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function serveRealSite(page) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      const isFrame = route.request().resourceType() === "document";
      await route.fulfill({
        status: 200,
        contentType: isFrame ? "text/html" : "application/javascript",
        body: isFrame ? "<!doctype html><title>embed</title>" : "",
      });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      await route.fulfill({ status: 200, contentType: CONTENT_TYPES[ext] || "application/octet-stream", body: fs.readFileSync(filePath) });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
}

const FILING_PAGES = [
  ["vat-return-from-a-spreadsheet.html", "How to file a VAT return from a spreadsheet"],
  ["micro-entity-accounts.html", "How to file micro-entity accounts at Companies House"],
  ["small-company-accounts.html", "How to file small company accounts at Companies House"],
  ["dormant-company-accounts.html", "How to file dormant company accounts at Companies House"],
  ["confirmation-statement.html", "How to file a confirmation statement (CS01)"],
];

for (const [file, heading] of FILING_PAGES) {
  test.describe(file, () => {
    test("shows its h1, its first screenshot, a due date with a source and the action", async ({ page }) => {
      await serveRealSite(page);
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
      await expect(page.locator("h1")).toHaveText(heading);
      await expect(page.locator("h1")).toHaveCount(1);

      const firstImage = page.locator(".guide-step img").first();
      await firstImage.scrollIntoViewIfNeeded();
      await expect.poll(() => firstImage.evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);

      await expect(page.locator("blockquote.source-quote a[href^='https://www.gov.uk/']")).toHaveCount(1);
      await expect(page.locator("main a.btn").first()).toBeVisible();
    });

    test("the footer holds a link to each filing page", async ({ page }) => {
      await serveRealSite(page);
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
      await expect(page.locator("body > footer .footer-links")).toHaveCount(1);
      for (const [target] of FILING_PAGES) await expect(page.locator(`body > footer .footer-links a[href="${target}"]`)).toHaveCount(1);
    });
  });
}

test("the VAT page shows the package route with a picture of each package, then the own spreadsheet route", async ({ page }) => {
  await serveRealSite(page);
  await page.goto("http://localhost:3000/vat-return-from-a-spreadsheet.html", { waitUntil: "load" });
  await expect(page.locator("main h2[id^='from-']")).toHaveText(["From a DIY Accounting package", "From your own spreadsheet"]);
  const firstStep = page.locator("#route-1-step-1");
  await expect(firstStep.locator("img")).toHaveCount(2);
  await expect(firstStep.locator("strong")).toHaveText(["Self Employed", "Company"]);
  await expect(page.locator("main .guide-step a:has(> img)")).toHaveCount(await page.locator("main .guide-step img").count());
  await expect(firstStep.locator("a:has(> img)").first()).toHaveAttribute("href", /import-package-2\.webp$/);
  for (const image of await page.locator(".guide-step img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((node) => node.complete && node.naturalWidth > 0)).toBe(true);
  }
  await page.locator("nav a[href='#from-your-own-spreadsheet']").click();
  await expect(page.locator("#from-your-own-spreadsheet")).toBeInViewport();
});

const PRODUCT_GUIDES = [
  ["BasicSoleTrader", "bst"],
  ["SelfEmployed", "se"],
  ["Company", "ltd"],
  ["TaxiDriver", "taxi"],
  ["Payslip05", "payslip"],
];

for (const [file, words] of [
  ["spreadsheets.html", "Read the guide"],
  ["cy/spreadsheets.html", "Darllen y canllaw"],
]) {
  test(`${file} links each product's guide beside its download link, each with a name of its own`, async ({ page }) => {
    await serveRealSite(page);
    await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
    const names = new Set();
    for (const [product, guide] of PRODUCT_GUIDES) {
      const block = page.locator(".product", { has: page.locator(`h3 a[href$="product=${product}"]`) });
      const link = block.locator(`a[href="https://spreadsheets.diyaccounting.co.uk/guides/${guide}.html"]`);
      await expect(link).toBeVisible();
      await expect(link).toContainText(words);
      names.add(await link.textContent());
    }
    expect(names.size).toBe(PRODUCT_GUIDES.length);
  });
}

for (const file of ["help.html", "cy/help.html"]) {
  test(`${file} answers how to use the spreadsheet with the Help page, and a mismatch with each guide's VAT section`, async ({ page }) => {
    await serveRealSite(page);
    await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
    const guides = "https://spreadsheets.diyaccounting.co.uk/guides/";
    for (const [id, targets] of [
      [
        "use-the-spreadsheet",
        [guides, `${guides}se.html#se-next-year`, `${guides}ltd.html#ltd-next-year`, `${guides}taxi.html#taxi-next-year`],
      ],
      ["figures-dont-match", [`${guides}se.html#se-vat-filing`, `${guides}ltd.html#ltd-filing-vat`]],
    ]) {
      const item = page.locator(`.faq-item[data-id="${id}"]`);
      await item.locator(".faq-question").click();
      for (const target of targets) await expect(item.locator(`a[href="${target}"]`)).toBeVisible();
    }
  });
}

test("the home page links to each filing page", async ({ page }) => {
  await serveRealSite(page);
  await page.goto("http://localhost:3000/index.html", { waitUntil: "domcontentloaded" });
  for (const [target] of FILING_PAGES) await expect(page.locator(`nav.filing-guides a[href="${target}"]`)).toHaveCount(1);
});

const ARTICLE_PAGES = [
  [
    "hmrc-company-tax-return-service-closed.html",
    "HMRC's Company Tax Return service closed on 31 March 2026: what a small company does now",
  ],
  ["company-accounts-by-software-from-april-2028.html", "Company accounts by software from April 2028"],
  ["making-tax-digital-income-tax-over-30000.html", "Making Tax Digital for Income Tax from 6 April 2027: incomes over £30,000"],
];

for (const [file, heading] of ARTICLE_PAGES) {
  test(`${file} shows its h1, a gov.uk source quote, the calendar link and the action`, async ({ page }) => {
    await serveRealSite(page);
    await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
    await expect(page.locator("h1")).toHaveText(heading);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("blockquote.source-quote a[href^='https://www.gov.uk/']").first()).toBeVisible();
    await expect(page.locator("main a[href='mtd-calendar.html']").first()).toBeVisible();
    await expect(page.locator("main a.btn").first()).toBeVisible();
  });
}

test("the VAT penalty calculator shows the due date, the points, the threshold and what removes them", async ({ page }) => {
  await serveRealSite(page);
  await page.goto("http://localhost:3000/vat-return-due-date-and-penalty-points.html", { waitUntil: "load" });
  await expect(page.locator("h1")).toHaveText("VAT return due date and penalty points calculator");
  await page.locator("#vatFrequency").selectOption("quarterly");
  await page.locator("#vatPeriodEnd").fill("2026-09-30");
  await expect(page.locator("#vatDueDate")).toHaveText("7 November 2026");
  await expect(page.locator("#vatReturnTicks input")).toHaveCount(8);
  for (let index = 0; index < 4; index += 1) await page.locator("#vatReturnTicks input").nth(index).check();
  await expect(page.locator("#vatPoints")).toHaveText("4 of 4");
  await expect(page.locator("#vatThreshold")).toContainText("4 points");
  await expect(page.locator("#vatPenalties")).toContainText("£200");
  await expect(page.locator("#vatRemoval")).toContainText("12 months");
  await expect(page.locator("main a[href='vat-return-from-a-spreadsheet.html']").first()).toBeVisible();
});

test("the VAT penalty calculator says where the returns appear until a period end is entered", async ({ page }) => {
  await serveRealSite(page);
  await page.goto("http://localhost:3000/vat-return-due-date-and-penalty-points.html", { waitUntil: "load" });
  const hint = page.locator("#vatReturnTicks").locator("xpath=..").locator("#vatReturnTicksHint");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("once you enter the last day of the accounting period");
  await page.locator("#vatPeriodEnd").fill("2026-09-30");
  await expect(hint).toBeHidden();
  await expect(page.locator("#vatReturnTicks input").first()).toBeVisible();
  await page.locator("#vatPeriodEnd").fill("");
  await expect(hint).toBeVisible();
});

test("the VAT penalty page holds the rules as text without a script", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await serveRealSite(page);
  await page.goto("http://localhost:3000/vat-return-due-date-and-penalty-points.html", { waitUntil: "load" });
  await expect(page.locator("#vatCalculator")).toBeHidden();
  await expect(page.locator("main")).toContainText("one calendar month and 7 days");
  await expect(page.locator("table.deadline-table")).toContainText("Quarterly");
  await context.close();
});

const COMPARISON_PAGES = [
  ["mtd-vat-bridging-software-compared.html", "MTD VAT bridging software compared by price"],
  ["company-accounts-filing-software-compared.html", "Company accounts filing software compared by price"],
];

for (const [file, heading] of COMPARISON_PAGES) {
  test(`${file} shows its table inside the screen with our row marked and the action`, async ({ page }) => {
    await serveRealSite(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
    await expect(page.locator("h1")).toHaveText(heading);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("table.compare-table tbody tr").first()).toBeVisible();
    await expect(page.locator("table.compare-table tbody tr", { hasText: "our own product" })).toHaveCount(1);
    await expect(page.locator("main a.btn").first()).toBeVisible();
    const pageOverflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(pageOverflows).toBe(false);
  });
}

// A company whose accounts fall due nine months from today, so the page counts the days left.
const DEADLINES_COMPANY = registerCompany("00000008");
const TODAY = registerDates().today;
const ACCOUNTS_DUE = addMonths(TODAY, 9);
const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const DEADLINES_PAGE = "http://localhost:3000/company-filing-deadlines.html";
const LOOKUP_PATTERN = "**/api/v1/public/company-deadlines*";
const ACTIVE_COMPANY = {
  companyNumber: "00000008",
  companyName: DEADLINES_COMPANY.name,
  companyStatus: "active",
  companyType: "ltd",
  accountsNextDue: ACCOUNTS_DUE,
  accountsNextPeriodEnd: TODAY,
  confirmationStatementNextDue: "2020-04-30",
  lastAccountsType: "micro-entity",
};

async function stubLookup(page, status, body, headers = {}) {
  await page.route(LOOKUP_PATTERN, (route) =>
    route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) }),
  );
}

for (const file of [
  "confirmation-statement.html",
  "vat-return-due-date-and-penalty-points.html",
  "mtd-income-tax-checker.html",
  "rates.html",
  "companies-house/changeCompanyName.html",
]) {
  test(`${file} keeps a space below each source quote that something follows, and none below one that ends its box`, async ({ page }) => {
    await serveRealSite(page);
    await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
    const quotes = await page.locator("blockquote.source-quote").evaluateAll((blocks) =>
      blocks.map((block) => {
        const next = block.nextElementSibling;
        const shown = Boolean(next) && block.offsetParent !== null && next.offsetParent !== null;
        return {
          last: !next,
          marginBottom: parseFloat(getComputedStyle(block).marginBottom),
          gap: shown ? next.getBoundingClientRect().top - block.getBoundingClientRect().bottom : null,
        };
      }),
    );
    expect(quotes.length).toBeGreaterThan(0);
    for (const quote of quotes) {
      expect(quote.marginBottom).toBe(quote.last ? 0 : 12);
      if (quote.gap !== null) expect(quote.gap).toBeGreaterThanOrEqual(12);
    }
  });
}

test("the company deadlines page reads with JavaScript off and links the Companies House search", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await serveRealSite(page);
  await page.goto(DEADLINES_PAGE, { waitUntil: "load" });
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("main a[href='https://find-and-update.company-information.service.gov.uk/']").first()).toBeVisible();
  await expect(page.locator("#companyLookup")).toBeHidden();
  await expect(page.locator("main", { hasText: "Open Government Licence v3.0" })).toBeVisible();
  await context.close();
});

test("a company number shows both dates, the days left, the last accounts type and the filing for each", async ({ page }) => {
  await serveRealSite(page);
  await stubLookup(page, 200, ACTIVE_COMPANY);
  await page.goto(DEADLINES_PAGE, { waitUntil: "load" });
  await page.locator("#companyQuery").fill("00000008");
  await page.getByRole("button", { name: "Look up" }).click();
  const result = page.locator("#companyResult");
  await expect(result).toContainText(`${DEADLINES_COMPANY.name} (00000008)`);
  await expect(result).toContainText(longDate(ACCOUNTS_DUE));
  await expect(result).toContainText("days left");
  await expect(result).toContainText("30 April 2020");
  await expect(result).toContainText("overdue by");
  await expect(result).toContainText("micro entity");
  await expect(result.locator("a[href='micro-entity-accounts.html']")).toBeVisible();
  await expect(result.locator("a[href='confirmation-statement.html']")).toBeVisible();
});

test("a dissolved company shows its status and no filing action", async ({ page }) => {
  await serveRealSite(page);
  await stubLookup(page, 200, { ...ACTIVE_COMPANY, companyStatus: "dissolved" });
  await page.goto(DEADLINES_PAGE, { waitUntil: "load" });
  await page.locator("#companyQuery").fill("00000008");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.locator("#companyResult")).toContainText("dissolved");
  await expect(page.locator("#companyResult a")).toHaveCount(0);
});

test("a name shows matches and choosing one looks the company up", async ({ page }) => {
  await serveRealSite(page);
  await page.route(LOOKUP_PATTERN, (route) => {
    const isNumber = new URL(route.request().url()).searchParams.has("number");
    const body = isNumber
      ? ACTIVE_COMPANY
      : { items: [{ companyNumber: "00000008", companyName: DEADLINES_COMPANY.name, companyStatus: "active" }] };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(DEADLINES_PAGE, { waitUntil: "load" });
  await page.locator("#companyQuery").fill("example");
  await page.getByRole("button", { name: "Look up" }).click();
  await page.locator("#companyMatches button").first().click();
  await expect(page.locator("#companyResult")).toContainText(`${DEADLINES_COMPANY.name} (00000008)`);
});

test("a 429 from the lookup tells the reader to try again in a few minutes", async ({ page }) => {
  await serveRealSite(page);
  await stubLookup(page, 429, { message: "busy" }, { "Retry-After": "120" });
  await page.goto(DEADLINES_PAGE, { waitUntil: "load" });
  await page.locator("#companyQuery").fill("00000008");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.locator("#companyError")).toContainText("Try again in a few minutes");
});

test("each accounts landing page links the company deadlines page", async ({ page }) => {
  await serveRealSite(page);
  for (const file of ["micro-entity-accounts.html", "small-company-accounts.html", "dormant-company-accounts.html"]) {
    await page.goto(`http://localhost:3000/${file}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("main a[href='company-filing-deadlines.html']")).toHaveCount(1);
  }
});

const CHECKER_PAGE = "http://localhost:3000/mtd-income-tax-checker.html";

test("the Income Tax checker gives the start date, the first update deadline and the records to keep", async ({ page }) => {
  await serveRealSite(page);
  await page.goto(CHECKER_PAGE, { waitUntil: "load" });
  await page.locator("#itsaSelfEmployment-2025-to-2026").fill("20000");
  await page.locator("#itsaProperty-2025-to-2026").fill("10,500");
  await page.getByRole("button", { name: "Check" }).click();
  const result = page.locator("#itsaCheckerResult");
  await expect(result).toContainText("In scope from 6 April 2027");
  await expect(result).toContainText("7 August 2027");
  await expect(result).toContainText("category");
});

test("the Income Tax checker says not in scope for income under every threshold", async ({ page }) => {
  await serveRealSite(page);
  await page.goto(CHECKER_PAGE, { waitUntil: "load" });
  await page.locator("#itsaSelfEmployment-2024-to-2025").fill("10000");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.locator("#itsaCheckerResult")).toContainText("Not in scope");
});

test("the Income Tax page holds the rules as text and the embed snippet without a script", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await serveRealSite(page);
  await page.goto(CHECKER_PAGE, { waitUntil: "load" });
  await expect(page.locator("#itsaChecker")).toBeHidden();
  await expect(page.locator("main")).toContainText("6 April 2028");
  await expect(page.locator("main")).toContainText("You cannot file Income Tax with Submit yet");
  await expect(page.locator("pre code")).toContainText("/embed/mtd-income-tax-checker.js");
  await context.close();
});

test("the embed script puts the framed checker and a link to the full page on another page", async ({ page }) => {
  await serveRealSite(page);
  await page.route("http://partner.test/", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: '<!doctype html><title>partner</title><body><script src="http://localhost:3000/embed/mtd-income-tax-checker.js"></script></body>',
    }),
  );
  await page.goto("http://partner.test/", { waitUntil: "load" });
  const frame = page.locator("iframe[src='http://localhost:3000/embed/mtd-income-tax-checker.html']");
  await expect(frame).toHaveCount(1);
  await expect(page.locator("a[href='http://localhost:3000/mtd-income-tax-checker.html']")).toBeVisible();
  const inner = page.frameLocator("iframe");
  await inner.locator("#itsaSelfEmployment-2024-to-2025").fill("60000");
  await inner.getByRole("button", { name: "Check" }).click();
  await expect(inner.locator("#itsaCheckerResult")).toContainText("6 April 2026");
});

test("a how-to step with no picture takes its own height beside a step with one at 1280", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await serveRealSite(page);
  await page.goto("http://localhost:3000/dormant-company-accounts.html", { waitUntil: "load" });
  const textOnly = page.locator("#step-1");
  const withPicture = page.locator("#step-2");
  await expect(textOnly.locator("img")).toHaveCount(0);
  await expect(withPicture.locator("img")).toHaveCount(1);
  const [textBox, pictureBox] = [await textOnly.boundingBox(), await withPicture.boundingBox()];
  expect(Math.abs(textBox.y - pictureBox.y)).toBeLessThan(2);
  expect(textBox.height).toBeLessThan(pictureBox.height / 2);
});
