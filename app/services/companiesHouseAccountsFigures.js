// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companiesHouseAccountsFigures.js
// The figures of a filed set of accounts, read through the Document API and kept in the Companies
// House cache. Only the accounts report reads them, so only its Lambda needs the Document API.

import { mapIxbrlAccounts } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-accounts.js";
import { IxbrlError } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-reader.js";
import { isValidCompanyNumber } from "./companiesHouseApi.js";
import { accountsTypeOf, documentOfItem } from "./companiesHouseFiledAccounts.js";
import {
  CALL_METRIC,
  KINDS,
  METRICS_NAMESPACE,
  RATE_LIMITED_METRIC,
  figuresSk,
  fromEntry,
  readCache,
  viewCalls,
  writeCache,
} from "./companiesHouseCache.js";
import { companiesHouseStopSecondsLeft, stopCompaniesHouseLookups } from "./companiesHouseLookupLimit.js";
import { emitMetric } from "../lib/emfMetrics.js";
import { createLogger } from "../lib/logger.js";

const logger = createLogger({ source: "app/services/companiesHouseAccountsFigures.js" });

const DAY = 24 * 60 * 60;

// A set our reader could not read, or one over the size limit, is read again after a day, so a
// better reader shows its figures; a set it read, or one with no iXBRL document, does not change.
export const READER_FIGURES_SECONDS = DAY;

// The most characters of a reader's reason the cache keeps: its message can quote the document.
const MAX_REASON_LENGTH = 300;

// The Companies House calls one set's figures can take: its document metadata and its content.
const FIGURES_CALLS = 2;

// A balance sheet's net assets are its capital and reserves, so a document that states only one of
// the two totals gives both.
function withBothTotals(balanceSheet) {
  const total = balanceSheet?.netAssets ?? balanceSheet?.capitalAndReserves;
  return total === undefined ? (balanceSheet ?? {}) : { ...balanceSheet, netAssets: total, capitalAndReserves: total };
}

function figuresOfDocument(companyNumber, document, firstAccounts) {
  const mapped = mapIxbrlAccounts(document, { regime: "any", firstAccounts });
  const { normalised } = isValidCompanyNumber(mapped.company.number);
  if (normalised !== companyNumber) {
    return { outcome: "unreadable", reason: `The document states the company number ${normalised}, not ${companyNumber}.` };
  }
  return {
    outcome: "mapped",
    period: mapped.period,
    priorPeriod: mapped.priorPeriod,
    regime: mapped.regime,
    balanceSheet: {
      currentYear: withBothTotals(mapped.balanceSheet.currentYear),
      priorYear: withBothTotals(mapped.balanceSheet.priorYear),
    },
    profitAndLoss: mapped.profitAndLoss
      ? { format: mapped.profitAndLoss.format, currentYear: mapped.profitAndLoss.currentYear, priorYear: mapped.profitAndLoss.priorYear }
      : null,
    filleted: mapped.filleted,
    dormant: mapped.dormant,
    averageEmployees: mapped.averageEmployees,
    shareNote: mapped.shareNote,
  };
}

function unreadableFigures(reason) {
  return { outcome: "unreadable", reason: reason.length > MAX_REASON_LENGTH ? `${reason.slice(0, MAX_REASON_LENGTH)}…` : reason };
}

/**
 * The figures of one filed set of accounts, through the cache by its transaction id. A hit makes no
 * call. A miss reads the set's document metadata and its iXBRL content through the Document API and
 * maps it with either regime; the value holds the mapped figures and the facts a report shows, and
 * never the directors or the signer. outcome says what the set gave: "mapped", "paper" (filed on
 * paper), "no-ixbrl" (filed electronically with no iXBRL document), "too-large" or "unreadable"
 * (reason says why). During the stop a 429 sets it reads the cache only, and a 429 from the
 * Document API sets the stop.
 * @param {string} companyNumber
 * @param {object} filingItem - the filing history item of the set
 * @param {{firstAccounts: boolean}} options - firstAccounts for the oldest accounts filing in the history
 * @returns {Promise<{ok: true, data: object, readAt: string, fromCache: boolean}
 *   | {ok: false, status: number, retryAfterSeconds?: number, callLimitReached?: boolean}>}
 */
export async function cachedAccountsFigures(companyNumber, filingItem, { firstAccounts }) {
  const transactionId = filingItem.transaction_id;
  const sk = figuresSk(transactionId);
  const cached = await readCache(companyNumber, sk);
  if (cached) return fromEntry(cached);

  const stoppedSeconds = await companiesHouseStopSecondsLeft();
  if (stoppedSeconds) return { ok: false, status: 429, retryAfterSeconds: stoppedSeconds };

  const view = viewCalls.getStore();
  if (view && view.left <= 0) return { ok: false, status: 429, callLimitReached: true };
  if (view) view.left = Math.max(0, view.left - FIGURES_CALLS);

  emitMetric({ namespace: METRICS_NAMESPACE, metricName: CALL_METRIC, dimensions: { Kind: "figures" } });
  const { chResponse, problem, set, document } = await documentOfItem(filingItem);
  const readAt = new Date().toISOString();
  if (chResponse) {
    if (chResponse.status === 429) {
      emitMetric({ namespace: METRICS_NAMESPACE, metricName: RATE_LIMITED_METRIC });
      await stopCompaniesHouseLookups(chResponse.headers?.["retry-after"]);
      return { ok: false, status: 429, retryAfterSeconds: (await companiesHouseStopSecondsLeft()) || undefined };
    }
    logger.warn({ message: "Accounts figures not cached", status: chResponse.status });
    return { ok: false, status: chResponse.status };
  }

  let figures;
  let seconds = KINDS.figures.seconds;
  if (problem === "no-ixbrl") {
    figures = { outcome: set.paperFiled ? "paper" : "no-ixbrl" };
  } else if (problem === "too-large") {
    figures = { outcome: "too-large" };
    seconds = READER_FIGURES_SECONDS;
  } else {
    try {
      figures = figuresOfDocument(companyNumber, document, firstAccounts);
    } catch (error) {
      if (error instanceof IxbrlError) figures = unreadableFigures(error.message);
      // The reader walks the document's markup by recursion, so markup nested deeper than the call
      // stack allows cannot be read.
      else if (error instanceof RangeError) figures = unreadableFigures("The document's markup is nested too deeply to read.");
      else throw error;
    }
    if (figures.outcome !== "mapped") seconds = READER_FIGURES_SECONDS;
  }
  const data = KINDS.figures.trim({ transactionId, type: accountsTypeOf(filingItem), ...figures });
  await writeCache(companyNumber, sk, data, readAt, seconds, "figures");
  return { ok: true, data, readAt, fromCache: false };
}
