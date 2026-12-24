// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-check.js
// The check page of the UK property update, amendment and annual submission: it hands the figures the form
// sends to itsa-check-page.js, with the record each came from (uk-property-records.js), and brings the
// form back as it was when HMRC's sign-in was left without an answer.

import { showItsaCheckPage } from "./itsa-check-page.js";

const TYPED = { rentARoomAmountClaimed: "claim", residentialFinancialCostsCarriedForward: "other", propertyIncomeAllowance: "claim" };

/** The words of a field's label, with its SA105 box and without what the form adds for a running total. */
export function labelOf(fieldId) {
  const label = document.querySelector(`label[for="${fieldId}"]`);
  return label.dataset.baseLabel ?? label.textContent.trim();
}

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
  // The button is disabled while the form is read, and a disabled button holds no focus to come back to.
  const opener = document.getElementById(openerId);
  opener.disabled = false;
  opener.focus();
  showItsaCheckPage(document.getElementById("checkPage"), {
    ...check,
    filing: { ...check.filing, businessName: window.ukPropertyRecords.businessOfFill() },
    records: window.ukPropertyRecords.recordsOfFill(),
    onFile: async () => {
      const answer = await check.onFile();
      // Back from HMRC's sign-in, the browser can show this page as it was left, with nothing to press.
      if (answer === "leaving") {
        window.addEventListener("pageshow", (event) => event.persisted && window.location.reload(), { once: true });
      }
      return answer;
    },
  });
}
