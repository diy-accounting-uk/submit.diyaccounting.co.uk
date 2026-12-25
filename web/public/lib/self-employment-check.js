// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/self-employment-check.js
// The check page of the self-employment update, its amendment, the annual submission and the year-end adjustments: it gives
// lib/itsa-check-page.js the figures the form sends, with the record that each came from, and it keeps the form for the
// person who goes to HMRC's sign-in.

import { buildingClaims, labelOf, openCheckPage } from "./itsa-check-page.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english) => (globalThis.siteText ? globalThis.siteText(id, english) : english);

const noRecord = () => siteText("itsa.uk-source-none", "No record in this period");
const fromRecords = () => siteText("itsa.se-source-records", "Your records");

// The figures that no sales or purchases account feeds.
const OTHER_SOURCES = {
  otherIncome: () => siteText("itsa.se-source-bank", "Your bank lines"),
  interestOnBankOtherLoans: () => siteText("itsa.se-source-bank", "Your bank lines"),
  financeCharges: () => siteText("itsa.se-source-bank", "Your bank lines"),
  depreciation: () => siteText("itsa.se-source-assets", "The equipment and vehicles in your records"),
  consolidatedExpenses: () => siteText("itsa.se-source-all-expenses", "All the allowable expenses in your records"),
};

function sourceOfQuarterly(field, amount, sources = {}) {
  if (amount === 0) return noRecord();
  return sources[field]?.join(", ") || (OTHER_SOURCES[field] ?? fromRecords)();
}

/** The sections of a quarterly update or an amendment, from the body that goes to HMRC. */
export function quarterlySections({ periodIncome, periodExpenses, periodDisallowableExpenses }, fillSource) {
  const sources = fillSource?.sources;
  const row = (id, amount, field = id) => ({ label: labelOf(id), amount, source: sourceOfQuarterly(field, amount, sources) });
  const { taxTakenOffTradingIncome } = periodIncome;
  return [
    {
      title: siteText("itsa.se-check-income", "Income"),
      figures: [
        row("turnover", periodIncome.turnover),
        ...(periodIncome.other === undefined ? [] : [row("otherIncome", periodIncome.other)]),
        ...(taxTakenOffTradingIncome === undefined
          ? []
          : [
              {
                label: labelOf("taxTakenOffTradingIncome"),
                amount: taxTakenOffTradingIncome,
                typed: "other",
                fieldId: "taxTakenOffTradingIncome",
              },
            ]),
      ],
    },
    { title: siteText("itsa.result-expenses", "Expenses"), figures: Object.entries(periodExpenses).map(([id, amount]) => row(id, amount)) },
    {
      title: siteText("itsa.result-disallowable", "Disallowable expenses"),
      figures: Object.entries(periodDisallowableExpenses).map(([id, amount]) => row(id, amount, id.replace(/Disallowable$/, ""))),
    },
  ];
}

// Where an annual figure is in the records. The others are the book's own statement of the figure.
const ANNUAL_SOURCES = {
  outstandingBusinessIncome: () => siteText("itsa.se-source-other-income", "The other business income in your records"),
  ...Object.fromEntries(
    [
      "balancingChargeOther",
      "annualInvestmentAllowance",
      "capitalAllowanceMainPool",
      "capitalAllowanceSpecialRatePool",
      "capitalAllowanceSingleAssetPool",
      "enhancedCapitalAllowance",
      "allowanceOnSales",
    ].map((id) => [id, OTHER_SOURCES.depreciation]),
  ),
};

function annualFigures(figures, fillSource) {
  return Object.entries(figures)
    .filter(([, amount]) => typeof amount === "number")
    .map(([id, amount]) => {
      const row = { label: labelOf(id), amount };
      if (!document.getElementById(id).readOnly) return { ...row, typed: "claim", fieldId: id };
      if (!fillSource) return { ...row, source: siteText("itsa.uk-source-hmrc", "HMRC's own figure") };
      return { ...row, source: (ANNUAL_SOURCES[id] ?? fromRecords)() };
    });
}

/** The sections of an annual submission, from the body that goes to HMRC. */
export function annualSections({ adjustments, allowances, nonFinancials }, fillSource) {
  const exemption = document.getElementById("class4NicsExemptionReason");
  return [
    { title: siteText("itsa.uk-check-adjustments", "Adjustments"), figures: annualFigures(adjustments, fillSource) },
    {
      title: siteText("itsa.uk-check-allowances", "Allowances"),
      figures: [
        ...annualFigures(allowances, fillSource),
        ...buildingClaims(
          allowances.structuredBuildingAllowance,
          "structuredBuildingAllowanceRows",
          siteText("itsa.field-structures-and-buildings-allowance", "Structures and Buildings Allowance"),
        ),
        ...buildingClaims(
          allowances.enhancedStructuredBuildingAllowance,
          "enhancedStructuredBuildingAllowanceRows",
          siteText("itsa.field-freeport-structures-and-buildings-allowance", "Freeport Structures and Buildings Allowance"),
        ),
      ],
    },
    {
      title: siteText("itsa.se-check-other", "Other details"),
      figures: nonFinancials.class4NicsExemptionReason
        ? [{ label: labelOf(exemption.id), text: exemption.selectedOptions[0].textContent.trim(), typed: "claim", fieldId: exemption.id }]
        : [],
    },
  ];
}

/** The changes of a year-end adjustment, each from the journals of the year. */
export function adjustmentSections({ income = {}, expenses = {} }, inputIdOf) {
  const source = siteText("itsa.se-source-journals", "The year's journals in your DIYA-GL book");
  const figures = Object.entries({ ...income, ...expenses }).map(([field, amount]) => ({
    label: labelOf(inputIdOf(field)),
    amount,
    source,
  }));
  return [{ title: siteText("itsa.se-check-changes", "The changes to HMRC's figures"), figures }];
}

/** What an update or an annual submission does to an adjustment that HMRC has. */
export function adjustmentEndsText() {
  return siteText(
    "itsa.adjustment-ends-with-update",
    "A quarterly update or an annual submission that you send after a year-end adjustment cancels the adjustment. Send those first. If you send one later, request the summary and send the adjustment again.",
  );
}

// The same for a person who sends an update, most of whom have made no adjustment.
function endsAdjustmentText() {
  return siteText(
    "itsa.check-ends-adjustment",
    "If you have sent HMRC a year-end adjustment for this year, this cancels it. Request the summary and send the adjustment again afterwards.",
  );
}

/** Opens the check page over a self-employment form, with the file and the business that the figures came from. */
export function openSelfEmploymentCheck(check, openerId, fillSource) {
  openCheckPage(
    {
      ...check,
      note: check.kind === "adjustment" ? adjustmentEndsText() : endsAdjustmentText(),
      filing: { ...check.filing, businessName: fillSource?.businessName },
      records: fillSource ? { name: fillSource.fileName } : undefined,
    },
    openerId,
  );
}

const isChoice = (field) => field.type === "checkbox" || field.type === "radio";

/** The values of a form's fields, for the return from HMRC's sign-in. */
export function formValues(form) {
  return Array.from(form.querySelectorAll("input[id]:not([type=file]), select[id]")).map((field) => [
    field.id,
    isChoice(field) ? field.checked : field.value,
  ]);
}

export function putFormValues(values) {
  values.forEach(([id, value]) => {
    const field = document.getElementById(id);
    if (!field) return;
    if (isChoice(field)) field.checked = value;
    else field.value = value;
  });
}
