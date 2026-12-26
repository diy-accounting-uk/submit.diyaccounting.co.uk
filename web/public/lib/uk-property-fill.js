// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-fill.js
// The UK property fills of the books card (widgets/books-import.js, which imports this on the first
// file): the figures of a period, the annual adjustments and allowances, and the year-end adjustments
// from the journals. Each fill keeps the book, so that the page links back to it, and answers the
// card's line. The card gives its own helpers and its refusal in card.

import { adjustmentsFromJournals, annualJournalLines } from "./uk-property-journals.js";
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

const inFormWords = (sentence, { bundle, source }) =>
  window.recordsFillRules.inFormWords(sentence, {
    lines: source.lines,
    labelOf: (field) => FIELD_LABELS[field],
    accountNamed: (name) => bundle.accountNameFromSentence(source.book, name),
  });

const FOREIGN_ACCOUNT = /^account (\S+) names diya-gl:\S+ ".*?", and it is not a UK property account/;

// What the person does when an account that is not a UK property account has a UK figure, or null for another refusal.
function accountRefusal(error, { bundle, source }) {
  const markRefusal = bundle.propertyMarkRefusal(error, source.book, "uk");
  const foreign = markRefusal ? null : FOREIGN_ACCOUNT.exec(error.message);
  if (!foreign) return markRefusal;
  return siteText(
    "itsa.uk-books-foreign-account",
    "Account {account} of your DIYA-GL book is a foreign property account, and it is set to a UK property figure. Move its UK entries to one of the UK property accounts and take the UK figure off the account, then load the book again.",
    { account: bundle.accountName(source.book, foreign[1]) },
  );
}

// A trade account with a property mark would count its lines twice; the words say what to do in the book.
function refusalOf(error, loadedFile, card) {
  const markRefusal = accountRefusal(error, loadedFile);
  if (!markRefusal) return card.noAccounts({ message: card.upperFirst(inFormWords(error.message, loadedFile)) });
  return card.refusal(`${markRefusal} ${siteText("itsa.nothing-filled", "Nothing filled.")}`);
}

// The names of the accounts behind each field of the form, from the lines that a derivation counted.
function sourcesOf(loadedFile, lines, fieldIds) {
  const { bundle, source } = loadedFile;
  const sources = {};
  lines.forEach(({ account, field }) => {
    const id = fieldIds[field];
    const name = bundle.accountName(source.book, account);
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

// The days of a tax year in a book: a book whose year ends on 31 March to 4 April counts from 1 April to 31 March.
function yearInBook(book, taxYear) {
  const startYear = Number(taxYear.slice(0, 4));
  const bookEnd = String(book.documentInfo?.periodCoveredEnd ?? "").slice(5, 10);
  if (bookEnd >= "03-31" && bookEnd <= "04-04") return { periodStart: `${startYear}-04-01`, periodEnd: `${startYear + 1}-03-31` };
  const { periodStartDate, periodEndDate } = taxYearAround(`${startYear}-04-06`);
  return { periodStart: periodStartDate, periodEnd: periodEndDate };
}

// Keeps the book for the link back to it, and answers the record of the fill.
async function recordOfBookFill(loadedFile, period) {
  const bookId = await keepReadBook(loadedFile.bundle, loadedFile.source, loadedFile.bookId);
  return { ...bookFillSource(loadedFile, period, bookId), ...window.recordsFillRules.whoseBook(loadedFile.source.book) };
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
  const periodProblem = hooks.periodProblem();
  if (periodProblem) throw card.refusal(`${periodProblem.message}. ${siteText("widget.books-nothing-filled", "Nothing filled.")}`);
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
  if (derived.lines.length === 0 && derived.heldToYearEnd.length === 0) {
    const hasAccounts = accountsOf(source.book).some(([, account]) => account["diya-gl:ukPropertyField"]);
    const days = { start: card.dayText(periodStart), end: card.dayText(periodEnd) };
    throw card.refusal(window.recordsFillRules.emptyBookText({ fileName, hasAccounts, ...days }));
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
    sources: sourcesOf(loadedFile, derived.lines, UK_PROPERTY_PERIOD_FIELDS),
    held: heldExpenses(source.book, derived.heldToYearEnd),
  });
  const lacking = entries
    .filter(([name, value]) => !(name in UK_PROPERTY_PERIOD_FIELDS) && name !== BROUGHT_FORWARD.name && typeof value === "number")
    .map(([name, value]) => `${name} ${card.poundsText(value)}`);
  const lackingText = lacking.length
    ? ` ${siteText("itsa.books-no-field", "The form has no field for these figures from the book: {figures}.", { figures: card.namedList(lacking) })}`
    : "";
  // The form lists the held expenses under the figures, so the card's line leaves the library's warning of them out.
  const warningText = derived.warnings
    .filter((warning) => !warning.endsWith("waits for the year's fourth update"))
    .map((warning) => ` ${card.upperFirst(card.withoutFinalStop(inFormWords(warning, loadedFile)))}.`)
    .join("");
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

// The form's own words for each of HMRC's fields that a property account can name.
const FIELD_LABELS = {
  "income.periodAmount": siteText("itsa.field-rental-income", "Rental income"),
  "income.otherIncome": siteText("itsa.field-other-property-income", "Other property income"),
  "income.premiumsOfLeaseGrant": siteText("itsa.field-premiums-for-the-grant-of-a", "Premiums for the grant of a lease"),
  "income.reversePremiums": siteText("itsa.field-reverse-premiums", "Reverse premiums"),
  "expenses.premisesRunningCosts": siteText("itsa.field-rent-rates-insurance-and-ground-rents", "Rent, rates, insurance and ground rents"),
  "expenses.repairsAndMaintenance": siteText("itsa.field-repairs-and-maintenance", "Repairs and maintenance"),
  "expenses.financialCosts": siteText("itsa.field-loan-interest-and-other-financial-costs", "Loan interest and other financial costs"),
  "expenses.professionalFees": siteText(
    "itsa.field-legal-management-and-other-professional-fees",
    "Legal, management and other professional fees",
  ),
  "expenses.costOfServices": siteText(
    "itsa.field-costs-of-services-provided-including-wages",
    "Costs of services provided, including wages",
  ),
  "expenses.other": siteText("itsa.field-other-property-expenses", "Other property expenses"),
  "expenses.travelCosts": siteText("itsa.field-travel-costs", "Travel costs"),
  "expenses.consolidatedExpenses": siteText("itsa.field-total-expenses", "Total expenses"),
  "income.taxDeducted": siteText("itsa.field-tax-deducted", "Tax deducted from your income"),
  "income.rentARoom.rentsReceived": siteText("itsa.field-rent-a-room-rents", "Rent a room: rents received"),
  "expenses.residentialFinancialCost": siteText("itsa.field-residential-property-finance-costs", "Residential property finance costs"),
  "adjustments.balancingCharge": siteText("itsa.field-balancing-charge", "Balancing charge"),
  "adjustments.privateUseAdjustment": siteText("itsa.field-private-use-adjustment", "Private use adjustment"),
  "adjustments.businessPremisesRenovationAllowanceBalancingCharges": siteText(
    "itsa.field-business-premises-renovation-allowance-balancing-charges",
    "Business premises renovation allowance balancing charges",
  ),
  "allowances.annualInvestmentAllowance": siteText("itsa.field-annual-investment-allowance", "Annual investment allowance"),
  "allowances.businessPremisesRenovationAllowance": siteText(
    "itsa.field-business-premises-renovation-allowance",
    "Business premises renovation allowance",
  ),
  "allowances.otherCapitalAllowance": siteText("itsa.field-other-capital-allowance", "Other capital allowance"),
  "allowances.costOfReplacingDomesticItems": siteText("itsa.field-cost-of-replacing-domestic-items", "Cost of replacing domestic items"),
  "allowances.zeroEmissionsCarAllowance": siteText("itsa.field-zero-emissions-car-allowance", "Zero emissions car allowance"),
};

// HMRC takes no allowance and no adjustment under nil. The credit note or the journal behind one is named.
function refuseUnderNil(totals, lines, { bundle, source, fileName }, card) {
  const under = [...totals].find(([, amount]) => amount < 0);
  if (!under) return;
  const [field, amount] = under;
  const taking = lines.filter((line) => line.field === field && line.amount < 0);
  throw card.refusal(
    siteText(
      "itsa.uk-annual-under-nil",
      "{file} has {figure} at {amount} for the year, and HMRC takes none under nil. Check {entries}. Nothing imported.",
      {
        file: fileName,
        figure: bundle.accountName(source.book, taking[0].account),
        amount: `-${card.poundsText(-amount)}`,
        entries: card.namedList(taking.map(({ reference, entryNumber, date }) => `${reference ?? entryNumber}, ${card.dayText(date)}`)),
      },
    ),
  );
}

function totalsByField(lines) {
  const pence = new Map();
  lines.forEach(({ field, amount }) => pence.set(field, (pence.get(field) ?? 0) + Math.round(amount * 100)));
  return new Map([...pence].map(([field, total]) => [field, total / 100]));
}

export async function fillUkPropertyAnnual(loadedFile, card) {
  const { bundle, source, fileName, hooks } = loadedFile;
  const taxYear = hooks.taxYear();
  if (!taxYear) {
    throw card.refusal(
      siteText("itsa.uk-annual-load-first", "Load the annual submission for a tax year and the figures fill from {file}.", {
        file: fileName,
      }),
    );
  }
  const { periodStartDate, periodEndDate } = taxYearAround(`${taxYear.slice(0, 4)}-04-06`);
  const year = { periodStart: periodStartDate, periodEnd: periodEndDate };
  let derived;
  let quarters;
  try {
    derived = await bundle.deriveUkPropertyAnnual(source.book, source.lines, { taxYear });
    quarters = await bundle.deriveUkPropertyPeriod(source.book, source.lines, { periodStartDate, periodEndDate });
  } catch (error) {
    const markRefusal = accountRefusal(error, loadedFile);
    if (markRefusal) throw card.refusal(`${markRefusal} ${siteText("itsa.nothing-imported", "Nothing imported.")}`);
    throw card.refusal(
      `${card.upperFirst(card.withoutFinalStop(inFormWords(error.message, loadedFile)))}. ${siteText("itsa.nothing-imported", "Nothing imported.")}`,
    );
  }
  const lines = [...derived.lines, ...annualJournalLines(source.book, source.lines, yearInBook(source.book, taxYear))];
  const isBookOfYear = lines.length > 0 || quarters.lines.length > 0 || quarters.heldToYearEnd.length > 0;
  if (!isBookOfYear) {
    throw card.refusal(
      siteText("itsa.uk-annual-no-book-of-year", "{file} carries no allowances and no adjustments for {year}. Nothing imported.", {
        file: fileName,
        year: derived.taxYear,
      }),
    );
  }

  const totals = totalsByField(lines);
  refuseUnderNil(totals, lines, loadedFile, card);
  const figures = { adjustments: {}, allowances: {} };
  [...totals]
    .filter(([, amount]) => amount > 0)
    .forEach(([field, amount]) => {
      const [group, name] = field.split(".");
      figures[group][name] = amount;
    });
  hooks.fill(figures);
  const fieldIds = Object.fromEntries(lines.map(({ field }) => [field, field.split(".").at(-1)]));
  window.ukPropertyRecords.showFill(await recordOfBookFill(loadedFile, year), { sources: sourcesOf(loadedFile, lines, fieldIds) });

  const count = Object.keys(figures.adjustments).length + Object.keys(figures.allowances).length;
  const values = { file: fileName, figures: card.figureCount(count), year: taxYear };
  if (count === 0) {
    return siteText("itsa.uk-annual-none", "{file} has no allowance and no adjustment for {year}, so the form holds none.", values);
  }
  const imported = siteText("itsa.uk-annual-imported", "Imported {figures} from {file} for {year}.", values);
  if (!hooks.keepsAllowancesBack() || Object.keys(figures.allowances).length === 0) return imported;
  const kept = siteText(
    "itsa.uk-annual-allowances-wait",
    "HMRC takes no other allowance beside the property income allowance. Choose Itemised allowances to send these in its place: {allowances}.",
    {
      allowances: card.namedList(
        [...totals.keys()]
          .filter((field) => field.startsWith("allowances."))
          .map((field) => sourcesOf(loadedFile, lines, { [field]: "name" }).name),
      ),
    },
  );
  return `${imported} ${kept}`;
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
  const { adjustments, forAnnual, notTaken } = adjustmentsFromJournals(source.book, source.lines, period, {
    oneTotal: hooks.holdsOneTotal(),
  });
  const labels = (fields) => card.namedList(fields.map((field) => FIELD_LABELS[field]));
  const elsewhere = [
    forAnnual.length > 0 &&
      siteText(
        "itsa.uk-journals-for-annual",
        "Some journals belong to other fields. Load this book on the UK property annual submission page, which takes them: {fields}.",
        { fields: labels(forAnnual) },
      ),
    notTaken.length > 0 &&
      siteText("itsa.uk-books-not-adjustable", "HMRC's summary takes no adjustment to these fields, which have journals too: {fields}.", {
        fields: labels(notTaken),
      }),
  ].filter(Boolean);
  const values = { file: fileName, start: card.dayText(period.periodStart), end: card.dayText(period.periodEnd) };
  if (Object.keys(adjustments).length === 0) {
    throw card.refusal(
      `${[...elsewhere, ""].join(" ")}${siteText("itsa.uk-books-no-journals", "{file} has no journal dated {start} to {end} that changes a property income or expense. If HMRC's figures are right, press Nothing to adjust.", values)} ${siteText("widget.books-nothing-filled", "Nothing filled.")}`,
    );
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
  return [filledText, ...elsewhere].join(" ");
}
