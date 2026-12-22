// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/diya-gl-site.js
// The two places that show a DIYA-GL book, and the rule that chooses one for the reader. A signed-in
// reader gets Submit's Accounting area; anyone else gets diya-gl.co.uk, which has no account. A book
// opened by its id is always the Accounting area's (savedBookAddress), because diya-gl.co.uk can look nothing
// up.

export const DIYA_GL_SITE = "https://diya-gl.co.uk/";

/** The Accounting area, on Submit's own origin. */
export const ACCOUNTING_SITE = "/accounting/";

export function isSignedIn() {
  try {
    return Boolean(globalThis.localStorage?.getItem("cognitoIdToken"));
  } catch {
    return false;
  }
}

/**
 * The address of the DIYA-GL pages for this reader, ending in "/".
 * @param {string} [anonymousSite] - what a signed-out reader gets: diya-gl.co.uk, or the environment's own copy of it
 * @returns {string}
 */
export function readersSite(anonymousSite = DIYA_GL_SITE) {
  if (isSignedIn()) return ACCOUNTING_SITE;
  return anonymousSite.endsWith("/") ? anonymousSite : `${anonymousSite}/`;
}

/**
 * The address that opens a book by its id. It is always in the Accounting area, which looks in this
 * browser and in the account.
 * @param {string} product - se, ltd, bst or taxi
 * @param {string} bookId
 * @param {Object<string, string>} [params] - more of the query, after the id
 * @param {string} [submitUrl] - Submit's address with no "/" at the end, for a link outside the site
 * @returns {string}
 */
export function savedBookAddress(product, bookId, params = {}, submitUrl = "") {
  return `${submitUrl}${ACCOUNTING_SITE}${encodeURIComponent(product)}.html?${new URLSearchParams({ open: bookId, ...params })}`;
}

/** Shows the marked text for this reader: data-reader="signed-in" or data-reader="signed-out". */
export function showReadersText(root = document) {
  const reader = isSignedIn() ? "signed-in" : "signed-out";
  root.querySelectorAll("[data-reader]").forEach((element) => {
    element.hidden = element.dataset.reader !== reader;
  });
}
