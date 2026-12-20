// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/long-date.js
// A date as a person reads it, "1 April 2025" or "1 Ebrill 2025", in the language the page shows.
// The widgets that name a period (books-import.js, handoff-arrival.js and vat-fill.js) share it.

(function () {
  "use strict";

  // The browser's Intl may carry no Welsh month names, so the page names them itself.
  const WELSH_MONTHS = [
    "Ionawr",
    "Chwefror",
    "Mawrth",
    "Ebrill",
    "Mai",
    "Mehefin",
    "Gorffennaf",
    "Awst",
    "Medi",
    "Hydref",
    "Tachwedd",
    "Rhagfyr",
  ];

  function isWelsh() {
    return window.siteLanguage?.chrome?.() === "cy";
  }

  /**
   * @param {string} isoDate - "2025-04-01", or a timestamp that starts with the date
   * @param {{withYear?: boolean}} [options]
   * @returns {string} "1 April 2025", or "" for no date
   */
  function dayText(isoDate, { withYear = true } = {}) {
    if (!isoDate) return "";
    const date = new Date(`${String(isoDate).slice(0, 10)}T00:00:00Z`);
    if (isWelsh()) {
      const dayAndMonth = `${date.getUTCDate()} ${WELSH_MONTHS[date.getUTCMonth()]}`;
      return withYear ? `${dayAndMonth} ${date.getUTCFullYear()}` : dayAndMonth;
    }
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
  }

  window.longDate = { dayText };
})();
