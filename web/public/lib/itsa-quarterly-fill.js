// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-quarterly-fill.js
// The Self Employment quarterly update's fills of the books card (widgets/books-import.js, which imports this on the first
// file or link). The card gives its own helpers and its refusal in card.

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (window.siteText) return window.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function figuresTheFormLacks(period, card) {
  const itemisedIds = window.selfEmploymentExpenses.ITEMISED_FIELDS.map((field) => field.id);
  const lacking = [];
  Object.entries(period.periodExpenses || {}).forEach(([name, value]) => {
    if (!itemisedIds.includes(name) && typeof value === "number" && value !== 0) lacking.push(`${name} ${card.poundsText(value)}`);
  });
  const disallowableIds = window.selfEmploymentExpenses.DISALLOWABLE_IDS;
  Object.entries(period.periodDisallowableExpenses || {}).forEach(([name, value]) => {
    if (!disallowableIds.includes(name) && typeof value === "number" && value !== 0) lacking.push(`${name} ${card.poundsText(value)}`);
  });
  return lacking;
}

// Writes a figure above or below nil and answers 1, or clears the box and answers 0: every expense box
// the book has no figure for looks the same, and the page still sends cost of goods and other expenses as 0.
function fillExpenseBox(id, figure, card) {
  if (typeof figure === "number" && figure !== 0) {
    card.setField(id, card.figureText(figure));
    return 1;
  }
  card.setField(id, "");
  return 0;
}

// Every itemised and disallowable expense box takes the book's figure or is cleared, and the
// total-expenses box is cleared because HMRC takes one or the other.
function fillExpenseFields(periodExpenses, periodDisallowableExpenses, card) {
  const { ITEMISED_FIELDS, CONSOLIDATED_FIELD, DISALLOWABLE_IDS } = window.selfEmploymentExpenses;
  let filled = 0;
  card.setField(CONSOLIDATED_FIELD, "");
  ITEMISED_FIELDS.forEach(({ id }) => {
    filled += fillExpenseBox(id, periodExpenses?.[id], card);
  });
  DISALLOWABLE_IDS.forEach((id) => {
    filled += fillExpenseBox(id, periodDisallowableExpenses?.[id], card);
  });
  window.selfEmploymentExpenses.revealFilledSections();
  window.selfEmploymentExpenses.hideEmptyDisallowable();
  return filled;
}

/** Fills the update from a book the card read, for the period end on the form. */
export async function fillItsaQuarterly({ bundle, source, fileName }, card) {
  const derived = await bundle.deriveItsaQuarterlyUpdate(source.book, source.lines, {});
  const formTaxYear = card.fieldValue("taxYear");
  if (formTaxYear && formTaxYear !== derived.taxYear) {
    throw card.refusal(`${fileName} is for ${derived.taxYear}; this form is for ${formTaxYear}. Nothing filled.`);
  }
  const periodEnds = derived.periods.map((period) => period.periodDates.periodEndDate);
  const periodEnd = card.fieldValue("periodEndDate");
  // A book whose year is not the tax year answers some of the updates, or none, and says why for each of the others.
  const unanswered = derived.notAnswered.find(({ periodDates }) => !periodEnd || periodDates.periodEndDate === periodEnd);
  if (unanswered && (periodEnd || periodEnds.length === 0)) throw card.noAccounts({ message: unanswered.reason });
  if (!periodEnd) {
    throw card.refusal(
      `Enter the period end date and the figures fill from ${fileName}. This book's periods end on ${periodEnds.map(card.dayText).join(", ")}.`,
    );
  }
  const period = derived.periods.find((candidate) => candidate.periodDates.periodEndDate === periodEnd);
  if (!period) {
    throw card.refusal(
      `No period in ${fileName} ends on ${card.dayText(periodEnd)}. Its periods end on ${periodEnds.map(card.dayText).join(", ")}. Nothing filled.`,
    );
  }
  if (!formTaxYear) card.setField("taxYear", derived.taxYear);
  if (!card.fieldValue("periodStartDate")) card.setField("periodStartDate", period.periodDates.periodStartDate);
  return applyQuarterlyFigures(period, fileName, periodEnd, card);
}

function applyQuarterlyFigures(period, fileName, periodEnd, card) {
  // Turnover is required, so the income boxes show 0 when the book has none; a nil figure is not counted.
  const income = [period.periodIncome?.turnover ?? 0, period.periodIncome?.other ?? 0];
  card.setField("turnover", card.figureText(income[0]));
  card.setField("otherIncome", card.figureText(income[1]));
  const filledIncome = income.filter((figure) => figure !== 0).length;
  const filledExpenses = fillExpenseFields(period.periodExpenses, period.periodDisallowableExpenses, card);
  const lacking = figuresTheFormLacks(period, card);
  const lackingText = lacking.length ? ` The form has no field for these figures from the book: ${card.namedList(lacking)}.` : "";
  const filledText = siteText(
    "itsa.books-filled-quarter",
    "Filled {figures} from {file} for the period ending {end}. Check them, then submit.",
    {
      figures: card.figureCount(filledIncome + filledExpenses),
      file: fileName,
      end: card.dayText(periodEnd),
    },
  );
  return `${filledText}${lackingText}`;
}

/** Fills the update with the figures that a DIYA-GL page or an assistant's link sent. */
export function applyQuarterlyHandoff(handoff, card) {
  const { taxYear, periodStartDate, periodEndDate } = handoff.period;
  card.setField("taxYear", taxYear);
  card.setField("periodStartDate", periodStartDate);
  card.setField("periodEndDate", periodEndDate);
  return applyQuarterlyFigures(handoff.figures, handoff.sourceFileName, periodEndDate, card);
}
