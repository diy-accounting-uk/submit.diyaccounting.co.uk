// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-follow.js
// Works the Corporation Tax of the DIYA-GL book on the Company Tax Return again when the person gives an answer that the
// book does not hold, and puts it in the accounts of the form (lib/company-books-fill.js makes state.followAnswers).

import { longPeriodOf, periodFieldId } from "./ct600-fields.js";
import { parsePounds } from "./pounds.js";

const idsOfPeriods = (id, parts) => parts.map((part) => periodFieldId(id, part));

/** The fields whose answers a book's tax rests on and the book does not hold, with those of a second accounting period. */
export const BOOK_TAX_ANSWERS = [
  "lossesBroughtForward",
  ...["associatedCompanies", "lossAgainstTotalProfits"].flatMap((id) => idsOfPeriods(id, [1, 2])),
];

/**
 * What the form answers, with one number of associated companies and one amount of loss claimed for each accounting period
 * of its dates, or null while an answer is no whole number.
 * @param {Record<string, string|boolean>} values
 * @returns {{associatedCompanies: number[], lossesBroughtForward: number, claimLossAgainstTotalProfits: number[]}|null}
 */
export function bookTaxAnswers(values) {
  const parts = longPeriodOf(values) ? [1, 2] : [1];
  const amountsOf = (ids) => ids.map((id) => parsePounds(String(values[id] ?? "").trim() || "0", true));
  const associatedCompanies = amountsOf(idsOfPeriods("associatedCompanies", parts));
  const claimLossAgainstTotalProfits = amountsOf(idsOfPeriods("lossAgainstTotalProfits", parts));
  const [lossesBroughtForward] = amountsOf(["lossesBroughtForward"]);
  const amounts = [...associatedCompanies, lossesBroughtForward, ...claimLossAgainstTotalProfits];
  if (amounts.some((value) => value === null || value < 0)) return null;
  return { associatedCompanies, lossesBroughtForward, claimLossAgainstTotalProfits };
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
