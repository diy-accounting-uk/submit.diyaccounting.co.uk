// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/money-format.js
// Sterling display formatting shared by the VAT read pages: thousands
// separators, two decimals (or whole pounds) and a leading minus.

(function () {
  "use strict";

  // An amount reads the same in Welsh and in English. Chromium has no Welsh locale and would write
  // it in the browser's own language.
  const AMOUNT_LOCALE = "en-GB";

  function formatGbp(amount) {
    return new Intl.NumberFormat(AMOUNT_LOCALE, { style: "currency", currency: "GBP" }).format(Number(amount));
  }

  function formatGbpWhole(amount) {
    return new Intl.NumberFormat(AMOUNT_LOCALE, {
      style: "currency",
      currency: "GBP",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(Number(amount));
  }

  window.formatGbp = formatGbp;
  window.formatGbpWhole = formatGbpWhole;
})();
