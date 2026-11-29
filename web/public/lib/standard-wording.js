// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/standard-wording.js
// The wording most small companies use in a free-text box of a filing form, offered as a button
// beside the box, or as a short list of choices where companies commonly differ. A choice fills the
// box only while it is empty or still holds one of its standard wordings, so a person's own text is
// never replaced; the box stays editable. Text in square brackets is for the person to complete, and
// is selected after the fill. Every form that shares a box shares its wording, from this one table.

import { DEFAULT_ADVANCE_TERMS } from "./advance-terms.js";

const siteText = (id, english) => (typeof window !== "undefined" && window.siteText ? window.siteText(id, english) : english);

const useStandard = () => siteText("std.use-standard-wording", "Use standard wording");

// The field id, then its choices. A field with one choice shows one "Use standard wording" button.
export const STANDARD_WORDINGS = {
  directorsAdvanceTerms: [
    { label: () => siteText("std.advance-interest-free", "Interest free, repayable on demand"), text: DEFAULT_ADVANCE_TERMS },
    {
      label: () => siteText("std.advance-official-rate", "Interest at HMRC's official rate"),
      text: "Interest charged at HMRC's official rate; unsecured; repayable on demand.",
    },
    {
      label: () => siteText("std.advance-fixed-rate", "Interest at a fixed rate"),
      text: "Interest charged at [rate]% a year; unsecured; repayable on demand.",
    },
  ],
  accountingPolicies: [
    {
      label: useStandard,
      text: "These financial statements have been prepared under the historical cost convention and in accordance with FRS 102 section 1A, the small entities regime.",
    },
  ],
  goingConcernStatement: [
    {
      label: useStandard,
      text: "The directors have assessed the company's ability to continue as a going concern and consider the going concern basis appropriate.",
    },
  ],
  revenueRecognitionPolicy: [
    { label: useStandard, text: "Turnover is the value of goods and services supplied in the period, excluding VAT and trade discounts." },
  ],
  tangibleFixedAssetsPolicy: [
    { label: useStandard, text: "Tangible fixed assets are stated at cost less accumulated depreciation and any impairment." },
  ],
  propertyPlantEquipmentPolicy: [
    { label: useStandard, text: "Assets are capitalised at cost, including the costs of bringing them into use." },
  ],
  depreciationMethodPolicy: [
    {
      label: () => siteText("std.depreciation-straight-line", "Straight line"),
      text: "Depreciation is charged to write off the cost of each asset over its useful life on a straight-line basis at [rate]% a year.",
    },
    {
      label: () => siteText("std.depreciation-reducing-balance", "Reducing balance"),
      text: "Depreciation is charged to write off the cost of each asset over its useful life on a reducing balance basis at [rate]% a year.",
    },
  ],
  intangibleAssetsPolicy: [
    {
      label: useStandard,
      text: "Intangible assets are stated at cost less accumulated amortisation, amortised on a straight-line basis over their useful lives.",
    },
  ],
  impairmentPolicy: [
    {
      label: useStandard,
      text: "At each reporting date, assets are reviewed for indications of impairment; an impairment loss is recognised in profit or loss.",
    },
  ],
  inventoriesPolicy: [
    { label: useStandard, text: "Stocks are valued at the lower of cost and estimated selling price less costs to complete and sell." },
  ],
  cashCashEquivalentsPolicy: [
    { label: useStandard, text: "Cash and cash equivalents are cash in hand and deposits with banks repayable on demand." },
  ],
  financialInstrumentsPolicy: [
    {
      label: useStandard,
      text: "The company has only basic financial instruments, measured at the undiscounted amount of cash receivable or payable.",
    },
  ],
  financialInstrumentsClassificationPolicy: [
    { label: useStandard, text: "Trade debtors, trade creditors and bank balances are basic financial instruments under section 11." },
  ],
  employeeBenefitsPolicy: [
    {
      label: useStandard,
      text: "Short-term employee benefits are recognised as an expense in the period in which the service is received.",
    },
  ],
  definedContributionPensionsPolicy: [
    { label: useStandard, text: "Contributions to defined contribution pension schemes are charged to profit or loss as they fall due." },
  ],
  foreignCurrencyTranslationPolicy: [
    {
      label: useStandard,
      text: "Transactions in foreign currencies are recorded at the exchange rate on the date of the transaction; monetary balances are translated at the rate at the balance sheet date.",
    },
  ],
  functionalPresentationCurrencyPolicy: [{ label: useStandard, text: "The functional and presentation currency is pounds sterling." }],
  leasesPolicy: [
    {
      label: useStandard,
      text: "Rentals under operating leases are charged to profit or loss on a straight-line basis over the lease term.",
    },
  ],
  taxPolicy: [{ label: useStandard, text: "The tax charge is current tax and deferred tax." }],
  currentIncomeTaxPolicy: [
    {
      label: useStandard,
      text: "Current tax is the tax payable on the taxable profit for the period, at the rates enacted at the balance sheet date.",
    },
  ],
  deferredTaxPolicy: [
    { label: useStandard, text: "Deferred tax is recognised on timing differences, at the rates expected to apply when they reverse." },
  ],
  dividendPolicy: [{ label: useStandard, text: "Dividends are recognised when they are paid, or when approved by the shareholders." }],
  accountantsStatement: [
    {
      label: () => siteText("std.accountants-instructions", "From your instructions"),
      text: "In accordance with your instructions, we have compiled these unaudited financial statements from the accounting records and from information and explanations you have given us.",
    },
    {
      label: () => siteText("std.accountants-icaew", "ICAEW compilation wording"),
      text: "We have compiled these financial statements from the accounting records and information and explanations you have given us, in accordance with the requirements of ICAEW as detailed at icaew.com/compilation.",
    },
  ],
  revisionNonCompliance: [
    {
      label: () => siteText("std.revision-not-complying", "Did not comply with the Act"),
      text: "The original accounts did not comply with the Companies Act 2006 because [the error].",
    },
    {
      label: () => siteText("std.revision-error", "Contained an error"),
      text: "The original accounts contained an error in [the figure or note].",
    },
  ],
  revisionAmendments: [
    { label: useStandard, text: "The revised accounts correct [the figure or note]; no other amendment has been made." },
  ],
  declarantStatus: [
    { label: () => siteText("std.status-director", "Director"), text: "Director" },
    { label: () => siteText("std.status-secretary", "Company secretary"), text: "Company secretary" },
    { label: () => siteText("std.status-agent", "Authorised agent"), text: "Authorised agent" },
  ],
};

/** The standard wordings of a field, or an empty list. */
export function wordingsFor(fieldId) {
  return (STANDARD_WORDINGS[fieldId] ?? []).map((choice) => choice.text);
}

/**
 * The box's next value when the person picks a wording, or null to leave the box as it is: the box
 * takes the wording while it is empty or holds one of the field's standard wordings.
 */
export function chosenWording({ fieldId, current, text }) {
  const value = String(current ?? "");
  if (value.trim() === "" || wordingsFor(fieldId).includes(value)) return text;
  return null;
}

/** The first [ ] part of a wording, as start and end offsets, or null. */
export function placeholderRange(text) {
  const start = text.indexOf("[");
  const close = start === -1 ? -1 : text.indexOf("]", start);
  return close === -1 ? null : { start, end: close + 1 };
}

/**
 * Adds the wording buttons beside each named box under root that has standard wording and is not
 * read-only, once.
 * @param {ParentNode} root
 * @param {string[]} fieldIds
 */
export function offerStandardWordings(root, fieldIds) {
  for (const fieldId of fieldIds) {
    const box = root.querySelector(`#${fieldId}`);
    const choices = STANDARD_WORDINGS[fieldId];
    if (!box || !choices || box.readOnly || box.dataset.standardWording === "offered") continue;
    box.dataset.standardWording = "offered";
    const holder = document.createElement("div");
    holder.className = "standard-wording";
    holder.dataset.standardWordingFor = fieldId;
    const note = document.createElement("p");
    note.className = "hint standard-wording-note";
    note.hidden = true;
    note.setAttribute("aria-live", "polite");
    for (const choice of choices) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary-button";
      button.textContent = choice.label();
      button.addEventListener("click", () => {
        const next = chosenWording({ fieldId, current: box.value, text: choice.text });
        if (next === null) {
          note.textContent = siteText("std.box-has-text", "This box has your own text. Clear it to use standard wording.");
          note.hidden = false;
          return;
        }
        note.hidden = true;
        box.value = next;
        // The input event says the person chose this wording, so a rule that keeps a default until
        // the person types (advance-terms.js) treats the choice as theirs.
        box.dispatchEvent(new CustomEvent("input", { bubbles: true, detail: { standardWording: true } }));
        box.dispatchEvent(new Event("change", { bubbles: true }));
        box.focus();
        const range = placeholderRange(next);
        if (range && typeof box.setSelectionRange === "function") box.setSelectionRange(range.start, range.end);
      });
      holder.appendChild(button);
    }
    holder.appendChild(note);
    box.insertAdjacentElement("afterend", holder);
  }
}

export const STANDARD_WORDING_FIELDS = Object.keys(STANDARD_WORDINGS);
