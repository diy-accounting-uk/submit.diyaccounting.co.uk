// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/book-filing-kinds.js
// The kinds of filing that a form takes from a DIYA-GL book in a link, each with the catalogue
// activity whose environments list its form. A kind is a name of HANDOFF_PARSERS in
// widgets/handoff-arrival.js. The parsers' other name, small-company-accounts, is not here: a link
// for a company's accounts always says micro-entity-accounts.

export const BOOK_FILING_KINDS = {
  "vat": "submit-vat",
  "micro-entity-accounts": "file-micro-entity-accounts",
  "ct600": "file-company-tax-return",
  "itsa-quarterly": "self-employed",
  "itsa-annual": "self-employed-year-end",
  "foreign-property": "self-employed",
};
