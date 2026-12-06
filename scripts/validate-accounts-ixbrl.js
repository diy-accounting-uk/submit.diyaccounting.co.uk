#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

/**
 *
 * Post generated micro-entity and small-company accounts iXBRL file to Companies House's public XBRL validator
 * and print the result. Reaches the network, so this runs on demand only, never as part of the
 * test suite.
 *
 * Usage:
 *   node scripts/validate-accounts-ixbrl.js <path-to-ixbrl-file>
 *   node scripts/validate-accounts-ixbrl.js            - validates built-in micro, micro first accounts, small full, small filleted and small first accounts samples,
 *                                                        micro and small samples with a prepayment and an accrual,
 *                                                        and revised micro, dormant, small full and small filleted samples
 *
 * The validator (https://test-validator.companieshouse.gov.uk/xbrl_validate) has no JSON API: it
 * is a session-cookie-backed upload flow (POST the file, poll progress, fetch an HTML result
 * page), so this script drives that flow directly rather than calling a documented endpoint.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { buildMicroEntityAccounts } from "../app/services/microEntityAccountsIxbrl.js";
import { buildSmallCompanyAccounts } from "../app/services/smallCompanyAccountsIxbrl.js";
import { inAccountsLanguage } from "../app/services/accountsLanguage.js";
import { SMALL_COMPANY_BANK_LINES_CASE_INPUT } from "../app/test-helpers/accountsDocumentCases.js";

const VALIDATOR_BASE_URI = "https://test-validator.companieshouse.gov.uk";

const SAMPLE_INPUT = {
  companyNumber: "00000009",
  companyName: "TEST MICRO LIMITED",
  registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
  periodStart: "2025-07-01",
  periodEnd: "2026-06-30",
  averageNumberOfEmployees: 2,
  directorName: "Jo Smith",
  dateOfApproval: "2026-09-01",
  balanceSheet: {
    current: {
      fixedAssets: 10000,
      currentAssets: 5000,
      creditorsWithinOneYear: 3000,
      creditorsAfterOneYear: 2000,
      calledUpShareCapital: 100,
      profitAndLossAccount: 9900,
      capitalAndReserves: 10000,
    },
    prior: {
      fixedAssets: 8000,
      currentAssets: 4000,
      creditorsWithinOneYear: 2500,
      creditorsAfterOneYear: 1500,
      calledUpShareCapital: 100,
      profitAndLossAccount: 7900,
      capitalAndReserves: 8000,
    },
  },
};

const SMALL_COMPANY_SAMPLE_INPUT = {
  companyNumber: "00000009",
  companyName: "TEST SMALL LIMITED",
  registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
  periodStart: "2025-07-01",
  periodEnd: "2026-06-30",
  averageNumberOfEmployees: 4,
  principalActivity: "Software consultancy",
  accountingPolicies: "The accounts are prepared under the historical cost convention. Depreciation is 25% a year on computer equipment.",
  directors: ["Jo Smith", "Alex Jones"],
  directorName: "Jo Smith",
  dateOfApproval: "2026-09-01",
  balanceSheet: {
    current: {
      fixedAssets: 10000,
      stocks: 500,
      debtors: 2500,
      cashAtBank: 2000,
      tradeCreditors: 1000,
      corporationTax: 1500,
      otherCreditors: 500,
      creditorsAfterOneYear: 2000,
      calledUpShareCapital: 100,
      profitAndLossAccount: 9900,
      capitalAndReserves: 10000,
    },
    prior: {
      fixedAssets: 9500,
      stocks: 400,
      debtors: 2000,
      cashAtBank: 1600,
      tradeCreditors: 900,
      corporationTax: 1000,
      otherCreditors: 600,
      creditorsAfterOneYear: 5100,
      calledUpShareCapital: 100,
      profitAndLossAccount: 5800,
      capitalAndReserves: 5900,
    },
  },
  profitAndLoss: {
    current: {
      turnover: 50000,
      costOfSales: 20000,
      grossProfit: 30000,
      administrativeExpenses: 25000,
      operatingProfit: 5000,
      interestReceivable: 100,
      profitBeforeTax: 5100,
      tax: 1000,
      profit: 4100,
    },
    prior: {
      turnover: 40000,
      costOfSales: 16000,
      grossProfit: 24000,
      administrativeExpenses: 21000,
      operatingProfit: 3000,
      interestReceivable: 0,
      profitBeforeTax: 3000,
      tax: 600,
      profit: 2400,
    },
  },
  fixedAssetNote: {
    landBuildings: {
      costAtStart: 6000,
      additions: 0,
      disposals: 0,
      depreciationAtStart: 0,
      depreciationCharge: 0,
      depreciationOnDisposals: 0,
    },
    computerEquipment: {
      costAtStart: 5000,
      additions: 1000,
      disposals: 0,
      depreciationAtStart: 1500,
      depreciationCharge: 500,
      depreciationOnDisposals: 0,
    },
  },
};

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  captureFrom(response) {
    const setCookieHeaders = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
    for (const header of setCookieHeaders) {
      const [pair] = header.split(";");
      const [name, value] = pair.split("=");
      this.cookies.set(name.trim(), value);
    }
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

async function fetchWithCookies(jar, url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...options.headers, ...(jar.header() ? { Cookie: jar.header() } : {}) },
  });
  jar.captureFrom(response);
  return response;
}

function extractFailureReasons(html) {
  const listMatch = html.match(/Your iXBRL accounts file[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/);
  if (!listMatch) {
    return [];
  }
  const items = [];
  const itemPattern = /<li[^>]*>([\s\S]*?)<\/li>/g;
  let match;
  while ((match = itemPattern.exec(listMatch[1])) !== null) {
    items.push(
      match[1]
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&")
        .trim(),
    );
  }
  return items;
}

async function validate(filePath) {
  const fileContent = readFileSync(filePath, "utf8");
  const fileName = basename(filePath);
  const jar = new CookieJar();

  console.log(`Uploading ${fileName} to ${VALIDATOR_BASE_URI} ...`);

  // Establish a session cookie the same way a browser landing on the upload page would.
  await fetchWithCookies(jar, `${VALIDATOR_BASE_URI}/xbrl_validate/submit-accounts`);

  const formData = new FormData();
  formData.append("file", new Blob([fileContent], { type: "text/html" }), fileName);

  const uploadResponse = await fetchWithCookies(jar, `${VALIDATOR_BASE_URI}/xbrl_validate/submit-accounts`, {
    method: "POST",
    body: formData,
  });
  if (!uploadResponse.ok) {
    throw new Error(`Upload failed with status ${uploadResponse.status}: ${await uploadResponse.text()}`);
  }
  const { fileId } = await uploadResponse.json();
  console.log(`Uploaded. fileId=${fileId}. Polling progress ...`);

  const deadline = Date.now() + 15 * 60 * 1000;
  let progress = 0;
  while (progress < 100) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for validation to complete");
    }
    const progressResponse = await fetchWithCookies(jar, `${VALIDATOR_BASE_URI}/xbrl_validate/progress/${fileId}`);
    ({ progress } = await progressResponse.json());
    console.log(`  progress: ${progress}%`);
    if (progress < 100) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  const resultResponse = await fetchWithCookies(jar, `${VALIDATOR_BASE_URI}/xbrl_validate/result/${fileId}`);
  const resultHtml = await resultResponse.text();

  const isValid = /Your file is valid/i.test(resultHtml) || /govuk-notification-banner--success/.test(resultHtml);
  const isFailure = /Your file is not valid/i.test(resultHtml) || /govuk-notification-banner--failure/.test(resultHtml);

  if (isValid) {
    console.log("RESULT: valid");
    return true;
  }
  if (isFailure) {
    console.log("RESULT: not valid");
    const reasons = extractFailureReasons(resultHtml);
    for (const reason of reasons) {
      console.log(`  - ${reason}`);
    }
    return false;
  }
  console.log("RESULT: could not determine pass/fail from the result page; raw HTML follows");
  console.log(resultHtml);
  return false;
}

// Revised accounts that replace accounts approved on 1 September 2026, approved again on 20 October.
const REVISION = {
  originalDateOfApproval: "2026-09-01",
  nonCompliance: "The original accounts left out a liability that existed at the balance sheet date.",
  amendments: "Creditors falling due within one year are restated to include a late invoice.",
};
const REVISED_APPROVAL = { revision: REVISION, dateOfApproval: "2026-10-20" };

const DORMANT_SAMPLE_INPUT = {
  ...SAMPLE_INPUT,
  dormant: true,
  dormantTradingStatus: "noLongerTrading",
  shareClass: "ordinaryShares",
  nominalValue: 0.5,
  balanceSheet: {
    current: { ...SAMPLE_INPUT.balanceSheet.prior, calledUpShareCapital: 100, profitAndLossAccount: 7900 },
    prior: SAMPLE_INPUT.balanceSheet.prior,
  },
};

// Micro-entity first accounts: incorporated on the period's first day, with no prior year.
function microFirstAccountsOf(input) {
  return { ...input, dateOfIncorporation: input.periodStart, balanceSheet: { current: input.balanceSheet.current } };
}

// The company's first accounts: incorporated on the period's first day, with no prior year.
function firstAccountsOf(input) {
  return {
    ...input,
    dateOfIncorporation: input.periodStart,
    balanceSheet: { current: input.balanceSheet.current },
    profitAndLoss: { current: input.profitAndLoss.current },
  };
}

/**
 * The built-in samples, each as its label and its built document.
 * @returns {[string, string][]}
 */
// The micro sample with a prepayment and an accrual shown as headings of their own, its totals unchanged.
function microAccrualsOf(input) {
  const current = input.balanceSheet.current;
  return {
    ...input,
    balanceSheet: {
      current: {
        ...current,
        currentAssets: current.currentAssets - 500,
        prepaymentsAccruedIncome: 500,
        creditorsWithinOneYear: current.creditorsWithinOneYear - 300,
        accrualsDeferredIncome: 300,
      },
      prior: { ...input.balanceSheet.prior, prepaymentsAccruedIncome: 0, accrualsDeferredIncome: 0 },
    },
  };
}

// The small company sample with a prepayment inside debtors and an accrual inside the creditors due
// within one year, its totals unchanged.
function smallAccrualsOf(input) {
  const current = input.balanceSheet.current;
  return {
    ...input,
    balanceSheet: {
      current: {
        ...current,
        tradeDebtors: current.debtors - 400,
        prepayments: 400,
        otherCreditors: current.otherCreditors - 300,
        accruals: 300,
      },
      prior: input.balanceSheet.prior,
    },
  };
}

export function validationSamples() {
  return [
    ["micro", buildMicroEntityAccounts(SAMPLE_INPUT)],
    ["micro-first-accounts", buildMicroEntityAccounts(microFirstAccountsOf(SAMPLE_INPUT))],
    ["small-full", buildSmallCompanyAccounts(SMALL_COMPANY_SAMPLE_INPUT)],
    ["small-filleted", buildSmallCompanyAccounts({ ...SMALL_COMPANY_SAMPLE_INPUT, filleted: true })],
    ["small-first-accounts", buildSmallCompanyAccounts(firstAccountsOf(SMALL_COMPANY_SAMPLE_INPUT))],
    ["micro-accruals", buildMicroEntityAccounts(microAccrualsOf(SAMPLE_INPUT))],
    ["small-accruals", buildSmallCompanyAccounts(smallAccrualsOf(SMALL_COMPANY_SAMPLE_INPUT))],
    ["small-bank-and-tax-lines", buildSmallCompanyAccounts(SMALL_COMPANY_BANK_LINES_CASE_INPUT)],
    ["small-bank-and-tax-lines-welsh", inAccountsLanguage("cy", () => buildSmallCompanyAccounts(SMALL_COMPANY_BANK_LINES_CASE_INPUT))],
    ["revised-micro", buildMicroEntityAccounts({ ...SAMPLE_INPUT, ...REVISED_APPROVAL })],
    ["revised-dormant", buildMicroEntityAccounts({ ...DORMANT_SAMPLE_INPUT, ...REVISED_APPROVAL })],
    ["revised-small-full", buildSmallCompanyAccounts({ ...SMALL_COMPANY_SAMPLE_INPUT, ...REVISED_APPROVAL })],
    ["revised-small-filleted", buildSmallCompanyAccounts({ ...SMALL_COMPANY_SAMPLE_INPUT, filleted: true, ...REVISED_APPROVAL })],
  ];
}

async function main() {
  const filePathArg = process.argv[2];
  if (filePathArg) {
    process.exitCode = (await validate(filePathArg)) ? 0 : 1;
    return;
  }
  const verdicts = [];
  for (const [label, xhtml] of validationSamples()) {
    const samplePath = join(tmpdir(), `sample-${label}-accounts-ixbrl.html`);
    writeFileSync(samplePath, xhtml);
    console.log(`=== ${label} ===`);
    verdicts.push([label, await validate(samplePath)]);
  }
  for (const [label, isValid] of verdicts) {
    console.log(`VERDICT ${label}: ${isValid ? "valid" : "not valid"}`);
  }
  process.exitCode = verdicts.every(([, isValid]) => isValid) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
