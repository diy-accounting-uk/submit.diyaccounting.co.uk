// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// What the person said of their records before an Income Tax update filled: how many entries on the side of a refund are no
// refunds. It is not HMRC's, so it goes in the receipt and not in the request to HMRC.

/**
 * The count of a request, checked. A fault goes to errorMessages.
 * @param {unknown} notRefunds
 * @param {string[]} errorMessages
 * @returns {number|undefined}
 */
export function validatedNotRefunds(notRefunds, errorMessages) {
  if (notRefunds === undefined) return undefined;
  if (Number.isInteger(notRefunds) && notRefunds > 0) return notRefunds;
  errorMessages.push("Invalid notRefunds - must be a whole number above 0");
  return undefined;
}

/** The receipt of an update, with the person's answer when there was one. */
export function receiptWithAnswer(receipt, notRefunds) {
  return notRefunds === undefined ? receipt : { ...receipt, notRefunds };
}
