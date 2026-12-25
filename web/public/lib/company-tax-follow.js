// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-follow.js
// Works the Corporation Tax of the DIYA-GL book on the Company Tax Return again when the person gives an answer that the
// book does not hold, and puts it in the accounts of the form (lib/company-books-fill.js makes state.followAnswers).

import { parsePounds } from "./pounds.js";

/** The answers that a book's tax rests on and the book does not hold. */
export const BOOK_TAX_ANSWERS = ["associatedCompanies", "lossesBroughtForward", "lossAgainstTotalProfits"];

function bookTaxAnswers(values) {
  const amounts = BOOK_TAX_ANSWERS.map((id) => parsePounds(String(values[id] ?? "").trim() || "0", true));
  if (amounts.some((value) => value === null || value < 0)) return null;
  const [associatedCompanies, lossesBroughtForward, lossClaimed] = amounts;
  return { associatedCompanies, lossesBroughtForward, claimLossAgainstTotalProfits: lossClaimed > 0 };
}

/**
 * Sets state.following, which the preview waits for, so that the accounts it sends hold the tax of the return.
 * @param {{followAnswers?: Function, following?: Promise<void>, workingSheet?: object}} state - the page's
 * @param {Record<string, string|boolean>} values - what the form holds
 * @param {() => void} refresh
 */
export function followBookTax(state, values, refresh) {
  const follow = state.followAnswers;
  const answers = follow && bookTaxAnswers(values);
  if (!answers) return;
  state.following = follow(answers, () => state.followAnswers === follow).then((worked) => {
    if (!worked) return null;
    state.workingSheet = worked.workingSheet;
    return refresh();
  });
}
