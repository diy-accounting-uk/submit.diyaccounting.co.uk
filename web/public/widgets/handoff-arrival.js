// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/handoff-arrival.js
// Names the figures a page received from a DIYA-GL page or an assistant's link, in one line at the
// top of the page: above the sign-in for a visitor who is not signed in, above the form after it.
// books-import.js parses the stored figures and calls show() as its card mounts.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  function locale() {
    return window.siteLanguage?.chrome?.() === "cy" ? "cy-GB" : "en-GB";
  }

  function isSignedIn() {
    try {
      return Boolean(localStorage.getItem("cognitoIdToken"));
    } catch {
      return false;
    }
  }

  function dateOf(isoDate) {
    return new Date(`${isoDate}T00:00:00Z`);
  }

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

  function dayText(isoDate, withYear) {
    const date = dateOf(isoDate);
    if (locale() === "cy-GB") {
      const dayAndMonth = `${date.getUTCDate()} ${WELSH_MONTHS[date.getUTCMonth()]}`;
      return withYear ? `${dayAndMonth} ${date.getUTCFullYear()}` : dayAndMonth;
    }
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
  }

  // "1 April to 30 June 2025", or "1 December 2024 to 28 February 2025" across a year end.
  function periodText(start, end) {
    const sameYear = dateOf(start).getUTCFullYear() === dateOf(end).getUTCFullYear();
    return siteText("widget.arrival-period", "{start} to {end}", { start: dayText(start, !sameYear), end: dayText(end, true) });
  }

  function money(amount) {
    return new Intl.NumberFormat(locale(), { style: "currency", currency: "GBP" }).format(amount);
  }

  function sumOf(figures) {
    return Object.values(figures).reduce((total, figure) => total + figure, 0);
  }

  function companyPart(figures) {
    return typeof figures.companyNumber === "string" && figures.companyNumber
      ? siteText("widget.arrival-company", ", company {number}", { number: figures.companyNumber })
      : "";
  }

  // Box 5 is box 3 (boxes 1 and 2) less box 4: more than nothing is to pay, less is to reclaim.
  function vatSummary({ period, figures }) {
    const net = Math.round((figures.vatDueSales + figures.vatDueAcquisitions - figures.vatReclaimedCurrPeriod) * 100) / 100;
    const values = { period: periodText(period.periodStart, period.periodEnd), amount: money(Math.abs(net)) };
    if (net > 0) return siteText("widget.arrival-vat-pay", "VAT return for {period}, {amount} to pay.", values);
    if (net < 0) return siteText("widget.arrival-vat-reclaim", "VAT return for {period}, {amount} to reclaim.", values);
    return siteText("widget.arrival-vat-nil", "VAT return for {period}, nothing to pay or reclaim.", values);
  }

  const SUMMARIES = {
    "vat": vatSummary,
    "itsa-quarterly": ({ period, figures }) =>
      siteText("widget.arrival-quarterly", "Income Tax quarterly update for {period}: income {income}, expenses {expenses}.", {
        period: periodText(period.periodStartDate, period.periodEndDate),
        income: money(sumOf(figures.periodIncome)),
        expenses: money(sumOf(figures.periodExpenses)),
      }),
    "itsa-annual": ({ period }) =>
      siteText("widget.arrival-annual", "Income Tax annual figures for the {year} tax year.", { year: period.taxYear }),
    "ct600": ({ period, figures }) =>
      siteText("widget.arrival-ct600", "Company Tax Return for {period}{company}.", {
        period: periodText(period.periodStart, period.periodEnd),
        company: companyPart(figures),
      }),
    "micro-entity-accounts": ({ period, figures }) =>
      siteText("widget.arrival-micro", "Micro-entity accounts for {period}{company}.", {
        period: periodText(period.periodStart, period.periodEnd),
        company: companyPart(figures),
      }),
    "small-company-accounts": ({ period, figures }) =>
      siteText("widget.arrival-small", "Small company accounts for {period}{company}.", {
        period: periodText(period.periodStart, period.periodEnd),
        company: companyPart(figures),
      }),
  };

  const ACCOUNTS_KINDS = new Set(["micro-entity-accounts", "small-company-accounts"]);

  function nextStep(kind) {
    const accounts = ACCOUNTS_KINDS.has(kind);
    if (!isSignedIn()) {
      return accounts
        ? siteText("widget.arrival-sign-in-them", "Sign in to check and file them.")
        : siteText("widget.arrival-sign-in-it", "Sign in to check and file it.");
    }
    return accounts
      ? siteText("widget.arrival-check-them", "Check them in the form below, then file them.")
      : siteText("widget.arrival-check-it", "Check it in the form below, then file it.");
  }

  // The panel goes in front of the sign-in panel, or in front of the form the sign-in stands for.
  function anchor() {
    return document.getElementById("signedOutPanel") || document.querySelector("[data-requires-sign-in]");
  }

  /**
   * Shows the one-line summary of the figures a page received.
   * @param {string} kind - the kind of filing the page takes
   * @param {object} handoff - the parsed hand-off from books-import.js
   */
  function show(kind, handoff) {
    document.getElementById("handoffArrival")?.remove();
    const summary = SUMMARIES[kind];
    if (!summary || handoff.kind !== kind) return;
    const panel = document.createElement("section");
    panel.id = "handoffArrival";
    panel.className = "handoff-arrival";
    panel.setAttribute("aria-label", siteText("widget.arrival-label", "Figures from your records"));
    const line = document.createElement("p");
    line.className = "handoff-arrival-summary";
    line.textContent = summary(handoff);
    const next = document.createElement("p");
    next.className = "handoff-arrival-next";
    next.textContent = nextStep(kind);
    panel.append(line, next);
    anchor().before(panel);
  }

  window.handoffArrival = { show };
})();
