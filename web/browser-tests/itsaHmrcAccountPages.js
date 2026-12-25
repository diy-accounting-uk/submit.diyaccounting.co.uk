// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaHmrcAccountPages.js
// The Income Tax pages use the HMRC account the signed-in user's bundles choose. sessionStorage can
// hold another tab's account until the bundle read answers, so a page waits for that read before it
// shows the synthetic indicator, names the account on a request or starts the HMRC sign-in, and no
// page removes the account on a cancel or a failed request. This module lists those pages and opens one.

import fs from "fs";
import path from "path";
import { putRecordsFigures } from "./hmrcFieldTableAssets.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");

export const LIVE_HOST = "api.service.hmrc.gov.uk";

export const SANDBOX_HOST = "test-api.service.hmrc.gov.uk";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

// The pages that hold a request while the reader signs in to HMRC, by the form that sends it and the
// sessionStorage key that holds it.
export const REQUEST_PAGES = [
  { page: "businessDetails.html", form: "itsaBusinessDetailsForm", pendingKey: "pendingBusinessDetailsRequest" },
  { page: "obligations.html", form: "itsaObligationsForm", pendingKey: "pendingObligationsRequest" },
  { page: "selfEmploymentPeriod.html", form: "itsaSelfEmploymentPeriodForm", pendingKey: "pendingSelfEmploymentPeriodRequest" },
  {
    page: "selfEmploymentPeriodAmend.html",
    form: "itsaSelfEmploymentPeriodAmendForm",
    pendingKey: "pendingSelfEmploymentPeriodAmendRequest",
  },
  { page: "selfEmploymentPeriodView.html", form: "itsaSelfEmploymentPeriodViewForm", pendingKey: "pendingSelfEmploymentPeriodViewRequest" },
  { page: "selfEmploymentPeriods.html", form: "itsaSelfEmploymentPeriodsForm", pendingKey: "pendingSelfEmploymentPeriodsRequest" },
  { page: "ukPropertyPeriod.html", form: "itsaUkPropertyPeriodForm", pendingKey: "pendingUkPropertyPeriodRequest" },
  { page: "ukPropertyPeriodAmend.html", form: "itsaUkPropertyPeriodAmendForm", pendingKey: "pendingUkPropertyPeriodAmendRequest" },
  { page: "ukPropertyPeriodView.html", form: "itsaUkPropertyPeriodViewForm", pendingKey: "pendingUkPropertyPeriodViewRequest" },
  { page: "ukPropertyPeriods.html", form: "itsaUkPropertyPeriodsForm", pendingKey: "pendingUkPropertyPeriodsRequest" },
];

export const PENDING_REQUEST = {
  nino: "AA123456A",
  businessId: "XAIS12345678901",
  taxYear: "2025-26",
  periodId: "2025-04-06_2025-07-05",
  submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
  fromDate: "2025-04-06",
  toDate: "2025-07-05",
  amendData: {},
};

// The bundle read answers after the page's own scripts have run, as on a deployed site, so a page
// that reads the account before that answer is seen reading the stale one.
const answerLate = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// storedAccount is what sessionStorage holds when the page opens: null for a new tab. A
// bundleAnswerMs of null is a bundle read that never answers. hmrcAnswer is the status every HMRC
// call answers with. pending is a request held from before an HMRC sign-in, which the page resumes.
// hmrcHost is the HMRC service a live account's calls go to: the live API, or the test API as on ci.
// setSyntheticBundle changes what the bundle read answers, so a test can change the bundles and
// dispatch bundle-changed.
export async function openItsaPage(
  page,
  pageName,
  {
    synthetic,
    storedAccount = synthetic ? "synthetic" : null,
    bundleAnswerMs = 1500,
    hmrcAnswer = 500,
    pending = null,
    hmrcHost = LIVE_HOST,
    welsh = false,
  },
) {
  const seen = { hmrcCalls: [], signIns: [] };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === LIVE_HOST || url.hostname === SANDBOX_HOST) {
      seen.signIns.push(url.hostname);
      await route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>HMRC</body></html>" });
      return;
    }
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname === "/submit.env") {
      const committed = fs.readFileSync(path.join(PUBLIC_ROOT, "submit.env"), "utf-8");
      const body = committed
        .replace(/^HMRC_BASE_URI=.*$/m, `HMRC_BASE_URI=https://${hmrcHost}`)
        .replace(/^HMRC_SANDBOX_BASE_URI=.*$/m, `HMRC_SANDBOX_BASE_URI=https://${SANDBOX_HOST}`);
      await route.fulfill({ status: 200, contentType: "text/plain", body });
      return;
    }
    if (url.pathname === "/api/v1/bundle") {
      if (bundleAnswerMs === null) return;
      await answerLate(bundleAnswerMs);
      const heldIncomeTaxPass = { bundleId: "resident-pro", allocated: true };
      const bundles = syntheticBundle
        ? [{ bundleId: "day-guest", qualifiers: { synthetic: true } }, heldIncomeTaxPass]
        : [heldIncomeTaxPass];
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ bundles }) });
      return;
    }
    if (url.pathname.startsWith("/api/v1/hmrc/itsa/")) {
      seen.hmrcCalls.push(request.headers()["hmrcaccount"] ?? null);
      await route.fulfill({
        status: hmrcAnswer,
        contentType: "application/json",
        body: JSON.stringify({ message: "HMRC is unavailable" }),
      });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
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
  let syntheticBundle = synthetic;
  await page.exposeFunction("setSyntheticBundle", (value) => {
    syntheticBundle = value;
  });
  await page.addInitScript(
    ({ account, held }) => {
      if (sessionStorage.getItem("itsaHmrcAccountTestOpened")) return;
      sessionStorage.setItem("itsaHmrcAccountTestOpened", "true");
      localStorage.setItem("cognitoIdToken", "test-id-token");
      if (account) sessionStorage.setItem("hmrcAccount", account);
      if (held) {
        sessionStorage.setItem("hmrcGrantId", "test-grant");
        sessionStorage.setItem(held.key, JSON.stringify(held.request));
      }
    },
    { account: storedAccount, held: pending },
  );
  await page.addInitScript(() => {
    // Every status the reader can see, frame by frame.
    window.__shownStatuses = new Set();
    const watch = () => {
      const banner = document.querySelector("p.hint[data-feature-status]");
      if (banner && !banner.hidden) window.__shownStatuses.add(banner.getAttribute("data-feature-status"));
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://localhost:3000/${welsh ? "cy/" : ""}hmrc/itsa/${pageName}`, { waitUntil: "domcontentloaded" });
  return seen;
}

// Sends the page's form, or presses its button, with no HMRC grant held, so the page starts the HMRC sign-in.
export async function startSignIn(page, formId, buttonId, request = PENDING_REQUEST) {
  await page.waitForFunction(() => window.formErrors && window.authUrlBuilder && window.hmrcScopeCheck);
  if (await page.locator("#turnover[readonly]").count()) await putRecordsFigures(page, { turnover: "1000" });
  await page.evaluate(
    ({ formId, buttonId, request }) => {
      window.formErrors.requireFields = () => true;
      const form = document.getElementById(formId);
      for (const [name, value] of Object.entries(request)) {
        const field = form.querySelector(`[name="${name}"], #${name}`);
        if (!field) continue;
        if (field.tagName === "SELECT" && ![...field.options].some((option) => option.value === value)) field.add(new Option(value, value));
        field.value = value;
      }
      // The UK property pages send only figures that were filled for them.
      window.ukPropertyPeriodFields?.applyLoaded({ income: { periodAmount: 100 } }, request.taxYear, request);
      if (buttonId) document.getElementById(buttonId).click();
      else form.requestSubmit();
    },
    { formId, buttonId, request },
  );
}

export function bundleReadSettled(page) {
  return page.evaluate(() => window.readHmrcAccount());
}

// The Income Tax pages that remove nothing, by the form that starts their first request and, where
// the page asks for a later tax year, the request it sends.
export const READING_PAGES = [
  { page: "adjustments.html", form: "itsaBsasTriggerForm" },
  { page: "annualSubmission.html", form: "itsaAnnualLoadForm" },
  { page: "dashboard.html", form: "businessPickerForm" },
  { page: "finalDeclaration.html", form: "itsaFinalDeclarationRetrieveForm" },
  { page: "foreignPropertyAdjustments.html", form: "itsaForeignBsasTriggerForm" },
  { page: "foreignPropertyAnnualSubmission.html", form: "itsaForeignAnnualLoadForm" },
  { page: "foreignPropertyDetails.html", form: "foreignPropertyLoadForm", request: { ...PENDING_REQUEST, taxYear: "2026-27" } },
  { page: "lossesAndClaims.html", form: "itsaLossesLoadForm" },
  { page: "taxCalculation.html", form: "itsaCalculationTriggerForm" },
  { page: "taxLiabilityAdjustments.html", form: "itsaAdjustmentsLoadForm" },
  { page: "ukPropertyAdjustments.html", form: "itsaBsasTriggerForm" },
  { page: "ukPropertyAnnualSubmission.html", form: "itsaAnnualLoadForm" },
];
