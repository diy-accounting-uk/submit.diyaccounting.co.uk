// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/filing-fee-gate.js
// Whether this account may pay a filing fee now, asked before the fee is offered, and the reader's
// words for a refusal and for a payment that came back. The confirmation statement and change of
// name pages load it with import("/lib/filing-fee-gate.js").

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// Chromium's Intl has no Welsh dates, so a date is put together here from its London parts, with
// HMRC's Welsh month names.
const ENGLISH_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WELSH_MONTHS = [
  "Ionawr",
  "Chwefror",
  "Mawrth",
  "Ebrill",
  "Mai",
  "Mehefin",
  "Gorffennaf",
  "Awst",
  "Medi",
  "Hydref",
  "Tachwedd",
  "Rhagfyr",
];

function inWelsh() {
  return globalThis.siteLanguage?.chrome?.() === "cy";
}

function londonParts(iso) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/London",
  }).formatToParts(new Date(iso));
  const part = (type) => parts.find((entry) => entry.type === type)?.value;
  return { day: Number(part("day")), month: Number(part("month")) - 1, year: part("year"), clock: `${part("hour")}:${part("minute")}` };
}

function dateText(iso) {
  const { day, month, year } = londonParts(iso);
  return `${day} ${(inWelsh() ? WELSH_MONTHS : ENGLISH_MONTHS)[month]} ${year}`;
}

function dateTimeText(iso) {
  return `${dateText(iso)} ${inWelsh() ? "am" : "at"} ${londonParts(iso).clock}`;
}

function poundsText(pence) {
  return `£${(pence / 100).toFixed(2)}`;
}

/** The codes a refused fee, at the checkout or when the payment came back, can carry. */
export const FEE_REFUSAL_CODES = [
  "fee-account-held",
  "fee-needs-paid-subscription",
  "fee-cooling-off",
  "fee-subscriber-cap",
  "fee-environment-cap",
  "fee-card-not-subscription",
  "fee-card-other-account",
  "fee-already-paid",
];

export function isFeeRefusal(code) {
  return FEE_REFUSAL_CODES.includes(code);
}

function subscriberCapText({ until, paidPence, capPence }) {
  const paid =
    typeof paidPence === "number" && typeof capPence === "number"
      ? siteText("fee.subscriber-cap-paid", "You have paid {paid} in filing fees in the last 30 days. The limit is {cap}.", {
          paid: poundsText(paidPence),
          cap: poundsText(capPence),
        })
      : siteText("fee.subscriber-cap-reached", "You have reached the limit on filing fees for the last 30 days.");
  return until ? `${paid} ${siteText("fee.subscriber-cap-until", "You can pay again from {date}.", { date: dateText(until) })}` : paid;
}

/**
 * The reader's words for a fee the gate refuses: why it is not offered and, where known, from when.
 * @param {{code: string, until?: string, paidPence?: number, capPence?: number}} refusal
 */
export function feeRefusalText(refusal) {
  switch (refusal.code) {
    case "fee-needs-paid-subscription":
      return siteText("fee.needs-paid-subscription", "Filing fees are for paid subscribers.");
    case "fee-cooling-off":
      return refusal.until
        ? siteText("fee.cooling-off", "Your first filing fee can be paid from {time}.", { time: dateTimeText(refusal.until) })
        : siteText("fee.cooling-off-soon", "Your first filing fee can be paid soon after your subscription starts.");
    case "fee-subscriber-cap":
      return subscriberCapText(refusal);
    case "fee-environment-cap":
      return refusal.until
        ? siteText("fee.environment-cap", "Filing fees for new subscribers are paused until {date}.", { date: dateText(refusal.until) })
        : siteText("fee.environment-cap-paused", "Filing fees for new subscribers are paused.");
    case "fee-account-held":
      return siteText("fee.account-held", "Your account cannot pay filing fees while we check a payment.");
    case "fee-card-not-subscription":
      return siteText("fee.card-not-subscription", "Pay with the card that pays your subscription.");
    case "fee-card-other-account":
      return siteText("fee.card-other-account", "This card cannot be used for filing fees.");
    case "fee-already-paid":
      return siteText("fee.already-paid", "This filing's fee was already paid.");
    default:
      return siteText("fee.refused", "The filing fee cannot be paid now.");
  }
}

/**
 * The reader's words for a payment Submit gave back: that it was refunded, and why. A refusal at
 * the filing whose refund did not go through says why the filing was refused and not that it
 * was refunded.
 * @param {{code: string, refunded?: boolean}} answer - the 402's or the filing 403's body
 */
export function refundedText(answer) {
  const reason = feeRefusalText(answer);
  if (answer.refunded === false) return reason;
  return `${siteText("fee.refunded", "We refunded your payment.")} ${reason}`;
}

/** The reader's words for a filing whose fee is paid and not yet used. */
export function feePaidText() {
  return siteText("fee.paid", "The fee for this filing is paid. Nothing more is charged.");
}

/**
 * The reader's words for a filing refused for want of a payment that the reader has made: Stripe
 * tells Submit of a payment after it sends the reader back, so the record can be a moment behind.
 */
export function paymentNotRecordedText() {
  return siteText(
    "fee.payment-not-recorded",
    "Submit has not recorded your payment for this filing yet. Nothing was filed, and nothing more was charged. Wait a minute, then try again. If you still see this message, write to support@diyaccounting.co.uk.",
  );
}

/**
 * Asks the activity checkout whether this account may pay the fee now, without opening a checkout.
 * Allowed only on an answer that allows it: a 2xx with allowed true, or a 409 (this filing's fee is
 * already paid, so nothing more is charged), which also answers alreadyPaid. A fee refusal answers
 * { allowed: false, code, until }; a 401 answers code "sign-in"; any other answer, or none, answers
 * code "check-failed".
 * @param {{activityId: string, subjectKey: string, priceKey?: string}} fee
 */
export async function checkFeeAllowed({ activityId, subjectKey, priceKey }) {
  let response;
  try {
    response = await window.fetchWithIdToken("/api/v1/billing/activity-checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activityId, subjectKey, ...(priceKey ? { priceKey } : {}), check: true }),
    });
  } catch (error) {
    console.error("The filing fee check got no answer:", error);
    return { allowed: false, code: "check-failed" };
  }
  const body = await response.json().catch(() => ({}));
  if (response.ok && body.allowed === true) return { allowed: true };
  if (response.status === 409) return { allowed: true, alreadyPaid: true };
  if (response.status === 401) return { allowed: false, code: "sign-in" };
  if (response.status === 403 && isFeeRefusal(body.code)) return { allowed: false, ...body };
  console.error("The filing fee check failed:", response.status, body.message);
  return { allowed: false, code: "check-failed" };
}

/**
 * What a page shows in place of the pay button for a check that did not allow the fee: the reason,
 * then a link to sign in again after a 401, or a Try again button after a failed check.
 * @param {{code: string}} answer - checkFeeAllowed's answer
 * @param {() => void} retry - runs the check again
 * @returns {Node[]}
 */
export function feeNotOfferedNodes(answer, retry) {
  if (answer.code === "sign-in") {
    const link = document.createElement("a");
    link.href = globalThis.signInHref ? globalThis.signInHref("/auth/login.html") : "/auth/login.html";
    link.textContent = siteText("widget.sign-in-again", "Sign in again");
    return [siteText("fee.sign-in", "Your sign-in has ended, so the filing fee could not be checked."), " ", link];
  }
  if (answer.code === "check-failed") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary-button";
    button.dataset.fee = "retry";
    button.textContent = siteText("fee.try-again", "Try again");
    button.addEventListener("click", retry, { once: true });
    return [siteText("fee.check-failed", "Submit could not check whether this filing fee can be paid. Nothing was charged."), " ", button];
  }
  return [feeRefusalText(answer)];
}
