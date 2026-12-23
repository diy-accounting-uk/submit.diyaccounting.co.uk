// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ceasePsc.browser.test.js
// The PSC cessation page as a reader sees it, in English and in Welsh, at desktop and phone width:
// the company, the register's current PSCs to choose from, the two dates, the review, and the
// outcome Companies House gives. The API answers come from the routes here.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { PEOPLE, registerCompany } from "@app/http-simulator/fixtures/register.js";

const COMPANY = registerCompany("00000001");
const CORPORATE_PSC = COMPANY.pscs.find((psc) => psc.kind === "corporate-entity-person-with-significant-control").name;
const SIGNED_IN_EMAIL = PEOPLE.eleanorBramwell.email;

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/cease-psc");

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

const PSCS = [
  {
    name: "Eleanor Bramwell",
    nameElements: { title: "Mrs", forename: "Eleanor", surname: "Bramwell" },
    kind: "individual-person-with-significant-control",
    naturesOfControl: ["ownership-of-shares-50-to-75-percent"],
    notifiedOn: "2016-04-06",
    ceasedOn: null,
    dateOfBirth: { month: 1, year: 1970 },
  },
  {
    name: CORPORATE_PSC,
    kind: "corporate-entity-person-with-significant-control",
    naturesOfControl: ["ownership-of-shares-25-to-50-percent"],
    notifiedOn: "2019-06-01",
    ceasedOn: null,
  },
  {
    name: "Former Holder",
    nameElements: { surname: "Holder" },
    kind: "individual-person-with-significant-control",
    naturesOfControl: [],
    notifiedOn: "2016-04-06",
    ceasedOn: "2020-01-01",
  },
];

// The real site from disk, signed in with the resident Ltd bundle, and the Companies House routes
// answered here. Each filing request's body is recorded.
async function serveSite(
  page,
  {
    pscs = PSCS,
    filings = [],
    outcome = { statusCode: "ACCEPT", rejections: [] },
    filingAnswer = { status: 201, body: { submissionNumber: "000123", pollInterval: 1 } },
  } = {},
) {
  await page.addInitScript((email) => {
    try {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("cognitoIdToken", "mock-id-token");
      localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
    } catch {}
  }, SIGNED_IN_EMAIL);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    const pathname = decodeURIComponent(url.pathname);
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/v1/bundle") return json({ bundles: [{ bundleId: "resident-ltd", allocated: true }], tokensRemaining: 10 });
    if (pathname === "/api/v1/companies-house/company/00000001") return json({ companyNumber: "00000001", companyName: COMPANY.name });
    if (pathname === "/api/v1/companies-house/company/00000001/persons-with-significant-control") return json({ pscs });
    if (pathname === "/api/v1/companies-house/psc-cessation" && request.method() === "POST") {
      filings.push(JSON.parse(request.postData()));
      return json(filingAnswer.body, filingAnswer.status);
    }
    if (pathname === "/api/v1/companies-house/forms/psc-cessation/000123") return json({ submissionNumber: "000123", ...outcome });
    if (pathname === "/api/v1/hmrc/receipt/2026-11-20T10:00:00.000Z-000123.json")
      return json({ submissionNumber: "000123", statusCode: "ACCEPT", companyNumber: "00000001" });
    if (pathname.startsWith("/api/")) return json({});
    const filePath = path.join(PUBLIC_ROOT, pathname === "/" ? "index.html" : pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    }
    return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
  });
}

async function shoot(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${page.viewportSize().width}.png`), fullPage: true });
}

const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function fillAndReview(page, { psc, lookUp, cont }) {
  await page.locator("#companyNumber").fill("00000001");
  await page.getByRole("button", { name: lookUp }).click();
  await page.getByLabel(psc).check();
  await page.locator("#cessationDate").fill("2026-11-01");
  await page.locator("#confirmationDate").fill("2026-11-03");
  await page.locator("#companyAuthCode").fill("SIMCS01");
  await page.getByRole("button", { name: cont }).click();
}

for (const width of [1280, 390]) {
  test(`an individual PSC ceasing is filed in English at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const filings = [];
    await serveSite(page, { filings });
    await page.goto(`${SITE}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });

    await expect(page.locator("h1")).toHaveText("Tell Companies House a PSC has ceased");
    await expect(page.locator("p.hint[data-feature-status]")).toContainText("Status: sandbox.");
    await page.locator("#companyNumber").fill("00000001");
    await page.getByRole("button", { name: "Look up the persons with significant control" }).click();

    const choices = page.locator("#pscChoices label");
    await expect(choices).toHaveText(["Eleanor Bramwell (Individual)", `${CORPORATE_PSC} (Legal entity or other registrable person)`]);
    await expect(page.locator("#formView")).toContainText(COMPANY.name);
    expect(await noSideScroll(page)).toBe(true);
    await shoot(page, "choose");

    await page.getByLabel("Eleanor Bramwell (Individual)").check();
    await page.locator("#cessationDate").fill("2026-11-01");
    await page.locator("#confirmationDate").fill("2026-11-03");
    await page.locator("#companyAuthCode").fill("SIMCS01");
    await page.getByRole("button", { name: "Continue" }).click();

    const review = page.locator("#reviewList");
    await expect(review).toContainText("Eleanor Bramwell (Individual)");
    await expect(review).toContainText("1 November 2026");
    await expect(review).toContainText("3 November 2026");
    expect(await noSideScroll(page)).toBe(true);
    await shoot(page, "review");

    await page.getByRole("button", { name: "File with Companies House" }).click();
    await expect(page.locator("#filingResult")).toContainText(/Companies House submission number\s*000123/, { timeout: 15000 });
    const panel = page.locator("#filingResult .filing-result");
    await expect(panel.locator("h3")).toHaveText("Filed with Companies House");
    await expect(panel).toContainText("Notice that a person with significant control has ceased");
    await expect(panel).toContainText("Date ceased to be a PSC");
    await expect(panel).toContainText("1 November 2026");
    await expect(panel.getByText("Companies House submission number")).toBeVisible();
    expect(filings[0]).toMatchObject({
      companyNumber: "00000001",
      companyName: COMPANY.name,
      companyAuthCode: "SIMCS01",
      pscKind: "individual-person-with-significant-control",
      title: "Mrs",
      forename: "Eleanor",
      surname: "Bramwell",
      dobMonth: 1,
      dobYear: 1970,
      cessationDate: "2026-11-01",
      confirmationDate: "2026-11-03",
    });
    expect(await noSideScroll(page)).toBe(true);
    await shoot(page, "accepted");
  });

  test(`a corporate PSC ceasing is filed in Welsh at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const filings = [];
    await serveSite(page, { filings });
    await page.goto(`${SITE}/cy/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });

    await expect(page.locator("html")).toHaveAttribute("lang", "cy");
    await expect(page.locator("h1")).toHaveText("Dweud wrth Dŷ’r Cwmnïau fod PRhA wedi peidio â bod yn un");
    await expect(page.locator("p.hint[data-feature-status]")).toContainText("Statws: amgylchedd prawf (sandbox).");
    await fillAndReview(page, {
      psc: `${CORPORATE_PSC} (Endid cyfreithiol neu berson cofrestradwy arall)`,
      lookUp: "Chwilio am y personau â rheolaeth arwyddocaol",
      cont: "Parhau",
    });
    await expect(page.locator("#reviewList")).toContainText("Dyddiad peidio â bod yn PRhA");
    expect(await noSideScroll(page)).toBe(true);
    await shoot(page, "review-cy");

    await page.getByRole("button", { name: "Ffeilio gyda Thŷ’r Cwmnïau" }).click();
    await expect(page.locator("#filingResult .filing-result")).toContainText("000123", { timeout: 15000 });
    expect(filings[0]).toMatchObject({ pscKind: "corporate-entity-person-with-significant-control", name: CORPORATE_PSC });
    expect(filings[0]).not.toHaveProperty("surname");
    expect(await noSideScroll(page)).toBe(true);
    await shoot(page, "accepted-cy");
  });
}

test("a link from the company lookup chooses its PSC by the register's id, apart from another of the same name", async ({ page }) => {
  await serveSite(page, {
    pscs: [
      { ...PSCS[0], pscId: "psc-eleanor-1970" },
      { ...PSCS[0], pscId: "psc-eleanor-1994", dateOfBirth: { month: 5, year: 1994 } },
      { ...PSCS[1], pscId: "psc-holdings" },
    ],
  });
  await page.goto(`${SITE}/companies-house/ceasePsc.html?companyNumber=00000001&pscId=psc-eleanor-1994`, { waitUntil: "networkidle" });
  await expect(page.locator("#companyNumber")).toHaveValue("00000001");
  await page.getByRole("button", { name: "Look up the persons with significant control" }).click();
  const choices = page.locator('#pscChoices input[name="psc"]');
  await expect(choices).toHaveCount(3);
  await expect(choices.nth(0)).not.toBeChecked();
  await expect(choices.nth(1)).toBeChecked();
  await page.locator("#cessationDate").fill("2026-11-01");
  await page.locator("#confirmationDate").fill("2026-11-03");
  await page.locator("#companyAuthCode").fill("SIMCS01");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "File with Companies House" }).click();
  await expect(page.locator("#filingResult")).toContainText(/Companies House submission number\s*000123/, { timeout: 15000 });
});

test("a link naming a PSC whose name two current PSCs share chooses neither, so the reader chooses", async ({ page }) => {
  const namesake = (month) => ({
    name: "Owen Prys",
    nameElements: { forename: "Owen", surname: "Prys" },
    kind: "individual-person-with-significant-control",
    naturesOfControl: ["ownership-of-shares-25-to-50-percent"],
    notifiedOn: "2016-04-06",
    ceasedOn: null,
    dateOfBirth: { month, year: 1970 },
  });
  await serveSite(page, { pscs: [namesake(1), namesake(2)] });
  await page.goto(`${SITE}/companies-house/ceasePsc.html?companyNumber=00000001&pscName=Owen%20Prys`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Look up the persons with significant control" }).click();
  await expect(page.locator('#pscChoices input[name="psc"]')).toHaveCount(2);
  await expect(page.locator('#pscChoices input[name="psc"]:checked')).toHaveCount(0);
});

test("a date of confirmation before the cessation is refused before anything is sent", async ({ page }) => {
  const filings = [];
  await serveSite(page, { filings });
  await page.goto(`${SITE}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
  await page.locator("#companyNumber").fill("00000001");
  await page.getByRole("button", { name: "Look up the persons with significant control" }).click();
  await page.getByLabel("Eleanor Bramwell (Individual)").check();
  await page.locator("#cessationDate").fill("2026-11-03");
  await page.locator("#confirmationDate").fill("2026-11-01");
  await page.locator("#companyAuthCode").fill("SIMCS01");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#statusMessagesContainer")).toContainText(
    "The date of confirmation cannot be before the date the person ceased to be a PSC.",
  );
  await expect(page.locator("#formView")).toBeVisible();
  expect(filings).toHaveLength(0);
});

test("a rejection shows Companies House's reason", async ({ page }) => {
  await serveSite(page, {
    outcome: { statusCode: "REJECT", rejections: [{ rejectCode: "9998", description: "The person named does not match the register." }] },
  });
  await page.goto(`${SITE}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
  await fillAndReview(page, {
    psc: "Eleanor Bramwell (Individual)",
    lookUp: "Look up the persons with significant control",
    cont: "Continue",
  });
  await page.getByRole("button", { name: "File with Companies House" }).click();
  const result = page.locator("#filingResult");
  await expect(result).toContainText("Submission 000123 was rejected.", { timeout: 15000 });
  await expect(result).toContainText("9998: The person named does not match the register.");
});

// A later route takes precedence over serveSite's, so each case answers the filing route itself.
async function answerFiling(page, routePath, status, body) {
  await page.route(`**${routePath}`, (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }));
}

async function fileCessation(page, prefix = "") {
  await page.goto(`${SITE}${prefix}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
  await fillAndReview(
    page,
    prefix
      ? {
          psc: `${CORPORATE_PSC} (Endid cyfreithiol neu berson cofrestradwy arall)`,
          lookUp: "Chwilio am y personau â rheolaeth arwyddocaol",
          cont: "Parhau",
        }
      : { psc: "Eleanor Bramwell (Individual)", lookUp: "Look up the persons with significant control", cont: "Continue" },
  );
}

test("a fault in Submit while sending shows the failure panel under the status messages, with Help", async ({ page }) => {
  await serveSite(page);
  await answerFiling(page, "/api/v1/companies-house/psc-cessation", 500, { message: "Internal server error" });
  await fileCessation(page);
  await page.getByRole("button", { name: "File with Companies House" }).click();
  const panel = page.locator("#statusMessagesContainer + #failureDetail");
  await expect(panel).toHaveAttribute("data-kind", "submit-fault", { timeout: 15000 });
  await expect(panel.locator("h2")).toHaveText("What happened");
  await expect(panel.locator('[data-part="sent"]')).toHaveText(
    "Submit does not know yet whether Companies House has the form. Check your filings before you send it again.",
  );
  await expect(panel.locator('[data-part="answers"]')).toHaveText("Your answers are still in this form.");
  await expect(panel.locator('[data-part="kind"]')).toHaveText("This is a fault in Submit, not in your answers or your sign-in.");
  await expect(panel.locator('[data-part="next"] a')).toHaveAttribute("href", "/help.html");
  await expect(page.locator("#filingResult")).toHaveText(
    "Submit does not know yet whether Companies House has the form. Check your filings before you send it again.",
  );
  await expect(panel.locator('[data-part="technical"] summary')).toHaveText("Technical detail");
  await expect(panel.locator('[data-part="technical"] p')).toHaveText("Internal server error");
  await shoot(page, "failure-submit-fault");
  await panel.locator(".failure-detail__close").click();
  await expect(page.locator("#failureDetail")).toHaveCount(0);
});

test("Companies House refusing Submit's presenter account says nothing is wrong with the reader's account", async ({ page }) => {
  await serveSite(page);
  await answerFiling(page, "/api/v1/companies-house/psc-cessation", 500, {
    message: "Companies House rejected the PSC cessation submission envelope",
    submissionNumber: "000123",
    errors: [{ number: "502", text: "Authentication failure" }],
  });
  await fileCessation(page);
  await page.getByRole("button", { name: "File with Companies House" }).click();
  const panel = page.locator("#failureDetail");
  await expect(panel).toHaveAttribute("data-kind", "submit-credentials", { timeout: 15000 });
  await expect(panel.locator('[data-part="kind"]')).toHaveText(
    "Companies House refused Submit's own credentials. Nothing is wrong with your account. Try again later.",
  );
  await expect(panel.locator('[data-part="errors"] li')).toHaveText(["Authentication failure"]);
  await expect(panel.locator('[data-part="sent"]')).toHaveText("The gateway refused the form (submission 000123). Nothing was filed.");
});

test("an outcome Submit could not read says Companies House has the form, and an accepted outcome on Check again clears the panel", async ({
  page,
}) => {
  let polls = 0;
  await serveSite(page);
  await page.route("**/api/v1/companies-house/forms/psc-cessation/000123", (route) => {
    polls += 1;
    if (polls === 1)
      return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Unavailable" }) });
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ submissionNumber: "000123", statusCode: "ACCEPT", rejections: [] }),
    });
  });
  await fileCessation(page);
  await page.getByRole("button", { name: "File with Companies House" }).click();
  const panel = page.locator("#failureDetail");
  await expect(panel.locator('[data-part="sent"]')).toHaveText(
    "Companies House has the form (submission 000123) and Submit could not read its decision.",
    { timeout: 15000 },
  );
  await expect(panel).toHaveAttribute("data-kind", "submit-fault");
  await page.locator("#checkAgainBtn").click();
  await expect(page.locator("#filingResult")).toContainText(/Companies House submission number\s*000123/, { timeout: 15000 });
  await expect(page.locator("#failureDetail")).toHaveCount(0);
});

test("the failure panel is in Welsh on the Welsh page", async ({ page }) => {
  await serveSite(page);
  await answerFiling(page, "/api/v1/companies-house/psc-cessation", 500, { message: "Internal server error" });
  await fileCessation(page, "/cy");
  await page.getByRole("button", { name: "Ffeilio gyda Thŷ’r Cwmnïau" }).click();
  const panel = page.locator("#failureDetail");
  await expect(panel.locator('[data-part="sent"]')).toHaveText(
    "Nid yw Submit yn gwybod eto a yw’r ffurflen gan Dŷ’r Cwmnïau. Gwiriwch eich ffeiliadau cyn i chi ei hanfon eto.",
    { timeout: 15000 },
  );
  await expect(panel.locator('[data-part="answers"]')).toHaveText("Mae eich atebion yn dal yn y ffurflen hon.");
  await expect(page.locator("#filingResult")).not.toContainText("Internal server error");
  await expect(page.locator("#filingResult")).toHaveText(
    "Nid yw Submit yn gwybod eto a yw’r ffurflen gan Dŷ’r Cwmnïau. Gwiriwch eich ffeiliadau cyn i chi ei hanfon eto.",
  );
  await expect(panel.locator('[data-part="technical"] p')).toHaveText("Internal server error");
  await shoot(page, "failure-submit-fault-cy");
});

test("an accepted filing links to its receipt, which the receipts page opens", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await serveSite(page, { outcome: { statusCode: "ACCEPT", rejections: [], receiptId: "2026-11-20T10:00:00.000Z-000123" } });
  await page.goto(`${SITE}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
  await fillAndReview(page, {
    psc: "Eleanor Bramwell (Individual)",
    lookUp: "Look up the persons with significant control",
    cont: "Continue",
  });
  await page.getByRole("button", { name: "File with Companies House" }).click();

  const link = page.getByRole("link", { name: "See the receipt" });
  await expect(link).toHaveAttribute("href", "../hmrc/receipt/receipts.html?receipt=2026-11-20T10%3A00%3A00.000Z-000123.json");
  await link.click();

  await expect(page).toHaveURL(/\/hmrc\/receipt\/receipts\.html\?receipt=/);
  await expect(page.locator("#receiptDisplay")).toBeVisible();
  await expect(page.locator("#receiptContent")).toContainText("000123");
  await expect(page.locator("#receiptContent")).toContainText("File name");
  await expect(page.locator("#receiptContent")).not.toContainText("Receipt name");
});

for (const [language, prefix, lookUp, cont, refusal] of [
  ["English", "", "Look up the persons with significant control", "Continue", "The date of confirmation cannot be after today."],
  ["Welsh", "/cy", "Chwilio am y personau â rheolaeth arwyddocaol", "Parhau", "Ni all y dyddiad cadarnhau fod ar ôl heddiw."],
]) {
  test(`a date after today is refused in ${language} before anything is sent`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-20T12:00:00Z"));
    const filings = [];
    await serveSite(page, { filings });
    await page.goto(`${SITE}${prefix}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
    await expect(page.locator("#confirmationDate")).toHaveAttribute("max", "2026-11-20");
    await page.locator("#companyNumber").fill("00000001");
    await page.getByRole("button", { name: lookUp }).click();
    await page.locator("#pscChoices input").first().check();
    await page.locator("#cessationDate").fill("2026-11-20");
    await page.locator("#confirmationDate").fill("2026-11-21");
    await page.locator("#companyAuthCode").fill("SIMCS01");
    await page.getByRole("button", { name: cont }).click();

    await expect(page.locator("#statusMessagesContainer")).toContainText(refusal);
    await expect(page.locator("#formView")).toBeVisible();
    expect(filings).toHaveLength(0);
  });
}

test("the filing is signed on today's date in the UK, also in the hour after midnight in summer", async ({ page }) => {
  // 23:30 UTC on 10 June is 00:30 on 11 June in London.
  await page.clock.setFixedTime(new Date("2026-06-10T23:30:00Z"));
  const filings = [];
  await serveSite(page, { filings });
  await page.goto(`${SITE}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
  await expect(page.locator("#cessationDate")).toHaveAttribute("max", "2026-06-11");
  await page.locator("#companyNumber").fill("00000001");
  await page.getByRole("button", { name: "Look up the persons with significant control" }).click();
  await page.getByLabel("Eleanor Bramwell (Individual)").check();
  await page.locator("#cessationDate").fill("2026-06-11");
  await page.locator("#confirmationDate").fill("2026-06-11");
  await page.locator("#companyAuthCode").fill("SIMCS01");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "File with Companies House" }).click();
  await expect.poll(() => filings.length).toBe(1);
  expect(filings[0]).toMatchObject({ cessationDate: "2026-06-11", dateSigned: "2026-06-11" });
});

test("a refusal the route names by id shows in the page's language", async ({ page }) => {
  await serveSite(page, {
    filingAnswer: {
      status: 400,
      body: { message: "Invalid confirmationDate - must not be in the future", messageIds: ["ch.cease.future-confirmation"] },
    },
  });
  await page.goto(`${SITE}/cy/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
  await fillAndReview(page, {
    psc: `${CORPORATE_PSC} (Endid cyfreithiol neu berson cofrestradwy arall)`,
    lookUp: "Chwilio am y personau â rheolaeth arwyddocaol",
    cont: "Parhau",
  });
  await page.getByRole("button", { name: "Ffeilio gyda Thŷ’r Cwmnïau" }).click();

  await expect(page.locator("#filingResult")).toHaveText("Ni all y dyddiad cadarnhau fod ar ôl heddiw.");
});

test("a refusal the page has no words for shows the page's sentence, and the failure panel lists the route's message", async ({ page }) => {
  await serveSite(page, { filingAnswer: { status: 400, body: { message: "Missing companyName", messageIds: ["ch.other.unknown"] } } });
  await page.goto(`${SITE}/companies-house/ceasePsc.html`, { waitUntil: "networkidle" });
  await fillAndReview(page, {
    psc: "Eleanor Bramwell (Individual)",
    lookUp: "Look up the persons with significant control",
    cont: "Continue",
  });
  await page.getByRole("button", { name: "File with Companies House" }).click();

  await expect(page.locator("#filingResult")).toHaveText("The form was not filed. “What happened” above says why and what to do next.");
  await expect(page.locator('#failureDetail [data-part="errors"] li')).toHaveText(["Missing companyName"]);
  await expect(page.locator('#failureDetail [data-part="technical"]')).toHaveCount(0);
});

// Two current PSCs of one name, told apart only by the month and year of birth the register gives.
const NAMESAKES = [
  {
    name: "Owen Prys",
    nameElements: { forename: "Owen", surname: "Prys" },
    kind: "individual-person-with-significant-control",
    naturesOfControl: ["ownership-of-shares-25-to-50-percent"],
    notifiedOn: "2016-04-06",
    ceasedOn: null,
    dateOfBirth: { month: 6, year: 1985 },
  },
  {
    name: "Owen Prys",
    nameElements: { forename: "Owen", surname: "Prys" },
    kind: "individual-person-with-significant-control",
    naturesOfControl: ["ownership-of-shares-25-to-50-percent"],
    notifiedOn: "2019-09-01",
    ceasedOn: null,
    dateOfBirth: { month: 2, year: 1990 },
  },
];

test("two PSCs of one name and one month of birth are told apart by the date each was notified", async ({ page }) => {
  const twins = NAMESAKES.map((psc) => ({ ...psc, dateOfBirth: { month: 6, year: 1985 } }));
  await serveSite(page, { filings: [], pscs: twins });
  await page.goto(`${SITE}/companies-house/ceasePsc.html?companyNumber=00000001`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Look up the persons with significant control" }).click();
  await expect(page.locator("#pscChoices label")).toHaveText([
    "Owen Prys, born June 1985, notified 6 April 2016 (Individual)",
    "Owen Prys, born June 1985, notified 1 September 2019 (Individual)",
  ]);
});

test("two PSCs of one name are told apart by month and year of birth, and a link naming that name chooses neither", async ({ page }) => {
  const filings = [];
  await serveSite(page, { filings, pscs: NAMESAKES });
  await page.goto(`${SITE}/companies-house/ceasePsc.html?companyNumber=00000001&pscName=Owen%20Prys`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Look up the persons with significant control" }).click();
  await expect(page.locator("#pscChoices label")).toHaveText([
    "Owen Prys, born June 1985 (Individual)",
    "Owen Prys, born February 1990 (Individual)",
  ]);
  await expect(page.locator('#pscChoices input[name="psc"]:checked')).toHaveCount(0);
  await page.getByLabel("Owen Prys, born February 1990 (Individual)").check();
  await page.locator("#cessationDate").fill("2026-11-01");
  await page.locator("#confirmationDate").fill("2026-11-03");
  await page.locator("#companyAuthCode").fill("SIMCS01");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#reviewList")).toContainText("Owen Prys, born February 1990 (Individual)");
  await page.getByRole("button", { name: "File with Companies House" }).click();
  await expect.poll(() => filings.length).toBe(1);
  expect(filings[0]).toMatchObject({ surname: "Prys", dobMonth: 2, dobYear: 1990 });
});

test("three PSCs of one name, two born in the same month, are told apart by the date Companies House was notified", async ({ page }) => {
  const [first, second] = NAMESAKES;
  const sameMonth = { ...second, dateOfBirth: first.dateOfBirth, notifiedOn: "2021-03-15" };
  await serveSite(page, { filings: [], pscs: [...NAMESAKES, sameMonth] });
  await page.goto(`${SITE}/companies-house/ceasePsc.html?companyNumber=00000001`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Look up the persons with significant control" }).click();
  await expect(page.locator("#pscChoices label")).toHaveText([
    "Owen Prys, born June 1985, notified 6 April 2016 (Individual)",
    "Owen Prys, born February 1990 (Individual)",
    "Owen Prys, born June 1985, notified 15 March 2021 (Individual)",
  ]);
});
