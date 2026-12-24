// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-book.js
// The foreign property figures of a DIYA-GL book: a period's income and expenses, the year's allowances,
// and the year-end adjustments from the journals. Each is by country up to 2025-26 and by HMRC's
// property ID from 2026-27. Every figure names the accounts and the properties that it comes from.
// A book that would give HMRC a wrong or an empty figure is refused here, in words for the person.

const PROPERTY_FIELD = "diya-gl:foreignPropertyField";
const PROPERTIES = "diya-gl:properties";
const PROPERTY_REF = "diya-gl:propertyRef";
const OPENING_BALANCE_PREFIX = "OB-";
const TOTAL = "expenses.consolidatedExpenses";
const RESIDENTIAL_COST = "expenses.residentialFinancialCost";
const RENT = "income.rentIncome.rentAmount";
const FIRST_PROPERTY_YEAR = 2026;

// The names of the period summary that the Business Source Adjustable Summary calls something else.
const ADJUSTMENT_NAMES = { [RENT]: "income.totalRentsReceived" };
const ADJUSTABLE = new Set([
  "income.totalRentsReceived",
  "income.premiumsOfLeaseGrant",
  "income.otherPropertyIncome",
  "expenses.premisesRunningCosts",
  "expenses.repairsAndMaintenance",
  "expenses.financialCosts",
  "expenses.professionalFees",
  "expenses.costOfServices",
  "expenses.travelCosts",
  "expenses.other",
  RESIDENTIAL_COST,
  TOTAL,
]);

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/** A book that fills nothing, with the words for the person. */
export class BookRefused extends Error {}

/** A book with nothing for the form, in the words of lib/records-fill-rules.js. nilEntries is the filing of nil that the person can confirm. */
export class EmptyBook extends BookRefused {
  constructor(message, nilEntries = []) {
    super(message);
    this.nilEntries = nilEntries;
  }
}

const dayText = (isoDate) => globalThis.longDate?.dayText(isoDate) ?? isoDate;
const isoDay = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);
const startYearOf = (taxYear) => Number(taxYear.slice(0, 4));
const countryName = (code) => globalThis.countryCodes?.countryName(code) ?? code;
const distinct = (names) => [...new Set(names)];
const isPosted = (line) => (line.postingStatus ?? "posted") === "posted";

export const taxYearDates = (taxYear) => ({ periodStart: `${startYearOf(taxYear)}-04-06`, periodEnd: `${startYearOf(taxYear) + 1}-04-05` });

function foreignAccounts(book) {
  const charts = Object.values(book.accounts ?? {}).flatMap((chart) => Object.entries(chart ?? {}));
  return new Map(
    charts
      .filter(([, account]) => account?.[PROPERTY_FIELD])
      .map(([code, account]) => [code, { field: account[PROPERTY_FIELD], name: account.accountMainDescription ?? code }]),
  );
}

const foreignProperties = (book) => (book[PROPERTIES] ?? []).filter((property) => property.location === "foreign");

// How the entries of a tax year are keyed, and what each property's key and name are.
function keysOf(book, taxYear) {
  const byProperty = startYearOf(taxYear) >= FIRST_PROPERTY_YEAR;
  const properties = new Map(foreignProperties(book).map((property) => [property.propertyRef, property]));
  return {
    keyName: byProperty ? "propertyId" : "countryCode",
    properties,
    keyOf: (property) => (byProperty ? property.hmrcPropertyId : property.countryCode),
    nameOf: (property) => (byProperty ? `${property.name} (${countryName(property.countryCode)})` : countryName(property.countryCode)),
  };
}

const emptyBookText = (fileName, hasAccounts, { periodStart, periodEnd }) =>
  globalThis.recordsFillRules.emptyBookText({ fileName, hasAccounts, start: dayText(periodStart), end: dayText(periodEnd) });

function requireForeignAccounts(book, fileName, period) {
  if (foreignAccounts(book).size === 0) throw new EmptyBook(emptyBookText(fileName, false, period));
}

// HMRC's periods start on 6 April or 1 April, and end on the 5th of a month or its last day. A book of a tax year or
// of a year to 31 March covers both kinds.
function requireCovered(book, { periodStart, periodEnd }, fileName) {
  const covered = { start: isoDay(book.documentInfo?.periodCoveredStart), end: isoDay(book.documentInfo?.periodCoveredEnd) };
  const start = periodStart.endsWith("-04-01") ? `${periodStart.slice(0, 4)}-04-06` : periodStart;
  const end = periodEnd.endsWith("-04-05") ? `${periodEnd.slice(0, 4)}-03-31` : periodEnd;
  if (covered.start <= start && covered.end >= end) return;
  throw new BookRefused(
    siteText(
      "itsa.fp-books-other-year",
      "{file} is a DIYA-GL book for {bookstart} to {bookend}, and the form is for {start} to {end}. Choose the book of that year.",
      {
        file: fileName,
        bookstart: dayText(covered.start),
        bookend: dayText(covered.end),
        start: dayText(periodStart),
        end: dayText(periodEnd),
      },
    ),
  );
}

const NO_PROPERTY = /^foreign property entries name no property: (.+?)\. Add the property/;
const UK_PROPERTY = /^foreign property entries name a UK property: (.+?)\. Post them/;
const NOT_LISTED = /^foreign property entries name a property that the book does not list: (.+?)\. Add it/;
const NO_HMRC_ID = /^property "(.+?)" \((.+?)\) has no HMRC property ID/;
const MIXED_EXPENSES = /holds one total of expenses/;
const DAYS_OF_BOOK_YEAR = /^the book's year runs from (\S+) to (\S+), so this update also takes (.+)$/;

function noPropertyText(entryNumbers) {
  return siteText(
    "itsa.fp-books-no-property",
    "These entries name no property: {entries}. In your DIYA-GL book, choose the property on each entry, then load the book again.",
    { entries: entryNumbers },
  );
}

function ukPropertyText(entries) {
  return siteText(
    "itsa.fp-books-uk-property",
    "These entries are on a foreign property account and name a property in the UK: {entries}. In your DIYA-GL book, move each one to a UK property account or choose the foreign property that it belongs to, then load the book again.",
    { entries },
  );
}

function notListedText(entries) {
  return siteText(
    "itsa.fp-books-not-listed",
    "These entries name a property that is not in your DIYA-GL book's list of properties: {entries}. Add the property to the list or choose one that is there, then load the book again.",
    { entries },
  );
}

function noHmrcIdText(name) {
  return siteText(
    "itsa.fp-books-no-hmrc-id",
    "{property} has no HMRC property ID, and from 2026-27 HMRC takes the figures of each property under its ID. The foreign property details page gives the ID: put it on the property in your DIYA-GL book, then load the book again.",
    { property: name },
  );
}

// The country or the property of each ID that HMRC has for it.
function placesOf(book, taxYear) {
  const { properties, keyOf, nameOf } = keysOf(book, taxYear);
  return Object.fromEntries([...properties.values()].filter(keyOf).map((property) => [keyOf(property), nameOf(property)]));
}

// A sentence with the form's labels, the countries or properties, and each entry's reference and day.
const inFormWords = (sentence, { book, lines, form, labelOf }) =>
  globalThis.recordsFillRules.inFormWords(sentence, { lines, labelOf, places: placesOf(book, form.taxYear) });

// What the library says beside its figures, in the reader's language.
function warningText(warning) {
  const [, start, end, entries] = DAYS_OF_BOOK_YEAR.exec(warning) ?? [];
  if (!entries) return warning;
  return siteText(
    "itsa.fp-books-days-of-year",
    "Your DIYA-GL book's year runs from {start} to {end}, so the figures also take these entries: {entries}.",
    { start: dayText(start), end: dayText(end), entries: entries.replace(/\d{4}-\d{2}-\d{2}/g, dayText) },
  );
}

// The words for the person where the library names a field of the DIYA-GL format, and its own sentence for the rest.
function refusalText({ message }, { bundle, book }) {
  const markRefusal = bundle.propertyMarkRefusal({ message }, book, "foreign");
  if (markRefusal) return markRefusal;
  for (const [pattern, text] of [
    [NO_PROPERTY, noPropertyText],
    [UK_PROPERTY, ukPropertyText],
    [NOT_LISTED, notListedText],
  ]) {
    const [, entries] = pattern.exec(message) ?? [];
    if (entries) return text(entries);
  }
  const [, , property] = NO_HMRC_ID.exec(message) ?? [];
  return property ? noHmrcIdText(property) : `${message.replace(/\.$/, "")}.`;
}

async function derive(name, source, parameters) {
  try {
    return await source.bundle[name](source.book, source.lines, parameters);
  } catch (error) {
    if (MIXED_EXPENSES.test(error.message)) throw error;
    throw new BookRefused(inFormWords(refusalText(error, source), source));
  }
}

// A period of the book. HMRC takes single expenses or one total, for every property, so a book that holds both gives one total.
async function derivePeriod(source, period) {
  const name = "deriveForeignPropertyPeriod";
  try {
    return { derived: await derive(name, source, period), mixed: false };
  } catch (error) {
    if (!MIXED_EXPENSES.test(error.message)) throw error;
    return { derived: await derive(name, source, { ...period, oneTotalOfExpenses: true }), mixed: true };
  }
}

// Every figure of an entry under HMRC's dotted name, the ones HMRC nests included.
function dottedFigures(figures, prefix = "") {
  return Object.entries(figures).flatMap(([name, value]) =>
    value && typeof value === "object" ? dottedFigures(value, `${prefix}${name}.`) : [[`${prefix}${name}`, value]],
  );
}

const accountName = (name, code) =>
  globalThis.document?.documentElement.lang === "cy" ? (name.welsh?.[code] ?? name.english) : name.english;

function sourceText(lines, accounts, properties, welshNames) {
  const names = distinct(lines.map((line) => line.account)).map((code) =>
    accountName({ english: accounts.get(code)?.name ?? code, welsh: welshNames }, code),
  );
  const places = distinct(lines.map((line) => line.propertyRef)).map((ref) => properties.get(ref)?.name ?? ref);
  return `${names.join("; ")}: ${places.join("; ")}`;
}

// The derivation's entries as the page holds them: a key, a name, and each figure with its source.
function entriesOf(derived, { bundle, book }) {
  const accounts = foreignAccounts(book);
  const { keyName, properties, keyOf, nameOf } = keysOf(book, derived.taxYear);
  const linesOf = (key) => derived.lines.filter((line) => keyOf(properties.get(line.propertyRef)) === key);
  return derived.entries.map((entry) => {
    const lines = linesOf(entry[keyName]);
    const { [keyName]: key, ...sections } = entry;
    const figures = Object.fromEntries(
      dottedFigures(sections).map(([field, amount]) => {
        const own = lines.filter((line) => line.field === field);
        // One total that the library added up has the lines of each kind of expense that it adds.
        const added = own.length > 0 ? own : lines.filter((line) => line.field.startsWith("expenses.") && line.field !== RESIDENTIAL_COST);
        return [field, { amount, source: sourceText(added, accounts, properties, bundle.PROPERTY_ACCOUNT_WELSH_NAMES) }];
      }),
    );
    return { key, name: nameOf([...properties.values()].find((property) => keyOf(property) === key)), figures };
  });
}

const givesTotal = ({ figures }) => figures[TOTAL] !== undefined;
const givesSingle = ({ figures }) =>
  Object.keys(figures).some((field) => field.startsWith("expenses.") && field !== TOTAL && field !== RESIDENTIAL_COST);

// The entries that are not in the figures: proposed or cancelled ones, which no total counts until they are posted.
function leftOutText(book, lines, { periodStart, periodEnd }) {
  const accounts = foreignAccounts(book);
  const left = lines.filter((line) => {
    const day = isoDay(line.postingDate);
    return !isPosted(line) && accounts.has(String(line.accountMainID)) && day >= periodStart && day <= periodEnd;
  });
  if (left.length === 0) return "";
  return siteText("itsa.fp-books-not-posted", "These entries are proposed or cancelled, so they are not in the figures: {entries}.", {
    entries: left.map((line) => line.entryNumber).join(", "),
  });
}

// A year so far starts where the year's entries do: an update from a later day would put a part in place of the whole.
function requireWholeYearSoFar(book, lines, { taxYear, periodStart }, fileName) {
  const accounts = foreignAccounts(book);
  const yearStart = `${startYearOf(taxYear)}-04-01`;
  const earlier = lines
    .filter((line) => accounts.has(String(line.accountMainID)))
    .map((line) => isoDay(line.postingDate))
    .filter((day) => day >= yearStart && day < periodStart)
    .sort()[0];
  // From 6 April the library takes the first days of April when they are in the book's year.
  if (!earlier || periodStart <= `${startYearOf(taxYear)}-04-06`) return;
  throw new BookRefused(
    siteText(
      "itsa.fp-books-not-year-so-far",
      "For this tax year HMRC takes the total for the year so far, and {file} has a foreign property entry on {day}, before the period starts. Start the period on 6 April {year}.",
      { file: fileName, day: dayText(earlier), year: startYearOf(taxYear) },
    ),
  );
}

function noEntries(book, { taxYear, periodStart, periodEnd }, fileName) {
  const { properties, keyOf, nameOf } = keysOf(book, taxYear);
  const nil = new Map([...properties.values()].filter(keyOf).map((property) => [keyOf(property), nameOf(property)]));
  const nilSource = siteText("itsa.fp-books-nil-source", "No entry in your records");
  return new EmptyBook(
    emptyBookText(fileName, true, { periodStart, periodEnd }),
    [...nil].map(([key, name]) => ({ key, name, figures: { [RENT]: { amount: 0, source: nilSource } } })),
  );
}

/**
 * One period's figures.
 * @param {{bundle: object, book: object, lines: object[], fileName: string}} source
 * @param {{taxYear: string, periodStart: string, periodEnd: string, yearSoFar: boolean}} form
 * @param {(field: string) => string} labelOf - the form's label of HMRC's dotted name
 * @returns {Promise<{entries: object[], totalEntries: object[]|null, givesTotal: boolean, notes: string[]}>}
 *   entries: {key, name, figures: {[dotted name]: {amount, source}}}. totalEntries: the same with one total of
 *   the expenses, or null for records that hold no single expense. HMRC takes one total whatever the foreign income is.
 */
export async function foreignPeriodOfBook({ bundle, book, lines, fileName }, form, labelOf) {
  requireForeignAccounts(book, fileName, form);
  requireCovered(book, form, fileName);
  const posted = lines.filter(isPosted);
  const source = { bundle, book, lines: posted, form, labelOf };
  const period = { periodStartDate: form.periodStart, periodEndDate: form.periodEnd };
  if (form.yearSoFar) requireWholeYearSoFar(book, posted, form, fileName);
  const { derived, mixed } = await derivePeriod(source, period);
  if (derived.taxYear !== form.taxYear) {
    throw new BookRefused(
      siteText("itsa.fp-books-other-tax-year", "The period {start} to {end} is in the tax year {found}, and the form is for {year}.", {
        start: dayText(form.periodStart),
        end: dayText(form.periodEnd),
        found: derived.taxYear,
        year: form.taxYear,
      }),
    );
  }
  if (derived.entries.length === 0) throw noEntries(book, form, fileName);
  const entries = entriesOf(derived, source);
  const holdsTotal = entries.some(givesTotal);
  let totalEntries = null;
  if (!holdsTotal && entries.some(givesSingle)) {
    totalEntries = entriesOf(await derive("deriveForeignPropertyPeriod", source, { ...period, oneTotalOfExpenses: true }), source);
  }
  const mixedText = siteText(
    "itsa.fp-books-mixed-expenses",
    "{file} holds one total of expenses beside single expenses, and HMRC takes one kind for every property. So the form gives one total for all of them.",
    { file: fileName },
  );
  const notes = [
    mixed ? mixedText : "",
    inFormWords(leftOutText(book, lines, daysOf(book, form)), { ...source, lines }),
    ...derived.warnings.map(warningText),
  ];
  return { entries, totalEntries, givesTotal: holdsTotal, notes: notes.filter(Boolean) };
}

/** The year's allowances that the book holds, by country or property. A book with none gives no entry. */
export async function foreignAnnualOfBook({ bundle, book, lines, fileName }, { taxYear }, labelOf) {
  const year = taxYearDates(taxYear);
  requireForeignAccounts(book, fileName, year);
  requireCovered(book, year, fileName);
  const source = { bundle, book, lines: lines.filter(isPosted), form: { taxYear }, labelOf };
  const derived = await derive("deriveForeignPropertyAnnual", source, { taxYear });
  const entries = entriesOf(derived, source);
  return {
    entries,
    notes: [inFormWords(leftOutText(book, lines, daysOf(book, year)), { ...source, lines }), ...derived.warnings.map(warningText)].filter(
      Boolean,
    ),
  };
}

const isYearEndJournal = (line) =>
  line.sourceJournalID === "journal" && isPosted(line) && !String(line.documentReference ?? "").startsWith(OPENING_BALANCE_PREFIX);

// What a journal line adds to a figure, net of its VAT: a credit adds to income and a debit adds to an expense.
function penceAdded(field, line) {
  if (!["C", "D"].includes(line.debitCreditCode)) {
    throw new BookRefused(
      siteText(
        "itsa.fp-books-journal-side",
        "Journal {entry} says neither debit nor credit. Correct it in your DIYA-GL book, then load the book again.",
        {
          entry: line.entryNumber,
        },
      ),
    );
  }
  const pence = Math.round((Number(line.amount) * 100) / (1 + (Number(line.taxRate) || 0)));
  const addingSide = field.startsWith("income.") ? "C" : "D";
  return line.debitCreditCode === addingSide ? pence : -pence;
}

// HMRC takes a year to 31 March as the tax year, so the first days of April go with the year that the book puts them in.
function daysOf(book, { periodStart, periodEnd }) {
  const bookStart = isoDay(book.documentInfo?.periodCoveredStart);
  const bookEnd = isoDay(book.documentInfo?.periodCoveredEnd);
  const year = (day) => day.slice(0, 4);
  return {
    periodStart: periodStart.endsWith("-04-06") && bookStart === `${year(periodStart)}-04-01` ? bookStart : periodStart,
    periodEnd: periodEnd.endsWith("-03-31") && bookEnd === `${year(periodEnd)}-04-05` ? bookEnd : periodEnd,
  };
}

/**
 * The year-end adjustments of HMRC's summary: for each figure, the change that the year's journals make to it. The
 * period's figures take no journal line, so none counts twice.
 * @param {{taxYear: string, periodStart: string, periodEnd: string, held: Map<string, {name: string, holdsTotal: boolean}>}} form -
 *   held: the countries or properties of HMRC's summary, and whether HMRC holds one total of their expenses
 * @returns {{entries: object[], notes: string[]}}
 */
export function foreignAdjustmentsOfBook({ bundle, book, lines, fileName }, { taxYear, periodStart, periodEnd, held }, labelOf) {
  requireForeignAccounts(book, fileName, { periodStart, periodEnd });
  requireCovered(book, { periodStart, periodEnd }, fileName);
  const accounts = foreignAccounts(book);
  const { properties, keyOf, nameOf } = keysOf(book, taxYear);
  const takesResidentialCost = startYearOf(taxYear) < FIRST_PROPERTY_YEAR;
  const days = daysOf(book, { periodStart, periodEnd });
  const inYear = lines.filter((line) => {
    const day = isoDay(line.postingDate);
    return isYearEndJournal(line) && accounts.has(String(line.accountMainID)) && day >= days.periodStart && day <= days.periodEnd;
  });
  const source = { book, lines, form: { taxYear }, labelOf };
  const refuseEntries = (wrong, text) => {
    const entryNumbers = inYear.filter(wrong).map((line) => line.entryNumber);
    if (entryNumbers.length > 0) throw new BookRefused(inFormWords(text(entryNumbers.join(", ")), source));
  };
  const listed = new Set((book[PROPERTIES] ?? []).map((property) => property.propertyRef));
  refuseEntries((line) => !line[PROPERTY_REF], noPropertyText);
  refuseEntries((line) => !listed.has(line[PROPERTY_REF]), notListedText);
  refuseEntries((line) => !properties.has(line[PROPERTY_REF]), ukPropertyText);

  const totals = new Map();
  const notTaken = new Set();
  for (const line of inYear) {
    const { field } = accounts.get(String(line.accountMainID));
    const property = properties.get(line[PROPERTY_REF]);
    const key = keyOf(property);
    if (!key) throw new BookRefused(noHmrcIdText(property.name));
    if (!held.has(key)) {
      throw new BookRefused(
        siteText(
          "itsa.fp-books-not-in-summary",
          "{file} has a journal for {entry}, and HMRC's summary has no figures for it. File its quarterly figures first, then request the summary again.",
          { file: fileName, entry: nameOf(property) },
        ),
      );
    }
    let name = ADJUSTMENT_NAMES[field] ?? field;
    if (!ADJUSTABLE.has(name) || (name === RESIDENTIAL_COST && !takesResidentialCost)) {
      notTaken.add(labelOf(field));
      continue;
    }
    if (name.startsWith("expenses.") && name !== RESIDENTIAL_COST && held.get(key).holdsTotal) name = TOTAL;
    const figures = totals.get(key) ?? new Map();
    const figure = figures.get(name) ?? { pence: 0, lines: [] };
    figure.pence += penceAdded(field, line);
    figure.lines.push({ account: String(line.accountMainID), propertyRef: line[PROPERTY_REF] });
    totals.set(key, figures.set(name, figure));
  }
  const entries = [...totals]
    .map(([key, figures]) => ({
      key,
      name: held.get(key).name,
      figures: Object.fromEntries(
        [...figures]
          .filter(([, { pence }]) => pence !== 0)
          .map(([name, figure]) => [
            name,
            { amount: figure.pence / 100, source: sourceText(figure.lines, accounts, properties, bundle.PROPERTY_ACCOUNT_WELSH_NAMES) },
          ]),
      ),
    }))
    .filter(({ figures }) => Object.keys(figures).length > 0);
  if (entries.length === 0) {
    throw new BookRefused(
      siteText(
        "itsa.fp-books-no-journals",
        "{file} has no journal dated {start} to {end} that changes a figure of HMRC's summary. If HMRC's figures are right, press Nothing to adjust.",
        { file: fileName, start: dayText(periodStart), end: dayText(periodEnd) },
      ),
    );
  }
  const journals = lines.filter((line) => line.sourceJournalID === "journal");
  const notes = [inFormWords(leftOutText(book, journals, days), source)];
  if (notTaken.size > 0) {
    notes.push(
      siteText("itsa.fp-books-not-adjustable", "HMRC's summary takes no adjustment to these figures, which have journals too: {figures}.", {
        figures: [...notTaken].join(", "),
      }),
    );
  }
  return { entries, notes: notes.filter(Boolean) };
}
