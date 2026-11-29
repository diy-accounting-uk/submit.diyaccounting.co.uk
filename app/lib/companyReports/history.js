// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/companyReports/history.js
// The registered office and name history report: each previous company name with the dates it
// applied, each change of registered office with the old and new addresses where the filing states
// them, and the two flags Companies House sets on a registered office. A change whose filing states
// no old address links the filing; trading names are not on the register.

import { cachedCompaniesHouseGet, cachedCompaniesHouseGetAllPages } from "../../services/companiesHouseCache.js";

// The module states names, dates and addresses only; the words its view shows are on the reports page.
export const REPORT_WORDING = [];

/** The filing history types of a change of registered office: a company's, and a limited liability partnership's. */
export const REGISTERED_OFFICE_CHANGES = new Set(["AD01", "LLAD01"]);

const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);

/**
 * Each previous name, newest first, as the profile lists it.
 * @param {object} profile - the trimmed profile
 * @param {object[]} nameFilings - the filing history items of category change-of-name, newest first
 * @returns {Array<{name: string, from: string|null, to: string|null, transactionId?: string}>}
 */
export function previousNames(profile, nameFilings = []) {
  return (profile?.previous_company_names || [])
    .filter((previous) => text(previous.name))
    .map((previous) => {
      const to = previous.ceased_on ?? null;
      // The filing that made the change carries the day the old name ceased, as its own date or the
      // date the change took effect.
      const filing = to ? nameFilings.find((item) => item.date === to || item.action_date === to) : undefined;
      return {
        name: previous.name.trim(),
        from: previous.effective_from ?? null,
        to,
        ...(filing ? { transactionId: filing.transaction_id } : {}),
      };
    });
}

/**
 * Each change of registered office, newest first, with the addresses its filing states.
 * @param {object[]} addressFilings - the filing history items of category address
 * @returns {Array<{transactionId: string, changedOn: string|null, processedOn: string|null, oldAddress: string|null, newAddress: string|null}>}
 */
export function registeredOfficeChanges(addressFilings) {
  return addressFilings
    .filter((item) => REGISTERED_OFFICE_CHANGES.has(item.type))
    .map((item) => ({
      transactionId: item.transaction_id,
      changedOn: item.description_values?.change_date ?? item.action_date ?? item.date ?? null,
      processedOn: item.date ?? null,
      oldAddress: text(item.description_values?.old_address),
      newAddress: text(item.description_values?.new_address),
    }));
}

function oldest(readAts) {
  return readAts.filter(Boolean).sort()[0];
}

/**
 * The registered office and name history report of one company.
 * @param {string} companyNumber
 * @returns {Promise<object>} names, the registered office changes, the two flags, the read time,
 *   namesRead and officeChangesRead (false when that read failed, so an empty list is not read as
 *   none), and partial with retryAfterSeconds or callLimitReached when Companies House's limit cut it short
 */
export async function historyReport(companyNumber) {
  const profile = await cachedCompaniesHouseGet(companyNumber, `/company/${companyNumber}`, {}, { kind: "profile" });
  if (!profile.ok && profile.status === 404) return { notFound: true, names: [], officeChanges: [], readAt: profile.readAt };
  // The whole filing history, through the cache pages every report that reads it shares; the report
  // takes the address and change of name items from it.
  const history = await cachedCompaniesHouseGetAllPages(
    companyNumber,
    `/company/${companyNumber}/filing-history`,
    {},
    { kind: "filingHistory" },
  );
  const items = history.ok ? history.data.items : history.partialItems || [];
  const stop = [profile, history].find((answer) => !answer.ok && answer.status === 429);
  const profileData = profile.ok ? profile.data : {};

  return {
    names: previousNames(
      profileData,
      items.filter((item) => item.category === "change-of-name"),
    ),
    officeChanges: registeredOfficeChanges(items.filter((item) => item.category === "address")),
    namesRead: profile.ok,
    officeChangesRead: history.ok,
    inDispute: profileData.registered_office_is_in_dispute === true,
    undeliverable: profileData.undeliverable_registered_office_address === true,
    readAt: oldest([profile.readAt, history.readAt]),
    ...(history.ok && history.data.truncated ? { truncated: true } : {}),
    ...(stop ? { partial: true } : {}),
    ...(stop?.retryAfterSeconds ? { retryAfterSeconds: stop.retryAfterSeconds } : {}),
    ...(stop?.callLimitReached ? { callLimitReached: true } : {}),
  };
}
