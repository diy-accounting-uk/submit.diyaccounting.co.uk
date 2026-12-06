// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-year-end-fields.js
// The note under each field of the Income Tax year-end forms: the tax liability adjustments, the
// losses and claims, and the reliefs and benefits, in HMRC's terms from its API definitions, with a link to HMRC's description.

import { noteOf } from "./field-detail.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const HMRC_API_DOCS = "https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service";
const TAX_LIABILITY_ADJUSTMENTS_API = `${HMRC_API_DOCS}/individuals-tax-liability-adjustments-api/1.0`;
const INDIVIDUAL_LOSSES_API = `${HMRC_API_DOCS}/individual-losses-api/7.0`;
const INDIVIDUALS_RELIEFS_API = `${HMRC_API_DOCS}/individuals-reliefs-api/3.0`;
const INDIVIDUALS_STATE_BENEFITS_API = `${HMRC_API_DOCS}/individuals-state-benefits-api/2.0`;
const INDIVIDUALS_CHARGES_API = `${HMRC_API_DOCS}/individuals-charges-api/3.0`;

function taxLiabilityAdjustmentsFields() {
  return [
    {
      id: "incomeTax",
      termSource: TAX_LIABILITY_ADJUSTMENTS_API,
      hint: siteText(
        "itsa-tla.income-tax-note",
        "The decrease in Income Tax from carrying a loss back. It is worked out from an earlier year's liability and taken off this year's total.",
      ),
    },
    {
      id: "class4",
      termSource: TAX_LIABILITY_ADJUSTMENTS_API,
      hint: siteText(
        "itsa-tla.class4-note",
        "The decrease in Class 4 National Insurance from carrying a loss back. It is worked out from an earlier year's liability and taken off this year's total.",
      ),
    },
    {
      id: "capitalGainsTax",
      termSource: TAX_LIABILITY_ADJUSTMENTS_API,
      hint: siteText(
        "itsa-tla.capital-gains-tax-note",
        "The decrease in Capital Gains Tax from carrying a loss back. It is worked out from an earlier year's liability and taken off this year's total.",
      ),
    },
  ];
}

function lossesAndClaimsFields() {
  return [
    {
      id: "broughtForwardLosses",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText("itsa-losses.brought-forward-note", "Losses from earlier years set against this year's profits."),
    },
    {
      id: "currentYearLosses",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText(
        "itsa-losses.current-year-losses-note",
        "This year's trading loss carried forward, to set against future profits of the same trade.",
      ),
    },
    {
      id: "previousYearsLosses",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText(
        "itsa-losses.previous-years-losses-note",
        "Trading losses from earlier years carried forward, to set against future profits of the same trade.",
      ),
    },
    {
      id: "currentYearGeneralIncome",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText("itsa-losses.current-year-general-income-note", "This year's trading loss set against this year's other income."),
    },
    {
      id: "previousYearGeneralIncome",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText(
        "itsa-losses.previous-year-general-income-note",
        "This year's trading loss carried back, to set against the other income of an earlier year.",
      ),
    },
    {
      id: "earlyYearLosses",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText(
        "itsa-losses.early-year-losses-note",
        "This year's trading loss carried back, to set against the other income of earlier years.",
      ),
    },
    {
      id: "terminalLosses",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText(
        "itsa-losses.terminal-losses-note",
        "This year's trading loss carried back against the profits of the three years before, the latest year first.",
      ),
    },
    {
      id: "applyFirst",
      termSource: INDIVIDUAL_LOSSES_API,
      hint: siteText(
        "itsa-losses.apply-first-note",
        "Which claim HMRC applies first when this year's loss is set against both this year's and an earlier year's other income.",
      ),
    },
  ];
}

function reliefsFields() {
  return [
    {
      id: "pensionRegular",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.pension-regular-note", "Payments to a registered pension scheme that take tax relief at source."),
    },
    {
      id: "pensionOneOff",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.pension-one-off-note", "Single payments to a registered pension scheme in the year."),
    },
    {
      id: "pensionRetirementAnnuity",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.pension-retirement-annuity-note", "Payments to a retirement annuity contract."),
    },
    {
      id: "pensionEmployersScheme",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.pension-employers-scheme-note", "Payments to your employer's scheme where no tax relief was given."),
    },
    {
      id: "pensionOverseas",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.pension-overseas-note", "Payments to an overseas pension scheme."),
    },
    {
      id: "giftTotal",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.gift-total-note", "Everything you gave to charity under Gift Aid in the year."),
    },
    {
      id: "giftOneOff",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.gift-one-off-note", "The part of the total that was single gifts."),
    },
    {
      id: "giftPreviousYear",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText(
        "itsa-reliefs.gift-previous-year-note",
        "Gifts made after the year end that you ask HMRC to treat as made in the tax year before.",
      ),
    },
    {
      id: "giftSpecifiedYear",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText(
        "itsa-reliefs.gift-specified-year-note",
        "Gifts made in the following tax year that you ask HMRC to treat as made in this one.",
      ),
    },
    {
      id: "giftLand",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.gift-land-note", "The value of land and buildings you gave to charity."),
    },
    {
      id: "giftShares",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.gift-shares-note", "The value of shares or securities you gave to charity."),
    },
    {
      id: "giftNonUkPaymentNames",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText(
        "itsa-reliefs.gift-non-uk-payment-names-note",
        "The charities outside the UK that Gift Aid payments went to. Names, separated by commas.",
      ),
    },
    {
      id: "giftNonUkPaymentTotal",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.gift-non-uk-payment-total-note", "The total of the Gift Aid payments to those charities."),
    },
    {
      id: "giftNonUkGiftNames",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText(
        "itsa-reliefs.gift-non-uk-gift-names-note",
        "The charities outside the UK that were given land, buildings, shares or securities. Names, separated by commas.",
      ),
    },
    {
      id: "giftNonUkGiftTotal",
      termSource: INDIVIDUALS_RELIEFS_API,
      hint: siteText("itsa-reliefs.gift-non-uk-gift-total-note", "The total value of the gifts to those charities."),
    },
    {
      id: "benefitType",
      termSource: INDIVIDUALS_STATE_BENEFITS_API,
      hint: siteText("itsa-reliefs.benefit-type-note", "The kind of state benefit you are adding."),
    },
    {
      id: "benefitStartDate",
      termSource: INDIVIDUALS_STATE_BENEFITS_API,
      hint: siteText("itsa-reliefs.benefit-start-date-note", "The day the benefit started. Use the format 2024-04-06."),
    },
    {
      id: "benefitEndDate",
      termSource: INDIVIDUALS_STATE_BENEFITS_API,
      hint: siteText("itsa-reliefs.benefit-end-date-note", "Only if the benefit has ended. Use the format 2025-03-31."),
    },
    {
      id: "childBenefitAmount",
      termSource: INDIVIDUALS_CHARGES_API,
      hint: siteText("itsa-reliefs.child-benefit-amount-note", "The total Child Benefit paid to you or your partner in the tax year."),
    },
    {
      id: "childBenefitChildren",
      termSource: INDIVIDUALS_CHARGES_API,
      hint: siteText(
        "itsa-reliefs.child-benefit-children-note",
        "The number of children the Child Benefit was paid for: a whole number from 1 to 99.",
      ),
    },
    {
      id: "childBenefitDateCeased",
      termSource: INDIVIDUALS_CHARGES_API,
      hint: siteText("itsa-reliefs.child-benefit-date-ceased-note", "Only if it stopped during the tax year. Use the format 2025-01-31."),
    },
    {
      id: "benefit-amount",
      termSource: INDIVIDUALS_STATE_BENEFITS_API,
      hint: siteText("itsa-reliefs.benefit-amount-note", "The total of this benefit you received in the tax year."),
    },
    {
      id: "benefit-taxPaid",
      termSource: INDIVIDUALS_STATE_BENEFITS_API,
      hint: siteText("itsa-reliefs.benefit-tax-paid-note", "The tax already taken off this benefit before you received it."),
    },
  ];
}

/** The fields of a year-end form, each with its note: "taxLiabilityAdjustments", "lossesAndClaims" or "reliefs". */
export function yearEndFields(form) {
  if (form === "taxLiabilityAdjustments") return taxLiabilityAdjustmentsFields();
  if (form === "reliefs") return reliefsFields();
  return lossesAndClaimsFields();
}

/** The note of a field that a page builds for each row, such as the amounts of a state benefit; the note's id is `${id}-hint`. */
export function yearEndNote(form, fieldId, id) {
  return noteOf(
    yearEndFields(form).find((field) => field.id === fieldId),
    id,
  );
}

/** Put each field's note under its label, and describe the field by it; a field the page does not have yet is left to the page. */
export function showYearEndFields(doc, form) {
  for (const field of yearEndFields(form)) {
    const input = doc.getElementById(field.id);
    const label = doc.querySelector(`label[for="${field.id}"]`);
    if (!label) continue;
    doc.getElementById(`${field.id}-hint`)?.remove();
    label.after(noteOf(field));
    const described = (input.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
    if (!described.includes(`${field.id}-hint`)) input.setAttribute("aria-describedby", [`${field.id}-hint`, ...described].join(" "));
  }
}
