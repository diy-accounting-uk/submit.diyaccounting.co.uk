// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/records-fill-rules.js
// When the figures of an Income Tax form may stay, and what the page says when they may not: whose
// DIYA-GL book filled them, a form that has changed to another business or period, a book with nothing
// for the period, and the figures that HMRC holds and the book does not.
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
      properties: properties.join(", "),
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

  window.recordsFillRules = { whoseBook, whoseBookText, changedParts, emptyBookText, heldByHmrcAlone, heldByHmrcAloneText };
})();
