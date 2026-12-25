// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-refusals.js
// What the page says when the library's foreign property functions refuse a DIYA-GL book or warn about it: what is
// missing in the book and what the person does about it, in the reader's language. The library writes for a developer,
// so its sentences name the keys of the DIYA-GL format; none of those reaches a person. A figure's path, a country
// code and an entry number stay in the text, and lib/records-fill-rules.js puts them in the form's words.

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const dayText = (isoDate) => globalThis.longDate?.dayText(isoDate) ?? isoDate;

export function noPropertyText(entryNumbers) {
  return siteText(
    "itsa.fp-books-no-property",
    "These entries name no property: {entries}. In your DIYA-GL book, choose the property on each entry, then load the book again.",
    { entries: entryNumbers },
  );
}

export function ukPropertyText(entries) {
  return siteText(
    "itsa.fp-books-uk-property",
    "These entries are on a foreign property account and name a property in the UK: {entries}. In your DIYA-GL book, move each one to a UK property account or choose the foreign property that it belongs to, then load the book again.",
    { entries },
  );
}

export function notListedText(entries) {
  return siteText(
    "itsa.fp-books-not-listed",
    "These entries name a property that is not in your DIYA-GL book's list of properties: {entries}. Add the property to the list or choose one that is there, then load the book again.",
    { entries },
  );
}

export function noHmrcIdText(name) {
  return siteText(
    "itsa.fp-books-no-hmrc-id",
    "{property} has no HMRC property ID, and from 2026-27 HMRC takes the figures of each property under its ID. The foreign property details page gives the ID: put it on the property in your DIYA-GL book, then load the book again.",
    { property: name },
  );
}

export function noCountryText(name) {
  return siteText(
    "itsa.fp-books-no-country",
    "{property} has no country in your DIYA-GL book. Add the country to the property, then load the book again.",
    { property: name },
  );
}

function sameHmrcIdText(one, other, id) {
  return siteText(
    "itsa.fp-books-same-hmrc-id",
    "{one} and {other} have the same HMRC property ID in your DIYA-GL book: {id}. The foreign property details page shows the ID of each property: correct them, then load the book again.",
    { one, other, id },
  );
}

function wrongJournalText(entries) {
  return siteText(
    "itsa.fp-books-wrong-journal",
    "These entries are in the wrong place: {entries}. In your DIYA-GL book, enter a rent as a sale and a cost as a purchase, and money given back as a credit note on the same side. Then load the book again.",
    { entries },
  );
}

function belowNilText(figure, amount, entries) {
  return siteText(
    "itsa.fp-books-below-nil",
    "{figure} comes to {amount} ({entries}). HMRC takes no amount under nil there. Check these entries, and the year that each one belongs to.",
    { figure, amount, entries },
  );
}

function unknownFigureText(account) {
  return siteText(
    "itsa.fp-books-unknown-figure",
    "Account {account} of your DIYA-GL book is set to a foreign property figure that HMRC does not have. Move its entries to one of the foreign property accounts, then load the book again.",
    { account },
  );
}

const noProductText = () =>
  siteText(
    "itsa.fp-books-no-product",
    "The file does not say what kind of DIYA-GL book it is. Save the book again from the program that made it, then load the new file.",
  );

const periodText = () =>
  siteText("itsa.fp-books-period-dates", "Check the period's dates: it starts before it ends, and both days are in the same tax year.");

// Each refusal of the library by its opening words. A property is named in it by its reference and, in brackets, its name.
const REFUSALS = [
  [/^foreign property entries name no property: (.+?)\. Add the property/, noPropertyText],
  [/^foreign property entries name a UK property: (.+?)\. Post them/, ukPropertyText],
  [/^foreign property entries name a property that the book does not list: (.+?)\. Add it/, notListedText],
  [/^property ".+?" \((.+?)\) has no HMRC property ID/, noHmrcIdText],
  [/^property ".+?" \((.+?)\) has no country/, noCountryText],
  [/^property entries are in the wrong journal: (.+?)\. Rents go/, wrongJournalText],
  [/^(\S+ \S+) comes to (-£[\d,.]+) \((.+)\)\. HMRC takes no amount under nil/, belowNilText],
  [/^book has no .*product/, noProductText],
  [/^the period starts /, periodText],
];
const UNKNOWN_FIGURE = /^account (\S+) names diya-gl:\S+ ".*?", which is not a foreign property field/;
const SAME_HMRC_ID = /^properties "(.+?)" and "(.+?)" have the same HMRC property ID (\S+?)\. Give/;
const DAYS_OF_BOOK_YEAR = /^the book's year runs from (\S+) to (\S+), so this update also takes (.+)$/;
const DAY_IN_BRACKETS = / \(\d{4}-\d{2}-\d{2}\)/g;
const IN_NO_FIGURE = /^(-?£[\d,.]+) on account (.+?) is in no figure, because the account names no HMRC field: (.+)$/;
const NO_POSTING = /^no posting on a foreign property (?:allowance )?account falls in/;

// A name of the DIYA-GL format or of the program, which means nothing to a person.
const KEY_NAME = /diya-gl:|\b[a-z]+[A-Z][A-Za-z]*\b|YYYY-MM-DD/;

const FIGURE_PATH = /\b(?:income|expenses|allowances|adjustments)(?:\.\w+)+/g;

// The library's own sentence, or what the person can do when it still holds a key name.
function sentenceText(sentence) {
  if (!KEY_NAME.test(sentence.replace(FIGURE_PATH, ""))) return `${sentence.replace(/\.$/, "")}.`;
  return siteText(
    "itsa.fp-books-not-usable",
    "Your DIYA-GL book holds something that this form cannot use. In the book, check the list of properties and the entries on the foreign property accounts, then load it again.",
  );
}

/**
 * The words for the person when the library refuses a book.
 * @param {Error} error - what the library threw
 * @param {{bundle: object, book: object}} source
 * @returns {string}
 */
export function refusalText({ message }, { bundle, book }) {
  const markRefusal = bundle.propertyMarkRefusal({ message }, book, "foreign");
  if (markRefusal) return markRefusal;
  const same = SAME_HMRC_ID.exec(message);
  if (same) {
    const nameOf = (ref) => (book["diya-gl:properties"] ?? []).find(({ propertyRef }) => propertyRef === ref)?.name ?? ref;
    return sameHmrcIdText(nameOf(same[1]), nameOf(same[2]), same[3]);
  }
  const unknown = UNKNOWN_FIGURE.exec(message);
  if (unknown) return unknownFigureText(bundle.accountName(book, unknown[1]));
  for (const [pattern, text] of REFUSALS) {
    const found = pattern.exec(message);
    if (found) return text(...found.slice(1));
  }
  return sentenceText(message);
}

/**
 * What the library says beside its figures, or "" for what the page says itself.
 * @param {string} warning
 * @param {{bundle: object, book: object}} source
 * @returns {string}
 */
export function warningText(warning, { bundle, book }) {
  if (NO_POSTING.test(warning)) return "";
  const days = DAYS_OF_BOOK_YEAR.exec(warning);
  if (days) {
    return siteText(
      "itsa.fp-books-days-of-year",
      "Your DIYA-GL book's year runs from {start} to {end}, so the figures also take these entries: {entries}.",
      { start: dayText(days[1]), end: dayText(days[2]), entries: days[3].replace(DAY_IN_BRACKETS, "") },
    );
  }
  const left = IN_NO_FIGURE.exec(warning);
  if (left) {
    return siteText(
      "itsa.fp-books-in-no-figure",
      "{amount} on account {account} is not in the figures, because that account of your DIYA-GL book is set to no foreign property figure: {entries}.",
      { amount: left[1], account: bundle.accountNameFromSentence(book, left[2]), entries: left[3] },
    );
  }
  return sentenceText(warning);
}
