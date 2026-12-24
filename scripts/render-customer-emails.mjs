// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-29 Render the customer emails to files for a visual check
// - **Use when:** a customer email template changed and a person or a browser test must see each message as a reader does.
// - **Does:** render-customer-emails.mjs builds each email kind from fixed fixtures (physical, digital and email-restricted operator pass, each in English and Welsh, VAT receipt, ITSA receipt, subscription, refused Company Tax Return) with the production template code and writes the HTML and text parts to target/customer-emails/. A pass email writes its QR PNG beside the HTML and points the image at that file, because a cid: image does not load from disk. A physical pass also writes the three print files.
// - **Run:** `node scripts/render-customer-emails.mjs`; `npx playwright test --project=browser-tests web/browser-tests/customerEmail.browser.test.js`
// - **Entry:** `scripts/render-customer-emails.mjs:renderCustomerEmails`
// - **Files:** scripts/render-customer-emails.mjs, web/browser-tests/customerEmail.browser.test.js, app/lib/customerEmailTemplates.js
// - **Keywords:** customer email, render, fixtures, screenshot, visual check, pass email, receipt email
// - **Related:** SITE-27
// @end-capability

// Usage: node scripts/render-customer-emails.mjs [output-directory]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCustomerEmail, buildPassAttachments, PASS_QR_CONTENT_ID } from "../app/lib/customerEmailTemplates.js";
import { parseCatalog } from "../app/services/productCatalog.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_OUTPUT = join(ROOT, "target", "customer-emails");

const BASE_URL = "https://submit.diyaccounting.co.uk/";
const CATALOG = parseCatalog(readFileSync(join(ROOT, "web/public/submit.catalogue.toml"), "utf-8"));

// A due reminder for one company and a sole trader: a filing two weeks off, one two days off, and
// an HMRC row read long ago.
const DUE_REMINDER_ROWS = [
  {
    business: "Harbour Lane Joinery Ltd",
    type: "confirmation-statement",
    dueDate: "2026-12-14",
    overdue: false,
    source: "companies-house",
    readAt: "2026-11-29T05:00:00.000Z",
    stale: false,
  },
  {
    business: "Harbour Lane Joinery Ltd",
    type: "accounts",
    dueDate: "2026-12-02",
    overdue: false,
    source: "companies-house",
    readAt: "2026-11-29T05:00:00.000Z",
    stale: false,
  },
  {
    business: "Sam Patel",
    type: "vat-return",
    dueDate: "2026-11-28",
    overdue: true,
    source: "hmrc",
    readAt: "2026-10-12T09:30:00.000Z",
    stale: true,
  },
];

// A Company Tax Return that HMRC refused, with a figure taken out of one of its reasons.
const REFUSED_RETURN = {
  regulator: "hmrc",
  reference: "46DCD4CC7E194088B99857931C185829",
  sentAt: "2026-11-25T10:00:00.000Z",
  companyName: "Harbour Lane Joinery Ltd",
  companyNumber: "00000003",
  periodEnd: "2026-03-31",
  reasons: [
    { code: "9043", text: "For V3 submissions - Check that Box 435 agrees with the result of the computation of marginal relief." },
    { code: "9284", text: "Box 145 holds […] and must agree with Box 235" },
  ],
};

// Accounts and a change of an officer's details that Companies House refused.
const REFUSED_ACCOUNTS = {
  regulator: "companies-house",
  filingKind: "accounts",
  activityId: "file-micro-entity-accounts",
  reference: "00001A",
  sentAt: "2026-11-25T10:00:00.000Z",
  companyNumber: "00000003",
  periodEnd: "2026-03-31",
  reasons: [{ code: "3", text: "The date of the directors' approval is before the end of the period" }],
};
const REFUSED_OFFICER_CHANGE = {
  regulator: "companies-house",
  filingKind: "officer-change",
  reference: "00001B",
  sentAt: "2026-11-25T10:00:00.000Z",
  companyNumber: "00000003",
  reasons: [{ code: "9", text: "The officer is not on the register" }],
  acceptedSince: true,
};

// Two watched companies that filed: one with its accounts, one with an officer change and its
// confirmation statement.
const WATCHED_COMPANIES = [
  {
    companyNumber: "00000001",
    label: "00000001",
    filings: [
      {
        date: "2026-11-20",
        category: "accounts",
        type: "AA",
        description: "accounts-with-accounts-type-total-exemption-full",
        descriptionValues: { made_up_date: "2026-03-31" },
      },
    ],
  },
  {
    companyNumber: "SC000000",
    label: "SC000000",
    filings: [
      {
        date: "2026-11-24",
        category: "officers",
        type: "AP01",
        description: "appoint-person-director-company-with-name-date",
        descriptionValues: { officer_name: "Ms Rhian Example", appointment_date: "2026-11-21" },
      },
      { date: "2026-11-24", category: "confirmation-statement", type: "CS01" },
    ],
  },
];

/** The cases: a name, the kind, the request data, and the stored receipt where the kind reads one. */
export const CASES = [
  {
    name: "physical-pass",
    kind: "pass-generated",
    data: {
      code: "tiger-happy-mountain-silver",
      passTypeId: "physical-pass",
      bundleId: "day-guest",
      validUntil: "2026-12-31T00:00:00.000Z",
      maxUses: 1,
      usesLeft: 1,
      generatedBy: "user",
      passSummary: "submit VAT returns to HMRC",
    },
  },
  {
    name: "digital-pass",
    kind: "pass-generated",
    data: {
      code: "river-quiet-amber-cloud",
      passTypeId: "digital-pass",
      bundleId: "day-guest",
      validUntil: null,
      maxUses: null,
      usesLeft: null,
      generatedBy: "user",
      passSummary: "submit VAT returns to HMRC",
    },
  },
  {
    name: "operator-restricted-pass",
    kind: "pass-generated",
    data: {
      code: "lantern-brisk-meadow-oak",
      passTypeId: "invited-guest",
      bundleId: "invited-guest",
      validUntil: "2026-12-31T00:00:00.000Z",
      maxUses: 1,
      usesLeft: 1,
      generatedBy: "operator",
      restrictedTo: "j***@example.com",
      passSummary: "submit VAT returns to HMRC",
    },
  },
  {
    name: "physical-pass-cy",
    kind: "pass-generated",
    data: {
      code: "tiger-happy-mountain-silver",
      passTypeId: "physical-pass",
      bundleId: "day-guest",
      validUntil: "2026-12-31T00:00:00.000Z",
      maxUses: 1,
      usesLeft: 1,
      generatedBy: "user",
      passSummary: "cyflwyno Ffurflenni TAW i CThEF",
      language: "cy",
    },
  },
  {
    name: "digital-pass-cy",
    kind: "pass-generated",
    data: {
      code: "river-quiet-amber-cloud",
      passTypeId: "digital-pass",
      bundleId: "day-guest",
      validUntil: null,
      maxUses: null,
      usesLeft: null,
      generatedBy: "user",
      passSummary: "cyflwyno Ffurflenni TAW i CThEF",
      language: "cy",
    },
  },
  {
    name: "operator-restricted-pass-cy",
    kind: "pass-generated",
    data: {
      code: "lantern-brisk-meadow-oak",
      passTypeId: "invited-guest",
      bundleId: "invited-guest",
      validUntil: "2026-12-31T00:00:00.000Z",
      maxUses: 1,
      usesLeft: 1,
      generatedBy: "operator",
      restrictedTo: "j***@example.com",
      passSummary: "cyflwyno Ffurflenni TAW i CThEF",
      language: "cy",
    },
  },
  {
    name: "vat-receipt",
    kind: "submission-receipt",
    data: { receiptId: "fixture", receiptKind: "vat-return" },
    receipt: {
      formBundleNumber: "123456789012",
      processingDate: "2026-11-05T09:30:00.000Z",
      paymentIndicator: "DD",
      chargeRefNumber: "XM002610011594",
    },
  },
  {
    name: "itsa-receipt",
    kind: "submission-receipt",
    data: { receiptId: "fixture", receiptKind: "itsa-period-self-employment" },
    receipt: {
      kind: "itsa-period-self-employment",
      correlationId: "c1f2d3e4-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
      periodId: "2026-04-06_2026-07-05",
      taxYear: "2026-27",
      statusCode: "accepted",
    },
  },
  {
    name: "subscription",
    kind: "subscription-started",
    data: { bundleId: "resident-vat", currentPeriodEnd: "2026-12-05T00:00:00.000Z" },
  },
  {
    name: "due-reminder",
    kind: "due-reminder",
    data: { rows: DUE_REMINDER_ROWS },
  },
  {
    name: "due-reminder-cy",
    kind: "due-reminder",
    data: { rows: DUE_REMINDER_ROWS, language: "cy" },
  },
  {
    name: "watched-company-filed",
    kind: "watched-company-filed",
    data: { companies: WATCHED_COMPANIES },
  },
  {
    name: "watched-company-filed-cy",
    kind: "watched-company-filed",
    data: { companies: WATCHED_COMPANIES, language: "cy" },
  },
  { name: "return-refused", kind: "filing-refused", data: REFUSED_RETURN },
  { name: "return-refused-cy", kind: "filing-refused", data: { ...REFUSED_RETURN, language: "cy" } },
  { name: "return-refused-accepted", kind: "filing-refused", data: { ...REFUSED_RETURN, acceptedForThePeriod: true } },
  { name: "return-refused-accepted-cy", kind: "filing-refused", data: { ...REFUSED_RETURN, acceptedForThePeriod: true, language: "cy" } },
  { name: "accounts-refused", kind: "filing-refused", data: REFUSED_ACCOUNTS },
  { name: "accounts-refused-cy", kind: "filing-refused", data: { ...REFUSED_ACCOUNTS, language: "cy" } },
  { name: "accounts-refused-accepted", kind: "filing-refused", data: { ...REFUSED_ACCOUNTS, acceptedForThePeriod: true } },
  {
    name: "accounts-refused-accepted-cy",
    kind: "filing-refused",
    data: { ...REFUSED_ACCOUNTS, acceptedForThePeriod: true, language: "cy" },
  },
  { name: "officer-change-refused-since", kind: "filing-refused", data: REFUSED_OFFICER_CHANGE },
  { name: "officer-change-refused-since-cy", kind: "filing-refused", data: { ...REFUSED_OFFICER_CHANGE, language: "cy" } },
];

/**
 * Write each case to outputDirectory as <name>.html and <name>.txt. A pass case also writes its
 * attachments there, and its HTML points the QR image at the written PNG instead of cid:.
 * @param {string} [outputDirectory]
 * @returns {Promise<{name: string, subject: string, htmlFile: string, hasQr: boolean}[]>}
 */
export async function renderCustomerEmails(outputDirectory = DEFAULT_OUTPUT) {
  mkdirSync(outputDirectory, { recursive: true });
  const written = [];
  for (const { name, kind, data, receipt } of CASES) {
    const message = buildCustomerEmail({ kind, data, baseUrl: BASE_URL, catalog: CATALOG, receipt });
    let html = message.html;
    if (message.passQr) {
      const attachments = await buildPassAttachments(message.passQr);
      for (const attachment of attachments) {
        const fileName = `${name}-${attachment.FileName}`;
        writeFileSync(join(outputDirectory, fileName), attachment.RawContent);
        if (attachment.ContentId === PASS_QR_CONTENT_ID) html = html.replace(`cid:${PASS_QR_CONTENT_ID}`, fileName);
      }
    }
    const htmlFile = `${name}.html`;
    writeFileSync(join(outputDirectory, htmlFile), html);
    writeFileSync(join(outputDirectory, `${name}.txt`), `Subject: ${message.subject}\n\n${message.text}\n`);
    written.push({ name, subject: message.subject, htmlFile, hasQr: Boolean(message.passQr) });
  }
  return written;
}

async function main() {
  const outputDirectory = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_OUTPUT;
  const written = await renderCustomerEmails(outputDirectory);
  for (const { htmlFile } of written) console.log(`Wrote ${join(outputDirectory, htmlFile)}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
