// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-fill.js
// The UK property fills of the books card (widgets/books-import.js, which imports this on the first
// file): the figures of a period, the annual adjustments and allowances, and the year-end adjustments
// from the journals. Each fill keeps the book, so that the page links back to it, and answers the
// card's line. The card gives its own helpers and its refusal in card.

import { adjustmentsFromJournals } from "./uk-property-journals.js";
import { bookFillSource, keepReadBook } from "./vat-fill.js";

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (window.siteText) return window.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const UK_PROPERTY_PERIOD_FIELDS = {
  "income.periodAmount": "periodAmount",
  "income.otherIncome": "otherIncome",
  "income.premiumsOfLeaseGrant": "premiumsOfLeaseGrant",
  "income.reversePremiums": "reversePremiums",
  "income.taxDeducted": "taxDeducted",
  "income.rentARoom.rentsReceived": "rentARoomRentsReceived",
  "expenses.premisesRunningCosts": "premisesRunningCosts",
  "expenses.repairsAndMaintenance": "repairsAndMaintenance",
  "expenses.financialCosts": "financialCosts",
  "expenses.professionalFees": "professionalFees",
  "expenses.costOfServices": "costOfServices",
  "expenses.other": "otherExpenses",
  "expenses.residentialFinancialCost": "residentialFinancialCost",
  "expenses.travelCosts": "travelCosts",
  "expenses.consolidatedExpenses": "consolidatedExpenses",
};

// Last year's cost, which the person types and the derivation takes and answers back.
const BROUGHT_FORWARD = { name: "expenses.residentialFinancialCostsCarriedForward", id: "residentialFinancialCostsCarriedForward" };

const accountsOf = (book) => Object.values(book.accounts ?? {}).flatMap((chart) => Object.entries(chart));

// A trade account with a property mark would count its lines twice; the words say what to do in the book.
function refusalOf(error, { bundle, source }, card) {
  const markRefusal = bundle.propertyMarkRefusal(error, source.book, "uk");
  if (!markRefusal) return card.noAccounts(error);
  return card.refusal(`${markRefusal} ${siteText("itsa.nothing-filled", "Nothing filled.")}`);
}

// The names of the accounts behind each field of the form, from the lines that a derivation counted.
function sourcesOf(book, lines, fieldIds) {
  const names = new Map(accountsOf(book).map(([id, account]) => [id, account.accountMainDescription]));
  const sources = {};
  lines.forEach(({ account, field }) => {
    const id = fieldIds[field];
    const name = names.get(String(account)) ?? String(account);
    if (id && !sources[id]?.includes(name)) sources[id] = [...(sources[id] ?? []), name];
  });
  return Object.fromEntries(Object.entries(sources).map(([id, found]) => [id, found.join(", ")]));
}

// The expenses of joint lets that wait for the last update, added up for each property and field.
function heldExpenses(book, lines) {
  const names = new Map((book["diya-gl:properties"] ?? []).map(({ propertyRef, name }) => [propertyRef, name]));
  const held = new Map();
  lines.forEach(({ field, propertyRef, amount }) => {
    const label = document.querySelector(`label[for="${UK_PROPERTY_PERIOD_FIELDS[field]}"]`);
    const entry = held.get(`${propertyRef} ${field}`) ?? {
      label: label.dataset.baseLabel ?? label.textContent.trim(),
      property: names.get(propertyRef),
      pence: 0,
    };
    entry.pence += Math.round(amount * 100);
    held.set(`${propertyRef} ${field}`, entry);
  });
  return [...held.values()].map(({ pence, ...entry }) => ({ ...entry, amount: pence / 100 }));
}

// Each figure of a derivation under HMRC's dotted name, the ones HMRC nests included.
function dottedFigures(figures, prefix = "") {
  return Object.entries(figures || {}).flatMap(([name, value]) =>
    value && typeof value === "object" && !Array.isArray(value) ? dottedFigures(value, `${prefix}${name}.`) : [[`${prefix}${name}`, value]],
  );
}

// The tax year, 6 April to 5 April, that a day falls in.
function taxYearAround(isoDate) {
  const startYear = Number(isoDate.slice(0, 4)) - (isoDate.slice(5) < "04-06" ? 1 : 0);
  return { periodStartDate: `${startYear}-04-06`, periodEndDate: `${startYear + 1}-04-05` };
}

// Keeps the book for the link back to it, and answers the record of the fill.
async function recordOfBookFill(loadedFile, period) {
  const bookId = await keepReadBook(loadedFile.bundle, loadedFile.source, loadedFile.bookId);
  return bookFillSource(loadedFile, period, bookId);
}

function setUkPropertyFigures(figures, card) {
  let filled = 0;
  Object.entries(UK_PROPERTY_PERIOD_FIELDS).forEach(([name, id]) => {
    const figure = figures.get(name);
    card.setField(id, typeof figure === "number" ? card.figureText(figure) : "");
    if (typeof figure === "number") filled += 1;
  });
  // HMRC takes an update with no rent in it, and the update always states the rent.
  if (!card.fieldValue("periodAmount")) card.setField("periodAmount", "0");
  return filled;
}

export async function fillUkPropertyPeriod(loadedFile, card) {
  const { bundle, source, fileName, hooks } = loadedFile;
  const { periodStart, periodEnd } = hooks.period();
  if (!periodStart || !periodEnd) {
    throw card.refusal(
      siteText("itsa.uk-books-enter-dates", "Enter the period start and end dates and the figures fill from {file}.", { file: fileName }),
    );
  }
  const broughtForward = window.parseMoneyInput(card.fieldValue(BROUGHT_FORWARD.id));
  const period = {
    periodStartDate: periodStart,
    periodEndDate: periodEnd,
    ...(broughtForward !== null && { residentialFinancialCostsCarriedForward: broughtForward }),
  };
  let derived;
  try {
    derived = await bundle.deriveUkPropertyPeriod(source.book, source.lines, period);
  } catch (error) {
    throw refusalOf(error, loadedFile, card);
  }
  const entries = [...dottedFigures(derived.income, "income."), ...dottedFigures(derived.expenses, "expenses.")];
  const figures = new Map(entries);
  if (typeof figures.get("expenses.consolidatedExpenses") === "number" && !derived.oneTotal.offered) {
    throw card.refusal(
      `${siteText("itsa.uk-books-total-over-limit", "{file} holds one total for all expenses, and its property income for the year is {income}. One total is for property income under £90,000 a year: enter each expense in the DIYA-GL book.", { file: fileName, income: card.poundsText(derived.oneTotal.incomeForYear) })} ${siteText("widget.books-nothing-filled", "Nothing filled.")}`,
    );
  }
  const fillSource = await recordOfBookFill(loadedFile, { periodStart, periodEnd });
  // The period can change while the book is read: these figures are then another period's, and the card fills again.
  const now = hooks.period();
  if (now.periodStart !== periodStart || now.periodEnd !== periodEnd) throw card.refusal("");
  const filled = setUkPropertyFigures(figures, card);
  window.ukPropertyPeriodFields.showFill(fillSource, {
    offersTotal: derived.oneTotal.offered,
    sources: sourcesOf(source.book, derived.lines, UK_PROPERTY_PERIOD_FIELDS),
    held: heldExpenses(source.book, derived.heldToYearEnd),
  });
  const lacking = entries
    .filter(([name, value]) => !(name in UK_PROPERTY_PERIOD_FIELDS) && name !== BROUGHT_FORWARD.name && typeof value === "number")
    .map(([name, value]) => `${name} ${card.poundsText(value)}`);
  const lackingText = lacking.length ? ` The form has no field for these figures from the book: ${card.namedList(lacking)}.` : "";
  const warningText = derived.warnings.map((warning) => ` ${card.upperFirst(card.withoutFinalStop(warning))}.`).join("");
  const filledText = siteText(
    "itsa.books-filled-period",
    "Filled {figures} from {file} for the period {start} to {end}. Check them, then submit.",
    {
      figures: card.figureCount(filled),
      file: fileName,
      start: card.dayText(periodStart),
      end: card.dayText(periodEnd),
    },
  );
  return `${filledText}${lackingText}${warningText}`;
}

export async function fillUkPropertyAnnual(loadedFile, card) {
  const { bundle, source, fileName, hooks } = loadedFile;
  const taxYear = hooks.taxYear();
  if (!taxYear) throw card.refusal(`Load the annual submission for a tax year and the figures fill from ${fileName}.`);
  let derived;
  try {
    derived = await bundle.deriveUkPropertyAnnual(source.book, source.lines, { taxYear });
  } catch (error) {
    const markRefusal = bundle.propertyMarkRefusal(error, source.book, "uk");
    if (markRefusal) throw card.refusal(`${markRefusal} ${siteText("itsa.nothing-imported", "Nothing imported.")}`);
    throw card.refusal(`${card.withoutFinalStop(error.message)}. Nothing imported.`);
  }
  const figures = { taxYear: derived.taxYear, allowances: derived.allowances, adjustments: derived.adjustments };
  if (Object.keys(figures.allowances).length === 0 && Object.keys(figures.adjustments).length === 0) {
    throw card.refusal(`${fileName} carries no allowances and no adjustments for ${derived.taxYear}. Nothing imported.`);
  }
  const status = card.applyAnnualFigures(figures, fileName, hooks);
  const { periodStartDate, periodEndDate } = taxYearAround(`${taxYear.slice(0, 4)}-04-06`);
  const fieldIds = Object.fromEntries(derived.lines.map(({ field }) => [field, field.split(".").at(-1)]));
  window.ukPropertyRecords.showFill(await recordOfBookFill(loadedFile, { periodStart: periodStartDate, periodEnd: periodEndDate }), {
    sources: sourcesOf(source.book, derived.lines, fieldIds),
  });
  return status;
}

export async function fillUkPropertyAdjustments(loadedFile, card) {
  const { bundle, source, fileName, hooks } = loadedFile;
  const period = hooks.period();
  // The journals are read here, and the derivation refuses the books that it cannot read.
  try {
    await bundle.deriveUkPropertyPeriod(source.book, source.lines, {
      periodStartDate: period.periodStart,
      periodEndDate: period.periodEnd,
    });
  } catch (error) {
    throw refusalOf(error, loadedFile, card);
  }
  const { adjustments, notAdjustable } = adjustmentsFromJournals(source.book, source.lines, period);
  const values = { file: fileName, start: card.dayText(period.periodStart), end: card.dayText(period.periodEnd) };
  const left =
    notAdjustable.length > 0 &&
    siteText("itsa.uk-books-not-adjustable", "HMRC's summary takes no adjustment to these fields, which have journals too: {fields}.", {
      fields: card.namedList(notAdjustable),
    });
  if (Object.keys(adjustments).length === 0) {
    const none = siteText(
      "itsa.uk-books-no-journals",
      "{file} has no journal dated {start} to {end} that changes a property income or expense. If HMRC's figures are right, press Nothing to adjust.",
      values,
    );
    const nothing = siteText("widget.books-nothing-filled", "Nothing filled.");
    throw card.refusal([none, left, nothing].filter(Boolean).join(" "));
  }
  const fillSource = await recordOfBookFill(loadedFile, period);
  hooks.fill(Object.fromEntries(Object.entries(adjustments).map(([name, value]) => [name, card.figureText(value)])));
  window.ukPropertyRecords.showFill(fillSource);
  const filledText = siteText(
    "itsa.uk-books-filled-adjustments",
    "Filled {figures} from the journals of {file} dated {start} to {end}. Check them, then submit.",
    {
      ...values,
      figures: card.figureCount(Object.keys(adjustments).length),
    },
  );
  return left ? `${filledText} ${left}` : filledText;
}
