// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/companyReports/capital.js
// The share capital report: the capital filings and confirmation statements in date order with the
// capital figures the filing history states, whether one person with significant control holds 75%
// or more of the shares, and the shares and nominal value stated in the last filed accounts. The
// public register holds no shareholder list, so each confirmation statement carries a link to its
// document. The report keeps no name or other personal field of a person with significant control.

import * as companiesHouseCache from "../../services/companiesHouseCache.js";

// The sentences this module writes: none. Its answer holds figures, dates and register codes, and the page words them.
export const REPORT_WORDING = [];

const FIND_AND_UPDATE = "https://find-and-update.company-information.service.gov.uk";
const STATEMENT_CATEGORIES = ["confirmation-statement", "annual-return"];
const SHARE_NATURE_75_OR_MORE = "ownership-of-shares-75-to-100-percent";

const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || ""));

function capitalFilingOf(companyNumber, item) {
  const isStatement = STATEMENT_CATEGORIES.includes(item.category);
  const values = item.description_values || {};
  return {
    transactionId: item.transaction_id,
    category: item.category,
    type: item.type,
    date: item.date,
    description: item.description,
    capital:
      item.category === "capital" && Array.isArray(values.capital)
        ? values.capital.map(({ currency, figure }) => ({ currency, figure }))
        : [],
    ...(isStatement && values.made_up_date ? { madeUpDate: values.made_up_date } : {}),
    ...(isStatement && item.links?.document_metadata && item.transaction_id
      ? { documentUrl: `${FIND_AND_UPDATE}/company/${companyNumber}/filing-history/${item.transaction_id}/document?format=pdf&download=0` }
      : {}),
  };
}

function holdsSoleControl(pscItems) {
  const holders = pscItems.filter(
    (psc) =>
      !psc.ceased && !psc.ceased_on && (psc.natures_of_control || []).some((nature) => String(nature).startsWith(SHARE_NATURE_75_OR_MORE)),
  );
  return holders.length === 1;
}

// What a read that did not answer adds to the report: the stop after Companies House's own limit,
// the call limit of one report view, or a record too large to keep.
function shortfallOf(answer) {
  if (answer.callLimitReached) return { callLimitReached: true };
  if (answer.status === 429) return { partial: true, retryAfterSeconds: answer.retryAfterSeconds };
  if (answer.tooLarge) return { tooLarge: true };
  return null;
}

function latest(...times) {
  return times.filter(Boolean).sort().at(-1);
}

async function sharesOfLastAccounts(companyNumber, filings, complete) {
  const accountsFilings = filings.filter((item) => item.category === "accounts").sort((a, b) => byDate(b, a));
  const lastAccounts = accountsFilings[0];
  if (!lastAccounts) return { shares: null, sharesReason: "no-accounts" };
  if (typeof companiesHouseCache.cachedAccountsFigures !== "function") return { shares: null, sharesReason: "not-read" };
  const oldest = accountsFilings.at(-1);
  const firstAccounts = complete && oldest.transaction_id === lastAccounts.transaction_id;
  let answer;
  try {
    answer = await companiesHouseCache.cachedAccountsFigures(companyNumber, lastAccounts, { firstAccounts });
  } catch {
    return { shares: null, sharesReason: "not-read" };
  }
  if (!answer) return { shares: null, sharesReason: "not-read" };
  if (answer.ok === false) return { shares: null, sharesReason: "not-read", shortfall: shortfallOf(answer) };
  const note = answer.data?.shareNote;
  if (!note) return { shares: null, sharesReason: "no-share-note", readAt: answer.readAt };
  return {
    shares: {
      shares: note.shares ?? null,
      nominalValue: note.nominalValue ?? null,
      shareClass: note.shareClass ?? null,
      periodEnd: answer.data.period?.end ?? null,
      transactionId: answer.data.transactionId ?? lastAccounts.transaction_id,
    },
    readAt: answer.readAt,
  };
}

/**
 * The share capital report for one company. Each read follows the one before it.
 * @param {string} companyNumber
 * @returns {Promise<object>}
 */
export async function capitalReport(companyNumber) {
  const history = await companiesHouseCache.cachedCompaniesHouseGetAllPages(
    companyNumber,
    `/company/${companyNumber}/filing-history`,
    {},
    { kind: "filingHistory" },
  );
  let shortfall = null;
  let items;
  if (history.ok) {
    items = history.data.items;
  } else if (history.partialItems && shortfallOf(history)) {
    items = history.partialItems;
    shortfall = shortfallOf(history);
  } else if (history.status === 404) {
    items = [];
  } else {
    throw new Error(`Companies House answered ${history.status} for the filing history`);
  }
  const complete = history.ok && !history.data.truncated;

  const psc = await companiesHouseCache.cachedCompaniesHouseGetAllPages(
    companyNumber,
    `/company/${companyNumber}/persons-with-significant-control`,
    {},
    { kind: "psc" },
  );
  let soleControllingPsc = null;
  if (psc.ok) soleControllingPsc = holdsSoleControl(psc.data.items);
  else if (psc.status === 404) soleControllingPsc = false;
  else shortfall = shortfall || shortfallOf(psc);

  const accounts = await sharesOfLastAccounts(companyNumber, items, complete);
  shortfall = shortfall || accounts.shortfall || null;

  const filings = items
    .filter((item) => item.category === "capital" || STATEMENT_CATEGORIES.includes(item.category))
    .map((item) => capitalFilingOf(companyNumber, item))
    .sort(byDate);

  return {
    readAt: latest(history.readAt, psc.readAt, accounts.readAt),
    filings,
    soleControllingPsc,
    shares: accounts.shares,
    ...(accounts.sharesReason ? { sharesReason: accounts.sharesReason } : {}),
    ...(shortfall || {}),
  };
}
