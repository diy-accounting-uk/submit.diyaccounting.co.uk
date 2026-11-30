// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/companyReports/charges.js
// The charges and insolvency report: each charge the register holds with its dates, status,
// persons entitled and whether it is fixed or floating, the counts by status, and each insolvency
// case with its dates and its practitioners' names and roles. It reads the charges only when the
// profile says the company has charges, and the insolvency only when it says the company has an
// insolvency history. The charge's free-text particulars and a practitioner's address are not
// kept by the cache, so no report shows them.

import { cachedCompaniesHouseGet, cachedCompaniesHouseGetAllPages } from "../../services/companiesHouseCache.js";

/** The sentences this module shows: none, the page words every row. */
export const REPORT_WORDING = [];

const CHARGE_PAGES = 5;

// Companies House writes a fully satisfied charge as "fully-satisfied" in some answers and
// "satisfied" in others.
function chargeStatus(status) {
  if (status === "fully-satisfied" || status === "satisfied") return "satisfied";
  if (status === "part-satisfied") return "part-satisfied";
  return "outstanding";
}

function chargeRow(item) {
  return {
    chargeCode: item.charge_code || (item.charge_number === undefined ? undefined : String(item.charge_number)),
    createdOn: item.created_on,
    deliveredOn: item.delivered_on,
    status: chargeStatus(item.status),
    satisfiedOn: item.satisfied_on,
    personsEntitled: (item.persons_entitled || []).map((person) => person.name).filter(Boolean),
    classification: item.classification?.description,
    containsFixedCharge: item.particulars?.contains_fixed_charge === true,
    containsFloatingCharge: item.particulars?.contains_floating_charge === true,
  };
}

function caseRow(insolvencyCase) {
  return {
    type: insolvencyCase.type,
    number: insolvencyCase.number,
    dates: (insolvencyCase.dates || []).map((date) => ({ type: date.type, date: date.date })),
    practitioners: (insolvencyCase.practitioners || []).map((practitioner) => ({
      name: practitioner.name,
      role: practitioner.role,
      appointedOn: practitioner.appointed_on,
      ceasedToActOn: practitioner.ceased_to_act_on,
    })),
  };
}

const newest = (a, b) => (b || "").localeCompare(a || "");

// What a read that stopped short tells the page.
function stoppedShort(answer) {
  return {
    partial: true,
    ...(answer.retryAfterSeconds ? { retryAfterSeconds: answer.retryAfterSeconds } : {}),
    ...(answer.callLimitReached ? { callLimitReached: true } : {}),
    ...(answer.tooLarge ? { tooLarge: true } : {}),
  };
}

/**
 * The charges and insolvency report of a company.
 * @param {string} companyNumber
 * @returns {Promise<object>} readAt (the oldest read), hasCharges, hasInsolvencyHistory, charges
 *   ({counts, items, truncated}) and insolvency ({cases}), each null when the profile says there are
 *   none; partial with its reason when a read stopped short; notFound when the register has no such company
 */
export async function chargesReport(companyNumber) {
  const profile = await cachedCompaniesHouseGet(companyNumber, `/company/${companyNumber}`, {}, { kind: "profile" });
  if (!profile.ok) {
    if (profile.status === 404) return { notFound: true, readAt: profile.readAt, charges: null, insolvency: null };
    if (profile.status === 429 || profile.tooLarge) return { ...stoppedShort(profile), charges: null, insolvency: null };
    throw new Error(`Companies House answered ${profile.status} for the company profile`);
  }

  const hasCharges = profile.data.has_charges === true;
  const hasInsolvencyHistory = profile.data.has_insolvency_history === true;
  const reads = [profile.readAt];
  const report = { hasCharges, hasInsolvencyHistory, charges: null, insolvency: null };

  if (hasCharges) {
    const answer = await cachedCompaniesHouseGetAllPages(
      companyNumber,
      `/company/${companyNumber}/charges`,
      {},
      {
        kind: "charges",
        maxPages: CHARGE_PAGES,
      },
    );
    const items = answer.ok ? answer.data.items : answer.partialItems || [];
    if (answer.ok) reads.push(answer.readAt);
    else if (answer.status === 404) reads.push(answer.readAt);
    else if (answer.status === 429 || answer.tooLarge) Object.assign(report, stoppedShort(answer));
    else throw new Error(`Companies House answered ${answer.status} for the charges`);
    const rows = items.map(chargeRow).sort((a, b) => newest(a.createdOn, b.createdOn));
    report.charges = {
      counts: {
        outstanding: rows.filter((row) => row.status === "outstanding").length,
        partSatisfied: rows.filter((row) => row.status === "part-satisfied").length,
        satisfied: rows.filter((row) => row.status === "satisfied").length,
      },
      items: rows,
      truncated: answer.ok ? answer.data.truncated === true : false,
    };
  }

  if (hasInsolvencyHistory && !report.partial) {
    const answer = await cachedCompaniesHouseGet(companyNumber, `/company/${companyNumber}/insolvency`, {}, { kind: "insolvency" });
    if (answer.ok) {
      reads.push(answer.readAt);
      report.insolvency = { cases: (answer.data.cases || []).map(caseRow) };
    } else if (answer.status === 404) {
      reads.push(answer.readAt);
      report.insolvency = { cases: [] };
    } else if (answer.status === 429 || answer.tooLarge) {
      Object.assign(report, stoppedShort(answer));
    } else {
      throw new Error(`Companies House answered ${answer.status} for the insolvency`);
    }
  }

  const readAt = reads.filter(Boolean).sort()[0];
  return { ...(readAt ? { readAt } : {}), ...report };
}
