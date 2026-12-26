// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/confirmationStatementPage.js
// The confirmation statement page from disk, with the company, the register and the routes that it calls answered here, and
// the steps that take it to its preview.

import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveMoneyInput, servePageScripts, serveSiteStyles } from "./hmrcFieldTableAssets.js";
import { serveFilingResultAssets } from "./submissionRecordAssets.js";
import { registerCompany } from "@app/http-simulator/fixtures/register.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

export const COMPANY = registerCompany("00000001");

export const COMPANY_PROFILE = {
  companyNumber: COMPANY.number,
  companyName: COMPANY.name,
  companyStatus: "active",
  companyType: "ltd",
  confirmationStatementNextDue: "2026-10-05",
  confirmationStatementNextMadeUpTo: "2026-09-21",
};

const OFFICERS_RESULT = {
  officers: [{ name: "Jane Doe", officerRole: "director", appointedOn: "2020-01-01", identityVerificationDetails: { verified: true } }],
};

const PSCS_RESULT = {
  pscs: [
    {
      name: "Jane Doe",
      kind: "individual-person-with-significant-control",
      naturesOfControl: ["ownership-of-shares-25-to-50-percent"],
      notifiedOn: "2020-01-01",
      dateOfBirth: { month: 1, year: 1980 },
    },
  ],
};

// The field register, the failure panel and the held-filing panel the page imports, with the modules they read.
async function serveFieldDetailAndFailurePanel(page) {
  for (const library of [
    "confirmation-statement-fields.js",
    "field-detail.js",
    "ct600-source-cells.js",
    "accounts-page-lines.js",
    "filing-failure.js",
    "bundles-href.js",
    "filing-fee-gate.js",
    "companies-house-held-filing.js",
    "services/catalog-service.js",
    "services/catalogue-aggregates.js",
    "toml-parser.js",
  ]) {
    await page.route(`**/lib/${library}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: fs.readFileSync(path.join(process.cwd(), "web/public/lib", library), "utf-8"),
      });
    });
  }
}

// The fee on the preview comes from the activity's price row.
export async function serveCatalogue(page, text = fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf-8")) {
  await page.route("**/submit.catalogue.toml", (route) => route.fulfill({ status: 200, contentType: "text/x-toml", body: text }));
}

export const FILING_DATA = {
  sicCodes: ["62012"],
  registeredEmailAddress: COMPANY.email,
  paymentPeriodPaid: false,
  statementOfCapital: null,
  shareholdings: [],
  officers: [{ role: "director", type: "person", forename: "Jane", surname: "Doe", dob: "1980-01-01" }],
};

export function setupPage(page) {
  page.on("pageerror", (err) => {
    // eslint-disable-next-line no-console
    console.log("[PAGE_ERROR]", err?.message || String(err));
  });
}

export async function setupRoutes(
  page,
  {
    profile = COMPANY_PROFILE,
    lookupError = null,
    filingData = FILING_DATA,
    feeDueOnSubmit = false,
    filingDataError = null,
    paidReviewDate = null,
    submitError = null,
    pscSubmitError = null,
    checkoutAnswer = null,
    checkAnswer = null,
    checkAnswers = [],
    submitFeeAnswer = null,
  } = {},
) {
  await page.addInitScript(
    ({
      profileArg,
      lookupErrorArg,
      officersArg,
      pscsArg,
      filingDataArg,
      feeDueOnSubmitArg,
      filingDataErrorArg,
      paidReviewDateArg,
      submitErrorArg,
      pscSubmitErrorArg,
      checkoutAnswerArg,
      checkAnswerArg,
      checkAnswersArg,
      submitFeeAnswerArg,
    }) => {
      const answerError = ({ message, status, body, requestId }) =>
        Object.assign(new Error(message), { status, body, ...(requestId ? { requestId } : {}) });
      window.showStatus = window.showStatus || (() => {});
      window.hideStatus = window.hideStatus || (() => {});
      window.showLoading = window.showLoading || (() => {});
      window.hideLoading = window.hideLoading || (() => {});
      // Each stage goes into session storage too, so the record outlives the trip to the checkout page.
      window.narrateStage = (message) => {
        window.showStatus(message, "info");
        const stages = JSON.parse(sessionStorage.getItem("test.stages") || "[]");
        sessionStorage.setItem("test.stages", JSON.stringify([...stages, message]));
      };
      window.endStage = () => window.__statusMessages.push({ message: "(stage ended)", type: "info" });
      window.__statusMessages = [];
      window.showStatus = (message, type) => {
        window.__statusMessages.push({ message, type });
      };
      window.__submitReady__ = true;
      window.describeGovTalkErrors = (errors) => errors.map((entry) => entry.text);

      window.normaliseCompanyNumber = (value) => {
        let normalised = String(value || "")
          .trim()
          .toUpperCase();
        if (/^\d+$/.test(normalised)) normalised = normalised.padStart(8, "0");
        return normalised;
      };

      window.__filingDataCalls = [];
      window.__previewCalls = [];
      window.__submitCalls = [];
      window.__feeChecks = [];

      window.fetchWithIdToken = (url, options = {}) => {
        if (String(url).includes("/api/v1/billing/activity-checkout") && JSON.parse(options.body || "{}").check) {
          window.__feeChecks.push(JSON.parse(options.body));
          const answer = checkAnswersArg.shift() ?? checkAnswerArg ?? { status: 200, body: { allowed: true } };
          return Promise.resolve(
            new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } }),
          );
        }
        if (String(url).includes("/api/v1/billing/activity-checkout")) {
          const body = JSON.parse(options.body || "{}");
          const checkoutUrl = `http://localhost:3000/simulator/activity-checkout?activityId=${encodeURIComponent(
            body.activityId,
          )}&subjectKey=${encodeURIComponent(body.subjectKey)}`;
          const answer = checkoutAnswerArg ?? { status: 200, body: { checkoutUrl } };
          return Promise.resolve(
            new Response(JSON.stringify(answer.body), {
              status: answer.status,
              headers: { "content-type": "application/json", ...answer.headers },
            }),
          );
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };

      window.getCompanyProfile = () => {
        if (lookupErrorArg) {
          const error = new Error(lookupErrorArg.message);
          error.status = lookupErrorArg.status;
          return Promise.reject(error);
        }
        return Promise.resolve(profileArg);
      };
      window.getOfficers = () => Promise.resolve(officersArg);
      window.getPscs = () => Promise.resolve(pscsArg);
      window.getConfirmationStatementFilingData = (companyNumber, input) => {
        window.__filingDataCalls.push({ companyNumber, ...input });
        if (filingDataErrorArg) {
          const error = new Error(filingDataErrorArg.message);
          error.status = filingDataErrorArg.status;
          error.body = filingDataErrorArg.body;
          return Promise.reject(error);
        }
        return Promise.resolve(filingDataArg);
      };
      window.renderConfirmationStatement = (statement) => {
        window.__previewCalls.push(statement);
        return Promise.resolve({
          confirmationStatementXml: "<ConfirmationAndVerificationStatement>preview</ConfirmationAndVerificationStatement>",
        });
      };
      window.submitConfirmationStatement = (statement) => {
        window.__submitCalls.push(statement);
        // With a paid date, the fee is paid only for a statement made up to that date, as the
        // submit route keys the fee by company number and statement date.
        if (submitFeeAnswerArg) return Promise.reject(answerError(submitFeeAnswerArg));
        if (feeDueOnSubmitArg || (paidReviewDateArg && statement.reviewDate !== paidReviewDateArg)) {
          const error = new Error("Payment required");
          error.status = 402;
          return Promise.reject(error);
        }
        if (submitErrorArg) return Promise.reject(answerError(submitErrorArg));
        return Promise.resolve({ submissionNumber: "ABC123", gatewayTimestamp: "2026-09-24T00:00:00Z" });
      };
      window.pollConfirmationStatement = (submissionNumber) => Promise.resolve({ submissionNumber, statusCode: "ACCEPT", rejections: [] });

      window.__pscVerificationSubmitCalls = [];
      window.submitPscVerificationStatement = (statement) => {
        window.__pscVerificationSubmitCalls.push(statement);
        if (pscSubmitErrorArg) return Promise.reject(answerError(pscSubmitErrorArg));
        return Promise.resolve({ submissionNumber: "VS0001", gatewayTimestamp: "2026-09-24T00:00:00Z" });
      };
      // A test sets window.__pscPollStatuses to answer each poll in turn; ACCEPT once they run out.
      window.__pscPollCalls = 0;
      window.pollPscVerificationStatement = (submissionNumber) => {
        window.__pscPollCalls += 1;
        const statusCode = window.__pscPollStatuses?.shift() ?? "ACCEPT";
        return Promise.resolve({ submissionNumber, statusCode, rejections: [] });
      };
    },
    {
      profileArg: profile,
      lookupErrorArg: lookupError,
      officersArg: OFFICERS_RESULT,
      pscsArg: PSCS_RESULT,
      filingDataArg: filingData,
      feeDueOnSubmitArg: feeDueOnSubmit,
      filingDataErrorArg: filingDataError,
      paidReviewDateArg: paidReviewDate,
      submitErrorArg: submitError,
      pscSubmitErrorArg: pscSubmitError,
      checkoutAnswerArg: checkoutAnswer,
      checkAnswerArg: checkAnswer,
      checkAnswersArg: checkAnswers,
      submitFeeAnswerArg: submitFeeAnswer,
    },
  );

  const pageHtmlContent = fs.readFileSync(path.join(process.cwd(), "web/public/companies-house/fileConfirmationStatement.html"), "utf-8");
  const modifiedHtml = pageHtmlContent.replace("<head>", '<head><base href="http://localhost:3000/companies-house/">');

  await page.route("**/fileConfirmationStatement.html*", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: modifiedHtml });
  });

  await page.route("**/*.js", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
  });
  await servePageScripts(page);
  await serveMoneyInput(page);
  await serveSiteStyles(page);
  await serveFilingResultAssets(page);
  await serveFieldDetailAndFailurePanel(page);
  await serveCatalogue(page);

  // Stands in for the real Stripe/simulator checkout page: records the redirect's query params
  // on the Node side (the browser context that recorded __submitCalls etc. is gone once the
  // page navigates here) and serves a trivial page so the navigation resolves.
  page.activityCheckoutRequests = [];
  await page.route("**/simulator/activity-checkout*", async (route) => {
    const url = new URL(route.request().url());
    page.activityCheckoutRequests.push(Object.fromEntries(url.searchParams));
    await route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>mock checkout</body></html>" });
  });
}

export async function loadPage(page) {
  await page.goto("http://localhost:3000/companies-house/fileConfirmationStatement.html", { waitUntil: "domcontentloaded" });
  await delay(200);
}

export async function loadWelshPage(page, search = "") {
  const welshText = fs.readFileSync(path.join(process.cwd(), "web/public/lib/welsh-text.js"), "utf-8");
  await page.addInitScript((source) => {
    new Function(source)();
    window.siteText = (id, english, values) =>
      (window.WELSH_TEXT[id] ?? english).replace(/\{([a-z]+)\}/g, (whole, name) =>
        values && name in values ? String(values[name]) : whole,
      );
  }, welshText);
  const welshHtml = fs
    .readFileSync(path.join(process.cwd(), "web/public/cy/companies-house/fileConfirmationStatement.html"), "utf-8")
    .replace("<head>", '<head><base href="http://localhost:3000/cy/companies-house/">');
  await page.route("**/fileConfirmationStatement.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: welshHtml }),
  );
  await page.goto(`http://localhost:3000/cy/companies-house/fileConfirmationStatement.html${search}`, { waitUntil: "domcontentloaded" });
  await delay(200);
}

export async function lookUpCompany(page, companyNumber = "00000001") {
  await page.fill("#companyNumber", companyNumber);
  await page.click("#companyLookupBtn");
  await delay(200);
}

export async function enterAuthCode(page, code = "AB123456") {
  await page.fill("#companyAuthCode", code);
  await page.click("#authSubmitBtn");
  await delay(200);
}

export async function acceptLawfulPurposeStatement(page) {
  await page.check("#lawfulPurposeStatement");
  await page.check("#stateConfirmation");
}

export async function reachPreview(page) {
  await lookUpCompany(page);
  await enterAuthCode(page);
  await acceptLawfulPurposeStatement(page);
  await page.fill("#directorOtherForenames-0", "ELIZABETH");
  await page.fill("#directorPersonalCode-0", "CWMPS832223");
  await page.click("#previewBtn");
  await delay(200);
}
