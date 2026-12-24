// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companiesHousePublicDeadlines.js
// A company's filing deadlines, and a company search by name, from the Companies House public
// register for a caller with no account. The public route and the hosted MCP server's
// company_filing_deadlines both read through here. Each read is charged to the caller's budget on the
// one shared API key (all public lookups, unless the caller names another), and counted.

import { createLogger } from "../lib/logger.js";
import { HttpTimeoutError } from "../lib/httpFetch.js";
import { emitMetric } from "../lib/emfMetrics.js";
import { companiesHouseHttpGet, isValidCompanyNumber } from "./companiesHouseApi.js";
import { PUBLIC_LOOKUP_CALLS, publicLookupRefusal, stopCompaniesHouseLookups } from "./companiesHouseLookupLimit.js";

const logger = createLogger({ source: "app/services/companiesHousePublicDeadlines.js" });

export const METRICS_NAMESPACE = "Submit/Business";
export const ORIGIN_REQUEST_METRIC = "PublicCompanyDeadlinesOriginRequest";
export const COMPANIES_HOUSE_429_METRIC = "PublicCompanyDeadlinesCompaniesHouse429";
// Counted each time the budget of all public lookups refuses a lookup; its alarm shows the budget spent.
export const PUBLIC_BUDGET_SPENT_METRIC = "PublicCompaniesHouseBudgetSpent";

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;
const MAX_MATCHES = 5;
// CloudFront and this container keep a found answer this long. Companies House dates change only
// when a filing is accepted, so ten minutes shows a new filing quickly and cuts the calls on a
// popular company.
export const FOUND_CACHE_SECONDS = 600;
const FOUND_CACHE_COMPANIES = 500;
const RETRY_AFTER_SECONDS = 300;

const foundAnswers = new Map();

/** Forgets the found answers this container keeps. */
export function resetFoundAnswers() {
  foundAnswers.clear();
}

export function countOriginRequest(kind, outcome) {
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: ORIGIN_REQUEST_METRIC, dimensions: { Kind: kind, Outcome: outcome } });
}

// One field at a time: nothing else from the Companies House answer reaches the caller.
export function deadlinesFromProfile(data) {
  return {
    companyNumber: data.company_number,
    companyName: data.company_name,
    companyStatus: data.company_status,
    companyType: data.type,
    accountsNextDue: data.accounts?.next_accounts?.due_on,
    accountsNextPeriodStart: data.accounts?.next_accounts?.period_start_on,
    accountsNextPeriodEnd: data.accounts?.next_accounts?.period_end_on,
    accountsOverdue: data.accounts?.next_accounts?.overdue,
    accountsLastPeriodEnd: data.accounts?.last_accounts?.period_end_on,
    confirmationStatementNextDue: data.confirmation_statement?.next_due,
    lastAccountsType: data.accounts?.last_accounts?.type,
  };
}

function matchesFromSearch(data) {
  return (data.items || []).slice(0, MAX_MATCHES).map((item) => ({
    companyNumber: item.company_number,
    companyName: item.title,
    companyStatus: item.company_status,
    companyType: item.company_type,
  }));
}

async function failureOutcome(kind, chResponse) {
  if (chResponse.status === 404) {
    countOriginRequest(kind, "not_found");
    return { outcome: "not_found", message: "No company with that number" };
  }
  if (chResponse.status === 429) {
    await stopCompaniesHouseLookups(chResponse.headers?.["retry-after"]);
    countOriginRequest(kind, "rate_limited");
    emitMetric({ namespace: METRICS_NAMESPACE, metricName: COMPANIES_HOUSE_429_METRIC });
    const retryAfter = Number.parseInt(chResponse.headers?.["retry-after"], 10);
    return {
      outcome: "rate_limited",
      message: "Companies House is busy. Try again in a few minutes.",
      retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : RETRY_AFTER_SECONDS,
    };
  }
  countOriginRequest(kind, "upstream_error");
  logger.warn({ message: "Companies House request failed", kind, status: chResponse.status });
  return { outcome: "upstream_error", message: "Companies House did not answer. Try again in a few minutes." };
}

// Charges the lookup to its budget; refused once that is spent, or while Companies House has stopped
// lookups on the shared key.
async function budgetRefusal(kind, refusalOf) {
  const refusal = await refusalOf(PUBLIC_LOOKUP_CALLS.deadlines);
  if (!refusal) return null;
  countOriginRequest(kind, refusal.reason);
  if (refusal.reason === "budget_spent") emitMetric({ namespace: METRICS_NAMESPACE, metricName: PUBLIC_BUDGET_SPENT_METRIC });
  return { outcome: "refused", message: "Companies House lookups are busy. Try again in a few minutes.", refusal };
}

async function readRegister(kind, refusalOf, endpoint, queryParams, answerOf) {
  const refused = await budgetRefusal(kind, refusalOf);
  if (refused) return refused;
  let chResponse;
  try {
    chResponse = await companiesHouseHttpGet(endpoint, queryParams);
  } catch (error) {
    if (!(error instanceof HttpTimeoutError)) throw error;
    countOriginRequest(kind, "timeout");
    logger.warn({ message: "A Companies House read timed out", kind, url: error.url, timeoutMs: error.timeoutMs });
    return { outcome: "timeout", message: "Companies House is slow to answer. Try again in a few minutes." };
  }
  if (!chResponse.ok) return failureOutcome(kind, chResponse);
  countOriginRequest(kind, "found");
  return { outcome: "found", data: answerOf(chResponse.data), maxAgeSeconds: FOUND_CACHE_SECONDS };
}

function invalid(kind, message) {
  countOriginRequest(kind, "invalid");
  return { outcome: "invalid", message };
}

function keptAnswer(companyNumber) {
  const kept = foundAnswers.get(companyNumber);
  if (!kept) return null;
  const maxAgeSeconds = Math.floor((kept.expiresAt - Date.now()) / 1000);
  if (maxAgeSeconds > 0) return { outcome: "found", data: kept.data, maxAgeSeconds };
  foundAnswers.delete(companyNumber);
  return null;
}

function keepAnswer(companyNumber, data) {
  foundAnswers.set(companyNumber, { data, expiresAt: Date.now() + FOUND_CACHE_SECONDS * 1000 });
  if (foundAnswers.size > FOUND_CACHE_COMPANIES) foundAnswers.delete(foundAnswers.keys().next().value);
}

/**
 * One company's name, status, type and filing deadlines. A found answer is kept in this container
 * for ten minutes, and a kept answer makes no Companies House call and charges nothing.
 * @param {string} companyNumber
 * @param {(calls: number) => Promise<{seconds: number, reason: string}|null>} [refusalOf] - charges the
 *   calls to the caller's budget and answers a refusal; the budget of all public lookups by default
 * @returns {Promise<{outcome: "found", data: object, maxAgeSeconds: number}
 *   |{outcome: "invalid"|"not_found"|"upstream_error"|"timeout", message: string}
 *   |{outcome: "rate_limited", message: string, retryAfterSeconds: number}
 *   |{outcome: "refused", message: string, refusal: {seconds: number, reason: string}}>}
 */
export async function lookUpCompanyDeadlines(companyNumber, refusalOf = publicLookupRefusal) {
  const { valid, normalised } = isValidCompanyNumber(companyNumber);
  if (!valid) return invalid("lookup", "Invalid company number - must be 8 characters");
  const kept = keptAnswer(normalised);
  if (kept) {
    countOriginRequest("lookup", "found");
    return kept;
  }
  const result = await readRegister("lookup", refusalOf, `/company/${normalised}`, {}, deadlinesFromProfile);
  if (result.outcome === "found") keepAnswer(normalised, result.data);
  return result;
}

/**
 * Up to five companies whose name or number matches.
 * @param {string} query
 * @returns {Promise<object>} an outcome as lookUpCompanyDeadlines answers it, with data.items when found
 */
export async function searchCompanies(query) {
  const term = String(query).trim();
  if (term.length < MIN_QUERY_LENGTH || term.length > MAX_QUERY_LENGTH) {
    return invalid("search", `Search term must be between ${MIN_QUERY_LENGTH} and ${MAX_QUERY_LENGTH} characters`);
  }
  return readRegister("search", publicLookupRefusal, "/search/companies", { q: term, items_per_page: MAX_MATCHES }, (data) => ({
    items: matchesFromSearch(data),
  }));
}
