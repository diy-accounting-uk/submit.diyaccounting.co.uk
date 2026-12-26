// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-error-line.js
// One error HMRC gave for a Company Tax Return, as a line of a list. HMRC writes its errors in English, and the words
// around them follow the reader's language.

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english, values) =>
  globalThis.siteText
    ? globalThis.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

const TEXT_PLACE = "{text}";

/**
 * @param {{number: string, text: string}} error - one of the errors or businessErrors of a refused return
 * @returns {HTMLLIElement} "Error 3001: ..." with HMRC's own words marked as English
 */
export function companyTaxErrorLine({ number, text }) {
  const words = document.createElement("span");
  words.lang = "en";
  words.textContent = text;
  const [before, after] = siteText("ch.ct.error-line", "Error {number}: {text}", { number, text: TEXT_PLACE }).split(TEXT_PLACE);
  const line = document.createElement("li");
  line.append(before, words, after);
  return line;
}
