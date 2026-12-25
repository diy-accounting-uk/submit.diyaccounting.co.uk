// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/records-fill-rules.js
// When the figures of an Income Tax form may stay, and what the page says when they may not: whose
// DIYA-GL book filled them, a form that has changed to another business or period, a book with nothing
// for the period, the figures that HMRC holds and the book does not, and the library's own sentences.
// Each function takes data and answers data or a sentence; the page draws and empties.
//
// The books card (widgets/books-import.js) does its part with two things:
//   mount(container, { onRefused: () => void })  runs when a file fills nothing, so the page empties the
//                                                figures of the file before it
//   booksImport.forgetBook()                     drops the book that the card holds, so that a form for
//                                                another business does not fill itself from it

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  /**
   * The business and the properties that a book is for.
   * @param {object} book
   * @returns {{business: string, properties: string[]}}
   */
  function whoseBook(book) {
    return {
      business: book.entityInformation?.organizationIdentifier ?? "",
      properties: (book["diya-gl:properties"] ?? []).map(({ name }) => name),
    };
  }

  /** The line that names them, or nothing for a fill that no book gave. */
  function whoseBookText({ business, properties = [] }) {
    if (!business) return "";
    if (properties.length === 0) return siteText("itsa.fill-business", "The book is for {business}.", { business });
    return siteText("itsa.fill-business-properties", "The book is for {business}, with {properties}.", {
      business,
      properties: properties.join("; "),
    });
  }

  /**
   * The parts of the form that are no longer what the figures were filled for. A part that the fill did not
   * know (a business ID typed after it) is no change.
   * @param {Object<string, string|undefined>} filledFor
   * @param {Object<string, string|undefined>} form
   * @returns {string[]} the names of the parts, such as "businessId" or "periodEnd"
   */
  function changedParts(filledFor, form) {
    return Object.keys(filledFor).filter((name) => filledFor[name] && filledFor[name] !== (form[name] || ""));
  }

  /**
   * Why a book fills nothing for a period: it has no account for the figures, or no line in the period.
   * @param {{fileName: string, hasAccounts: boolean, start: string, end: string}} fill - the days as the page writes them
   * @returns {string}
   */
  function emptyBookText({ fileName, hasAccounts, start, end }) {
    const values = { file: fileName, start, end };
    if (!hasAccounts) {
      return siteText(
        "itsa.fill-no-accounts",
        "{file} has no account for these figures, so it says nothing of them. Load the DIYA-GL book that holds them. Nothing filled.",
        values,
      );
    }
    return siteText(
      "itsa.fill-no-lines",
      "{file} has no line for these figures from {start} to {end}. Check that it is the book for this period. Nothing filled.",
      values,
    );
  }

  /**
   * The figures that HMRC holds and the new fill does not have, which HMRC loses when the form is sent.
   * @param {Object<string, number>} hmrcFigures - by field
   * @param {Object<string, number|null>} filled - by field, null or absent where the fill has none
   * @returns {{field: string, amount: number}[]}
   */
  function heldByHmrcAlone(hmrcFigures, filled) {
    return Object.entries(hmrcFigures)
      .filter(([field, amount]) => amount && !filled[field])
      .map(([field, amount]) => ({ field, amount }));
  }

  /** The heading over those figures. */
  function heldByHmrcAloneText() {
    return siteText("itsa.fill-held-by-hmrc", "HMRC holds these figures and your records do not. They go when you send this form:");
  }

  const HMRC_PATH = String.raw`\b(?:income|expenses|adjustments|allowances)(?:\.\w+)+`;
  const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function entryText({ entryNumber, documentReference, postingDate }) {
    const day = window.longDate.dayText(String(postingDate).slice(0, 10));
    if (!documentReference || documentReference === entryNumber) {
      return siteText("itsa.fill-entry", "{entry} of {day}", { entry: entryNumber, day });
    }
    return siteText("itsa.fill-entry-reference", "{entry} for {reference} of {day}", {
      entry: entryNumber,
      reference: documentReference,
      day,
    });
  }

  // The library's sentences that a person can meet on a form, each with its text for the reader's language. One that
  // the library words anew matches none, and shows as the library has it.
  const SENTENCES = [
    [
      /^(.+ comes to .+)\. HMRC takes no amount under nil there\. Check these entries and the year each one belongs to$/,
      ([, named]) =>
        `${underNilFigures(named)}. ${siteText("itsa.fill-under-nil", "HMRC takes no amount under nil there. Check these entries and the year each one belongs to")}`,
    ],
    [
      /^property entries are in the wrong journal: (.+)\. Rents go in the sales journal/,
      ([, entries]) =>
        siteText(
          "itsa.fill-wrong-journal",
          "These entries are in the wrong journal: {entries}. Rents go in the sales journal and costs in the purchases journal. Record money given back as a credit note in the journal of the rent or the cost it takes from",
          { entries },
        ),
    ],
    [
      /^the period carries one total of expenses \(.+?\) and single expenses \((.+)\); HMRC takes/,
      ([, figures]) =>
        siteText(
          "itsa.fill-total-and-single",
          "The book has one total of expenses for the period and single expenses too: {figures}. HMRC takes the total beside the residential finance costs alone",
          { figures },
        ),
    ],
    [
      /^(-?£[\d,.]+) on account (.+?) is in no figure, because the account names no HMRC field: (.+)$/,
      ([, amount, account, entries], accountNamed) =>
        siteText(
          "itsa.fill-no-hmrc-field",
          "{amount} on account {account} is in no figure, because the account names no HMRC field: {entries}",
          {
            amount,
            account: accountNamed(account),
            entries,
          },
        ),
    ],
  ];

  function underNilFigures(named) {
    return named
      .split("; ")
      .map((one) =>
        one.replace(/^(.+) comes to (-£[\d,.]+) \((.+)\)$/, (whole, figure, amount, entries) =>
          siteText("itsa.fill-under-nil-figure", "{figure} comes to {amount} ({entries})", { figure, amount, entries }),
        ),
      )
      .join("; ");
  }

  function inReadersLanguage(sentence, accountNamed) {
    for (const [pattern, words] of SENTENCES) {
      const match = pattern.exec(sentence);
      if (match) return words(match, accountNamed);
    }
    return sentence;
  }

  /**
   * A sentence of the library in the form's words: HMRC's path of a field becomes the form's label, the
   * country code or HMRC property ID before it becomes the property, and each entry number in a list gets its
   * reference and its day. The sentences that the forms can meet are in the reader's language.
   * @param {string} sentence - a refusal's message or a warning
   * @param {object} words
   * @param {object[]} words.lines - the book's lines
   * @param {(field: string) => string|undefined} words.labelOf - the form's label of HMRC's dotted name
   * @param {Object<string, string>} [words.places] - the property or the country, by the ID that HMRC has for it
   * @param {(name: string) => string} [words.accountNamed] - the reader's name for an account that the sentence names
   * @returns {string}
   */
  function inFormWords(sentence, { lines, labelOf, places = {}, accountNamed = (name) => name }) {
    const ids = Object.keys(places).map(escaped).join("|");
    const placedPath = new RegExp(ids ? `(?:(${ids}) )?(${HMRC_PATH})` : `()(${HMRC_PATH})`, "g");
    const labelled = sentence.replace(placedPath, (whole, id, field) => {
      const label = labelOf(field);
      if (!label) return whole;
      return id ? siteText("itsa.fill-figure-place", "{figure}, {place}", { figure: label, place: places[id] }) : label;
    });
    const named = new Map(lines.map((line) => [String(line.entryNumber), line]).filter(([entry]) => labelled.includes(entry)));
    if (named.size === 0) return inReadersLanguage(labelled, accountNamed);
    // An entry number stands in a list: after a bracket, a colon or a comma, and before the next sign of the list.
    const numbers = [...named.keys()].sort((one, other) => other.length - one.length).map(escaped);
    const inList = new RegExp(`(?<=[(:,] ?)(?:${numbers.join("|")})(?=[,).]|$| \\()`, "g");
    return inReadersLanguage(
      labelled.replace(inList, (entry) => entryText(named.get(entry))),
      accountNamed,
    );
  }

  window.recordsFillRules = { whoseBook, whoseBookText, changedParts, emptyBookText, heldByHmrcAlone, heldByHmrcAloneText, inFormWords };
})();
