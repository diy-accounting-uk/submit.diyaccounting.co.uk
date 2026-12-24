// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/next-form.js
// The form that sent the reader to the Bundles page or the pass page, named by ?next=. Both pages take
// the same addresses and use one test of whether a bundle opens the form. The address is untrusted: a
// link from any site can carry it, so only the path of a page that the catalogue lists is taken, with
// no query and no hash, which could replace the reader's own draft with the link's values. The list of
// DIYA-GL books is taken too: it sends the reader here when a save needs a bundle.

import { includedBundleIds } from "./services/catalogue-aggregates.js";

// The Bundles page and the pass page themselves are no form to go on to.
const BUNDLE_ACTIVITY_ID = "bundle";
const BOOK_LIST_PAGE = "accounting/index.html";
const BOOK_LIST_ACTIVITY_ID = "diya-gl-storage";

function pageOf(path) {
  if (typeof path !== "string") return "";
  if (/^\/(?:cy\/)?accounting\/$/.test(path)) return BOOK_LIST_PAGE;
  return /^\/(?:cy\/)?([a-z].*\.html)$/i.exec(path)?.[1] ?? "";
}

/** Whether a path is the list of the person's DIYA-GL books. */
export const isBookList = (path) => pageOf(path) === BOOK_LIST_PAGE;

function activitiesOf(catalogue, path) {
  const page = pageOf(path);
  if (!page) return [];
  if (page === BOOK_LIST_PAGE) return (catalogue?.activities || []).filter(({ id }) => id === BOOK_LIST_ACTIVITY_ID);
  return (catalogue?.activities || []).filter((activity) => activity.id !== BUNDLE_ACTIVITY_ID && (activity.paths || []).includes(page));
}

/**
 * The form's path from a next value, or "" when it is not the path of a page the catalogue lists.
 * @param {string|null} next
 * @param {object} catalogue - the parsed catalogue
 * @returns {string}
 */
export function formPathFrom(next, catalogue) {
  return activitiesOf(catalogue, next).length > 0 ? next : "";
}

/**
 * Whether one of the bundles opens the form, itself or through a bundle it includes. A bundle with
 * fewer tokens left than the form costs does not open it.
 * @param {object} catalogue
 * @param {string} path - from formPathFrom
 * @param {Array<{bundleId: string, tokensRemaining?: number}>} bundles - bundles the account holds
 * @returns {boolean}
 */
export function bundlesOpenForm(catalogue, path, bundles) {
  return activitiesOf(catalogue, path).some((activity) => {
    const openedBy = activity.bundles || [];
    if (openedBy.includes("default")) return true;
    return bundles.some(({ bundleId, tokensRemaining }) => {
      if (typeof tokensRemaining === "number" && tokensRemaining < (activity.tokenCost || 0)) return false;
      return [bundleId, ...includedBundleIds(catalogue, bundleId)].some((id) => openedBy.includes(id));
    });
  });
}

/**
 * The names of the bundles that a person can take out and that open the form, in the catalogue's order.
 * @param {object} catalogue
 * @param {string} path - from formPathFrom
 * @param {(bundle: {id: string, name: string}) => string} nameOf - a bundle's name in the reader's language
 * @returns {string[]}
 */
export function namesOfBundlesThatOpen(catalogue, path, nameOf) {
  return (catalogue?.bundles || [])
    .filter((bundle) => bundle.enable === "always" && bundlesOpenForm(catalogue, path, [{ bundleId: bundle.id }]))
    .map(nameOf);
}

/**
 * The form's own name: the heading of its page, from the Welsh copy for a reader of Welsh.
 * @param {string} path - from formPathFrom
 * @returns {Promise<string>} "" when the page does not answer
 */
export async function formName(path) {
  const page = pageOf(path);
  const welsh = globalThis.siteLanguage?.chrome?.() === "cy" && (globalThis.WELSH_COPIES || []).includes(page);
  try {
    const response = await fetch(`${welsh ? "/cy/" : "/"}${page}`);
    if (!response.ok) return "";
    const heading = new DOMParser().parseFromString(await response.text(), "text/html").querySelector("h1");
    return heading?.textContent.replace(/\s+/g, " ").trim() ?? "";
  } catch {
    return "";
  }
}
