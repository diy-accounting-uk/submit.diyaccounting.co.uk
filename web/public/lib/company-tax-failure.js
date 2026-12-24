// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-failure.js
// What the Company Tax Return page says when a send, a check or a preview fails: what reached Companies House
// and HMRC, the failure panel, and the result of a return that was not sent or whose check failed.

import {
  blockedFilingText,
  classifyFilingFailure,
  isAlreadyFiled,
  isKnownNotFiled,
  isUnconfirmedSend,
  showFailureDetail,
} from "./filing-failure.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english, values) =>
  globalThis.siteText
    ? globalThis.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

/**
 * The failure messages of one Company Tax Return page.
 * @param {object} page - the page's own state and helpers
 * @param {object} page.sending - how far the send has come: the mode, the accounts and the return
 * @param {() => string} page.answersWhereText - where the person's answers are now
 * @param {() => boolean} page.companiesHouseAccepted
 * @param {() => void} page.renderLongOutcome - draws the results of the two returns of a long period
 * @param {(kind?: string) => void} page.setOutcome
 * @param {(text: string) => HTMLElement} page.outcomeTitle
 * @param {Function} page.create
 * @param {Function} page.paragraph
 * @param {(id: string) => HTMLElement} page.element
 */
export function companyTaxFailure({
  sending,
  answersWhereText,
  companiesHouseAccepted,
  renderLongOutcome,
  setOutcome,
  outcomeTitle,
  create,
  paragraph,
  element,
}) {
  // What was sent and what was not, at the stage the failure came: the preview sends nothing; a joint
  // filing says which part reached which service; HMRC's part gives the server's own words.
  function returnFailedText(error) {
    // Only a check of a return that HMRC took names its correlation id.
    if (error.correlationId) {
      return siteText(
        "ct.check-failed",
        "HMRC has the Company Tax Return, correlation ID {id}. The check of its outcome failed. Do not send it again: your receipts show it, and its outcome.",
        { id: error.correlationId },
      );
    }
    if (isAlreadyFiled(error)) {
      if (sending.amendment)
        return siteText(
          "ct.already-filed-amended",
          "HMRC is still checking the amended return that you sent before for this company and period. Nothing more has been sent. Do not send it again: we email you when HMRC answers.",
        );
      return siteText(
        "ct.already-filed",
        "Submit sent a Company Tax Return for this company and period before, and HMRC has it or may have it. Nothing more has been sent. Check your receipts before you send it again.",
      );
    }
    if (isUnconfirmedSend(error)) {
      return siteText(
        "ct.send-unconfirmed",
        "Submit could not confirm whether HMRC received the Company Tax Return. Do not file it again yet. Contact support with the reference {id}.",
        { id: error.body.transactionId },
      );
    }
    if (error.body?.submissionStatus === "not-received") {
      return siteText("ct.not-received", "HMRC did not receive the Company Tax Return. Nothing was filed, so you can file it again.");
    }
    if (!isKnownNotFiled(error)) {
      return siteText(
        "ct.outcome-not-known",
        "Submit does not know yet whether HMRC has the return. Check your filings before you send it again.",
      );
    }
    // The gateway's own errors are a refusal before HMRC took the return.
    if (error.message && (error.body?.errors ?? error.body?.error?.errors)?.length) {
      const nothingFiled = siteText("ct.refused-nothing-filed", "Nothing was filed. Correct what HMRC names, then send the return again.");
      return `${error.message.replace(/\.$/, "")}. ${nothingFiled}`;
    }
    return (
      blockedFilingText(error, { accountsToo: false }) || error.message || siteText("ch.ct.hmrc-file-failed", "Failed to file with HMRC.")
    );
  }

  function sentText(stage, error) {
    if (stage === "preview") {
      return siteText(
        "ct.failure-sent-preview",
        "Nothing was sent to HMRC or Companies House. The review is built before anything is sent.",
      );
    }
    const parts = [];
    const accounts = sending.companiesHouse;
    if (sending.mode === "both") {
      if (!accounts) {
        parts.push(
          isKnownNotFiled(error)
            ? blockedFilingText(error, { accountsToo: true }) ||
                siteText("ct.failure-sent-ch-none", "The accounts did not reach Companies House, and the return was not sent to HMRC.")
            : siteText(
                "ct.outcome-not-known-accounts",
                "Submit does not know yet whether Companies House has the accounts, and the return was not sent to HMRC. Check your filings before you send them again.",
              ),
        );
      } else if (accounts.statusCode === "ACCEPT") {
        parts.push(
          siteText("ct.failure-sent-ch-accepted", "Companies House accepted the accounts (submission {number}).", {
            number: accounts.submissionNumber,
          }),
        );
      } else {
        parts.push(
          siteText("ct.failure-sent-ch-held", "Companies House has the accounts (submission {number}) and has not decided on them.", {
            number: accounts.submissionNumber,
          }),
        );
      }
    }
    if (stage === "hmrc") parts.push(returnFailedText(error));
    return parts.join(" ");
  }

  function showFilingFailure(error, stage) {
    const service = stage === "companiesHouse" ? "companiesHouse" : "hmrc";
    showFailureDetail(document, {
      sent: sentText(stage, error),
      answers: answersWhereText(),
      failure: classifyFilingFailure(error, { service }),
    });
  }

  function companiesHouseErrorText(error) {
    if (!isKnownNotFiled(error)) return sentText("companiesHouse", error);
    const gatewayErrors = error.body?.error?.errors;
    const text = gatewayErrors?.length ? window.describeGovTalkErrors(gatewayErrors).join(" ") : error.message;
    return siteText("ch.ct.ch-file-failed", "{text} Nothing was filed. Check the answers and send again.", {
      text: text || siteText("ch.accounts.file-failed", "Failed to file the accounts with Companies House."),
    });
  }

  // The result of a return that HMRC has when the check of its outcome failed: the reference, and where the outcome shows.
  function showCheckFailed(error) {
    const parts = sending.longPeriod?.parts ?? [];
    const part = parts.find((entry) => entry?.correlationId === error.correlationId);
    if (part) {
      part.checkFailed = true;
      renderLongOutcome();
    } else {
      setOutcome();
      element("returnResult").replaceChildren();
    }
    element("returnResult").append(
      paragraph(returnFailedText(error)),
      create("p", {}, create("a", { href: "../hmrc/receipt/receipts.html" }, siteText("ch.ct.your-receipts", "Your receipts"))),
    );
  }

  // A joint filing whose Company Tax Return did not go through: HMRC may have it after a lost answer, and the
  // result says that Submit does not know. One that never reached HMRC: the result says so under HMRC, beside what
  // Companies House did with the accounts, and offers the way to send the return.
  function showReturnNotSent(error) {
    if (sending.mode !== "both" || !sending.companiesHouse || sending.taxReturnSent || sending.longPeriod) return;
    if (!isKnownNotFiled(error)) {
      setOutcome("error");
      element("returnResult").replaceChildren(outcomeTitle(returnFailedText(error)));
      element("tryAgainBtn").style.display = companiesHouseAccepted() ? "inline-block" : "none";
      return;
    }
    const accepted = companiesHouseAccepted();
    setOutcome("error");
    element("returnResult").replaceChildren(
      outcomeTitle(siteText("ch.ct.return-not-sent", "The Company Tax Return was not sent to HMRC")),
      paragraph(
        accepted
          ? siteText(
              "ch.ct.return-not-sent-ch-accepted",
              "Companies House has the accounts, so they are not sent again. Check the return and send it to HMRC.",
            )
          : siteText(
              "ch.ct.return-not-sent-ch-held",
              "Companies House has the accounts and has not decided on them. Send the return now, or wait for Companies House.",
            ),
      ),
    );
    element("tryAgainBtn").style.display = accepted ? "inline-block" : "none";
  }

  // HMRC's errors for a return that it rejected.
  function renderErrors(outcome) {
    const container = element("returnErrors");
    const entries = [...(outcome.errors ?? []), ...(outcome.businessErrors ?? [])];
    if (entries.length === 0) {
      container.style.display = "none";
      return;
    }
    container.style.display = "block";
    container.replaceChildren(
      ...(outcome.message ? [create("p", { role: "alert" }, outcome.message)] : []),
      create(
        "ul",
        {},
        ...entries.map((entry) =>
          create("li", {}, siteText("ch.ct.error-line", "Error {number}: {text}", { number: entry.number, text: entry.text })),
        ),
      ),
      create(
        "p",
        {},
        siteText("ch.ct.check-errors", "Check the answers these errors name, change them in the review, and send the return again."),
      ),
    );
  }

  return { companiesHouseErrorText, renderErrors, returnFailedText, showCheckFailed, showFilingFailure, showReturnNotSent };
}
