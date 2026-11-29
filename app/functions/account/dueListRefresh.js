// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/dueListRefresh.js
// The hourly job that keeps the due list's Companies House and sole trader rows current. It reads
// each business whose refresh is due, reads each distinct company's profile once and writes the rows
// of every account that holds the company, then moves the refresh to tomorrow. A sole trader's rows
// need no call and move to the next 6 April. Calls go one each 6 seconds, stop after 13 minutes and
// stop at once while a Companies House stop is set; the next hour goes on from where this one ended.

import { createLogger } from "../../lib/logger.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { initializeSalt } from "../../services/subHasher.js";
import { getCompanyProfile } from "../companies-house/companiesHouseCompanyGet.js";
import { companiesHouseStopSecondsLeft, stopCompaniesHouseLookups } from "../../services/companiesHouseLookupLimit.js";
import { DueListBusinessMissingError, DueListFullError, putRows, queryJobsDue } from "../../data/dynamoDbDueListRepository.js";
import { nextReadDay, writeCompanyRows, writeSoleTraderRows } from "../../services/dueListCompaniesHouse.js";

const logger = createLogger({ source: "app/functions/account/dueListRefresh.js" });

export const METRICS_NAMESPACE = "Submit/DueList";
// One call each 6 seconds: 50 calls in five minutes beside the lookups' share of the key.
export const CALL_SPACING_MS = 6000;
// Inside Lambda's 15-minute limit, with time left to write the last rows.
export const RUN_LIMIT_MS = 13 * 60 * 1000;

const COMPANY_KINDS = new Set(["company"]);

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
 * @param {{now?: () => number, wait?: (ms: number) => Promise<void>, readProfile?: typeof getCompanyProfile}} [deps]
 * @returns {Promise<{companiesRead: number, rateLimited: number, failures: number, soleTraders: number, stoppedEarly: boolean}>}
 */
export async function refreshDueList({ now = Date.now, wait = realWait, readProfile = getCompanyProfile } = {}) {
  const started = now();
  const today = new Date(started).toISOString().slice(0, 10);
  const due = (await queryJobsDue("refresh", today)).filter((item) => String(item.sk).startsWith("business#"));
  const outcome = { companiesRead: 0, rateLimited: 0, failures: 0, soleTraders: 0, stoppedEarly: false };

  for (const business of due.filter((item) => item.kind === "sole-trader")) {
    if (await writeForAccount(() => writeSoleTraderRows(business.sub, business, new Date(now())), business)) outcome.soleTraders += 1;
  }

  // A business of another kind with a refresh job (a watched company) has no rows here; its read moves to tomorrow.
  for (const business of due.filter((item) => item.kind !== "sole-trader" && !COMPANY_KINDS.has(item.kind))) {
    await writeForAccount(
      () => putRows(business.sub, [], () => false, { forBusiness: { id: business.businessId, set: { jobOn: nextReadDay(today) } } }),
      business,
    );
  }

  const holdersByCompany = new Map();
  for (const business of due.filter((item) => COMPANY_KINDS.has(item.kind) && item.companyNumber)) {
    if (!holdersByCompany.has(business.companyNumber)) holdersByCompany.set(business.companyNumber, []);
    holdersByCompany.get(business.companyNumber).push(business);
  }

  let calls = 0;
  for (const [companyNumber, holders] of holdersByCompany) {
    if (calls > 0) await wait(CALL_SPACING_MS);
    if (now() - started >= RUN_LIMIT_MS) {
      outcome.stoppedEarly = true;
      logger.info({ message: "Due list refresh reached its time limit", left: holdersByCompany.size - calls });
      break;
    }
    if ((await companiesHouseStopSecondsLeft()) > 0) {
      outcome.stoppedEarly = true;
      logger.info({ message: "Due list refresh stopped: Companies House calls are stopped" });
      break;
    }
    calls += 1;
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
      for (const business of holders) {
        await writeForAccount(
          () => putRows(business.sub, [], () => false, { forBusiness: { id: business.businessId, set: { jobOn: nextReadDay(today) } } }),
          business,
        );
      }
      continue;
    }
    outcome.companiesRead += 1;
    for (const business of holders) {
      await writeForAccount(() => writeCompanyRows(business.sub, business, profile, new Date(now())), business);
    }
  }

  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListCompaniesRead", value: outcome.companiesRead });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListCompaniesHouse429", value: outcome.rateLimited });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListRefreshFailures", value: outcome.failures });
  logger.info({ message: "Due list refresh finished", ...outcome });
  return outcome;
}

export async function handler() {
  await initializeSalt();
  return refreshDueList();
}
