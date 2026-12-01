// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatWaysToPay.browser.test.js
//
// The VAT ways-to-pay panel over the real widget, links module, page chrome, Welsh text and
// catalogue, mounted on a host page: pay now (the start route, the journey kept for the back page,
// the browser sent to HMRC), Direct Debit in place of the button, an amount of 0, bank transfer with
// copy buttons, the due date and GOV.UK links, the readback of each status, the test scenario under
// developer options, Welsh, and no panel where the catalogue does not list the activity. The payment
// routes are stubbed; the start and status calls carry the ID token in the Authorization header,
// which the routes' JWT authorizer reads.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { HMRC_VAT_BANK_DETAILS, VAT_PAYMENT_LINKS } from "../public/lib/vat-payment-links.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BASE = "http://localhost:3000";
const VRN = "123456789";
const JOURNEY = "6f9a1c2e-4b3d-4e5f-8a7b-9c0d1e2f3a4b";
const HMRC_PAGE = "https://www.tax.service.gov.uk/pay/vat/simulated-journey";
const ID_TOKEN = "header.id-token-payload.signature";

const CONTENT_TYPES = { ".js": "application/javascript", ".css": "text/css", ".toml": "text/x-toml" };

function hostPage(language) {
  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="/submit.css" />
  </head>
  <body>
    <main>
      <div id="status"></div>
      <div id="panel"></div>
    </main>
    ${language === "cy" ? '<script src="/lib/welsh-text.js"></script>' : ""}
    <script src="/widgets/page-chrome.js"></script>
    <script src="/lib/toml-parser.js"></script>
    <script src="/lib/money-format.js"></script>
    <script>
      localStorage.setItem("cognitoIdToken", "${ID_TOKEN}");
      window.getGovClientHeaders = async () => ({ "Gov-Client-Device-ID": "device-1" });
      window.readHmrcAccount = async () => "synthetic";
    </script>
    <script type="module" src="/lib/services/api-client.js"></script>
  </body>
</html>`;
}

// The host page and the site's files, with the payment routes answered by startAnswer and
// statusAnswer; requests records each payment request with its headers and body.
async function serveSite(page, { language = "en", environment = "ci", startAnswer, statusAnswer, requests = [] } = {}) {
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "text/html", body: "<p>HMRC</p>" });
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === "/host.html") return route.fulfill({ status: 200, contentType: "text/html", body: hostPage(language) });
    if (pathname === "/submit.environment-name.txt") return route.fulfill({ status: 200, contentType: "text/plain", body: environment });
    if (/^\/api\/v1\/hmrc\/(vat|itsa)\/payment/.test(pathname)) {
      requests.push({ method: request.method(), pathname, headers: request.headers(), body: request.postDataJSON?.() ?? null });
      const answer = request.method() === "POST" ? startAnswer : statusAnswer;
      return route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.body) });
    }
    if (pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    const filePath = path.join(PUBLIC_ROOT, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    }
    return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
  });
  await page.goto(`${BASE}/host.html`, { waitUntil: "load" });
}

async function renderPanel(page, options) {
  return page.evaluate(async (panelOptions) => {
    const widget = await import("/widgets/vat-ways-to-pay.js");
    return widget.renderWaysToPay(document.getElementById("panel"), panelOptions);
  }, options);
}

async function readBack(page, taxRegime = "Vat") {
  return page.evaluate(async (regime) => {
    const widget = await import("/widgets/vat-ways-to-pay.js");
    return widget.readBackPayment(document.getElementById("status"), { taxRegime: regime });
  }, taxRegime);
}

const DUE = { taxRegime: "Vat", reference: VRN, amountInPence: 123456, dueDate: "2027-02-07", backPath: "hmrc/vat/vatLiabilities.html" };

test.describe("The VAT ways-to-pay panel", () => {
  test("shows the four ways in order, with the amount, the bank details, Direct Debit and the due date", async ({ page }) => {
    await serveSite(page);
    expect(await renderPanel(page, DUE)).toBe(true);
    const panel = page.locator("#panel .vat-ways-to-pay");
    await expect(panel.locator("h3")).toHaveText([
      "Pay now through HMRC",
      "Pay by bank transfer",
      "Pay by Direct Debit",
      "Due date and help",
    ]);
    await expect(panel.locator(".vat-ways-to-pay-now")).toContainText("Pay £1,234.56 on HMRC's own pages");
    await expect(panel.locator(".vat-ways-to-pay-payee")).toHaveCount(0);
    await expect(panel.locator(".vat-ways-to-pay-value")).toHaveText([
      HMRC_VAT_BANK_DETAILS.accountName,
      HMRC_VAT_BANK_DETAILS.sortCode,
      HMRC_VAT_BANK_DETAILS.accountNumber,
      VRN,
    ]);
    await expect(panel.locator(".vat-ways-to-pay-direct-debit")).toContainText("at least 3 working days before you send your VAT return");
    await expect(panel.locator(".vat-ways-to-pay-due")).toHaveText("HMRC must receive this payment by 7 February 2027.");
    const links = panel.locator("a");
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute("target", "_blank");
      expect(await link.getAttribute("href")).toMatch(/^https:\/\/www\.gov\.uk\//);
    }
    await expect(panel.locator(".vat-ways-to-pay-links a")).toHaveText([
      "Pay your VAT bill",
      "VAT payment deadline calculator",
      "How late payment penalties work",
      "Late payment interest",
    ]);
    await expect(panel.locator(".vat-ways-to-pay-scenario")).toHaveCount(0);
  });

  test("pay now starts HMRC's journey with the VRN, the amount and the back page, keeps the journey and goes to HMRC", async ({ page }) => {
    const requests = [];
    await serveSite(page, {
      requests,
      startAnswer: { status: 201, body: { redirectURL: HMRC_PAGE, clientJourneyId: JOURNEY } },
    });
    await renderPanel(page, DUE);
    await Promise.all([page.waitForURL(HMRC_PAGE), page.locator(".vat-ways-to-pay-button").click()]);

    expect(requests).toHaveLength(1);
    expect(requests[0].body).toEqual({ vrn: VRN, amountInPence: 123456, backPath: "hmrc/vat/vatLiabilities.html" });
    expect(requests[0].headers["gov-client-device-id"]).toBe("device-1");
    expect(requests[0].headers.hmrcaccount).toBe("synthetic");
    expect(requests[0].headers.authorization).toBe(`Bearer ${ID_TOKEN}`);
    expect(requests[0].headers["x-authorization"]).toBeUndefined();
    expect(requests[0].headers["gov-test-scenario"]).toBeUndefined();
    await page.goto(`${BASE}/host.html`);
    expect(await page.evaluate(() => sessionStorage.getItem("vatPaymentJourney"))).toBe(JSON.stringify({ clientJourneyId: JOURNEY }));
  });

  test("with an amount of 0 says the customer types the amount on HMRC's page, and sends 0", async ({ page }) => {
    const requests = [];
    await serveSite(page, { requests, startAnswer: { status: 201, body: { redirectURL: HMRC_PAGE, clientJourneyId: JOURNEY } } });
    await renderPanel(page, { ...DUE, amountInPence: 0, dueDate: undefined });
    await expect(page.locator(".vat-ways-to-pay-now")).toContainText("You type the amount there.");
    await expect(page.locator(".vat-ways-to-pay-due")).toHaveCount(0);
    await Promise.all([page.waitForURL(HMRC_PAGE), page.locator(".vat-ways-to-pay-button").click()]);
    expect(requests[0].body.amountInPence).toBe(0);
  });

  test("says HMRC collects by Direct Debit in place of the pay now button", async ({ page }) => {
    await serveSite(page);
    await renderPanel(page, { ...DUE, directDebit: true });
    await expect(page.locator(".vat-ways-to-pay-button")).toHaveCount(0);
    await expect(page.locator(".vat-ways-to-pay-direct-debit-note")).toHaveText(
      "HMRC collects this VAT by Direct Debit, so you do not need to pay it again here.",
    );
    await expect(page.locator(".vat-ways-to-pay-bank")).toBeVisible();
  });

  test("says the payment could not start, and leaves the button to try again, when the route fails", async ({ page }) => {
    await serveSite(page, { startAnswer: { status: 502, body: { message: "HMRC could not start the payment" } } });
    await renderPanel(page, DUE);
    await page.locator(".vat-ways-to-pay-button").click();
    await expect(page.locator(".vat-ways-to-pay-problem")).toHaveText(
      "HMRC could not start the payment. Try again, or pay by bank transfer with the details below.",
    );
    await expect(page.locator(".vat-ways-to-pay-button")).toBeEnabled();
    expect(await page.evaluate(() => sessionStorage.getItem("vatPaymentJourney"))).toBeNull();
  });

  test("sends the chosen test scenario when developer options are on", async ({ page }) => {
    const requests = [];
    await serveSite(page, { requests, startAnswer: { status: 201, body: { redirectURL: HMRC_PAGE, clientJourneyId: JOURNEY } } });
    await page.evaluate(() => sessionStorage.setItem("showDeveloperOptions", "true"));
    await renderPanel(page, DUE);
    await page.locator(".vat-ways-to-pay-scenario").selectOption("FAILED");
    await Promise.all([page.waitForURL(HMRC_PAGE), page.locator(".vat-ways-to-pay-button").click()]);
    expect(requests[0].headers["gov-test-scenario"]).toBe("FAILED");
    await page.goto(`${BASE}/host.html`);
    expect(JSON.parse(await page.evaluate(() => sessionStorage.getItem("vatPaymentJourney")))).toEqual({
      clientJourneyId: JOURNEY,
      testScenario: "FAILED",
    });
  });

  test("sends the Welsh back page from a Welsh page, and reads in Welsh", async ({ page }) => {
    const requests = [];
    await serveSite(page, {
      language: "cy",
      requests,
      startAnswer: { status: 201, body: { redirectURL: HMRC_PAGE, clientJourneyId: JOURNEY } },
    });
    await renderPanel(page, DUE);
    await expect(page.locator(".vat-ways-to-pay h3")).toHaveText([
      "Talu nawr drwy CThEF",
      "Talu drwy drosglwyddiad banc",
      "Talu drwy Ddebyd Uniongyrchol",
      "Dyddiad dyledus a help",
    ]);
    await expect(page.locator(".vat-ways-to-pay-due")).toHaveText("Rhaid i CThEF gael y taliad hwn erbyn 7 Chwefror 2027.");
    await Promise.all([page.waitForURL(HMRC_PAGE), page.locator(".vat-ways-to-pay-button").click()]);
    expect(requests[0].body.backPath).toBe("cy/hmrc/vat/vatLiabilities.html");
  });

  test("renders nothing where the catalogue does not list the activity", async ({ page }) => {
    await serveSite(page, { environment: "prod" });
    expect(await renderPanel(page, DUE)).toBe(false);
    await expect(page.locator("#panel")).toBeEmpty();
  });

  test("lays out at phone width without sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await serveSite(page);
    await renderPanel(page, DUE);
    await expect(page.locator(".vat-ways-to-pay")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
    fs.mkdirSync(path.join(process.cwd(), "target/pay-panel"), { recursive: true });
    await page.screenshot({ path: path.join(process.cwd(), "target/pay-panel/ways-to-pay-390.png"), fullPage: true });
  });

  test("keeps every GOV.UK link and the bank details in the links module", async ({ page }) => {
    await serveSite(page);
    await renderPanel(page, DUE);
    const hrefs = await page.locator(".vat-ways-to-pay a").evaluateAll((anchors) => anchors.map((anchor) => anchor.href));
    const known = Object.values(VAT_PAYMENT_LINKS).map((link) => link.href);
    for (const href of hrefs) expect(known).toContain(href);
    expect(HMRC_VAT_BANK_DETAILS).toEqual({
      accountName: "HMRC VAT",
      sortCode: "08 32 00",
      accountNumber: "11963155",
      source: "https://www.gov.uk/pay-vat/pay-using-another-payment-method",
    });
  });
});

test.describe("The panel's copy buttons and layout", () => {
  test("copies the payee name with its space, and the sort code, account number and reference without spaces", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await serveSite(page);
    await renderPanel(page, DUE);
    const copied = [];
    for (const button of await page.locator(".vat-ways-to-pay-copy").all()) {
      await button.click();
      await expect(button).toHaveText("Copied");
      copied.push(await page.evaluate(() => navigator.clipboard.readText()));
    }
    expect(copied).toEqual(["HMRC VAT", "083200", "11963155", VRN]);
  });

  test("lays out each detail beside its copy button and spaces the sections from the stylesheet", async ({ page }) => {
    await serveSite(page);
    await renderPanel(page, DUE);
    const detail = page.locator(".vat-ways-to-pay-detail dd").first();
    expect(await detail.evaluate((node) => getComputedStyle(node).display)).toBe("flex");
    expect(await detail.getAttribute("style")).toBeNull();
    const section = page.locator(".vat-ways-to-pay section").first();
    expect(await section.evaluate((node) => getComputedStyle(node).marginBottom)).toBe("24px");
    expect(await section.getAttribute("style")).toBeNull();
  });
});

test.describe("The readback on the payment's back page", () => {
  const cases = [
    ["Completed", { paymentStatus: "Completed", amountInPence: 123456 }, "Paid £1,234.56.", null],
    ["Failed", { paymentStatus: "Failed", amountInPence: 0 }, "Payment failed. You can pay again.", null],
    ["InProgress", { paymentStatus: "InProgress", amountInPence: 0 }, "Payment in progress. HMRC has not finished taking it yet.", JOURNEY],
  ];
  for (const [name, body, text, kept] of cases) {
    test(`shows the ${name} status, and keeps the journey only while it is in progress`, async ({ page }) => {
      const requests = [];
      await serveSite(page, { requests, statusAnswer: { status: 200, body: { clientJourneyId: JOURNEY, taxRegime: "Vat", ...body } } });
      await page.evaluate((id) => sessionStorage.setItem("vatPaymentJourney", JSON.stringify({ clientJourneyId: id })), JOURNEY);

      expect(await readBack(page)).toBe(name);
      await expect(page.locator("#status .vat-ways-to-pay-status")).toHaveText(text);
      expect(requests.map((request) => request.pathname)).toEqual([`/api/v1/hmrc/vat/payment/${JOURNEY}`]);
      expect(requests[0].headers["gov-client-device-id"]).toBe("device-1");
      expect(requests[0].headers.authorization).toBe(`Bearer ${ID_TOKEN}`);
      const journey = await page.evaluate(() => sessionStorage.getItem("vatPaymentJourney"));
      expect(journey && JSON.parse(journey).clientJourneyId).toBe(kept ?? null);
    });
  }

  test("sends the test scenario the journey started with on the status read, as HMRC's sandbox keeps no journey", async ({ page }) => {
    const requests = [];
    await serveSite(page, {
      requests,
      statusAnswer: { status: 200, body: { clientJourneyId: JOURNEY, taxRegime: "Vat", paymentStatus: "Failed" } },
    });
    await page.evaluate(
      (id) => sessionStorage.setItem("vatPaymentJourney", JSON.stringify({ clientJourneyId: id, testScenario: "FAILED" })),
      JOURNEY,
    );

    expect(await readBack(page)).toBe("Failed");
    expect(requests[0].headers["gov-test-scenario"]).toBe("FAILED");
  });

  test("says a completed payment is paid, with no amount, when HMRC gives none", async ({ page }) => {
    await serveSite(page, {
      statusAnswer: { status: 200, body: { clientJourneyId: JOURNEY, taxRegime: "Vat", paymentStatus: "Completed" } },
    });
    await page.evaluate((id) => sessionStorage.setItem("vatPaymentJourney", JSON.stringify({ clientJourneyId: id })), JOURNEY);
    expect(await readBack(page)).toBe("Completed");
    await expect(page.locator("#status")).toHaveText("Paid.");
  });

  test("asks nothing when no payment was started", async ({ page }) => {
    const requests = [];
    await serveSite(page, { requests });
    expect(await readBack(page)).toBeNull();
    expect(requests).toEqual([]);
    await expect(page.locator("#status")).toBeEmpty();
  });

  test("forgets a journey HMRC has no record of, and shows nothing", async ({ page }) => {
    await serveSite(page, { statusAnswer: { status: 404, body: { message: "HMRC has no record of this payment" } } });
    await page.evaluate((id) => sessionStorage.setItem("vatPaymentJourney", JSON.stringify({ clientJourneyId: id })), JOURNEY);
    expect(await readBack(page)).toBeNull();
    await expect(page.locator("#status")).toBeEmpty();
    expect(await page.evaluate(() => sessionStorage.getItem("vatPaymentJourney"))).toBeNull();
  });

  test("says the status could not be read when the route fails, and keeps the journey", async ({ page }) => {
    await serveSite(page, { statusAnswer: { status: 502, body: { message: "HMRC could not say how the payment stands" } } });
    await page.evaluate((id) => sessionStorage.setItem("vatPaymentJourney", JSON.stringify({ clientJourneyId: id })), JOURNEY);
    expect(await readBack(page)).toBeNull();
    await expect(page.locator("#status")).toHaveText("Submit could not read how your payment stands from HMRC. Try again later.");
    expect(await page.evaluate(() => sessionStorage.getItem("vatPaymentJourney"))).not.toBeNull();
  });

  test("reads the status in Welsh on a Welsh page", async ({ page }) => {
    await serveSite(page, {
      language: "cy",
      statusAnswer: { status: 200, body: { clientJourneyId: JOURNEY, taxRegime: "Vat", paymentStatus: "Completed", amountInPence: 5000 } },
    });
    await page.evaluate((id) => sessionStorage.setItem("vatPaymentJourney", JSON.stringify({ clientJourneyId: id })), JOURNEY);
    await readBack(page);
    await expect(page.locator("#status")).toHaveText(/^Wedi talu £50\.00\.$/);
  });
});

const UTR = "1234567890";
const SA_DUE = {
  taxRegime: "SelfAssessment",
  reference: UTR,
  amountInPence: 250000,
  dueDate: "2027-01-31",
  backPath: "hmrc/itsa/account.html",
};

test.describe("The Self Assessment ways-to-pay panel", () => {
  test("shows the four ways with HMRC's Self Assessment bank details, the UTR and K as the reference, and GOV.UK's pages", async ({
    page,
  }) => {
    await serveSite(page);
    expect(await renderPanel(page, SA_DUE)).toBe(true);
    const panel = page.locator("#panel .vat-ways-to-pay");
    await expect(panel.locator("h3")).toHaveText([
      "Pay now through HMRC",
      "Pay by bank transfer",
      "Pay by Direct Debit",
      "Due date and help",
    ]);
    await expect(panel.locator(".vat-ways-to-pay-now")).toContainText("Pay £2,500.00 on HMRC's own pages");
    await expect(panel.locator(".vat-ways-to-pay-payee")).toHaveText(
      `This pays the Self Assessment bill of Unique Taxpayer Reference ${UTR}. Check that it is the reference of the person the bill is for.`,
    );
    await expect(panel.locator(".vat-ways-to-pay-now button")).toBeVisible();
    await expect(panel.locator(".vat-ways-to-pay-bank")).toContainText("Unique Taxpayer Reference followed by the letter K");
    await expect(panel.locator(".vat-ways-to-pay-value")).toHaveText([
      "HMRC Cumbernauld",
      "08 32 10",
      "12001039",
      "HMRC Shipley",
      "08 32 10",
      "12001020",
      `${UTR}K`,
    ]);
    await expect(panel.locator(".vat-ways-to-pay-bank-note")).toHaveText([
      "Your bill will tell you which bank account to pay into. If you do not have a bill, or you\u2019re not sure, you can pay into either account.",
      "If you use the wrong reference number your payment may be delayed or used to pay a different tax bill that you owe.",
    ]);
    await expect(panel.locator(".vat-ways-to-pay-bank a")).toHaveAttribute(
      "href",
      "https://www.gov.uk/pay-self-assessment-tax-bill/bank-details",
    );
    await expect(panel.locator(".vat-ways-to-pay-direct-debit")).toContainText("Allow 5 working days the first time");
    await expect(panel.locator(".vat-ways-to-pay-direct-debit a")).toHaveText([
      "Set up a Direct Debit for Self Assessment on GOV.UK",
      "Pay weekly or monthly",
    ]);
    await expect(panel.locator(".vat-ways-to-pay-help .vat-ways-to-pay-links a")).toHaveText([
      "Pay your Self Assessment tax bill",
      "Through your tax code",
    ]);
    await expect(panel.locator(".vat-ways-to-pay-due")).toHaveText("HMRC must receive this payment by 31 January 2027.");
  });

  test("pay now starts HMRC's journey with the UTR on the Self Assessment route and keeps the journey under its own key", async ({
    page,
  }) => {
    const requests = [];
    await serveSite(page, { requests, startAnswer: { status: 201, body: { redirectURL: HMRC_PAGE, clientJourneyId: JOURNEY } } });
    await renderPanel(page, SA_DUE);
    await Promise.all([page.waitForURL(HMRC_PAGE), page.locator(".vat-ways-to-pay-button").click()]);

    expect(requests.map((request) => `${request.method} ${request.pathname}`)).toEqual(["POST /api/v1/hmrc/itsa/payment"]);
    expect(requests[0].body).toEqual({ utr: UTR, amountInPence: 250000, backPath: "hmrc/itsa/account.html" });
    await page.goto(`${BASE}/host.html`);
    expect(await page.evaluate(() => sessionStorage.getItem("itsaPaymentJourney"))).toBe(JSON.stringify({ clientJourneyId: JOURNEY }));
    expect(await page.evaluate(() => sessionStorage.getItem("vatPaymentJourney"))).toBeNull();
  });

  test("renders nothing where the catalogue does not list the itsa-payment activity", async ({ page }) => {
    await serveSite(page, { environment: "prod" });
    expect(await renderPanel(page, SA_DUE)).toBe(false);
    await expect(page.locator("#panel")).toBeEmpty();
  });

  const saCases = [
    ["Completed", { paymentStatus: "Completed", amountInPence: 250000 }, "Paid £2,500.00.", null],
    ["Failed", { paymentStatus: "Failed", amountInPence: 0 }, "Payment failed. You can pay again.", null],
    ["InProgress", { paymentStatus: "InProgress", amountInPence: 0 }, "Payment in progress. HMRC has not finished taking it yet.", JOURNEY],
  ];
  for (const [name, body, text, kept] of saCases) {
    test(`reads back the ${name} status from the Self Assessment status route`, async ({ page }) => {
      const requests = [];
      await serveSite(page, {
        requests,
        statusAnswer: { status: 200, body: { clientJourneyId: JOURNEY, taxRegime: "SelfAssessment", ...body } },
      });
      await page.evaluate((id) => sessionStorage.setItem("itsaPaymentJourney", JSON.stringify({ clientJourneyId: id })), JOURNEY);

      expect(await readBack(page, "SelfAssessment")).toBe(name);
      await expect(page.locator("#status .vat-ways-to-pay-status")).toHaveText(text);
      expect(requests.map((request) => request.pathname)).toEqual([`/api/v1/hmrc/itsa/payment/${JOURNEY}`]);
      const journey = await page.evaluate(() => sessionStorage.getItem("itsaPaymentJourney"));
      expect(journey && JSON.parse(journey).clientJourneyId).toBe(kept ?? null);
    });
  }

  test("a VAT back page does not read a Self Assessment journey", async ({ page }) => {
    const requests = [];
    await serveSite(page, { requests });
    await page.evaluate((id) => sessionStorage.setItem("itsaPaymentJourney", JSON.stringify({ clientJourneyId: id })), JOURNEY);

    expect(await readBack(page, "Vat")).toBeNull();
    expect(requests).toEqual([]);
  });
});
