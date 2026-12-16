// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-26 Monitor HMRC fraud-prevention header compliance
// - **Use when:** HMRC's monthly fraud-prevention header feedback email must be checked or tracked.
// - **Does:** fraudPreventionHeaderReport.js parses HMRC's monthly fraud-prevention header feedback email for a reported month. scripts/fraud-header-email-check.js reads that email on a laptop launchd schedule and alerts Telegram when a month needs review. scripts/compliance-fraud-headers-rows.js turns the resulting decision records into compliance-dashboard rows.
// - **Run:** `node scripts/fraud-header-email-check.js`; `node scripts/compliance-fraud-headers-rows.js <checkedAt> [directory]`
// - **Entry:** `scripts/lib/fraudPreventionHeaderReport.js:parseFraudPreventionHeaderReport`; `scripts/fraud-header-email-check.js:checkFraudPreventionHeaders`; `scripts/compliance-fraud-headers-rows.js:toRow`
// - **Files:** scripts/lib/fraudPreventionHeaderReport.js, app/unit-tests/scripts/fraudPreventionHeaderReport.test.js, scripts/fraud-header-email-check.js, app/unit-tests/scripts/fraudHeaderEmailCheck.test.js, scripts/compliance-fraud-headers-rows.js, app/unit-tests/scripts/complianceFraudHeadersRows.test.js, hmrc-fraud-prevention.md
// - **Keywords:** fraud prevention compliance, monthly feedback email, launchd, telegram alert, compliance dashboard, gyb mail mirror
// - **Related:** HMRC-25
// @end-capability

// scripts/lib/fraudPreventionHeaderReport.js
//
// Parses HMRC's monthly fraud prevention header feedback email (from HMRC's Transaction
// Monitoring team). Each email reports on the previous calendar month and carries one of four
// outcomes: the headers are correct, the headers have advisories to review, the application sent
// no requests at all that month, or the headers have faults. The fault email ("Fraud prevention
// header validation issues identified for ...") says "Your application has missing fraud
// prevention headers" and "In production, in <month>, <app> does not meet the fraud prevention
// specification"; it reads as errors that need action, and its detail is on the Developer Hub
// under the production application's "Fraud prevention".

const MONTH_YEAR_PATTERN = "([A-Za-z]+ \\d{4})";

const ZERO_TRAFFIC_RE = new RegExp(`has not sent any requests in\\s+${MONTH_YEAR_PATTERN}`, "i");
const IN_PRODUCTION_MONTH_RE = new RegExp(`in production,\\s*in\\s+${MONTH_YEAR_PATTERN}`, "i");
const ADVISORIES_RE = /has advisories that you need to review/i;
const ERRORS_RE = /has errors that you need to (?:fix|review)/i;
const MISSING_HEADERS_RE = /has missing fraud prevention headers|does not meet the fraud prevention specification/i;

/**
 * Extract the report month (e.g. "April 2026") from an HMRC fraud prevention header email.
 *
 * @param {string} text
 * @returns {string|null}
 */
function extractMonth(text) {
  const zeroTraffic = text.match(ZERO_TRAFFIC_RE);
  if (zeroTraffic) return zeroTraffic[1];

  const inProduction = text.match(IN_PRODUCTION_MONTH_RE);
  if (inProduction) return inProduction[1];

  return null;
}

/**
 * Parse the text of HMRC's monthly fraud prevention header feedback email.
 *
 * The result carries only what an operator needs to decide whether to act: the reported month,
 * the traffic count when the email states one (only the zero-traffic report gives a number; the
 * correct and advisories reports don't state a count, so trafficCount is null for those), any
 * advisories or errors raised, and whether the report needs a human to act on it at all.
 *
 * @param {string} emailText - The plain text body of the report email.
 * @returns {{month: string, trafficCount: number|null, advisories: string[], errors: string[], needsAction: boolean}}
 * @throws {Error} when the text does not carry a recognisable report month.
 */
export function parseFraudPreventionHeaderReport(emailText) {
  if (typeof emailText !== "string" || emailText.trim() === "") {
    throw new Error("fraudPreventionHeaderReport: email text is required");
  }

  const month = extractMonth(emailText);
  if (!month) {
    throw new Error("fraudPreventionHeaderReport: could not find a report month in the email text");
  }

  const isZeroTraffic = ZERO_TRAFFIC_RE.test(emailText);
  const trafficCount = isZeroTraffic ? 0 : null;

  const advisories = [];
  if (ADVISORIES_RE.test(emailText)) {
    advisories.push(`Fraud prevention headers have advisories to review for ${month}.`);
  }

  const errors = [];
  if (ERRORS_RE.test(emailText)) {
    errors.push(`Fraud prevention headers have errors to fix for ${month}.`);
  }
  if (MISSING_HEADERS_RE.test(emailText)) {
    errors.push(
      `Fraud prevention headers are missing for ${month}. The detail is on the Developer Hub: the production application, "Fraud prevention".`,
    );
  }

  const needsAction = advisories.length > 0 || errors.length > 0 || isZeroTraffic;

  return { month, trafficCount, advisories, errors, needsAction };
}
