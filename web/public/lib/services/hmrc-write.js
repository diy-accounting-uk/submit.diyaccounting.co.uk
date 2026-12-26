// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/services/hmrc-write.js
// One write to HMRC from an Income Tax page: its stages, the words for each way that it can fail, and the
// failure panel. hmrc-service.js holds the calls themselves.

import { classifyFilingFailure, hmrcErrorOf, isAlreadyFiled, isKnownNotFiled, showFailureDetail } from "../filing-failure.js";

// page-chrome.js gives the text in the reader's language; under Node, and without it, the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// The number of fileWithHmrc writes in flight. While one is, a write's poll shows its waiting
// message as the submission's stage; outside one, a write polls as it always has.
let hmrcWritesInFlight = 0;

/** The waiting stage of a write to HMRC. */
export function hmrcWaitingMessage() {
  return siteText("ct.narrate-waiting-hmrc", "Waiting for HMRC's answer...");
}

/**
 * The poll options of a write to HMRC, for a page that sends the write itself with
 * authorizedFetch inside fileWithHmrc. Empty outside fileWithHmrc.
 * @returns {{pollPendingMessage?: string, pollStage?: boolean}}
 */
export function hmrcWritePollOptions() {
  return hmrcWritesInFlight > 0 ? { pollPendingMessage: hmrcWaitingMessage(), pollStage: true } : {};
}

function alreadyFiledText(noReceipt) {
  return noReceipt
    ? siteText("itsa.already-filed-no-receipt", "HMRC already has this for the period, and nothing more was sent.")
    : siteText("itsa.already-filed", "HMRC already has this for the period, and nothing more was sent. Check your receipts.");
}

// What the panel says of a write that HMRC may have. A worker goes on waiting for HMRC after the page stops.
function outcomeNotKnownText(noReceipt) {
  const whereItShows =
    noReceipt ??
    siteText(
      "itsa.outcome-in-receipts",
      "If HMRC takes it after this page stops waiting, your receipts show it. Check your receipts and HMRC's own record before you send it again.",
    );
  return `${siteText("itsa.outcome-not-known-status", "Submit does not know yet whether HMRC has this.")} ${whereItShows}`;
}

/**
 * Show the failure panel for a write to HMRC that failed.
 * @param {Error & {status?: number, body?: object, reason?: string, requestId?: string}} error - as hmrcRequestFailure builds it
 * @param {{notSent: string, answers: string, noReceipt?: string}} words - what HMRC has not got, and where the person's answers are
 */
export function showHmrcFailure(error, { notSent, answers, noReceipt }) {
  let sent = notSent;
  if (isAlreadyFiled(error)) sent = alreadyFiledText(noReceipt);
  else if (!isKnownNotFiled(error)) sent = outcomeNotKnownText(noReceipt);
  return showFailureDetail(document, { sent, answers, failure: classifyFilingFailure(error, { service: "hmrc" }) });
}

/**
 * The status line for a failed request: the page's own words, or, for a write that HMRC has or may have, that
 * it has it or that Submit does not know.
 * @param {Error & {mayBeWithHmrc?: boolean, noReceipt?: string}} error - mayBeWithHmrc and noReceipt are set by fileWithHmrc
 * @param {string} failedText - the page's words, e.g. "Failed to file the quarterly update: ..."
 * @returns {string}
 */
export function hmrcOutcomeText(error, failedText) {
  if (isAlreadyFiled(error)) return alreadyFiledText(error.noReceipt);
  return error?.mayBeWithHmrc ? siteText("itsa.outcome-not-known-status", "Submit does not know yet whether HMRC has this.") : failedText;
}

// The write on its way from this page, for a page that keeps nothing to send again. An answer of any kind
// removes it, so what a page finds when it opens is a write that a reload cut off: HMRC can have it.
const ON_ITS_WAY_KEY = "hmrcWriteOnItsWay";

// Notes the write until it has an answer. A page that is left or reloaded drops its request, which is not an
// answer, so the note then waits for the page that comes back. A person who stays reads the failure when the wait ends.
async function noteUntilAnswered(noReceipt, send) {
  let isLeavingPage = false;
  const leave = () => (isLeavingPage = true);
  window.addEventListener("beforeunload", leave);
  sessionStorage.setItem(ON_ITS_WAY_KEY, JSON.stringify({ page: window.location.pathname, noReceipt }));
  try {
    return await send();
  } catch (error) {
    if (isLeavingPage) await new Promise((resolve) => setTimeout(resolve, 5000));
    throw error;
  } finally {
    window.removeEventListener("beforeunload", leave);
    sessionStorage.removeItem(ON_ITS_WAY_KEY);
  }
}

function showWriteCutOff() {
  const write = JSON.parse(sessionStorage.getItem(ON_ITS_WAY_KEY) || "null");
  if (!write || write.page !== window.location.pathname) return;
  sessionStorage.removeItem(ON_ITS_WAY_KEY);
  window.showStatus(outcomeNotKnownText(write.noReceipt), "warning");
}

/**
 * One write to HMRC from an Income Tax page: the sending stage, then HMRC's waiting stage while
 * the request polls, and on a failure the panel that says what happened. The stage ends however
 * the write ends.
 * @template T
 * @param {{sending: string, notSent: string, answers: string, noReceipt?: string, isSentOnce?: boolean}} words - the sending stage, e.g.
 *   "Sending the quarterly update to HMRC..."; what a failure leaves HMRC without, e.g. "HMRC has
 *   not got the quarterly update."; and where the answers are, e.g. "Your figures are still in the form."; for a write that keeps no
 *   receipt, noReceipt says where the person finds what became of it; isSentOnce for a page
 *   that holds no copy of the request once it sends it, so that the page a reload brings back says that HMRC may have it
 * @param {() => Promise<T>} send - the write: a function of this module, or authorizedFetch with
 *   hmrcWritePollOptions() whose failure is thrown as hmrcRequestFailure
 * @returns {Promise<T>} what send returns; a failure is shown and thrown on
 */
export async function fileWithHmrc({ sending, notSent, answers, noReceipt, isSentOnce = false }, send) {
  // A panel from an earlier try would read as this try's answer.
  document.getElementById("failureDetail")?.remove();
  window.narrateStage?.(sending);
  hmrcWritesInFlight += 1;
  try {
    return await (isSentOnce ? noteUntilAnswered(noReceipt, send) : send());
  } catch (error) {
    error.mayBeWithHmrc = !isKnownNotFiled(error);
    error.noReceipt = noReceipt;
    // The client's own message for a refused poll says what a first call's refusal means.
    if (error.afterAccepted && error.mayBeWithHmrc) window.hideStatus?.();
    // A refusal for want of a pass is the page's to show, with the pass panel.
    if (!window.EntitlementStatus?.isBundleRefusal?.(error)) showHmrcFailure(error, { notSent, answers, noReceipt });
    throw error;
  } finally {
    hmrcWritesInFlight -= 1;
    window.endStage?.();
  }
}

/**
 * The error of a write or read HMRC, or Submit in front of it, did not take: the status, the
 * server's JSON body and the request id, as the failure panel reads them.
 * @param {string} message
 * @param {Response} response
 * @param {object} responseJson
 */
export function hmrcRequestFailure(message, response, responseJson) {
  const error = Object.assign(new Error(message), { body: responseJson, afterAccepted: response.answersPoll === true });
  error.status = response.status;
  error.service = "hmrc";
  error.code = hmrcErrorOf(responseJson?.responseBody)?.code || responseJson?.code || "";
  error.reason = responseJson?.reason || responseJson?.error?.code;
  const requestId = response.headers?.get?.("x-request-id");
  if (requestId) error.requestId = requestId;
  return error;
}

if (typeof window !== "undefined") {
  window.fileWithHmrc = fileWithHmrc;
  window.hmrcWritePollOptions = hmrcWritePollOptions;
  window.hmrcOutcomeText = hmrcOutcomeText;
  window.hmrcRequestFailure = hmrcRequestFailure;
  window.showHmrcFailure = showHmrcFailure;
  window.hmrcWaitingMessage = hmrcWaitingMessage;
  globalThis.document?.addEventListener("submit-ready", showWriteCutOff, { once: true });
}
