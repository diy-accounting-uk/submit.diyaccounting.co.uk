// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/dueList.browser.test.js
//
// The due list page: the open rows soonest first with a line before the rows due from today, the
// filters that write to the address, a stale row, a visitor's company lookup, and the next step of
// each row (Submit's form, the bundle that has it, or the government's service).

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCREENSHOTS = "target/screenshots/due-list";
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain",
};

const DAY = 86400000;
const isoDay = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);
const isoTime = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString();

const BUSINESSES = [
  { businessId: "acme", kind: "company", label: "Acme Trading Ltd", companyNumber: "00000001" },
  { businessId: "shop", kind: "vat", label: "Shop VAT" },
];

function row(fields) {
  return { status: "open", kind: "filing", readAt: isoTime(0), ...fields };
}

const ROWS = [
  row({
    businessId: "acme",
    type: "accounts",
    filterType: "accounts",
    periodStart: isoDay(-643),
    periodEnd: isoDay(-279),
    dueDate: isoDay(-5),
    source: "companies-house",
  }),
  row({
    businessId: "acme",
    type: "confirmation-statement",
    filterType: "shareholders",
    periodEnd: isoDay(10),
    dueDate: isoDay(24),
    source: "companies-house",
  }),
  row({
    businessId: "acme",
    type: "ct-payment",
    filterType: "taxes",
    kind: "payment",
    periodStart: isoDay(-399),
    periodEnd: isoDay(-35),
    dueDate: isoDay(240),
    source: "computed",
  }),
  row({
    businessId: "shop",
    type: "vat-return",
    filterType: "taxes",
    periodStart: isoDay(-60),
    periodEnd: isoDay(-1),
    dueDate: isoDay(37),
    source: "hmrc",
    readAt: isoTime(-40),
  }),
  row({
    businessId: "shop",
    type: "vat-return",
    filterType: "taxes",
    periodStart: isoDay(-150),
    periodEnd: isoDay(-91),
    dueDate: isoDay(-50),
    source: "hmrc",
    status: "closed",
  }),
];

async function openDuePage(
  page,
  {
    signedIn = true,
    businesses = BUSINESSES,
    rows = ROWS,
    heldBundles = ["resident-ltd"],
    lookup,
    query = "",
    session = {},
    obligations = [],
    liabilities = [],
    itsaObligations = [],
    finalDeclarations = [],
    environmentName = "ci",
    language = "en",
    businessPutStatus = 200,
  } = {},
) {
  const requests = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname === "/submit.environment-name.txt") {
      await route.fulfill({ status: 200, contentType: "text/plain", body: environmentName });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      requests.push({ method: request.method(), path: url.pathname, search: url.search, body: request.postData() });
      let answer = {};
      if (url.pathname === "/api/v1/due-list") answer = { businesses, rows };
      if (url.pathname === "/api/v1/bundle") answer = { bundles: heldBundles.map((bundleId) => ({ bundleId, allocated: true })) };
      if (url.pathname === "/api/v1/public/company-deadlines") answer = lookup;
      if (url.pathname === "/api/v1/hmrc/vat/obligation") answer = { obligations };
      if (url.pathname === "/api/v1/hmrc/vat/liability") answer = { liabilities };
      if (url.pathname === "/api/v1/hmrc/itsa/obligations") answer = { obligations: itsaObligations };
      if (url.pathname === "/api/v1/hmrc/itsa/obligations/crystallisation") answer = { obligations: finalDeclarations };
      if (url.pathname === "/api/v1/due-list/calendar-feed" && request.method() === "POST") {
        const made = requests.filter((entry) => entry.path === url.pathname && entry.method === "POST").length;
        answer = { path: `/api/v1/public/due-calendar/${String(made).repeat(43)}.ics` };
      }
      if (url.pathname === "/api/v1/due-list/calendar-feed" && request.method() === "DELETE") answer = { ended: true };
      if (url.pathname === "/api/v1/companies-house/search") {
        answer = { items: [{ title: "Bramble Bakery Ltd", companyNumber: "00000002", companyStatus: "active" }] };
      }
      const failedPut = request.method() === "PUT" && url.pathname.startsWith("/api/v1/due-list/businesses/") && businessPutStatus !== 200;
      if (failedPut) {
        await route.fulfill({
          status: businessPutStatus,
          contentType: "application/json",
          body: JSON.stringify({ message: "The due list holds at most 20 businesses" }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(answer) });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      await route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
  await page.addInitScript(
    ({ withToken, stored, reader }) => {
      localStorage.setItem("siteLanguage", reader);
      localStorage.setItem("consent.analytics", "declined");
      if (withToken) localStorage.setItem("cognitoIdToken", "test-id-token");
      for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, value);
    },
    { withToken: signedIn, stored: session, reader: language },
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://localhost:3000${language === "cy" ? "/cy" : ""}/due.html${query}`, { waitUntil: "load" });
  return requests;
}

const shownTypes = (page) => page.locator("#dueRows tbody tr[data-row-type]").evaluateAll((rows) => rows.map((tr) => tr.dataset.rowType));

test.describe("the due list", () => {
  test("lists the open rows soonest first, overdue rows before a line that starts the rows due from today", async ({ page }) => {
    await openDuePage(page);
    await expect(page.locator("#dueRows")).toBeVisible();
    const order = await page
      .locator("#dueRows tbody tr")
      .evaluateAll((rows) => rows.map((tr) => (tr.id === "dueFromToday" ? "marker" : tr.dataset.rowType)));
    expect(order).toEqual(["accounts", "marker", "confirmation-statement", "vat-return", "ct-payment"]);
    await expect(page.locator("#dueFromToday")).toHaveText("Due from today");
    await expect(page.locator('#dueRows tr[data-row-type="accounts"]')).toContainText("overdue by 5 days");
    await expect(page.locator('#dueRows tr[data-row-type="accounts"]')).toContainText("Read from Companies House on");

    fs.mkdirSync(SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: `${SCREENSHOTS}/due-list-1280.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SCREENSHOTS}/due-list-390.png`, fullPage: true });
  });

  for (const width of [1280, 390]) {
    test(`the Income Tax box sits on one row with its label at ${width}px`, async ({ page }) => {
      await openDuePage(page);
      await page.setViewportSize({ width, height: 900 });
      await page.locator("#businessItsa").scrollIntoViewIfNeeded();
      const box = await page.locator("#businessItsa").boundingBox();
      const label = await page.locator('label[for="businessItsa"]').boundingBox();
      expect(label.x).toBeGreaterThan(box.x + box.width);
      expect(Math.abs(label.y - box.y)).toBeLessThan(box.height);
    });
  }

  test("each filter narrows the rows and writes itself to the address", async ({ page }) => {
    await openDuePage(page);
    await page.selectOption("#filterBusiness", "shop");
    expect(await shownTypes(page)).toEqual(["vat-return"]);
    expect(new URL(page.url()).searchParams.get("business")).toBe("shop");

    await page.selectOption("#filterBusiness", "");
    await page.selectOption("#filterSource", "computed");
    expect(await shownTypes(page)).toEqual(["ct-payment"]);
    expect(new URL(page.url()).searchParams.get("source")).toBe("computed");

    await page.selectOption("#filterSource", "");
    await page.selectOption("#filterType", "shareholders");
    expect(await shownTypes(page)).toEqual(["confirmation-statement"]);
    expect(new URL(page.url()).searchParams.get("business")).toBeNull();
  });

  test("a filtered address opens filtered", async ({ page }) => {
    await openDuePage(page, { query: "?type=taxes" });
    await expect(page.locator("#filterType")).toHaveValue("taxes");
    expect(await shownTypes(page)).toEqual(["vat-return", "ct-payment"]);
  });

  test("a row whose source was not read for too long says so", async ({ page }) => {
    await openDuePage(page);
    await expect(page.locator('#dueRows tr[data-row-type="vat-return"] .due-stale')).toHaveText(
      "Not read from HMRC for 40 days. Sign in to HMRC to read it again.",
    );
    await expect(page.locator('#dueRows tr[data-row-type="accounts"] .due-stale')).toHaveCount(0);
  });

  test("a filing the account holds here opens the form with the company filled in; a payment goes to GOV.UK", async ({ page }) => {
    await openDuePage(page);
    const fileThis = page.locator('#dueRows tr[data-row-type="accounts"] a[data-next-step]');
    await expect(fileThis).toHaveText("File this");
    await expect(fileThis).toHaveAttribute("href", "/companies-house/fileMicroEntityAccounts.html?companyNumber=00000001");
    const pay = page.locator('#dueRows tr[data-row-type="ct-payment"] a[data-next-step]');
    await expect(pay).toHaveText("Pay on GOV.UK");
    await expect(pay).toHaveAttribute("href", "https://www.gov.uk/pay-corporation-tax");
  });

  test("a filing the account's bundles do not hold names the bundle that has it", async ({ page }) => {
    await openDuePage(page, { heldBundles: [] });
    const step = page.locator('#dueRows tr[data-row-type="accounts"] a[data-next-step]');
    await expect(step).toHaveAttribute("data-next-step", "bundle");
    await expect(step).toHaveText(/^Needs /);
    await expect(step).toHaveAttribute("href", "/bundles.html");
  });

  test("adds a VAT business by name and removes a business", async ({ page }) => {
    const requests = await openDuePage(page);
    await page.fill("#businessLabel", "Cafe VAT");
    await page.selectOption("#businessKind", "vat");
    await page.click("#addLabelBtn");
    await expect.poll(() => requests.filter((request) => request.method === "PUT").length).toBe(1);
    const put = requests.find((request) => request.method === "PUT");
    expect(put.path).toMatch(/^\/api\/v1\/due-list\/businesses\/[A-Za-z0-9-]+$/);
    expect(JSON.parse(put.body)).toEqual({ kind: "vat", label: "Cafe VAT" });

    await page.locator('[data-business="shop"] [data-action="remove"]').click();
    await expect
      .poll(() => requests.filter((request) => request.method === "DELETE").map((request) => request.path))
      .toEqual(["/api/v1/due-list/businesses/shop"]);
  });

  test("adds a company from a search", async ({ page }) => {
    const requests = await openDuePage(page);
    await page.fill("#companyQuery", "Bramble");
    await page.click("#companySearchBtn");
    await page.locator('#companyResults [data-company="00000002"]').click();
    await expect.poll(() => requests.filter((request) => request.method === "PUT").length).toBe(1);
    expect(JSON.parse(requests.find((request) => request.method === "PUT").body)).toEqual({
      kind: "company",
      label: "Bramble Bakery Ltd",
      companyNumber: "00000002",
    });
  });

  test("a visitor sees one company's accounts, confirmation statement, return and payment rows, and is asked to sign in to keep the list", async ({
    page,
  }) => {
    const requests = await openDuePage(page, {
      signedIn: false,
      lookup: {
        companyNumber: "00000001",
        companyName: "Acme Trading Ltd",
        companyStatus: "active",
        accountsNextDue: isoDay(100),
        accountsNextPeriodStart: isoDay(-170),
        accountsNextPeriodEnd: isoDay(-170 + 364),
        accountsOverdue: false,
        confirmationStatementNextDue: isoDay(30),
      },
    });
    await expect(page.locator("#signInPrompt")).toContainText("Sign in to keep this list, add VAT and Income Tax, and get reminders.");
    await expect(page.locator("#businessesView")).toBeHidden();
    await page.fill("#lookupNumber", "00000001");
    await page.click("#lookupBtn");
    await expect(page.locator("#listHeading")).toHaveText("What Acme Trading Ltd has due");
    expect((await shownTypes(page)).sort()).toEqual(["accounts", "confirmation-statement", "ct-payment", "ct600"]);
    expect(requests.map((request) => request.path)).not.toContain("/api/v1/due-list");

    fs.mkdirSync(SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: `${SCREENSHOTS}/due-list-lookup-1280.png`, fullPage: true });
  });
});

test.describe("the due list's VAT rows from HMRC", () => {
  const VRN = "123456789";
  const GRANT = { hmrcGrantId: "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f", hmrcTokenScope: "read:vat write:vat" };
  const OPEN = { periodKey: "26A3", start: isoDay(-60), end: isoDay(-1), due: isoDay(37), status: "O" };
  const FULFILLED = { periodKey: "26A2", start: isoDay(-150), end: isoDay(-61), due: isoDay(-24), status: "F", received: isoDay(-30) };
  const LIABILITY = {
    taxPeriod: { from: isoDay(-150), to: isoDay(-61) },
    type: "VAT Return Debit Charge",
    due: isoDay(-24),
    outstandingAmount: 120,
  };

  test("with a grant, each VAT business's open obligations and liabilities become rows, and no VAT number reaches the rows request", async ({
    page,
  }) => {
    const requests = await openDuePage(page, {
      session: { ...GRANT, "dueListVrn.shop": VRN },
      obligations: [OPEN, FULFILLED],
      liabilities: [LIABILITY],
    });
    await expect.poll(() => requests.filter((request) => request.path === "/api/v1/due-list/rows").length).toBe(1);
    const obligationRead = requests.find((request) => request.path === "/api/v1/hmrc/vat/obligation");
    expect(new URLSearchParams(obligationRead.search).get("vrn")).toBe(VRN);
    expect(new URLSearchParams(obligationRead.search).get("status")).toBe("O");
    const post = requests.find((request) => request.path === "/api/v1/due-list/rows");
    expect(post.body).not.toContain(VRN);
    const body = JSON.parse(post.body);
    expect(body.businessId).toBe("shop");
    expect(body.rows.map((row) => [row.type, row.periodEnd, row.dueDate, row.kind, row.source])).toEqual([
      ["vat-return", OPEN.end, OPEN.due, "filing", "hmrc"],
      ["vat-payment", OPEN.end, OPEN.due, "payment", "hmrc"],
      ["vat-payment", LIABILITY.taxPeriod.to, LIABILITY.due, "payment", "hmrc"],
    ]);
    await expect(page.locator("#hmrcSignIn")).toHaveCount(0);
  });

  test("with no grant, the rows stay as last read and the page offers the HMRC sign-in", async ({ page }) => {
    const requests = await openDuePage(page, { session: { "dueListVrn.shop": VRN } });
    await expect(page.locator("#hmrcSignInBtn")).toHaveText("Sign in to HMRC");
    await expect(page.locator("#hmrcSignIn")).toContainText("Your VAT dates show as last read.");
    expect(requests.some((request) => request.path.startsWith("/api/v1/hmrc/"))).toBe(false);
    await expect(page.locator('#dueRows tr[data-row-type="vat-return"]')).toHaveCount(1);
  });

  test("a VAT business with no VAT number in this browser asks for one, keeps it in the session and reads HMRC", async ({ page }) => {
    const requests = await openDuePage(page, { session: GRANT, obligations: [OPEN] });
    expect(requests.some((request) => request.path === "/api/v1/hmrc/vat/obligation")).toBe(false);
    await page.fill("#vrn-shop", VRN);
    await page.locator('[data-business="shop"] [data-action="vrn"]').click();
    await expect.poll(() => requests.filter((request) => request.path === "/api/v1/due-list/rows").length).toBe(1);
    expect(await page.evaluate(() => sessionStorage.getItem("dueListVrn.shop"))).toBe(VRN);
  });
});

test.describe("the due list's Income Tax rows", () => {
  const NINO = "QQ123456C";
  const SOLE = { businessId: "sole", kind: "sole-trader", label: "Me", itsa: true };
  const GRANT = {
    hmrcGrantId: "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f",
    hmrcTokenScope: "read:self-assessment write:self-assessment read:vat write:vat",
  };
  const STANDARD = [
    row({
      businessId: "sole",
      type: "itsa-quarterly-update",
      filterType: "taxes",
      periodStart: isoDay(-200),
      periodEnd: isoDay(10),
      dueDate: isoDay(43),
      source: "computed",
    }),
    row({
      businessId: "sole",
      type: "sa-payment-on-account",
      filterType: "taxes",
      kind: "payment",
      dueDate: isoDay(60),
      source: "computed",
    }),
  ];
  const quarter = (start, end, due, status = "open") => ({
    periodStartDate: isoDay(start),
    periodEndDate: isoDay(end),
    dueDate: isoDay(due),
    status,
  });

  test("with no read, the standard rows that were worked out show", async ({ page }) => {
    await openDuePage(page, { businesses: [SOLE], rows: STANDARD, heldBundles: ["resident-pro"] });
    await expect.poll(() => shownTypes(page)).toEqual(["itsa-quarterly-update", "sa-payment-on-account"]);
    await expect(page.locator('#dueRows tr[data-row-type="itsa-quarterly-update"]')).toContainText("Worked out from the tax rules");
  });

  test("where the account holds the Income Tax read and a grant, HMRC's open obligations are posted to replace the standard rows", async ({
    page,
  }) => {
    const requests = await openDuePage(page, {
      businesses: [SOLE],
      rows: STANDARD,
      heldBundles: ["resident-pro"],
      session: { ...GRANT, "dueListNino.sole": NINO },
      itsaObligations: [
        { typeOfBusiness: "self-employment", obligationDetails: [quarter(-90, 0, 33), quarter(-180, -91, -58, "fulfilled")] },
        { typeOfBusiness: "uk-property", obligationDetails: [quarter(-90, 0, 33)] },
      ],
      finalDeclarations: [{ obligationDetails: [quarter(-235, 129, 430)] }],
    });
    await expect.poll(() => requests.filter((request) => request.path === "/api/v1/due-list/rows").length).toBe(1);
    expect(new URLSearchParams(requests.find((request) => request.path === "/api/v1/hmrc/itsa/obligations").search).get("nino")).toBe(NINO);
    const post = requests.find((request) => request.path === "/api/v1/due-list/rows");
    expect(post.body).not.toContain(NINO);
    expect(JSON.parse(post.body).rows.map((posted) => [posted.type, posted.periodEnd, posted.dueDate, posted.source])).toEqual([
      ["itsa-quarterly-update", isoDay(0), isoDay(33), "hmrc"],
      ["itsa-final-declaration", isoDay(129), isoDay(430), "hmrc"],
    ]);
  });

  test("where the account does not hold the Income Tax read, nothing is read and no number is asked for", async ({ page }) => {
    const requests = await openDuePage(page, { businesses: [SOLE], rows: STANDARD, heldBundles: [], session: GRANT });
    await expect(page.locator('[data-business="sole"]')).toBeVisible();
    await expect(page.locator("#nino-sole")).toHaveCount(0);
    expect(requests.some((request) => request.path.startsWith("/api/v1/hmrc/itsa/"))).toBe(false);
  });

  test("a sole trader with no number in this browser asks for one and reads HMRC", async ({ page }) => {
    const requests = await openDuePage(page, { businesses: [SOLE], rows: STANDARD, heldBundles: ["resident-pro"], session: GRANT });
    await page.fill("#nino-sole", "qq 12 34 56 c");
    await page.locator('[data-business="sole"] [data-action="nino"]').click();
    await expect.poll(() => requests.filter((request) => request.path === "/api/v1/due-list/rows").length).toBe(1);
    expect(await page.evaluate(() => sessionStorage.getItem("dueListNino.sole"))).toBe(NINO);
  });
});

test.describe("rows the person enters, and marking a row as done", () => {
  const putsTo = (requests) =>
    requests.filter((request) => request.method === "PUT" && request.path.startsWith("/api/v1/due-list/user-rows/"));

  test("records a director change on a company with its date", async ({ page }) => {
    const requests = await openDuePage(page);
    const form = page.locator('[data-business="acme"] [data-entry="change"]');
    await form.locator("select").selectOption("officer-change");
    await form.locator('input[type="date"]').fill(isoDay(-3));
    await form.locator('[data-action="change"]').click();
    await expect.poll(() => putsTo(requests).length).toBe(1);
    const put = putsTo(requests)[0];
    expect(put.path).toBe(`/api/v1/due-list/user-rows/acme_officer-change_${isoDay(-3)}`);
    expect(JSON.parse(put.body)).toEqual({ source: "user" });
  });

  test("adds the ICO fee on any business with its expiry date", async ({ page }) => {
    const requests = await openDuePage(page);
    const form = page.locator('[data-business="shop"] [data-entry="ico"]');
    await form.locator('input[type="date"]').fill(isoDay(200));
    await form.locator('[data-action="ico"]').click();
    await expect.poll(() => putsTo(requests).length).toBe(1);
    expect(putsTo(requests)[0].path).toBe(`/api/v1/due-list/user-rows/shop_ico-fee_${isoDay(200)}`);
    expect(JSON.parse(putsTo(requests)[0].body)).toEqual({ source: "ico" });
    await expect(page.locator('[data-business="shop"] [data-entry="change"]')).toHaveCount(0);
  });

  test("shows entered rows with their due dates, offers Mark as done on them and on the tax rows only", async ({ page }) => {
    const entered = [
      row({
        businessId: "acme",
        type: "officer-change",
        filterType: "people",
        date: isoDay(-3),
        dueDate: isoDay(11),
        source: "user",
        readAt: isoTime(-3),
      }),
      row({
        businessId: "shop",
        type: "ico-fee",
        filterType: "other",
        kind: "payment",
        date: isoDay(-2),
        dueDate: isoDay(-2),
        source: "ico",
      }),
    ];
    const requests = await openDuePage(page, { rows: [...ROWS, ...entered] });
    const change = page.locator('#dueRows tr[data-row-type="officer-change"]');
    await expect(change).toContainText("11 days left");
    await expect(change).toContainText("Entered by you on");
    await expect(change.locator('a[data-next-step="gov"]')).toHaveAttribute(
      "href",
      "https://www.gov.uk/file-changes-to-a-company-with-companies-house",
    );
    const ico = page.locator('#dueRows tr[data-row-type="ico-fee"]');
    await expect(ico.locator(".due-stale")).toHaveText("This registration has expired. Add the next expiry date.");
    await expect(ico.locator("a[data-next-step]")).toHaveText("Pay the ICO");
    await expect(page.locator('#dueRows tr[data-row-type="accounts"] [data-action="done"]')).toHaveCount(0);

    await page.locator('#dueRows tr[data-row-type="ct-payment"] [data-action="done"]').click();
    await expect.poll(() => putsTo(requests).length).toBe(1);
    expect(putsTo(requests)[0].path).toBe(`/api/v1/due-list/user-rows/acme_ct-payment_${isoDay(-35)}`);
    expect(JSON.parse(putsTo(requests)[0].body)).toEqual({ status: "closed" });

    fs.mkdirSync(SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: `${SCREENSHOTS}/due-list-entered-1280.png`, fullPage: true });
  });
});

test.describe("the due list's calendar feed", () => {
  const feedCalls = (requests) => requests.filter((request) => request.path === "/api/v1/due-list/calendar-feed");

  test("makes a calendar address and shows it with copy, Google and webcal links", async ({ page }) => {
    const requests = await openDuePage(page);
    const panel = page.locator("#calendarView");
    await expect(panel.getByRole("heading", { name: "Subscribe in a calendar" })).toBeVisible();
    await panel.locator("#calendarMakeBtn").click();

    const address = "http://localhost:3000/api/v1/public/due-calendar/" + "1".repeat(43) + ".ics";
    await expect(panel.locator("#calendarUrl")).toHaveValue(address);
    await expect(panel.locator("#calendarCopyBtn")).toBeVisible();
    const webcal = address.replace("http:", "webcal:");
    await expect(panel.locator("#calendarWebcal")).toHaveAttribute("href", webcal);
    await expect(panel.locator("#calendarGoogle")).toHaveAttribute(
      "href",
      `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    );
    expect(feedCalls(requests).map((request) => request.method)).toEqual(["POST"]);
    await page.screenshot({ path: "target/screenshots/due-list/due-list-calendar-1280.png", fullPage: true });
  });

  test("resets the address only after a confirm, and Keep the address changes nothing", async ({ page }) => {
    const requests = await openDuePage(page);
    const panel = page.locator("#calendarView");
    await panel.locator("#calendarMakeBtn").click();
    await expect(panel.locator("#calendarUrl")).toHaveValue(/1{43}\.ics$/);

    await panel.locator("#calendarResetBtn").click();
    await expect(panel.locator("#calendarResetWarning")).toContainText("The old address stops within an hour");
    await panel.locator("#calendarResetCancelBtn").click();
    await expect(panel.locator("#calendarResetWarning")).toHaveCount(0);
    expect(feedCalls(requests)).toHaveLength(1);

    await panel.locator("#calendarResetBtn").click();
    await panel.locator("#calendarResetConfirmBtn").click();
    await expect(panel.locator("#calendarUrl")).toHaveValue(/2{43}\.ics$/);
    expect(feedCalls(requests).map((request) => request.method)).toEqual(["POST", "POST"]);
  });

  test("stops the feed and offers to make a new address", async ({ page }) => {
    const requests = await openDuePage(page);
    const panel = page.locator("#calendarView");
    await panel.locator("#calendarMakeBtn").click();
    await panel.locator("#calendarStopBtn").click();

    await expect(panel.locator("#calendarMakeBtn")).toBeVisible();
    await expect(panel.locator("#calendarUrl")).toHaveCount(0);
    expect(feedCalls(requests).map((request) => request.method)).toEqual(["POST", "DELETE"]);
  });

  test("a visitor sees no calendar panel", async ({ page }) => {
    await openDuePage(page, { signedIn: false });
    await expect(page.locator("#signedOutView")).toBeVisible();
    await expect(page.locator("#calendarView")).toBeHidden();
  });
});

test.describe("the due list where it is not offered, and the businesses' controls", () => {
  test("where the catalogue does not list the due list, the page says so and reads nothing", async ({ page }) => {
    const requests = await openDuePage(page, { environmentName: "unlisted" });
    await expect(page.locator("#notOfferedView")).toContainText("The due list is not offered here yet.");
    await expect(page.locator("#listView")).toBeHidden();
    await expect(page.locator("#businessesView")).toBeHidden();
    await expect(page.locator("#signedOutView")).toBeHidden();
    expect(requests.filter((request) => request.path.startsWith("/api/v1/due-list"))).toEqual([]);
  });

  test("a visitor where it is not offered sees no lookup", async ({ page }) => {
    await openDuePage(page, { signedIn: false, environmentName: "unlisted" });
    await expect(page.locator("#notOfferedView")).toBeVisible();
    await expect(page.locator("#lookupForm")).toBeHidden();
  });

  test("a next step keeps its words on one line by the stylesheet, with no inline style", async ({ page }) => {
    await openDuePage(page);
    const step = page.locator("#dueRows [data-next-step]").first();
    await expect(step).toHaveClass(/\bdue-next-step\b/);
    expect(await step.getAttribute("style")).toBeNull();
    expect(await step.evaluate((node) => getComputedStyle(node).whiteSpace)).toBe("nowrap");
  });

  test("a company that could not be added stays in the results, with the reason", async ({ page }) => {
    await openDuePage(page, { businessPutStatus: 409 });
    await page.fill("#companyQuery", "Bramble");
    await page.click("#companySearchBtn");
    await page.locator('#companyResults [data-company="00000002"]').click();
    await expect(page.locator("#statusMessagesContainer")).toContainText(
      "The business was not saved: The due list holds at most 20 businesses",
    );
    await expect(page.locator('#companyResults [data-company="00000002"]')).toBeVisible();
  });

  test("a business name that could not be added stays in the box", async ({ page }) => {
    await openDuePage(page, { businessPutStatus: 409 });
    await page.fill("#businessLabel", "Corner Shop");
    await page.click("#addLabelBtn");
    await expect(page.locator("#statusMessagesContainer")).toContainText("The business was not saved");
    await expect(page.locator("#businessLabel")).toHaveValue("Corner Shop");
  });

  test("a watched company shows as watched, with the watch list to stop watching it, and no Rename or Remove", async ({ page }) => {
    const watched = { businessId: "watched-1", kind: "watched", label: "Bramble Bakery Ltd", companyNumber: "00000002" };
    await openDuePage(page, { businesses: [...BUSINESSES, watched] });
    const item = page.locator('[data-business="watched-1"]');
    await expect(item).toContainText("Watched company 00000002");
    await expect(item.locator("[data-watched]")).toContainText("To stop watching it, remove it from your watch list.");
    await expect(item.locator("[data-watched] a")).toHaveAttribute("href", "/companies-house/watchList.html");
    await expect(item.locator('[data-action="rename"], [data-action="remove"]')).toHaveCount(0);
    await expect(page.locator('[data-business="acme"] [data-action="rename"]')).toHaveCount(1);
  });
});

test.describe("the due page's layout", () => {
  for (const language of ["en", "cy"]) {
    for (const width of [1280, 390]) {
      test(`the company search form keeps clear space above the next heading at ${width}px (${language})`, async ({ page }) => {
        await openDuePage(page, { language });
        await page.setViewportSize({ width, height: 900 });
        await expect(page.locator("#companySearchBtn")).toBeVisible();
        const gap = () =>
          page.evaluate(() => {
            const button = document.getElementById("companySearchBtn").getBoundingClientRect();
            const heading = document.getElementById("labelForm").previousElementSibling.getBoundingClientRect();
            return heading.top - button.bottom;
          });
        await expect.poll(gap).toBeGreaterThanOrEqual(24);
      });
    }

    test(`each change a company can record reads whole in its box at 390px (${language})`, async ({ page }) => {
      await openDuePage(page, { language });
      await page.setViewportSize({ width: 390, height: 844 });
      const select = page.locator('[data-business="acme"] [data-entry="change"] select');
      await select.scrollIntoViewIfNeeded();
      const cut = await select.evaluate((element) => {
        const style = getComputedStyle(element);
        const context = document.createElement("canvas").getContext("2d");
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        // The browser's arrow takes about 24px at the right of the box.
        const room = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24;
        return [...element.options].filter((option) => context.measureText(option.text).width > room).map((option) => option.text);
      });
      expect(cut).toEqual([]);
    });
  }
});

test.describe("the due list in Welsh", () => {
  test("a Welsh reader sees the list's headings, rows and dates in Welsh", async ({ page }) => {
    await openDuePage(page, { language: "cy" });
    const table = page.locator("#dueRows");
    await expect(table.locator("th").first()).toHaveText("Busnes");
    await expect(table).toContainText("Datganiad cadarnhau");
    await expect(table).toContainText("Wedi’i ddarllen o Dŷ’r Cwmnïau ar");
    await expect(page.locator("#filterBusiness option").first()).toHaveText("Y cyfan");
    await expect(table).toContainText("diwrnod ar ôl");
    await expect(table).not.toContainText("days left");
    await expect(table).not.toContainText(/January|February|March|April|May|June|July|August|September|October|November|December/);
    await page.screenshot({ path: "target/screenshots/due-list/due-list-welsh-1280.png", fullPage: true });
  });
});
