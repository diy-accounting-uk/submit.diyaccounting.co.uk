// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-second-return.js
// Return 2 of a long period of account, sent alone after HMRC accepted return 1. The receipt of return 1 holds the
// answers that both returns were made from, so the form opens with them, and Submit's own lists say whether HMRC has
// return 2 already. The server takes return 2 under the filing id of return 1.

import { boxRow, FIRST_PERIOD_START_FIELD } from "./ct600-fields.js";
import { longDateText } from "./long-period.js";
import { RECEIPT_ROUTE, listedReturns, readJson, secondReturnOf } from "./second-return-standing.js";

// The person who makes the declaration signs each return, so return 2 can name another one.
const DECLARATION_BOXES = new Set(["975", "985"]);
const SHOWN_BOXES = [315, 440, 528];

// Return 1 is filed with HMRC, so the accounts, the 15-month figures and the first column no longer change here.
export const LOCKED_LONG_FIELDS = [
  "periodStart",
  "periodEnd",
  FIRST_PERIOD_START_FIELD,
  "nonTradingLoanRelationshipCredits",
  "depreciation",
  "amortisation",
  "entertaining",
  "lossOnAssetsSold",
  "donations",
  "lossOutsideUk",
  "lossesBroughtForward",
  "priorPeriodChargeableProfits",
  "tradeName",
  "sendTo",
];

const siteText = (...parameters) => window.siteText(...parameters);

const refusal = (cause, label, href) => ({ refusal: { cause, next: href ? { label, href } : null } });

const loadFailed = () =>
  refusal(
    siteText("ch.ct.second-load-failed", "We could not load return 1 of this filing. Open it again from your receipts."),
    siteText("ch.ct.your-receipts", "Your receipts"),
    "../hmrc/receipt/receipts.html",
  );

// Why return 2 cannot go from here, or null when it can.
function secondReturnTaken({ state, second }, clientId) {
  if (state === "accepted") {
    return refusal(
      siteText("ch.ct.second-accepted", "HMRC has accepted both returns of this filing, so there is nothing more to send."),
      siteText("ch.ct.second-open-accepted", "Open return 2 of 2"),
      `filings.html?receipt=${encodeURIComponent(second.name)}`,
    );
  }
  if (state === "waiting") {
    return refusal(
      siteText(
        "ch.ct.second-waiting",
        "HMRC has return 2 of 2, with correlation ID {id}, and has not given its final answer. Do not send it again. We email you when HMRC answers.",
        { id: second.correlationId },
      ),
      siteText("ch.ct.second-see-status", "See where return 2 of 2 stands"),
      `filings.html?${new URLSearchParams({ filing: second.correlationId, kind: "ct600", ...(clientId ? { clientId } : {}) })}`,
    );
  }
  return null;
}

/**
 * The state the form opens in to send return 2 alone, or the refusal that says why it cannot.
 * @param {string} receiptName - a receipt of return 1
 * @param {string|null} clientId - the practice's client the filing is for
 * @returns {Promise<{refusal: {cause: string, next: object|null}}|{receipt: object, longPeriod: object, secondAlone: object}>}
 */
export async function readSecondReturn(receiptName, clientId) {
  const listed = await listedReturns(clientId);
  const opened = listed?.receipts?.find(({ name }) => name === receiptName);
  if (!opened) return loadFailed();
  if (opened.longPeriod?.part !== 1) {
    return refusal(
      siteText("ch.ct.second-not-long", "That receipt is not return 1 of a period of account over 12 months, so no return 2 follows it."),
      siteText("ch.ct.your-receipts", "Your receipts"),
      "../hmrc/receipt/receipts.html",
    );
  }
  const { filingId } = opened.longPeriod;
  const standing = secondReturnOf(filingId, listed);
  const taken = secondReturnTaken(standing, clientId);
  if (taken) return taken;
  const { first, state, second } = standing;
  const receipt = await readJson(`${RECEIPT_ROUTE}/${encodeURIComponent(first.name)}`);
  if (!receipt?.formRequest?.company || !receipt.formRequest.values || !receipt.filed?.boxes) return loadFailed();
  const { correlationId, irmark } = receipt;
  const settled = { "no-answer": "NO_ANSWER", "refused": "REJECT" }[state];
  return {
    receipt,
    longPeriod: {
      filingId,
      parts: [
        { correlationId, statusCode: "ACCEPT", irmark, receiptId: first.name.replace(/\.json$/, "") },
        settled ? { correlationId: second.correlationId, statusCode: settled } : null,
      ],
    },
    secondAlone: {
      receiptName: first.name,
      clientId: clientId ?? null,
      acceptedOn: first.timestamp.slice(0, 10),
      correlationId,
      boxes: Object.fromEntries([30, 35, ...SHOWN_BOXES].map((box) => [box, receipt.filed.boxes[box]])),
      state,
      secondCorrelationId: second?.correlationId ?? null,
    },
  };
}

function stateText({ state, secondCorrelationId }) {
  if (state === "refused") return siteText("ch.ct.second-refused", "HMRC refused return 2 of 2. Correct it below, and send it alone.");
  if (state === "no-answer") {
    return siteText(
      "ch.ct.second-no-answer",
      "HMRC gave no final answer to return 2 of 2. Send it again only when HMRC's Online Services Helpdesk says that it does not have the return with correlation ID {id}.",
      { id: secondCorrelationId },
    );
  }
  return siteText(
    "ch.ct.second-not-sent",
    "Submit holds no answer from HMRC to return 2 of 2. If you sent it, and Submit said that it could not confirm whether HMRC received it, contact support before you send it.",
  );
}

const amendHref = ({ receiptName }) => `fileCompanyTaxReturn.html?amend=${encodeURIComponent(receiptName)}`;

/** What HMRC accepted for return 1, how return 2 stands and why the answers of return 1 are closed. */
export function firstReturnPanel(secondAlone, { create }) {
  const { boxes, acceptedOn, correlationId, receiptName } = secondAlone;
  const pounds = (value) => `£${Number(value).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const row = (term, value) => create("div", { class: "filing-status-row" }, create("dt", {}, term), create("dd", {}, value));
  return create(
    "section",
    { "id": "firstReturnPanel", "class": "form-section", "aria-labelledby": "firstReturnPanelHeading" },
    create("h3", { id: "firstReturnPanelHeading" }, siteText("ch.ct.second-heading", "HMRC accepted return 1 of 2")),
    create(
      "dl",
      { class: "filing-status-list" },
      row(
        siteText("ch.filing.ct-status-period", "Period"),
        siteText("ch.ct.range", "{start} to {end}", { start: longDateText(boxes[30]), end: longDateText(boxes[35]) }),
      ),
      row(siteText("ch.ct.second-accepted-on", "Accepted"), longDateText(acceptedOn)),
      ...SHOWN_BOXES.filter((box) => boxes[box] !== undefined).map((box) => row(boxRow(box).label, pounds(boxes[box]))),
      row(siteText("ch.filing.ct-status-correlation-id", "Correlation ID"), correlationId),
    ),
    create(
      "p",
      {},
      create(
        "a",
        { href: `filings.html?receipt=${encodeURIComponent(receiptName)}`, id: "firstReturnCopyLink" },
        siteText("ch.ct.second-copy", "See your copy of return 1"),
      ),
    ),
    create("p", { id: "secondReturnState", class: "status-message status-warning" }, stateText(secondAlone)),
    create(
      "p",
      { id: "firstReturnClosed" },
      siteText(
        "ch.ct.second-closed",
        "You send return 2 alone. The accounts and the answers of return 1 are closed, because HMRC holds return 1 as it was made from them. To change one of them, amend return 1 first, then send return 2.",
      ),
      " ",
      create("a", { href: amendHref(secondAlone), id: "amendFirstReturnLink" }, siteText("ch.ct.second-amend", "Amend return 1")),
    ),
  );
}

/**
 * Why return 2 cannot go with these answers: they give return 1 figures that HMRC does not hold, as a loss of the second
 * period set against the first does. Null when return 1 stays as HMRC accepted it.
 * @param {object} secondAlone
 * @param {object} filed - the boxes HMRC accepted for return 1
 * @param {object} current - the boxes these answers give return 1
 * @returns {{cause: string, next: {label: string, href: string}}|null}
 */
export function changedFirstReturn(secondAlone, filed, current) {
  const boxes = [...new Set([...Object.keys(filed), ...Object.keys(current)])].filter(
    (box) => !DECLARATION_BOXES.has(box) && String(filed[box]) !== String(current[box]),
  );
  if (boxes.length === 0) return null;
  return {
    cause: siteText(
      "ch.ct.second-changes-first",
      "These answers change return 1, which HMRC accepted on {date} (box {boxes}). Return 2 goes only with return 1 as HMRC holds it, so nothing has been sent. Take the change out, or amend return 1 first and then send return 2.",
      { date: longDateText(secondAlone.acceptedOn), boxes: boxes.join(", ") },
    ),
    next: { label: siteText("ch.ct.second-amend", "Amend return 1"), href: amendHref(secondAlone) },
  };
}

/** Shows a refusal with its next step, in the page's message. */
export function showSecondReturnFailure(failure, title) {
  window.showFailure(Object.assign(new Error(failure.cause), { failure }), title);
}
