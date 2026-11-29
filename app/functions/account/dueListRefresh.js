// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/dueListRefresh.js
// The hourly job that keeps the due list's Companies House and sole trader rows current. It reads
// each business whose refresh is due, reads each distinct company's profile once and writes the rows
// of every account that holds the company, then moves the refresh to tomorrow. A sole trader's rows
// need no call and move to the next 6 April. A watched company's filing history is read once for all
// the accounts that watch it; a filing newer than the last an account saw goes in that account's one
// email of the day, when its watch alerts are on, and the first read only records what is there.
// Calls go one each 6 seconds, stop after 13 minutes and stop at once while a Companies House stop is
// set; the next hour goes on from where this one ended.

import { createLogger } from "../../lib/logger.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { initializeSalt } from "../../services/subHasher.js";
import { getCompanyProfile } from "../companies-house/companiesHouseCompanyGet.js";
import { companiesHouseStopSecondsLeft, stopCompaniesHouseLookups } from "../../services/companiesHouseLookupLimit.js";
import { mapFiling } from "../companies-house/companiesHouseFilingHistoryGet.js";
import { companiesHouseFilingHistory } from "../../services/companiesHouseApi.js";
import {
  DueListBusinessMissingError,
  DueListFullError,
  getSeen,
  putRows,
  putSeen,
  queryJobsDue,
} from "../../data/dynamoDbDueListRepository.js";
import { getAccountSettings } from "../../data/dynamoDbBundleRepository.js";
import { resolveAccountSettings } from "../../lib/accountSettings.js";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import { nextReadDay, writeCompanyRows, writeSoleTraderRows } from "../../services/dueListCompaniesHouse.js";
import { newFilingsSince, seenOf } from "../../services/dueListWatched.js";

const logger = createLogger({ source: "app/functions/account/dueListRefresh.js" });

export const METRICS_NAMESPACE = "Submit/DueList";
// One call each 6 seconds: 50 calls in five minutes beside the lookups' share of the key.
export const CALL_SPACING_MS = 6000;
// Inside Lambda's 15-minute limit, with time left to write the last rows.
export const RUN_LIMIT_MS = 13 * 60 * 1000;

const COMPANY_KINDS = new Set(["company"]);
const WATCHED_KIND = "watched";

// Page 1 of a company's filing history, newest first.
const readFirstHistoryPage = (companyNumber) => companiesHouseFilingHistory(companyNumber, { maxPages: 1 });

// Moves a business's read to tomorrow.
const readTomorrow = (business, today) =>
  writeForAccount(
    () => putRows(business.sub, [], () => false, { forBusiness: { id: business.businessId, set: { jobOn: nextReadDay(today) } } }),
    business,
  );

/**
 * For each account that watches the company: the filings newer than the last it saw, queued for its
 * email, and what it saw now recorded. The first read records only.
 * @param {object[]} holders - The watched businesses of the company, one per account
 * @param {object[]} filings - Page 1 of the history, newest first, as mapFiling gives them
 * @param {Map<string, object[]>} alertsBySub - Each account's queued companies
 */
export async function compareWatchedFilings(holders, filings, alertsBySub) {
  for (const business of holders) {
    if (!business.sub) continue;
    const seen = await getSeen(business.sub, business.companyNumber);
    const fresh = seen ? newFilingsSince(filings, seen) : [];
    if (fresh.length > 0) {
      if (!alertsBySub.has(business.sub)) alertsBySub.set(business.sub, []);
      alertsBySub.get(business.sub).push({
        companyNumber: business.companyNumber,
        label: business.label,
        filings: fresh.map(({ date, category, type }) => ({ date, category, type })),
      });
    }
    if (!seen || fresh.length > 0) await putSeen(business.sub, business.companyNumber, seenOf(filings));
  }
}

// A watched company's history read for all its watchers; "stop" when Companies House says to stop.
async function readWatchedHistory({ companyNumber, holders, readHistory, today, outcome, alertsBySub }) {
  const response = await readHistory(companyNumber);
  if (response.status === 429) {
    outcome.rateLimited += 1;
    outcome.stoppedEarly = true;
    await stopCompaniesHouseLookups(response.headers?.["retry-after"]);
    return "stop";
  }
  if (response.ok) {
    outcome.historiesRead += 1;
    await compareWatchedFilings(holders, (response.data?.items ?? []).map(mapFiling), alertsBySub);
  } else {
    outcome.failures += 1;
  }
  for (const business of holders) await readTomorrow(business, today);
  return "next";
}

// One email a day per account whose watch alerts are on, listing each watched company that filed.
async function sendWatchAlerts(alertsBySub) {
  let sent = 0;
  for (const [userSub, companies] of alertsBySub) {
    try {
      const settings = resolveAccountSettings(await getAccountSettings(userSub));
      if (!settings.watchAlerts) continue;
      await requestCustomerEmail({
        kind: "watched-company-filed",
        userSub,
        data: { companies, ...(settings.language === "cy" ? { language: "cy" } : {}) },
      });
      sent += 1;
    } catch (error) {
      logger.warn({ message: "A watched company alert was not sent", error: error.message });
    }
  }
  return sent;
}

const realWait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// A write for one account; an account that removed the business, or whose list is full, is passed over.
async function writeForAccount(write, business) {
  if (!business.sub) {
    logger.warn({ message: "A due list business with a refresh job holds no sub; passed over", kind: business.kind });
    return false;
  }
  try {
    await write();
    return true;
  } catch (error) {
    if (error instanceof DueListBusinessMissingError || error instanceof DueListFullError) {
      logger.warn({ message: "Due list rows not written for one account", reason: error.name });
      return false;
    }
    throw error;
  }
}

/**
 * One run of the refresh.
 * @param {{now?: () => number, wait?: (ms: number) => Promise<void>, readProfile?: typeof getCompanyProfile, readHistory?: typeof readFirstHistoryPage}} [deps]
 * @returns {Promise<{companiesRead: number, historiesRead: number, alertEmails: number, rateLimited: number, failures: number, soleTraders: number, stoppedEarly: boolean}>}
 */
export async function refreshDueList({
  now = Date.now,
  wait = realWait,
  readProfile = getCompanyProfile,
  readHistory = readFirstHistoryPage,
} = {}) {
  const started = now();
  const today = new Date(started).toISOString().slice(0, 10);
  const due = (await queryJobsDue("refresh", today)).filter((item) => String(item.sk).startsWith("business#"));
  const outcome = { companiesRead: 0, historiesRead: 0, alertEmails: 0, rateLimited: 0, failures: 0, soleTraders: 0, stoppedEarly: false };

  for (const business of due.filter((item) => item.kind === "sole-trader")) {
    if (await writeForAccount(() => writeSoleTraderRows(business.sub, business, new Date(now())), business)) outcome.soleTraders += 1;
  }

  // A business of another kind with a refresh job has no rows here; its read moves to tomorrow.
  const otherKind = (item) => item.kind !== "sole-trader" && item.kind !== WATCHED_KIND && !COMPANY_KINDS.has(item.kind);
  for (const business of due.filter(otherKind)) await readTomorrow(business, today);

  const holdersByCompany = new Map();
  for (const business of due.filter((item) => COMPANY_KINDS.has(item.kind) && item.companyNumber)) {
    if (!holdersByCompany.has(business.companyNumber)) holdersByCompany.set(business.companyNumber, []);
    holdersByCompany.get(business.companyNumber).push(business);
  }
  const watchersByCompany = new Map();
  for (const business of due.filter((item) => item.kind === WATCHED_KIND && item.companyNumber)) {
    if (!watchersByCompany.has(business.companyNumber)) watchersByCompany.set(business.companyNumber, []);
    watchersByCompany.get(business.companyNumber).push(business);
  }
  // Each read is one call: a company's profile for its holders, then a watched company's filing
  // history for its watchers, at the one pace and within the one time limit.
  const reads = [
    ...[...holdersByCompany].map(([companyNumber, holders]) => ({ kind: "profile", companyNumber, holders })),
    ...[...watchersByCompany].map(([companyNumber, holders]) => ({ kind: "history", companyNumber, holders })),
  ];
  const alertsBySub = new Map();

  let calls = 0;
  for (const { kind, companyNumber, holders } of reads) {
    if (calls > 0) await wait(CALL_SPACING_MS);
    if (now() - started >= RUN_LIMIT_MS) {
      outcome.stoppedEarly = true;
      logger.info({ message: "Due list refresh reached its time limit", left: reads.length - calls });
      break;
    }
    if ((await companiesHouseStopSecondsLeft()) > 0) {
      outcome.stoppedEarly = true;
      logger.info({ message: "Due list refresh stopped: Companies House calls are stopped" });
      break;
    }
    calls += 1;
    if (kind === "history") {
      if ((await readWatchedHistory({ companyNumber, holders, readHistory, today, outcome, alertsBySub })) === "stop") break;
      continue;
    }
    const { chResponse, profile } = await readProfile(companyNumber);
    if (chResponse?.status === 429) {
      outcome.rateLimited += 1;
      outcome.stoppedEarly = true;
      await stopCompaniesHouseLookups(chResponse.headers?.["retry-after"]);
      break;
    }
    if (!profile) {
      outcome.failures += 1;
      // The company is read again tomorrow, not each hour.
      for (const business of holders) await readTomorrow(business, today);
      continue;
    }
    outcome.companiesRead += 1;
    for (const business of holders) {
      await writeForAccount(() => writeCompanyRows(business.sub, business, profile, new Date(now())), business);
    }
  }

  outcome.alertEmails = await sendWatchAlerts(alertsBySub);
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListCompaniesRead", value: outcome.companiesRead });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListHistoriesRead", value: outcome.historiesRead });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListWatchAlertEmails", value: outcome.alertEmails });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListCompaniesHouse429", value: outcome.rateLimited });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListRefreshFailures", value: outcome.failures });
  logger.info({ message: "Due list refresh finished", ...outcome });
  return outcome;
}

export async function handler() {
  await initializeSalt();
  return refreshDueList();
}
