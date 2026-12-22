// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The page file behind an address of the site, for the scripts that read sitemap.xml:
// publish-sitemap.mjs, publish-llms.mjs and indexnow-submit.mjs.

/**
 * The page file of a sitemap URL, relative to the web root. A folder's address opens its index.html.
 * @param {string} url
 * @returns {string}
 */
export function pageFileOf(url) {
  const path = decodeURIComponent(new URL(url).pathname).replace(/^\//, "");
  return path === "" || path.endsWith("/") ? `${path}index.html` : path;
}
