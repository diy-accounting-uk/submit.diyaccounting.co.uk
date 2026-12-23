// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/hmrcFiling.js
// The state of one filing to HMRC from a queue worker, whose message can be delivered more than once. HMRC's
// acceptance is stored before anything else, a later delivery goes on from it and sends nothing, and
// no error after it changes the filing's answer. hmrcFilingSend.js sends the filing and keeps its receipt: every
// Lambda that calls HMRC loads this module, so it imports nothing that needs a filing's tables.

import { context, createLogger } from "../lib/logger.js";
import { getAsyncRequest, putAsyncRequest } from "../data/dynamoDbAsyncRequestRepository.js";

const logger = createLogger({ source: "app/services/hmrcFiling.js" });

const FILING_CONTEXT_KEY = "hmrcFiling";

/** An error after HMRC accepted the filing. The queue delivers the message again, to go on from the acceptance. */
export class AcceptedFilingError extends Error {
  constructor(cause) {
    super(`HMRC accepted the filing, and a later step failed: ${cause.message}`, { cause });
    this.name = "AcceptedFilingError";
    this.retryable = true;
  }
}

/** The code of an answer that says a filing's outcome is not known. */
export const ANSWER_NOT_RECEIVED = "ANSWER_NOT_RECEIVED";

/** HMRC refused a filing, or could not take it, after a try whose answer was lost: HMRC may hold that try's filing. */
export class FilingOutcomeUnknownError extends Error {
  /** @param {{status: number, retryable: boolean}} answer - HMRC's status, and whether the queue tries again */
  constructor({ status, retryable }) {
    super(`HMRC answered ${status} after a try with no answer, so it is not known whether HMRC has the filing`);
    this.name = "FilingOutcomeUnknownError";
    this.retryable = retryable;
    this.statusCode = 504;
    this.answerCode = ANSWER_NOT_RECEIVED;
  }
}

/**
 * Open the filing that a worker's message is for, with what an earlier delivery stored about it.
 * @param {{userId: string, requestId: string, tableName: string, isLastTry: boolean}} message
 * @returns {Promise<boolean>} false when an earlier delivery finished the filing, so there is nothing to do
 */
export async function openFiling({ userId, requestId, tableName, isLastTry }) {
  let stored;
  try {
    stored = await getAsyncRequest(userId, requestId, tableName);
  } catch (error) {
    // Nothing goes to HMRC until this is read, so the message is safe to deliver again.
    throw Object.assign(error, { retryable: true });
  }
  if (stored?.status === "completed") return false;

  const kept = {
    // HMRC's acceptance: {at, method, url, status, statusText, headers, body, filedByEarlierTry}
    acceptance: stored?.data?.acceptance,
    // What the route made of the acceptance: {result, receipt}
    outcome: stored?.data?.outcome,
    // What the result says about the receipt, once that step is done: {receiptId} or {receiptMissing: true}
    settled: stored?.data?.settled,
    // The writes that a try sent and got no answer to, so HMRC may have them: ["POST https://..."]
    unanswered: stored?.data?.unanswered ?? [],
    // The steps that run once for one filing, and have started: ["charge"]
    steps: stored?.data?.steps ?? [],
  };
  const filing = { userId, requestId, tableName, isLastTry, kept };
  filing.store = async (part) => {
    Object.assign(kept, part);
    await putAsyncRequest(userId, requestId, "processing", { ...kept }, tableName);
  };
  filing.keep = async (part) => {
    try {
      await filing.store(part);
    } catch (error) {
      logger.error({ message: "Could not store the progress of a filing", error: error.message, requestId });
    }
  };
  context.set(FILING_CONTEXT_KEY, filing);
  return true;
}

/** Leave the filing, so that the next message in the batch does not read it. */
export function closeFiling() {
  context.set(FILING_CONTEXT_KEY, undefined);
}

/** The filing that this worker's message is for, or undefined outside one. */
export const openedFiling = () => context.get(FILING_CONTEXT_KEY);

// HMRC's answers that say it already has what a filing sends. On a retry, the earlier try filed it.
const ALREADY_FILED = [
  { method: "POST", path: /^\/organisations\/vat\/[^/]+\/returns$/, code: "DUPLICATE_SUBMISSION" },
  { method: "POST", path: /\/(final-declaration|confirm-amendment)$/, code: "RULE_FINAL_DECLARATION_RECEIVED" },
  { method: "POST", path: /^\/individuals\//, code: "RULE_DUPLICATE_SUBMISSION" },
  { method: "POST", path: /\/self-assessment\/adjustable-summary\//, code: "RULE_ALREADY_ADJUSTED" },
  { method: "DELETE", path: /^\/individuals\//, code: "MATCHING_RESOURCE_NOT_FOUND" },
];

function saysAlreadyFiled(method, url, body) {
  const path = new URL(url).pathname;
  const codes = [body?.code, ...(Array.isArray(body?.errors) ? body.errors.map((error) => error?.code) : [])];
  return ALREADY_FILED.some((answer) => answer.method === method && answer.path.test(path) && codes.includes(answer.code));
}

function answerOf({ status, statusText, headers, body }) {
  return { hmrcResponse: { ok: true, status, statusText, headers, json: async () => body }, hmrcResponseBody: body };
}

/**
 * HMRC's acceptance of this write from an earlier delivery, or null when it must be sent.
 * @param {string} method
 * @param {string} url
 * @returns {{hmrcResponse: object, hmrcResponseBody: object}|null}
 */
export function keptFilingAnswer(method, url) {
  const acceptance = openedFiling()?.kept.acceptance;
  return acceptance?.method === method && acceptance.url === url ? answerOf(acceptance) : null;
}

const writeOf = (method, url) => `${method} ${url}`;

/**
 * Store that a filing's write goes to HMRC, before it goes: a worker that is stopped while it waits leaves
 * the mark, and the answer takes it off. A write whose mark cannot be stored does not go.
 * @param {string} method
 * @param {string} url
 */
export async function markFilingSent(method, url) {
  const filing = openedFiling();
  if (!filing) return;
  const write = writeOf(method, url);
  filing.wasUnanswered = filing.kept.unanswered.includes(write);
  if (filing.wasUnanswered) return;
  try {
    await filing.store({ unanswered: [...filing.kept.unanswered, write] });
  } catch (error) {
    throw Object.assign(error, { retryable: true });
  }
}

// Takes the mark of this try off, and leaves the mark of an earlier try that got no answer.
function unansweredAfterAnswer(filing, method, url) {
  const { unanswered } = filing.kept;
  return filing.wasUnanswered ? unanswered : unanswered.filter((write) => write !== writeOf(method, url));
}

// The errors of a connection that never opened, so nothing went.
const NEVER_CONNECTED = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "EHOSTUNREACH"]);

/**
 * Take the error of a filing's write that got no answer: the mark stays, unless the connection never opened.
 * @param {{method: string, url: string, error: Error}} sent
 */
export async function settleFilingSendError({ method, url, error }) {
  const filing = openedFiling();
  if (!filing || !NEVER_CONNECTED.has(error.code ?? error.cause?.code)) return;
  await filing.keep({ unanswered: unansweredAfterAnswer(filing, method, url) });
}

/**
 * Run one step of a filing once, however often its message is delivered. The step is stored as started before it
 * runs, so a worker that is stopped inside it leaves it undone and never does it twice. When that cannot be stored the
 * message is delivered again, and on the last try the step runs. Outside a filing it runs.
 * @param {string} step
 * @param {() => Promise<void>} run
 */
export async function oncePerFiling(step, run) {
  const filing = openedFiling();
  if (!filing) return run();
  const { steps } = filing.kept;
  if (steps.includes(step)) return undefined;
  try {
    await filing.store({ steps: [...steps, step] });
  } catch (error) {
    logger.error({ message: "Could not store that a step of a filing starts", step, error: error.message, requestId: filing.requestId });
    if (!filing.isLastTry) {
      filing.kept.steps = steps;
      throw Object.assign(error, { retryable: true });
    }
  }
  return run();
}

/** When HMRC accepted the filing, the same on each delivery of its message; undefined outside a filing. */
export function filingAcceptedAt() {
  return openedFiling()?.kept.acceptance?.at;
}

/**
 * Take HMRC's answer to a filing's write: an acceptance is stored before the caller goes on. "Already filed",
 * after a try of the same write that got no answer, is an acceptance that the earlier try did not hear of,
 * with no reference; without such a try somebody else filed, and it is a refusal. Any other answer, and any write outside a filing, comes back as it is.
 * @param {{method: string, url: string, headers: object, hmrcResponse: object, hmrcResponseBody: object}} answer - headers as a plain object
 * @returns {Promise<{hmrcResponse: object, hmrcResponseBody: object}>}
 */
export async function settleFilingAnswer({ method, url, headers, hmrcResponse, hmrcResponseBody }) {
  const filing = openedFiling();
  if (!filing) return { hmrcResponse, hmrcResponseBody };
  if (hmrcResponse.ok) {
    const { status, statusText } = hmrcResponse;
    const acceptance = { at: new Date().toISOString(), method, url, status, statusText, headers, body: hmrcResponseBody };
    await filing.keep({ acceptance, unanswered: unansweredAfterAnswer(filing, method, url) });
    return { hmrcResponse, hmrcResponseBody };
  }
  if (filing.wasUnanswered && saysAlreadyFiled(method, url, hmrcResponseBody)) {
    logger.warn({ message: "HMRC has the filing from an earlier try whose answer was lost", requestId: filing.requestId });
    const at = new Date().toISOString();
    const acceptance = { at, method, url, status: 200, statusText: "OK", headers: {}, body: {}, filedByEarlierTry: true };
    await filing.keep({ acceptance });
    return answerOf(acceptance);
  }
  // A gateway's timeout does not say whether HMRC took the filing, so the mark stays.
  if (hmrcResponse.status !== 504) await filing.keep({ unanswered: unansweredAfterAnswer(filing, method, url) });
  return { hmrcResponse, hmrcResponseBody };
}

/** Whether a try got no answer from HMRC, so that a later refusal does not say that HMRC has nothing. */
export function filingMayBeWithHmrc() {
  return Boolean(openedFiling()?.kept.unanswered.length);
}

// How long a poll waits for the steps after HMRC's acceptance, which take about a second.
const SETTLES_WITHIN_MS = 10_000;

/**
 * The result that a poll of a filing reads from its stored request: the final one, or, when the steps after HMRC's
 * acceptance did not end, the acceptance.
 * @param {{status: string, updatedAt?: string, data?: object}} stored
 * @returns {object|null} null while the filing is under way
 */
export function storedFilingResult(stored) {
  if (stored.status === "completed" || stored.status === "failed") return stored.data;
  const { acceptance, outcome, settled } = stored.data ?? {};
  if (!acceptance) return null;
  if (!settled && Date.now() - Date.parse(stored.updatedAt) < SETTLES_WITHIN_MS) return null;
  const { status, statusText, headers, body } = acceptance;
  const result = outcome?.result ?? { hmrcResponse: { ok: true, status, statusText, headers }, hmrcResponseBody: body };
  return { ...result, ...(settled ?? { receiptMissing: true }) };
}
