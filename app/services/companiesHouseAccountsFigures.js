// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companiesHouseAccountsFigures.js
// The figures of a filed set of accounts, read through the Document API and kept in the Companies
// House cache. Only the accounts report reads them, so only its Lambda needs the Document API.

import { mapIxbrlAccounts } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-accounts.js";
import { IxbrlError } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-reader.js";
import { isValidCompanyNumber } from "./companiesHouseApi.js";
import { accountsTypeOf, IXBRL_CONTENT_TYPE, MAX_DOCUMENT_RESPONSE_BYTES } from "./companiesHouseFiledAccounts.js";
import { companiesHouseDocumentContent, companiesHouseDocumentMetadata, documentIdFromMetadataLink } from "./companiesHouseDocumentApi.js";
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
      currentYear: mapped.balanceSheet.currentYear ?? {},
      priorYear: mapped.balanceSheet.priorYear ?? {},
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

// One Companies House call of a figures read: counted against the view's limit and metered.
async function figuresCall(view, call) {
  if (view) view.left -= 1;
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: CALL_METRIC, dimensions: { Kind: "figures" } });
  return call();
}

// A set's iXBRL document, or why there is none to read, as documentOfItem in
// companiesHouseFiledAccounts.js reads it, with each Document API call counted and metered.
async function documentOfFiling(documentId, view) {
  if (!documentId) return { problem: "no-ixbrl" };
  const metadata = await figuresCall(view, () => companiesHouseDocumentMetadata(documentId));
  if (!metadata.ok) return { chResponse: metadata };
  const resource = metadata.data?.resources?.[IXBRL_CONTENT_TYPE];
  if (!resource) return { problem: "no-ixbrl" };
  if (Number(resource.content_length) > MAX_DOCUMENT_RESPONSE_BYTES) return { problem: "too-large" };
  const content = await figuresCall(view, () =>
    companiesHouseDocumentContent(documentId, IXBRL_CONTENT_TYPE, { maxBytes: MAX_DOCUMENT_RESPONSE_BYTES }),
  );
  if (content.status === 406) return { problem: "no-ixbrl" };
  if (content.tooLarge) return { problem: "too-large" };
  if (!content.ok) return { chResponse: content };
  return { document: content.data };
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

  // Both calls a set can take must fit the view's limit before the first is made.
  const view = viewCalls.getStore();
  const documentId = documentIdFromMetadataLink(filingItem.links?.document_metadata);
  if (documentId && view && view.left < FIGURES_CALLS) return { ok: false, status: 429, callLimitReached: true };

  const read = await documentOfFiling(documentId, view);
  const readAt = new Date().toISOString();
  if (read.chResponse) {
    const chResponse = read.chResponse;
    if (chResponse.status === 429) {
      emitMetric({ namespace: METRICS_NAMESPACE, metricName: RATE_LIMITED_METRIC });
      await stopCompaniesHouseLookups(chResponse.headers?.["retry-after"]);
      return { ok: false, status: 429, retryAfterSeconds: (await companiesHouseStopSecondsLeft()) || undefined };
    }
    logger.warn({ message: "Accounts figures not cached", status: chResponse.status });
    return { ok: false, status: chResponse.status };
  }
  const { problem, document } = read;

  let figures;
  let seconds = KINDS.figures.seconds;
  if (problem === "no-ixbrl") {
    figures = { outcome: filingItem.paper_filed === true ? "paper" : "no-ixbrl" };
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
