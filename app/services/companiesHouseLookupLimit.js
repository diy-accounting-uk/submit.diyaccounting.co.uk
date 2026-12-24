// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companiesHouseLookupLimit.js
// Limits on the Companies House calls signed-in lookups drive on the shared API key, which allows
// 600 calls in five minutes for everyone: each account's share, and a budget for all signed-in
// lookups together. A route that calls Companies House directly charges the most calls it can make
// before it calls; a route that reads through the shared cache checks the limits before it reads
// and charges the calls it made afterwards, so an answer from the cache charges nothing. A lookup
// past either limit in a five-minute window gets a JSON 429 until the window ends, saying whose
// limit refused it. After Companies House itself answers 429, every lookup, signed in or public,
// stops for the time its Retry-After names.

import { createLogger } from "../lib/logger.js";
import { http429TooManyRequestsResponse, http502BadGatewayResponse } from "../lib/httpResponseHelper.js";
import { getCachedValue, incrementRateCounter, putCachedValue } from "../data/dynamoDbSecurityStateRepository.js";
import { hashSub } from "./subHasher.js";
import { httpResponseFromCompaniesHouseResponse } from "./companiesHouseApi.js";

const logger = createLogger({ source: "app/services/companiesHouseLookupLimit.js" });

// A quarter of the key's 600 calls in five minutes: enough for a full watch list and several
// company drill-downs, and short of what would starve every other account.
export const LOOKUP_CALLS_PER_ACCOUNT_PER_WINDOW = 150;

// All signed-in lookups together stop at three quarters of the key's 600 calls, so the key is not
// driven into Companies House's own limit and the public lookups and the filings keep the rest.
export const LOOKUP_CALLS_FOR_ALL_ACCOUNTS_PER_WINDOW = 450;
const ALL_ACCOUNTS = "all-signed-in-lookups";
// The event a refusal by the budget of all logs, which a metric filter counts for the alarm.
export const LOOKUP_BUDGET_REFUSED_EVENT = "CompaniesHouseLookupBudgetRefused";
const WINDOW_SECONDS = 300;

// All public lookups together, which need no sign-in, stop at a sixth of the key's 600 calls. The
// WAF limits each address; this limits every address together, so callers spread over many
// addresses cannot spend the calls the signed-in lookups and the filings need.
export const PUBLIC_LOOKUP_CALLS_PER_WINDOW = 100;
const ALL_PUBLIC = "all-public-lookups";

// Calls of the hosted MCP server's tools with no sign-in are public lookups that stop at 40 of those
// 100, so a run of them leaves 60 for the deadlines page and the spreadsheets site's lookups.
export const ANONYMOUS_MCP_LOOKUP_CALLS_PER_WINDOW = 40;
const ANONYMOUS_MCP = "anonymous-mcp-lookups";

// The most Companies House calls each public lookup makes on the shared key.
export const PUBLIC_LOOKUP_CALLS = {
  deadlines: 1,
  register: 5,
};

// The most Companies House calls each signed-in lookup makes on the shared key.
export const LOOKUP_CALLS = {
  search: 1,
  profile: 1,
  registeredOffice: 1,
  officers: 1,
  psc: 1,
  filingHistory: 5,
  filedAccounts: 15,
  filedDocument: 3,
  lastAccounts: 3,
  // A report reads the register through the shared cache and is charged the calls it makes; a cold
  // report makes at most 20.
  report: 20,
  companyData: 1,
};

// Adds a lookup's calls to one counter for this window and answers the calls counted so far, or null
// when the counter cannot be written: as the support ticket limit does, the lookup is then left to
// the WAF's per-address rule, rather than every account's lookups being refused.
async function charge(identifier, window, calls) {
  try {
    return await incrementRateCounter({ namespace: "chlookup", identifier, minute: window, hits: calls });
  } catch (error) {
    logger.warn({ message: "Companies House lookup counter failed", error: error.message });
    return null;
  }
}

// The one stop every lookup reads and sets after Companies House answers 429 on the shared key.
const STOP_KEY = "chlookup#stopped";
// Companies House counts its limit in five-minute windows; a 429 with no Retry-After stops for one.
const STOP_SECONDS_WITHOUT_RETRY_AFTER = WINDOW_SECONDS;

function secondsLeftInWindow() {
  return Math.max(1, Math.ceil(WINDOW_SECONDS - ((Date.now() / 1000) % WINDOW_SECONDS)));
}

/**
 * The seconds left in the stop that a Companies House 429 set, or 0 when there is none. Where the
 * security state table is not configured, or the stop cannot be read, no stop applies.
 * @returns {Promise<number>}
 */
export async function companiesHouseStopSecondsLeft() {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME) return 0;
  try {
    const stop = await getCachedValue(STOP_KEY);
    const secondsLeft = Math.ceil(((stop?.until ?? 0) - Date.now()) / 1000);
    return secondsLeft > 0 ? secondsLeft : 0;
  } catch (error) {
    logger.warn({ message: "Companies House stop could not be read", error: error.message });
    return 0;
  }
}

/**
 * Stops every lookup on the shared key for the seconds Companies House's Retry-After names, or
 * five minutes when it names none. Where the security state table is not configured, or the stop
 * cannot be written, nothing is stored.
 * @param {string|number|undefined} retryAfter - the 429's Retry-After header
 */
export async function stopCompaniesHouseLookups(retryAfter) {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME) return;
  const named = Number.parseInt(retryAfter, 10);
  const seconds = Number.isFinite(named) && named > 0 ? named : STOP_SECONDS_WITHOUT_RETRY_AFTER;
  try {
    await putCachedValue(STOP_KEY, { until: Date.now() + seconds * 1000 }, seconds);
    logger.warn({ message: "Companies House answered 429; lookups on the shared key stop", seconds });
  } catch (error) {
    logger.warn({ message: "Companies House stop could not be written", error: error.message });
  }
}

// Whose limit refused a signed-in lookup: Companies House's own stop, the account's share of the key,
// or the budget of all signed-in lookups.
export const REFUSED_BY_COMPANIES_HOUSE = "companies_house";
export const REFUSED_BY_ACCOUNT_SHARE = "account_share";
export const REFUSED_BY_ALL_ACCOUNTS = "all_accounts";

const currentWindow = () => Math.floor(Date.now() / 1000 / WINDOW_SECONDS);

function accountShareRefusal(used) {
  logger.warn({ message: "Companies House lookups refused, the account has used its share of the API key", used });
  return { seconds: secondsLeftInWindow(), reason: REFUSED_BY_ACCOUNT_SHARE };
}

function allAccountsRefusal(window, used) {
  logger.warn({
    message: "Companies House lookups refused, signed-in lookups have used their budget of the API key",
    event: LOOKUP_BUDGET_REFUSED_EVENT,
    window,
    used,
  });
  return { seconds: secondsLeftInWindow(), reason: REFUSED_BY_ALL_ACCOUNTS };
}

/**
 * Why and for how long a signed-in lookup that calls Companies House directly is refused, or null
 * when it may go ahead. During a Companies House stop it is refused for the seconds left, and charged
 * nothing. Otherwise it charges the lookup's calls to the account's share and then to the budget of
 * all signed-in lookups; past either it is refused until the five-minute window ends. Each charge is
 * one atomic update of a counter with a five-minute time to live; a lookup refused for the account's
 * share is not charged to the budget of all. Where the security state table is not configured (the
 * simulator and local servers), or a counter cannot be written, that limit does not apply.
 * @param {string} userSub
 * @param {number} calls - the most Companies House calls the lookup makes
 * @returns {Promise<{seconds: number, reason: string}|null>}
 */
export async function lookupRefusal(userSub, calls) {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME) return null;
  const stopped = await companiesHouseStopSecondsLeft();
  if (stopped) return { seconds: stopped, reason: REFUSED_BY_COMPANIES_HOUSE };
  const window = currentWindow();
  const accountUsed = await charge(hashSub(userSub), window, calls);
  if (accountUsed !== null && accountUsed > LOOKUP_CALLS_PER_ACCOUNT_PER_WINDOW) return accountShareRefusal(accountUsed);
  const allUsed = await charge(ALL_ACCOUNTS, window, calls);
  if (allUsed !== null && allUsed > LOOKUP_CALLS_FOR_ALL_ACCOUNTS_PER_WINDOW) return allAccountsRefusal(window, allUsed);
  return null;
}

/**
 * Why and for how long a signed-in lookup that reads through the shared cache is refused before it
 * reads, or null when it may go ahead: during a Companies House stop, or when the account's share or
 * the budget of all signed-in lookups is already spent in this window. It charges nothing;
 * chargeLookupCalls charges the calls the lookup made once it has made them.
 * @param {string} userSub
 * @returns {Promise<{seconds: number, reason: string}|null>}
 */
export async function cachedLookupRefusal(userSub) {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME) return null;
  const stopped = await companiesHouseStopSecondsLeft();
  if (stopped) return { seconds: stopped, reason: REFUSED_BY_COMPANIES_HOUSE };
  const window = currentWindow();
  const accountUsed = await charge(hashSub(userSub), window, 0);
  if (accountUsed !== null && accountUsed >= LOOKUP_CALLS_PER_ACCOUNT_PER_WINDOW) return accountShareRefusal(accountUsed);
  const allUsed = await charge(ALL_ACCOUNTS, window, 0);
  if (allUsed !== null && allUsed >= LOOKUP_CALLS_FOR_ALL_ACCOUNTS_PER_WINDOW) return allAccountsRefusal(window, allUsed);
  return null;
}

/**
 * Charges the Companies House calls a lookup made to the account's share and to the budget of all
 * signed-in lookups. A lookup that made no call charges nothing. Where the security state table is
 * not configured, nothing is counted.
 * @param {string} userSub
 * @param {number} calls - the calls the lookup made
 */
export async function chargeLookupCalls(userSub, calls) {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME || calls <= 0) return;
  const window = currentWindow();
  await charge(hashSub(userSub), window, calls);
  await charge(ALL_ACCOUNTS, window, calls);
}

/**
 * Why and for how long a public lookup is refused, or null when it may go ahead. During a Companies
 * House stop it is refused for the seconds left, with reason stopped, and charged nothing. Otherwise
 * it charges the lookup's calls to the budget of all public lookups; past it, it is refused until the
 * five-minute window ends, with reason budget_spent. Where the security state table is not
 * configured (the simulator and local servers), or the counter cannot be written, the budget does
 * not apply.
 * @param {number} calls - the most Companies House calls the lookup makes
 * @returns {Promise<{seconds: number, reason: "stopped"|"budget_spent"}|null>}
 */
export async function publicLookupRefusal(calls) {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME) return null;
  const stopped = await companiesHouseStopSecondsLeft();
  if (stopped) return { seconds: stopped, reason: "stopped" };
  return publicBudgetRefusal(currentWindow(), calls);
}

async function publicBudgetRefusal(window, calls) {
  const used = await charge(ALL_PUBLIC, window, calls);
  if (used !== null && used > PUBLIC_LOOKUP_CALLS_PER_WINDOW) {
    logger.warn({ message: "Public Companies House lookups refused, they have used their budget of the API key", window, used });
    return { seconds: secondsLeftInWindow(), reason: "budget_spent" };
  }
  return null;
}

/**
 * Why and for how long a lookup by a hosted MCP tool call with no sign-in is refused, or null when it
 * may go ahead. It is a public lookup, refused as publicLookupRefusal refuses one, and it is first
 * charged to the part of the public budget that these calls may use; past that part it is refused
 * and not charged to the public budget.
 * @param {number} calls - the most Companies House calls the lookup makes
 * @returns {Promise<{seconds: number, reason: "stopped"|"budget_spent"}|null>}
 */
export async function anonymousMcpLookupRefusal(calls) {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME) return null;
  const stopped = await companiesHouseStopSecondsLeft();
  if (stopped) return { seconds: stopped, reason: "stopped" };
  const window = currentWindow();
  const used = await charge(ANONYMOUS_MCP, window, calls);
  if (used !== null && used > ANONYMOUS_MCP_LOOKUP_CALLS_PER_WINDOW) {
    logger.warn({ message: "Companies House lookups by MCP calls with no sign-in refused, they have used their budget", window, used });
    return { seconds: secondsLeftInWindow(), reason: "budget_spent" };
  }
  return publicBudgetRefusal(window, calls);
}

/**
 * The JSON 429 a refused lookup answers: Retry-After the refusal's seconds, and the refusal's reason,
 * which says whose limit refused it.
 * @param {object} request
 * @param {object} headers
 * @param {{seconds: number, reason: string}} refusal - as lookupRefusal, cachedLookupRefusal or publicLookupRefusal answer it
 */
export function lookupLimitResponse(request, headers, refusal) {
  return http429TooManyRequestsResponse({
    request,
    headers: { ...headers },
    message: "Too many Companies House lookups just now. Try again in a few minutes.",
    error: { reason: refusal.reason },
    retryAfterSeconds: refusal.seconds,
  });
}

/**
 * The JSON answer a lookup gives for a failed Companies House response. A 429 first stops every
 * lookup on the shared key for the time its Retry-After names.
 * @param {object} request
 * @param {{status: number, headers?: object}} chResponse
 * @param {object} headers
 */
export async function lookupFailureResponse(request, chResponse, headers) {
  if (chResponse.status === 429) await stopCompaniesHouseLookups(chResponse.headers?.["retry-after"]);
  return httpResponseFromCompaniesHouseResponse(request, chResponse, headers);
}

/**
 * A register read that a route makes on its way to something else (a filing's checks), kept to the
 * limits of the signed-in lookups: refused during the stop a Companies House 429 sets and past the
 * account's share of the key, and charged to that share. A read that cannot be made at all (it
 * throws) answers a JSON 502 with the reason given, so the route never fails without an answer.
 * A read that Companies House answers with a failure comes back as the answer: the caller decides
 * what a 404 means and passes any other failure to lookupFailureResponse.
 * @param {{request: object, headers: object, userSub: string, calls: number, read: () => Promise<T>,
 *   notRead: {message: string, reason: string}}} lookup
 * @returns {Promise<{answer: T}|{failure: object}>} failure is the HTTP response to give
 * @template T
 */
export async function limitedLookup({ request, headers, userSub, calls, read, notRead }) {
  const refusal = await lookupRefusal(userSub, calls);
  if (refusal) return { failure: lookupLimitResponse(request, headers, refusal) };
  try {
    return { answer: await read() };
  } catch (error) {
    logger.error({ message: "A Companies House register read could not be made", reason: notRead.reason, error: error.message });
    return {
      failure: http502BadGatewayResponse({ request, headers: { ...headers }, message: notRead.message, error: { reason: notRead.reason } }),
    };
  }
}
