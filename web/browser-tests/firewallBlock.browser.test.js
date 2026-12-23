// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/firewallBlock.browser.test.js
// A filing that the site's firewall refuses. The network answers with the firewall's own HTML 403, and each filing page
// shows one message: why the site refused it, that nothing was filed, where the answers are, and support with the
// firewall's reference. It offers no bundle and no other try.

import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { test, expect } from "@playwright/test";
import { extractAndValidateCtReturnParameters, buildCtReturnDocuments } from "@app/services/hmrcCtReturnRequest.js";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";

const BOOK_DIRECTORY = path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd");
const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/firewall-block");
const REFERENCE = "cf-reference-1";
const REGISTERED_OFFICE = { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" };
const COMPANY = {
  companyNumber: "00000007",
  companyName: "Precision Code Ltd",
  dateOfCreation: "2019-04-01",
  companyStatus: "active",
  companyType: "ltd",
  jurisdiction: "england-wales",
  registeredOffice: REGISTERED_OFFICE,
};

function previewOf(request) {
  const returnRequest = extractAndValidateCtReturnParameters({ body: request.postData() }, [], {
    requireGatewayCredentials: false,
    requireReviewedBoxes: false,
    requireLongPeriod: false,
  });
  returnRequest.accounts.registeredOffice ??= REGISTERED_OFFICE;
  const { irEnvelopeXml, ...documents } = buildCtReturnDocuments(returnRequest);
  return { ct600Xml: irEnvelopeXml, ...documents };
}

function apiAnswer(url, request) {
  if (url.pathname === "/api/v1/bundle") return { bundles: [{ bundleId: "resident-ltd", allocated: true }], tokensRemaining: 5 };
  if (url.pathname.startsWith("/api/v1/companies-house/company/")) return COMPANY;
  if (url.pathname === "/api/v1/hmrc/ct/return/preview") return previewOf(request);
  return undefined;
}

async function openPage(page, pagePath, blockedPath) {
  await serveRealSite(page, { signedIn: true, apiHandler: apiAnswer });
  await page.route(`**${blockedPath}`, (route) =>
    route.fulfill({
      status: 403,
      contentType: "text/html",
      headers: { "x-amz-cf-id": REFERENCE },
      body: "<html><body><h1>403 ERROR</h1>Request blocked.</body></html>",
    }),
  );
  await page.goto(`${SITE_ORIGIN}/${pagePath}`, { waitUntil: "networkidle" });
  await declineConsent(page);
}

async function expectOneMessage(page, { sent, answers }, name) {
  const panel = page.locator("#failureDetail");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("data-kind", "blocked");
  await expect(panel).toHaveAttribute("role", "alert");
  await expect(panel.locator("[data-part=sent]")).toHaveText(sent);
  await expect(panel.locator("[data-part=answers]")).toHaveText(answers);
  await expect(panel.locator("[data-part=kind]")).toHaveText("The site refused this request because of its size or its content.");
  await expect(panel.locator("[data-part=next] a")).toHaveText("Write to support");
  await expect(panel.locator("[data-part=next] a")).toHaveAttribute("href", "/help.html");
  await expect(panel.locator("[data-part=next]")).toContainText(REFERENCE);
  await expect(panel.locator("[data-part=technical]")).toHaveCount(0);
  await expect(page.locator("#statusMessagesContainer")).toBeEmpty();
  await expect(panel).not.toContainText(/bundle|try again/i);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${width}.png`) });
  }
}

test("a joint filing: the accounts and the return did not go, and nothing was filed", async ({ page }) => {
  await openPage(page, "companies-house/fileCompanyTaxReturn.html", "/api/v1/companies-house/accounts");
  await page.locator("#companyNumber").fill(COMPANY.companyNumber);
  await page.locator("#companyLookupBtn").click();
  await expect(page.locator("#formView")).toBeVisible();
  const zip = new JSZip();
  for (const name of ["book.toml", "lines.jsonl"]) zip.file(name, fs.readFileSync(path.join(BOOK_DIRECTORY, name)));
  await page.locator("#booksImportFile").setInputFiles({
    name: "precision-code.diya-gl.zip",
    mimeType: "application/zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60_000 });
  await page.locator("#regimeSmall").check();
  await page.locator("#utr").fill("8596148860");
  await page.locator("#directorDateApproved").fill("2026-09-15");
  for (const id of [
    "statementSection477Exemption",
    "statementMembersNotRequiredAudit",
    "statementDirectorsResponsibilities",
    "statementSmallCompaniesRegime",
    "goingConcernBasisYes",
    "declarationAccepted",
    "sendToBoth",
  ]) {
    await page.locator(`#${id}`).check();
  }
  // The page saves the answers a moment after the last one.
  await expect.poll(() => page.evaluate(() => Object.values(localStorage).some((value) => value.includes("8596148860")))).toBe(true);
  await page.locator("#previewBtn").click();
  await expect(page.locator("#previewView")).toBeVisible();
  await page.locator("#companyAuthCode").fill("ABC123");
  await page.locator("#gatewayUserId").fill("gateway-user");
  await page.locator("#gatewayPassword").fill("gateway-password");
  await page.locator("#submitReturnBtn").click();

  await expectOneMessage(
    page,
    {
      sent: "The accounts did not reach Companies House and the return did not reach HMRC. Nothing was filed.",
      answers: /^Your answers are still in this form and saved in this browser until \d{1,2} [A-Z][a-z]+ \d{4}\.$/,
    },
    "joint-filing",
  );
});

for (const [name, pageName] of [
  ["small-company", "fileSmallCompanyAccounts"],
  ["micro-entity", "fileMicroEntityAccounts"],
]) {
  test(`the ${name} accounts: nothing was filed and the answers are in the form`, async ({ page }) => {
    await openPage(page, `companies-house/${pageName}.html`, "/api/v1/companies-house/accounts");
    await page.evaluate(() => {
      document.getElementById("companyAuthCode").value = "ABC123";
      window.buildAccountsPayload = () => ({});
      // eslint-disable-next-line no-undef -- the page's own filing step
      handleSubmitFiling();
    });
    await expectOneMessage(
      page,
      { sent: "Companies House did not take the accounts, and nothing was filed.", answers: "Your answers are still in this form." },
      name,
    );
  });
}

test("a Companies House form: nothing was filed", async ({ page }) => {
  await openPage(page, "companies-house/ceasePsc.html", "/api/v1/companies-house/psc-cessation");
  await page.evaluate(() => {
    const result = document.createElement("div");
    document.querySelector("main").append(result);
    return window.companiesHouseFormPage.fileAndShowOutcome({ kind: "psc-cessation", form: {}, result, headers: {}, filed: {} });
  });
  await expectOneMessage(
    page,
    { sent: "Companies House holds no submission of this form. Nothing was filed.", answers: "Your answers are still in this form." },
    "form",
  );
});

test("an Income Tax update: HMRC has not got it", async ({ page }) => {
  await openPage(page, "hmrc/itsa/foreignPropertyPeriod.html", "/api/v1/hmrc/itsa/foreign-property/period");
  await page.evaluate(() =>
    window
      .fileWithHmrc(
        { sending: "Sending", notSent: "HMRC has not got the quarterly update.", answers: "Your figures are still in the form." },
        () => window.postForeignPropertyPeriod({ nino: "AB123456C" }, "grant"),
      )
      .catch(() => {}),
  );
  await expectOneMessage(
    page,
    { sent: "HMRC has not got the quarterly update.", answers: "Your figures are still in the form." },
    "income-tax",
  );
});

test("a VAT return: HMRC did not take it", async ({ page }) => {
  await openPage(page, "hmrc/vat/submitVat.html", "/api/v1/hmrc/vat/return");
  await page.evaluate(async () => {
    const error = await window.submitVat("123456789", {}, "grant").catch((caught) => caught);
    window.showFailure(error, "Could not submit the VAT return");
    // eslint-disable-next-line no-undef -- the page's own words for what was sent
    window.vatFilingFailure.show(error, returnSentText(error));
  });
  await expectOneMessage(
    page,
    {
      sent: "HMRC did not take the return. Nothing was filed.",
      answers: "Your answers are still in this form and saved in this browser until you close the tab.",
    },
    "vat-return",
  );
});

test("the Welsh page says it in Welsh", async ({ page }) => {
  await openPage(page, "cy/companies-house/fileSmallCompanyAccounts.html", "/api/v1/companies-house/accounts");
  await page.evaluate(() => {
    document.getElementById("companyAuthCode").value = "ABC123";
    window.buildAccountsPayload = () => ({});
    // eslint-disable-next-line no-undef -- the page's own filing step
    handleSubmitFiling();
  });
  const panel = page.locator("#failureDetail");
  await expect(panel.locator("[data-part=sent]")).toHaveText("Ni chymerodd Tŷ’r Cwmnïau y cyfrifon, ac ni ffeiliwyd dim.");
  await expect(panel.locator("[data-part=kind]")).toHaveText("Gwrthododd y wefan y cais hwn oherwydd ei faint neu ei gynnwys.");
  await expect(panel.locator("[data-part=next] a")).toHaveText("Ysgrifennwch at y tîm cymorth");
  await expect(panel.locator("[data-part=next]")).toContainText(REFERENCE);
  await expect(page.locator("#statusMessagesContainer")).toBeEmpty();
});
