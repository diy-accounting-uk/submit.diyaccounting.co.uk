// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-sent.js
// What HMRC has of the Company Tax Return under review, so that a person does not send one twice: the review and its
// send step say it, and a return that HMRC has is not sent again.

import { isSettled } from "./company-tax-wait.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english, values) =>
  globalThis.siteText
    ? globalThis.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

/**
 * What the review says of a return that the person sent before in this visit, so that they do not send it twice.
 * @param {{status: "with-hmrc"|"may-have"|"no-answer"|"accepted"|"one-of-two"|"second-refused", correlationId?: string}|null} sent
 * @returns {string} "" when nothing of the return has gone to HMRC
 */
function alreadySentText(sent) {
  const values = { id: sent?.correlationId };
  switch (sent?.status) {
    case "with-hmrc":
      return siteText(
        "ch.ct.sent-with-hmrc",
        "HMRC has this return, with correlation ID {id}, and has not given its final answer. Do not send it again. We email you when HMRC answers.",
        values,
      );
    case "may-have":
      return siteText("ch.ct.sent-may-have", "You sent this return, and HMRC has it or may have it. Do not send it again yet.");
    case "no-answer":
      return siteText(
        "ch.ct.sent-no-answer",
        "You sent this return, and HMRC gave no final answer to it. Send it again only when HMRC's Online Services Helpdesk says that it does not have the return with correlation ID {id}.",
        values,
      );
    case "accepted":
      return siteText("ch.ct.sent-accepted", "HMRC accepted this return, so there is nothing more to send.");
    case "one-of-two":
      return siteText("ch.ct.sent-one-of-two", "HMRC accepted return 1 of 2. Return 2 of 2 has not been sent yet.");
    case "second-refused":
      return siteText(
        "ch.ct.sent-second-refused",
        "HMRC accepted return 1 of 2 and refused return 2 of 2. The corrected return 2 has not been sent yet.",
      );
    default:
      return "";
  }
}

/** Whether a further send of the return would be a second one. */
const isWithHmrc = (sent) => sent?.status === "with-hmrc" || sent?.status === "accepted";

/** The way back to the review: after no answer, only for a return that the helpdesk says HMRC does not have. */
const sendAgainButtonText = ({ statusCode }) =>
  statusCode === "NO_ANSWER"
    ? siteText("ch.ct.send-again-no-answer", "HMRC does not have it: check the return and send it again")
    : siteText("ch.ct.check-and-try-again", "Check the return and try again");

const STATUS_OF_OUTCOME = { ACCEPT: "accepted", REJECT: null, NO_ANSWER: "no-answer" };

/**
 * The record of one page's sends: sending.lastSend ({ status, correlationId, period }, or null when none reached HMRC)
 * and sending.longPeriod.
 * @param {object} page
 * @param {object} page.sending - how far the send has come
 * @param {() => string} page.reviewedPeriod - the period of the return under review: another period is another return
 * @param {() => number[]} page.longQueue - the returns of a long period that are still to send
 * @param {Function} page.create
 * @param {(id: string) => HTMLElement} page.element
 */
export function companyTaxSent({ sending, reviewedPeriod, longQueue, create, element }) {
  function noteSend(status, correlationId) {
    sending.lastSend = status && { status, correlationId, period: reviewedPeriod() };
  }

  function noteOutcome({ statusCode, correlationId }) {
    noteSend(statusCode in STATUS_OF_OUTCOME ? STATUS_OF_OUTCOME[statusCode] : "with-hmrc", correlationId);
  }

  // The two returns of a long period each say for themselves what HMRC has.
  function sentOfLongPeriod() {
    const sent = sending.longPeriod.parts.filter(Boolean);
    const waiting = sent.find((entry) => !isSettled(entry));
    if (waiting) return { status: "with-hmrc", correlationId: waiting.correlationId };
    const unanswered = sent.find(({ statusCode }) => statusCode === "NO_ANSWER");
    if (unanswered) return { status: "no-answer", correlationId: unanswered.correlationId };
    if (!sent.some(({ statusCode }) => statusCode === "ACCEPT")) return null;
    if (longQueue().length === 0) return { status: "accepted" };
    if (sending.amendment) return null;
    return { status: sent.some(({ statusCode }) => statusCode === "REJECT") ? "second-refused" : "one-of-two" };
  }

  function sentBefore() {
    const last = sending.lastSend?.period === reviewedPeriod() ? sending.lastSend : null;
    return sending.longPeriod && last?.status !== "may-have" ? sentOfLongPeriod() : last;
  }

  function showAlreadySent() {
    const text = alreadySentText(sentBefore());
    element("reviewIntro").hidden = Boolean(text);
    for (const id of ["alreadySent", "alreadySentAtSend"]) {
      element(id).textContent = text;
      element(id).style.display = text ? "block" : "none";
    }
  }

  /** Whether HMRC has the return, so that no second send of it is made: the page then says why. */
  function refuseSecondSend() {
    const sent = sentBefore();
    if (!isWithHmrc(sent)) return false;
    window.showStatus(alreadySentText(sent), "error");
    return true;
  }

  // Start a new filing is offered once the filing has nothing waiting: while Companies House has not
  // decided the accounts, a new filing for the same company and period could file them twice, so the
  // page names the submission that waits instead.
  function showStartAgain(ready) {
    const button = element("startAgainBtn");
    const waiting = Boolean(sending.companiesHouse) && !["ACCEPT", "REJECT"].includes(sending.companiesHouse.statusCode);
    button.style.display = ready && !waiting ? "inline-block" : "none";
    let note = document.getElementById("startAgainPendingNote");
    if (!(ready && waiting)) {
      if (note) note.hidden = true;
      return;
    }
    if (!note) {
      note = create("p", { id: "startAgainPendingNote", class: "hint" });
      button.before(note);
    }
    note.hidden = false;
    note.textContent = siteText(
      "ch.ct.start-again-pending",
      "Companies House has not decided the accounts yet (submission {number}). A new filing for this company and period waits until it does, so the accounts are not filed twice.",
      { number: sending.companiesHouse.submissionNumber },
    );
  }

  function showTryAgain(outcome = {}) {
    element("tryAgainBtn").textContent = sendAgainButtonText(outcome);
    element("tryAgainBtn").style.display = "inline-block";
  }

  return { noteOutcome, noteSend, refuseSecondSend, sentBefore, showAlreadySent, showStartAgain, showTryAgain };
}
