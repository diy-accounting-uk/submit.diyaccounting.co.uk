// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-check.js
// The check page of the UK property update, amendment and annual submission: it hands the figures the form
// sends to itsa-check-page.js, with the record each came from (uk-property-records.js), and brings the
// form back as it was when HMRC's sign-in was left without an answer.

import { labelOf, openCheckPage as openCheck } from "./itsa-check-page.js";

export { buildingClaims, labelOf } from "./itsa-check-page.js";

const TYPED = { rentARoomAmountClaimed: "claim", residentialFinancialCostsCarriedForward: "other", propertyIncomeAllowance: "claim" };

/** One row of the check page for a figure of the form, by its field. */
export function figureOf({ id, amount }) {
  const label = labelOf(id);
  if (TYPED[id]) return { label, amount, typed: TYPED[id], fieldId: id };
  return { label, amount, source: window.ukPropertyRecords.sourceOf(id) };
}

/**
 * Opens the check page over the form.
 * @param {object} check - as showItsaCheckPage takes it, without records
 * @param {string} openerId - the button that opened it, which takes the focus back
 */
export function openCheckPage(check, openerId) {
  openCheck(
    {
      ...check,
      filing: { ...check.filing, businessName: window.ukPropertyRecords.businessOfFill() },
      records: window.ukPropertyRecords.recordsOfFill(),
    },
    openerId,
  );
}
