// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/accountNames.js
// What a text calls an account of a DIYA-GL book. A person reads the account's name, in the page's language. An
// assistant reads the name with the id beside it, because its next call needs the id. The pages have this module
// through the books bundle.

import { standardChartWelshName } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-classes.js";
import { chartOfBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { accountNameOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/book-checks/account-names.js";
import { NEW_BOOK_CHARTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { PROPERTY_CHARTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";

const pageIsWelsh = () => (globalThis.siteLanguage?.chrome?.() ?? globalThis.document?.documentElement.lang) === "cy";

const declaredName = (tables, id) =>
  Object.values(tables ?? {})
    .map((accounts) => accounts?.[id]?.accountMainDescription)
    .find(Boolean);

function startingName(chart, id) {
  return [NEW_BOOK_CHARTS[chart], PROPERTY_CHARTS.uk, PROPERTY_CHARTS.foreign].map((tables) => declaredName(tables, id)).find(Boolean);
}

/**
 * The account's name for the reader of the page: the book's own name for it, or diya-gl's when the book gives none. It
 * is in Welsh on a Welsh page, unless the person renamed the account. An account with no name goes by its id, and diya-gl
 * adds the id in brackets where two accounts of the book have one name.
 * @param {object} book
 * @param {string|number} account - the account's id
 * @returns {string}
 */
export function accountName(book, account) {
  const id = String(account);
  const name = accountNameOf(book, id);
  const chart = pageIsWelsh() ? chartOfBook(book) : undefined;
  const welsh = chart && standardChartWelshName(chart, id);
  if (!welsh) return name;
  const own = declaredName(book.accounts, id);
  if (!own) return welsh;
  return own === startingName(chart, id) ? name.replace(own, welsh) : name;
}

const idNamed = (book, name) =>
  Object.values(book.accounts ?? {})
    .flatMap((accounts) => Object.keys(accounts ?? {}))
    .find((id) => accountNameOf(book, id) === name);

/**
 * The name for the reader of the page of an account that a sentence of diya-gl gives by its English name.
 * @param {object} book
 * @param {string} name
 * @returns {string}
 */
export function accountNameFromSentence(book, name) {
  const id = idNamed(book, name);
  return id === undefined ? name : accountName(book, id);
}

/**
 * The account's name with its id beside it, for an assistant.
 * @param {object} book
 * @param {string|number} account - the account's id
 * @returns {string}
 */
export function accountNameAndId(book, account) {
  const id = String(account);
  const name = accountNameOf(book, id);
  return name === id || name.endsWith(` (${id})`) ? name : `${name} (${id})`;
}

/**
 * A sentence of diya-gl about an account of a property return, with the account's name and its id, for an assistant.
 * @param {object} book
 * @param {string} sentence
 * @returns {string}
 */
export function sentenceWithNameAndId(book, sentence) {
  return sentence
    .replace(/^account (\S+) names /, (_whole, id) => `account ${accountNameAndId(book, id)} names `)
    .replace(/ on account (.+?) is in no figure, /, (_whole, name) => {
      return ` on account ${accountNameAndId(book, idNamed(book, name) ?? name)} is in no figure, `;
    });
}
