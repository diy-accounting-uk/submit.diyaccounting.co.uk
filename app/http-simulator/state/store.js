// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/state/store.js
// In-memory state store for the HTTP simulator

const state = {
  // Submitted VAT returns keyed by `${vrn}:${periodKey}`
  submittedReturns: new Map(),
  // The period key each obligation was given, keyed by `${vrn}:${scenario}:${start}:${end}`
  periodKeys: new Map(),
  // Authorization codes keyed by code value
  authorizationCodes: new Map(),
  // Businesses created through the Self Assessment Test Support API, keyed by normalised NINO
  testSupportBusinesses: new Map(),
  // HMRC Assist reports issued by this simulator, keyed by reportId
  assistReports: new Map(),
  // The businesses the business list last answered for a NINO, keyed by normalised NINO
  listedBusinesses: new Map(),
  // Self-employment period summaries held for a business, keyed by `${nino}:${businessId}:${periodId}`
  // for a dated period and `${nino}:${businessId}:${taxYear}` for a cumulative tax year
  periodSummaries: new Map(),
  // Foreign properties created through Create Foreign Property Details, keyed by `${nino}:${businessId}`
  foreignProperties: new Map(),
  // Country codes in the foreign property annual submission last saved, keyed by `${nino}:${taxYear}`
  foreignAnnualCountries: new Map(),
  // Reliefs and charges bodies saved by PUT, keyed by `${kind}:${nino}:${taxYear}`
  itsaReliefsAndCharges: new Map(),
  // State benefits held for a NINO and tax year, keyed by `${nino}:${taxYear}`
  stateBenefits: new Map(),
  // CIS deductions a subcontractor submitted, keyed by submissionId
  cisDeductions: new Map(),
  incomeRecords: new Map(),
  // Test Support vendor-state checkpoints: the NINO and its test-support businesses when taken, keyed by checkpointId
  vendorStateCheckpoints: new Map(),
  // Bodies a Gov-Test-Scenario: STATEFUL create or amend saved, keyed by `${resource}|${key}`
  statefulSaves: new Map(),
};

/**
 * Reset all state (call between tests)
 */
export function reset() {
  state.submittedReturns.clear();
  state.periodKeys.clear();
  state.authorizationCodes.clear();
  state.testSupportBusinesses.clear();
  state.assistReports.clear();
  state.periodSummaries.clear();
  state.listedBusinesses.clear();
  state.foreignProperties.clear();
  state.foreignAnnualCountries.clear();
  state.itsaReliefsAndCharges.clear();
  state.stateBenefits.clear();
  state.cisDeductions.clear();
  state.incomeRecords.clear();
  state.vendorStateCheckpoints.clear();
  state.statefulSaves.clear();
}

/**
 * Remember the period summary a create or amend call sent, so a later read returns it
 * @param {string} key - `${nino}:${businessId}:${periodId or taxYear}`, NINO upper case without spaces
 * @param {Object} summary - Period summary body
 */
export function storePeriodSummary(key, summary) {
  state.periodSummaries.set(key, summary);
}

/**
 * Get the period summary an earlier create or amend call stored
 * @param {string} key - Key the summary was stored under
 * @returns {Object|undefined}
 */
export function getPeriodSummary(key) {
  return state.periodSummaries.get(key);
}

/**
 * Remember the businesses the business list answered for a NINO, so a later read can name the same ones
 * @param {string} nino - National Insurance number
 * @param {{typeOfBusiness: string, businessId: string}[]} businesses - The list as answered
 */
export function rememberListedBusinesses(nino, businesses) {
  state.listedBusinesses.set(String(nino).replace(/\s+/g, "").toUpperCase(), businesses);
}

/**
 * The businesses the business list last answered for a NINO, or an empty list before it has answered
 * @param {string} nino - National Insurance number
 * @returns {{typeOfBusiness: string, businessId: string}[]}
 */
export function getListedBusinesses(nino) {
  return state.listedBusinesses.get(String(nino).replace(/\s+/g, "").toUpperCase()) ?? [];
}

/**
 * Every dated self-employment period held for a business whose start falls in a tax year, earliest first
 * @param {string} nino - National Insurance number
 * @param {string} businessId - Business ID
 * @param {string} taxYear - Tax year, such as 2024-25, which runs from 6 April of its first year to 5 April of the next
 * @returns {{periodId: string, periodStartDate: string, periodEndDate: string}[]}
 */
export function datedPeriodsFor(nino, businessId, taxYear) {
  const prefix = `${String(nino).replace(/\s+/g, "").toUpperCase()}:${businessId}:`;
  const firstYear = Number(String(taxYear).slice(0, 4));
  const yearStart = `${firstYear}-04-06`;
  const yearEnd = `${firstYear + 1}-04-05`;
  const held = [];
  for (const key of state.periodSummaries.keys()) {
    if (!key.startsWith(prefix)) continue;
    const periodId = key.slice(prefix.length);
    const [periodStartDate, periodEndDate] = periodId.split("_");
    if (!periodEndDate || periodStartDate < yearStart || periodStartDate > yearEnd) continue;
    held.push({ periodId, periodStartDate, periodEndDate });
  }
  return held.sort((a, b) => a.periodStartDate.localeCompare(b.periodStartDate));
}

/**
 * Every cumulative self-employment summary held for a NINO and tax year, one per business
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year, such as 2026-27
 * @returns {{businessId: string, summary: Object}[]}
 */
export function cumulativeSummariesFor(nino, taxYear) {
  const prefix = `${String(nino).replace(/\s+/g, "").toUpperCase()}:`;
  const held = [];
  for (const [key, summary] of state.periodSummaries) {
    if (!key.startsWith(prefix) || !key.endsWith(`:${taxYear}`)) continue;
    held.push({ businessId: key.slice(prefix.length, key.length - taxYear.length - 1), summary });
  }
  return held;
}

/**
 * Build the key a self-employment period summary is stored under
 * @param {string} nino - National Insurance number
 * @param {string} businessId - Business ID
 * @param {string} periodOrTaxYear - Period ID of a dated period, or tax year of a cumulative total
 * @returns {string}
 */
export function periodSummaryKey(nino, businessId, periodOrTaxYear) {
  return `${String(nino).replace(/\s+/g, "").toUpperCase()}:${businessId}:${periodOrTaxYear}`;
}

/**
 * Remember an HMRC Assist report this simulator issued
 * @param {string} reportId - Report id
 * @param {Object} data - Identifiers and correlation id the report was issued with
 */
export function storeAssistReport(reportId, data) {
  state.assistReports.set(reportId, data);
}

/**
 * Get an issued HMRC Assist report
 * @param {string} reportId - Report id
 * @returns {Object|undefined}
 */
export function getAssistReport(reportId) {
  return state.assistReports.get(reportId);
}

/**
 * The period key an obligation was given the first time it was listed, so every later listing,
 * submission and read for that VAT registration number names the same key, as HMRC's do.
 * @param {string} key - `${vrn}:${scenario}:${start}:${end}`
 * @param {() => string} makeKey - makes the key the first time
 * @returns {string}
 */
export function periodKeyFor(key, makeKey) {
  if (!state.periodKeys.has(key)) state.periodKeys.set(key, makeKey());
  return state.periodKeys.get(key);
}

/**
 * Store a submitted VAT return
 * @param {string} vrn - VAT registration number
 * @param {string} periodKey - Period key
 * @param {Object} data - Return data
 */
export function storeReturn(vrn, periodKey, data) {
  state.submittedReturns.set(`${vrn}:${periodKey}`, data);
}

/**
 * Get a submitted VAT return
 * @param {string} vrn - VAT registration number
 * @param {string} periodKey - Period key
 * @returns {Object|undefined}
 */
export function getReturn(vrn, periodKey) {
  return state.submittedReturns.get(`${vrn}:${periodKey}`);
}

/**
 * Store an authorization code
 * @param {string} code - Authorization code
 * @param {Object} data - Associated data (client_id, redirect_uri, username, etc.)
 */
export function storeAuthorizationCode(code, data) {
  state.authorizationCodes.set(code, {
    ...data,
    createdAt: Date.now(),
  });
}

/**
 * Get and consume an authorization code
 * @param {string} code - Authorization code
 * @returns {Object|undefined}
 */
export function consumeAuthorizationCode(code) {
  const data = state.authorizationCodes.get(code);
  state.authorizationCodes.delete(code);
  return data;
}

function normaliseNino(nino) {
  return String(nino).replace(/\s+/g, "").toUpperCase();
}

/**
 * Record a business created through the Self Assessment Test Support API against a NINO, so the
 * ITSA Business Details list can hand it back to the run that created it.
 * @param {string} nino - National Insurance number
 * @param {Object} business - the business, carrying at least businessId and typeOfBusiness
 */
export function addTestSupportBusiness(nino, business) {
  const key = normaliseNino(nino);
  const businesses = state.testSupportBusinesses.get(key) || [];
  businesses.push(business);
  state.testSupportBusinesses.set(key, businesses);
}

/**
 * Get every business created through the Self Assessment Test Support API for a NINO.
 * @param {string} nino - National Insurance number
 * @returns {Object[]}
 */
export function getTestSupportBusinesses(nino) {
  return state.testSupportBusinesses.get(normaliseNino(nino)) || [];
}

/**
 * Forget the businesses the Self Assessment Test Support API created for a NINO.
 * @param {string} nino - National Insurance number
 * @returns {boolean} whether any were held
 */
export function deleteTestSupportBusinesses(nino) {
  return state.testSupportBusinesses.delete(normaliseNino(nino));
}

/**
 * Keep a vendor-state checkpoint of a NINO's test-support businesses.
 * @param {string} checkpointId
 * @param {string} nino - National Insurance number
 */
export function storeVendorStateCheckpoint(checkpointId, nino) {
  const key = normaliseNino(nino);
  state.vendorStateCheckpoints.set(checkpointId, { nino: key, businesses: [...(state.testSupportBusinesses.get(key) || [])] });
}

/**
 * Put a NINO's test-support businesses back as a checkpoint kept them.
 * @param {string} checkpointId
 * @returns {boolean} whether the checkpoint was held
 */
export function restoreVendorStateCheckpoint(checkpointId) {
  const checkpoint = state.vendorStateCheckpoints.get(checkpointId);
  if (!checkpoint) return false;
  state.testSupportBusinesses.set(checkpoint.nino, [...checkpoint.businesses]);
  return true;
}

/**
 * Remember a foreign property created through Create Foreign Property Details.
 * @param {string} nino - National Insurance number
 * @param {string} businessId - Business ID
 * @param {Object} property - carries propertyId, propertyName, countryCode and submittedOn, and optionally endDate and endReason
 */
export function addForeignProperty(nino, businessId, property) {
  const key = `${normaliseNino(nino)}:${businessId}`;
  const properties = state.foreignProperties.get(key) || [];
  properties.push(property);
  state.foreignProperties.set(key, properties);
}

/**
 * Get the foreign properties created for a NINO and business ID.
 * @param {string} nino - National Insurance number
 * @param {string} businessId - Business ID
 * @returns {Object[]}
 */
export function getForeignProperties(nino, businessId) {
  return state.foreignProperties.get(`${normaliseNino(nino)}:${businessId}`) || [];
}

/**
 * Get every foreign property created for a NINO, across its businesses.
 * @param {string} nino - National Insurance number
 * @returns {Object[]}
 */
export function getForeignPropertiesForNino(nino) {
  const prefix = `${normaliseNino(nino)}:`;
  return [...state.foreignProperties.entries()].filter(([key]) => key.startsWith(prefix)).flatMap(([, properties]) => properties);
}

/**
 * Find a foreign property by its propertyId across the businesses of a NINO.
 * @param {string} nino - National Insurance number
 * @param {string} propertyId - Property ID
 * @returns {Object|undefined} the stored property, which a caller may change in place
 */
export function findForeignProperty(nino, propertyId) {
  return getForeignPropertiesForNino(nino).find((property) => property.propertyId === propertyId);
}

/**
 * Remember the countries a foreign property annual submission was saved with, replacing any earlier save.
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year
 * @param {string[]} countryCodes - Country codes of the saved entries
 */
export function storeForeignAnnualCountries(nino, taxYear, countryCodes) {
  state.foreignAnnualCountries.set(`${normaliseNino(nino)}:${taxYear}`, countryCodes);
}

/**
 * Get the countries the last foreign property annual submission for a tax year was saved with.
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year
 * @returns {string[]} the country codes, empty when nothing was saved
 */
export function getForeignAnnualCountries(nino, taxYear) {
  return state.foreignAnnualCountries.get(`${normaliseNino(nino)}:${taxYear}`) || [];
}

/**
 * Remember a reliefs or charges body saved by a create or amend call, replacing any earlier save.
 * @param {string} kind - Which API resource: pensionReliefs, giftAid or childBenefitCharge
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year
 * @param {Object} entry - the saved body with its submittedOn
 */
export function storeReliefOrCharge(kind, nino, taxYear, entry) {
  state.itsaReliefsAndCharges.set(`${kind}:${normaliseNino(nino)}:${taxYear}`, entry);
}

/**
 * Get a saved reliefs or charges body.
 * @param {string} kind - Which API resource
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year
 * @returns {Object|undefined}
 */
export function getReliefOrCharge(kind, nino, taxYear) {
  return state.itsaReliefsAndCharges.get(`${kind}:${normaliseNino(nino)}:${taxYear}`);
}

/**
 * Remove a saved reliefs or charges body.
 * @param {string} kind - Which API resource
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year
 * @returns {boolean} true when something was removed
 */
export function deleteReliefOrCharge(kind, nino, taxYear) {
  return state.itsaReliefsAndCharges.delete(`${kind}:${normaliseNino(nino)}:${taxYear}`);
}

/**
 * Get the state benefits held for a NINO and tax year, creating the list with the benefits HMRC
 * holds the first time it is asked for.
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year
 * @param {() => Object[]} makeHmrcBenefits - makes the HMRC-held benefits the first time
 * @returns {Object[]} the stored list, which a caller may change in place; each entry has source "hmrc" or "customer"
 */
export function getStateBenefits(nino, taxYear, makeHmrcBenefits) {
  const key = `${normaliseNino(nino)}:${taxYear}`;
  if (!state.stateBenefits.has(key)) state.stateBenefits.set(key, makeHmrcBenefits());
  return state.stateBenefits.get(key);
}

/**
 * The state benefits held for a NINO and tax year, without making HMRC's own on a first read.
 * @param {string} nino - National Insurance number
 * @param {string} taxYear - Tax year
 * @returns {Object[]} the stored benefits, or none when the year has not been read or written
 */
export function heldStateBenefits(nino, taxYear) {
  return state.stateBenefits.get(`${normaliseNino(nino)}:${taxYear}`) || [];
}

/**
 * Keep a subcontractor's CIS deductions for one contractor and tax year
 * @param {string} submissionId
 * @param {{nino: string, taxYear: string, fromDate: string, toDate: string, contractorName: string, employerRef: string, periodData: Object[]}} submission
 */
export function storeCisDeductions(submissionId, submission) {
  state.cisDeductions.set(submissionId, submission);
}

/**
 * The CIS deductions kept under a submission id
 * @param {string} submissionId
 * @returns {Object|undefined}
 */
export function getCisDeductions(submissionId) {
  return state.cisDeductions.get(submissionId);
}

/**
 * Forget the CIS deductions kept under a submission id
 * @param {string} submissionId
 * @returns {boolean} whether any were kept
 */
export function deleteCisDeductions(submissionId) {
  return state.cisDeductions.delete(submissionId);
}

/**
 * Every CIS submission kept for a NINO and tax year
 * @param {string} nino - upper case without spaces
 * @param {string} taxYear
 * @returns {Array<{submissionId: string}>}
 */
export function listCisDeductions(nino, taxYear) {
  return [...state.cisDeductions.entries()]
    .filter(([, submission]) => submission.nino === nino && submission.taxYear === taxYear)
    .map(([submissionId, submission]) => ({ submissionId, ...submission }));
}

/**
 * Keep one record of an income add-on (dividends, a savings account or its interest, an employment,
 * pensions income) under its kind and key
 * @param {string} kind - e.g. "dividends", "savings-account", "employment"
 * @param {string} key - the NINO first, then the parts that make the record its own
 * @param {Object} record
 */
export function storeIncomeRecord(kind, key, record) {
  state.incomeRecords.set(`${kind}|${key}`, record);
}

/** The income record kept under a kind and key, or undefined */
export function getIncomeRecord(kind, key) {
  return state.incomeRecords.get(`${kind}|${key}`);
}

/** Forget an income record; answers whether one was kept */
export function deleteIncomeRecord(kind, key) {
  return state.incomeRecords.delete(`${kind}|${key}`);
}

/** Every income record of a kind whose key starts with the prefix, in the order they were kept */
export function listIncomeRecords(kind, keyPrefix) {
  const start = `${kind}|${keyPrefix}`;
  return [...state.incomeRecords.entries()].filter(([key]) => key.startsWith(start)).map(([, record]) => record);
}

/**
 * Keep the body a STATEFUL create or amend saved, so a STATEFUL read of the same resource returns it
 * @param {string} resource - e.g. "loss-claims"
 * @param {string} key - the NINO, upper case without spaces, first, then the parts that make the resource its own
 * @param {Object} body
 */
export function storeStatefulSave(resource, key, body) {
  state.statefulSaves.set(`${resource}|${key}`, body);
}

/** The key a self-employment annual submission is held under: NINO, business and tax year */
export function annualSubmissionKey(nino, businessId, taxYear) {
  return `${String(nino).replace(/\s+/g, "").toUpperCase()}:${businessId}:${taxYear}`;
}

/** The body a STATEFUL create or amend saved, or undefined */
export function getStatefulSave(resource, key) {
  return state.statefulSaves.get(`${resource}|${key}`);
}

/** Forget a STATEFUL save; answers whether one was kept */
export function deleteStatefulSave(resource, key) {
  return state.statefulSaves.delete(`${resource}|${key}`);
}
