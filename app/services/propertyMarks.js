// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/propertyMarks.js
// A DIYA-GL book can mark an account with the box of a property return that it feeds. diya-gl refuses such a mark on
// a trade account, because its lines count in the trade's profit too. The assistant's tools and the forms say here
// what the person does. The pages have this module through the books bundle; its words are in i18n/cy.toml.

import {
  FOREIGN_PROPERTY_ACCOUNT_FIELD,
  propertyAccount,
  UK_PROPERTY_ACCOUNT_FIELD,
} from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const MARKS = { uk: UK_PROPERTY_ACCOUNT_FIELD, foreign: FOREIGN_PROPERTY_ACCOUNT_FIELD };

const markedTradeAccounts = (book, mark) =>
  [book.accounts?.sales, book.accounts?.purchases]
    .flatMap((accounts) => Object.entries(accounts ?? {}))
    .filter(([code, account]) => account[mark] !== undefined && !propertyAccount(code))
    .map(([code]) => code);

const whereToPost = (location) =>
  location === "uk"
    ? siteText(
        "itsa.property-mark-post-uk",
        "Put the rents on accounts 4100 to 4107 and the property costs on accounts 6500 to 6512, in a DIYA-GL book that has property accounts.",
      )
    : siteText(
        "itsa.property-mark-post-foreign",
        "Put the foreign rents on accounts 4150 to 4154 and their costs on accounts 6550 to 6560, in a DIYA-GL book that has property accounts.",
      );

/**
 * What the person does when diya-gl refused a book for a property mark on a trade account.
 * @param {Error} error - what the derivation threw
 * @param {object} book
 * @param {"uk"|"foreign"} location
 * @returns {string|null} null when it refused for another reason
 */
export function propertyMarkRefusal(error, book, location) {
  const accounts = error.message.includes(MARKS[location]) ? markedTradeAccounts(book, MARKS[location]) : [];
  if (accounts.length === 0) return null;
  const why =
    accounts.length === 1
      ? siteText(
          "itsa.property-mark-one",
          "Account {account} of this DIYA-GL book is a trade account with a property mark, so its lines would count in the trade's profit and in the property figures.",
          { account: accounts[0] },
        )
      : siteText(
          "itsa.property-mark-many",
          "Accounts {accounts} of this DIYA-GL book are trade accounts with a property mark, so their lines would count in the trade's profit and in the property figures.",
          { accounts: accounts.join(", ") },
        );
  return `${why} ${whereToPost(location)}`;
}
