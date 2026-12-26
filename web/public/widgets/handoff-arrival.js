// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/handoff-arrival.js
// Names the figures a page received from a DIYA-GL page or an assistant's link, in one line at the
// top of the page: above the sign-in for a visitor who is not signed in, above the form after it.
// It reads those figures too, and checks them, for books-import.js, which calls show() as its card
// mounts and fills the form. A page loads both scripts before its own script mounts the card.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  const HANDOFF_KEY = "booksHandoff";
  const MAX_HANDOFF_TEXT = 200;
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const TAX_YEAR = /^\d{4}-\d{2}$/;
  const FIGURE_NAME = /^[A-Za-z][A-Za-z0-9]*$/;

  // Why a link's figures cannot be used, and what the person does about it. The error's own message names the
  // fault for the console, in English.
  const PROBLEM_TEXTS = {
    "damaged": () =>
      siteText(
        "widget.arrival-link-damaged",
        "The link that opened this form is damaged or not complete. Nothing filled. Open the whole link again, or make a new one in your DIYA-GL book or with your assistant.",
      ),
    "not-known": () =>
      siteText(
        "widget.arrival-link-not-known",
        "The link that opened this form holds something that this form does not know. Nothing filled. Make a new link in your DIYA-GL book or with your assistant, and open that one.",
      ),
    "other-period": () =>
      siteText(
        "widget.arrival-link-other-period",
        "The link that opened this form names one period, and its figures are for another. Nothing filled. Make a new link for the period that you want to file.",
      ),
  };

  class HandoffProblem extends Error {
    constructor(message, kind = "damaged") {
      super(message);
      this.personText = PROBLEM_TEXTS[kind]();
    }
  }

  // A sample DIYA-GL book's hand-off carries the book's own marker, as the book.toml does.
  const SAMPLE_MARKER = "diya-gl:sample";

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function requireText(value, label) {
    if (typeof value !== "string" || value.length === 0 || value.length > MAX_HANDOFF_TEXT) {
      throw new HandoffProblem(`${label} is missing or not text`);
    }
    return value;
  }

  function requireDate(value, label) {
    const text = requireText(value, label);
    if (!ISO_DATE.test(text) || Number.isNaN(Date.parse(text))) throw new HandoffProblem(`${label} is not a date`);
    return text;
  }

  function requireTaxYear(value, label) {
    const text = requireText(value, label);
    if (!TAX_YEAR.test(text)) throw new HandoffProblem(`${label} is not a tax year like 2025-26`);
    return text;
  }

  // Copies the numbers of a figures object. isKnownName decides which names the form can take.
  function requireFigures(value, label, isKnownName) {
    if (!isPlainObject(value)) throw new HandoffProblem(`${label} is missing`);
    const copy = {};
    Object.entries(value).forEach(([name, figure]) => {
      if (!isKnownName(name))
        throw new HandoffProblem(`${label} names ${JSON.stringify(name.slice(0, 40))}, which the form does not have`, "not-known");
      if (typeof figure !== "number" || !Number.isFinite(figure)) throw new HandoffProblem(`${label} ${name} is not a number`);
      copy[name] = figure;
    });
    return copy;
  }

  // The days of the period that the book does not hold. `confirmed` is the person's own answer that nothing is missing for them,
  // and `linesFromAnotherBook` is how many lines of another file the figures hold for them, which the link's book does not.
  function parseNotCovered(value, { periodStart, periodEnd }) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 2) throw new HandoffProblem("the days not covered are not a list of days");
    return value.map((days) => {
      if (!isPlainObject(days)) throw new HandoffProblem("the days not covered are not a list of days");
      const from = requireDate(days.from, "the first day not covered");
      const to = requireDate(days.to, "the last day not covered");
      if (from > to || from < periodStart || to > periodEnd) throw new HandoffProblem("the days not covered are outside the period");
      const read = { from, to, lines: Number.isInteger(days.lines) ? days.lines : 0, confirmed: days.confirmed === true };
      if (days.linesFromAnotherBook === undefined) return read;
      if (!Number.isInteger(days.linesFromAnotherBook) || days.linesFromAnotherBook < 0) {
        throw new HandoffProblem("the lines from another book are not a whole number");
      }
      return { ...read, linesFromAnotherBook: days.linesFromAnotherBook };
    });
  }

  const MAX_LINES = 100;

  // Lines of the book that the person reads before filing, each with its amount and the reason.
  function parseLines(value) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > MAX_LINES) throw new HandoffProblem("the lines to read are not a list of lines");
    return value.map((line) => {
      if (!isPlainObject(line) || !Number.isFinite(line.amount)) throw new HandoffProblem("a line to read has no amount");
      return {
        date: requireDate(line.date, "the date of a line"),
        counterparty: line.counterparty ? requireText(line.counterparty, "the name on a line") : "",
        amount: line.amount,
        reason: requireText(line.reason, "the reason of a line"),
      };
    });
  }

  // A link holds the first lines of a long list, and how many there are.
  const countOf = (count, lines) => (Number.isInteger(count) && count > lines.length ? count : lines.length);

  const WHOLE_POUND_BOXES = ["totalValueSalesExVAT", "totalValuePurchasesExVAT", "totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"];

  function parseVatHandoff(
    period,
    figures,
    carried,
    { hmrcExact, notCovered, leftOut, leftOutCount, sideUnclear, sideUnclearCount, scheme },
  ) {
    const { VAT_BOX_FIELDS } = window.booksImport;
    const periodStart = requireDate(period.periodStart, "the period start");
    const periodEnd = requireDate(period.periodEnd, "the period end");
    const boxes = requireFigures(figures, "the VAT figures", (name) => VAT_BOX_FIELDS.includes(name));
    VAT_BOX_FIELDS.forEach((name) => {
      if (!(name in boxes)) throw new HandoffProblem(`the VAT figures carry no ${name}`);
    });
    const linesLeftOut = parseLines(leftOut);
    const linesUnclear = parseLines(sideUnclear);
    return {
      period: { periodStart, periodEnd },
      figures: boxes,
      ...(hmrcExact === undefined
        ? {}
        : { hmrcExact: requireFigures(hmrcExact, "the exact VAT figures", (name) => WHOLE_POUND_BOXES.includes(name)) }),
      notCovered: parseNotCovered(notCovered, { periodStart, periodEnd }),
      leftOut: linesLeftOut,
      leftOutCount: countOf(leftOutCount, linesLeftOut),
      sideUnclear: linesUnclear,
      sideUnclearCount: countOf(sideUnclearCount, linesUnclear),
      scheme: scheme === "flat-rate" ? "flat-rate" : "standard",
    };
  }

  function parseQuarterlyHandoff(period, figures) {
    const { EXPENSE_IDS } = window.selfEmploymentExpenses;
    if (!isPlainObject(figures)) throw new HandoffProblem("the quarterly figures are missing");
    return {
      period: {
        taxYear: requireTaxYear(period.taxYear, "the tax year"),
        periodStartDate: requireDate(period.periodStartDate, "the period start date"),
        periodEndDate: requireDate(period.periodEndDate, "the period end date"),
      },
      figures: {
        periodIncome: requireFigures(figures.periodIncome, "the income figures", (name) => name === "turnover" || name === "other"),
        periodExpenses: requireFigures(figures.periodExpenses, "the expense figures", (name) => EXPENSE_IDS.includes(name)),
        periodDisallowableExpenses: requireFigures(figures.periodDisallowableExpenses ?? {}, "the disallowable expense figures", (name) =>
          /^[a-z][A-Za-z]*Disallowable$/.test(name),
        ),
      },
    };
  }

  function parseAnnualHandoff(period, figures) {
    if (!isPlainObject(figures)) throw new HandoffProblem("the annual figures are missing");
    return {
      period: { taxYear: requireTaxYear(period.taxYear, "the tax year") },
      figures: {
        allowances: requireFigures(figures.allowances ?? {}, "the allowances", (name) => FIGURE_NAME.test(name)),
        adjustments: requireFigures(figures.adjustments ?? {}, "the adjustments", (name) => FIGURE_NAME.test(name)),
      },
    };
  }

  const MAX_FIGURES_DEPTH = 6;
  const MAX_FIGURES_TEXT = 2000;

  // Copies a tree of figures: objects, arrays, finite numbers, booleans, null and text of a bounded length.
  function requireFiguresTree(value, label, depth = 0) {
    if (depth > MAX_FIGURES_DEPTH) throw new HandoffProblem(`${label} nest too deeply`);
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw new HandoffProblem(`${label} holds a number that is not finite`);
      return value;
    }
    if (typeof value === "string") {
      if (value.length > MAX_FIGURES_TEXT) throw new HandoffProblem(`${label} holds text that is too long`);
      return value;
    }
    if (Array.isArray(value)) return value.map((entry) => requireFiguresTree(entry, label, depth + 1));
    if (isPlainObject(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([name, entry]) => {
          if (!FIGURE_NAME.test(name))
            throw new HandoffProblem(`${label} name ${JSON.stringify(name.slice(0, 40))}, which is not a figure name`, "not-known");
          return [name, requireFiguresTree(entry, label, depth + 1)];
        }),
      );
    }
    throw new HandoffProblem(`${label} hold something that is not a figure`);
  }

  const BOOK_ID = /^[A-Za-z0-9_-]{8,64}$/;

  // A link that holds no figures holds the DIYA-GL book, or the id of a book that is too long for an address.
  function requireBook({ bookId, bookDeflated }) {
    if (typeof bookDeflated === "string" && bookDeflated) return;
    if (bookDeflated === undefined && typeof bookId === "string" && BOOK_ID.test(bookId)) return;
    throw new HandoffProblem("the link carries no figures and no DIYA-GL book");
  }

  // A foreign property update has a figure for each country or property, so its link holds the book and the form works them out.
  function parseForeignPropertyHandoff(period, figures, carried) {
    requireBook(carried);
    return {
      period: {
        taxYear: requireTaxYear(period.taxYear, "the tax year"),
        periodStart: requireDate(period.periodStart, "the period start"),
        periodEnd: requireDate(period.periodEnd, "the period end"),
      },
      figures: null,
    };
  }

  // The figures of a company's accounts or Company Tax Return, for the period the link names, or null for a link that
  // holds the book: the form works the figures out from it.
  function parseCompanyFiguresHandoff(period, figures, required, carried) {
    const periodStart = requireDate(period.periodStart, "the period start");
    const periodEnd = requireDate(period.periodEnd, "the period end");
    if (figures === undefined) {
      requireBook(carried);
      return { period: { periodStart, periodEnd }, figures: null };
    }
    if (!isPlainObject(figures)) throw new HandoffProblem("the figures are missing");
    const copy = requireFiguresTree(figures, "the figures");
    if (copy.periodStart !== periodStart || copy.periodEnd !== periodEnd) {
      throw new HandoffProblem("the figures are for another period than the link names", "other-period");
    }
    required.forEach((path) => {
      const found = path.split(".").reduce((node, name) => (isPlainObject(node) ? node[name] : undefined), copy);
      if (!isPlainObject(found)) throw new HandoffProblem(`the figures carry no ${path}`);
    });
    return { period: { periodStart, periodEnd }, figures: copy };
  }

  const HANDOFF_PARSERS = {
    "vat": parseVatHandoff,
    "itsa-quarterly": parseQuarterlyHandoff,
    "itsa-annual": parseAnnualHandoff,
    "foreign-property": parseForeignPropertyHandoff,
    "ct600": (period, figures, carried) => parseCompanyFiguresHandoff(period, figures, ["profitAndLoss"], carried),
    "micro-entity-accounts": (period, figures, carried) =>
      parseCompanyFiguresHandoff(period, figures, ["profitAndLoss", "balanceSheet.currentYear", "balanceSheet.priorYear"], carried),
    "small-company-accounts": (period, figures, carried) =>
      parseCompanyFiguresHandoff(
        period,
        figures,
        ["profitAndLoss.currentYear", "profitAndLossFormat2.currentYear", "balanceSheet.currentYear"],
        carried,
      ),
  };

  // The fill route a hand-off names: an assistant's form link says "mcp-link", a DIYA-GL page's summary
  // entry "summary-entry"; a hand-off from a DIYA-GL book page names none.
  const HANDOFF_ROUTES = ["diya-gl-book", "summary-entry", "mcp-link"];
  function handoffRoute(route) {
    if (route === undefined) return "diya-gl-book";
    if (!HANDOFF_ROUTES.includes(route))
      throw new HandoffProblem(`the route ${JSON.stringify(String(route).slice(0, 40))} is not one this site knows`, "not-known");
    return route;
  }

  // The figures a DIYA-GL page sent, validated: known kind, dates and tax years in their forms,
  // only numbers, only names the form has. Throws a HandoffProblem naming the first fault.
  function parseHandoff(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new HandoffProblem("the figures are not JSON");
    }
    if (!isPlainObject(parsed)) throw new HandoffProblem("the figures are not an object");
    const parser = HANDOFF_PARSERS[parsed.kind];
    if (!parser)
      throw new HandoffProblem(
        `the kind of filing ${JSON.stringify(String(parsed.kind).slice(0, 40))} is not one this site fills`,
        "not-known",
      );
    if (!isPlainObject(parsed.period)) throw new HandoffProblem("the period is missing");
    const carried = { bookId: parsed.bookId, product: parsed.product, bookDeflated: parsed.bookDeflated };
    return {
      kind: parsed.kind,
      sourceFileName: requireText(parsed.sourceFileName, "the source file name"),
      packageVersion: requireText(parsed.packageVersion, "the package version"),
      route: handoffRoute(parsed.route),
      sample: SAMPLE_MARKER in parsed && parsed[SAMPLE_MARKER] !== null,
      carried,
      ...parser(parsed.period, parsed.figures, carried, parsed),
    };
  }

  // The figures kept for this page, parsed, or null when none are kept or they cannot be used.
  function storedHandoff() {
    try {
      const kept = JSON.parse(sessionStorage.getItem(HANDOFF_KEY));
      return kept?.text ? parseHandoff(kept.text) : null;
    } catch (error) {
      if (error instanceof HandoffProblem || error instanceof SyntaxError) return null;
      throw error;
    }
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

  function dayText(isoDate, withYear) {
    return window.longDate.dayText(isoDate, { withYear });
  }

  // "1 April to 30 June 2025", or "1 December 2024 to 28 February 2025" across a year end.
  function periodText(start, end) {
    const sameYear = dateOf(start).getUTCFullYear() === dateOf(end).getUTCFullYear();
    return siteText("widget.arrival-period", "{start} to {end}", { start: dayText(start, !sameYear), end: dayText(end, true) });
  }

  function money(amount) {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(amount);
  }

  function sumOf(figures) {
    return Object.values(figures).reduce((total, figure) => total + figure, 0);
  }

  function companyPart(figures) {
    return typeof figures?.companyNumber === "string" && figures.companyNumber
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

  function isOverTwelveMonths({ periodStart, periodEnd }) {
    const yearLater = new Date(periodStart);
    yearLater.setUTCFullYear(yearLater.getUTCFullYear() + 1);
    return new Date(periodEnd) >= yearLater;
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
      // A non-breaking hyphen keeps a tax year such as 2025-26 on one line.
      siteText("widget.arrival-annual", "Income Tax annual figures for the {year} tax year.", {
        year: String(period.taxYear).replace("-", "\u2011"),
      }),
    "foreign-property": ({ period }) =>
      siteText("widget.arrival-foreign-property", "Foreign property quarterly update for {period}.", {
        period: periodText(period.periodStart, period.periodEnd),
      }),
    "ct600": ({ period, figures }) => {
      const summary = siteText("widget.arrival-ct600", "Company Tax Return for {period}{company}.", {
        period: periodText(period.periodStart, period.periodEnd),
        company: companyPart(figures),
      });
      if (!isOverTwelveMonths(period)) return summary;
      return `${summary} ${siteText("ch.ct.long-heading", "This period of account files as two returns")}.`;
    },
    // A link that holds the book is for the accounts that the company's size takes, which only the book says.
    "micro-entity-accounts": ({ period, figures }) => {
      if (!figures)
        return siteText("widget.arrival-accounts", "Accounts for {period}.", { period: periodText(period.periodStart, period.periodEnd) });
      return siteText("widget.arrival-micro", "Micro-entity accounts for {period}{company}.", {
        period: periodText(period.periodStart, period.periodEnd),
        company: companyPart(figures),
      });
    },
    "small-company-accounts": ({ period, figures }) =>
      siteText("widget.arrival-small", "Small company accounts for {period}{company}.", {
        period: periodText(period.periodStart, period.periodEnd),
        company: companyPart(figures),
      }),
  };

  const ACCOUNTS_KINDS = new Set(["micro-entity-accounts", "small-company-accounts"]);

  // A company's form fills once its company is looked up: until then it is not on the screen.
  const COMPANY_KINDS = new Set(["ct600", ...ACCOUNTS_KINDS]);
  const formCompany = () => document.getElementById("formCompanyNumber");
  const waitsForCompany = (kind) => COMPANY_KINDS.has(kind) && isSignedIn() && formCompany()?.textContent.trim() === "";

  function nextStep(kind) {
    if (kind === "vat" && isSignedIn()) return siteText("widget.arrival-vat-checking", "Checking what this return needs next.");
    const accounts = ACCOUNTS_KINDS.has(kind);
    if (!isSignedIn()) {
      return accounts
        ? siteText("widget.arrival-sign-in-them", "Sign in to check and file them.")
        : siteText("widget.arrival-sign-in-it", "Sign in to check and file it.");
    }
    if (waitsForCompany(kind)) return siteText("widget.arrival-look-up", "The figures go in the form once its company is looked up below.");
    return accounts
      ? siteText("widget.arrival-check-them", "Check them in the form below, then file them.")
      : siteText("widget.arrival-check-it", "Check it in the form below, then file it.");
  }

  // The panel goes in front of the sign-in panel, or in front of the form the sign-in stands for.
  function anchor() {
    return document.getElementById("signedOutPanel") || document.querySelector("[data-requires-sign-in]");
  }

  const DIYA_GL_SITE = "https://diya-gl.co.uk/";

  // The figures the panel names now, for the page's next step and its draft; null when it names none that can be filed.
  let shown = null;

  // A link from an assistant with no DIYA-GL book in it leaves nothing on this page to show the lines with.
  function cameWithoutLines({ route, carried }) {
    return route === "mcp-link" && typeof carried?.bookDeflated !== "string";
  }

  function linesElsewhere() {
    const line = document.createElement("p");
    line.className = "handoff-arrival-lines";
    const [before, after] = siteText(
      "widget.arrival-vat-lines",
      "To see the lines behind these figures, open your DIYA-GL book or your spreadsheet on {site}.",
      { site: "\n" },
    ).split("\n");
    const link = document.createElement("a");
    link.href = DIYA_GL_SITE;
    link.rel = "noopener";
    link.textContent = "diya-gl.co.uk";
    line.append(before, link, after);
    return line;
  }

  function figuresWait() {
    const line = document.createElement("p");
    line.className = "handoff-arrival-wait";
    line.textContent = siteText("widget.arrival-vat-wait", "Your figures wait in this tab while you sign in.");
    return line;
  }

  /**
   * Shows the one-line summary of the figures a page received.
   * @param {string} kind - the kind of filing the page takes
   * @param {object} handoff - the parsed hand-off from books-import.js, or what shownFigures() answered before the page left
   * @param {{sampleRefused?: boolean}} [options] - the figures come from a sample DIYA-GL book this account cannot file
   */
  function show(kind, handoff, { sampleRefused = false } = {}) {
    clear();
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
    next.textContent = sampleRefused ? siteText("widget.arrival-sample", "This is a sample, so it cannot be filed.") : nextStep(kind);
    if (sampleRefused) panel.classList.add("handoff-arrival--sample");
    next.setAttribute("role", "status");
    panel.append(line, next);
    if (kind === "vat" && !sampleRefused) {
      const { period, figures, route, linesLeftOut = cameWithoutLines(handoff) } = handoff;
      shown = { kind, period, figures, route, linesLeftOut };
      const more = document.createElement("div");
      more.className = "handoff-arrival-more";
      panel.append(...(isSignedIn() ? [] : [figuresWait()]), more, ...(linesLeftOut ? [linesElsewhere()] : []));
    }
    anchor().before(panel);
    if (!sampleRefused && waitsForCompany(kind))
      new MutationObserver((_changes, observer) => {
        next.textContent = nextStep(kind);
        observer.disconnect();
      }).observe(formCompany(), { childList: true });
  }

  // The panel for figures that did not go in: one line with a warning, and what to do about it.
  function showWarning(text, next) {
    clear();
    const panel = document.createElement("section");
    panel.id = "handoffArrival";
    panel.className = "handoff-arrival handoff-arrival--sample";
    panel.setAttribute("aria-label", siteText("widget.arrival-label", "Figures from your records"));
    const line = document.createElement("p");
    line.className = "handoff-arrival-next";
    line.textContent = text;
    const nextLine = document.createElement("p");
    nextLine.append(next);
    panel.append(line, nextLine);
    // Before the page's status line, so that a small phone's first screen has it.
    document.getElementById("mainContent").prepend(panel);
  }

  /**
   * Scrolls to a line that is off the screen, or under the cookie banner, which lies over the foot of it.
   * @param {HTMLElement} line
   * @param {{toStartOf?: HTMLElement}} [options] - the block that the line heads, to show from its start
   */
  function bringIntoView(line, { toStartOf } = {}) {
    const { top, bottom, height } = line.getBoundingClientRect();
    const room = window.innerHeight - (document.getElementById("consent-banner")?.offsetHeight ?? 0);
    // The page's scroll padding keeps the banner's height out of the middle. A line taller than the room shows its start.
    if (top >= 0 && bottom <= room) return;
    if (toStartOf) toStartOf.scrollIntoView({ block: "start" });
    else line.scrollIntoView({ block: height > room ? "start" : "center" });
  }

  function linkTo(reasonLine) {
    const link = document.createElement("a");
    link.href = `#${reasonLine.id}`;
    link.textContent = siteText("widget.arrival-see-why", "See why, and what to do next");
    // The address stays as it is: a page with views of its own reads a new one as Back or Forward.
    link.addEventListener("click", (event) => {
      event.preventDefault();
      reasonLine.setAttribute("tabindex", "-1");
      reasonLine.focus({ preventScroll: true });
      bringIntoView(reasonLine);
    });
    return link;
  }

  // The panel's first line says that nothing filled, so the reason under it does not say it again.
  function withoutNothingFilled(reason) {
    return reason
      .replace(siteText("widget.books-nothing-filled", "Nothing filled."), "")
      .replace("Nothing filled.", "")
      .replace(/ {2,}/g, " ")
      .trim();
  }

  /**
   * Says at the top of the page that the figures filled nothing, with a link to the line that says why, or with the
   * reason itself where that line cannot be seen: a form waits for the sign-in, its company or its tax year.
   * @param {HTMLElement} reasonLine - the card's line, which holds the reason
   */
  function showNothingFilled(reasonLine) {
    const reason = reasonLine.checkVisibility() ? linkTo(reasonLine) : withoutNothingFilled(reasonLine.textContent);
    showWarning(siteText("widget.arrival-nothing-filled", "The figures sent to this form filled nothing."), reason);
  }

  /** Says that the figures are still to go in, because a part of the page did not load. */
  function showNotPutIn() {
    showWarning(
      siteText("widget.arrival-not-put-in", "The figures could not be put in this form."),
      siteText("widget.arrival-load-again", "Load the page again to put them in."),
    );
  }

  /**
   * Says in the panel that the account has no bundle that files this form, with the way to the Bundles page.
   * @param {string} href - the Bundles page's address, with the way back to this form
   */
  function showBundleNeeded(href) {
    const next = document.querySelector("#handoffArrival .handoff-arrival-next");
    if (!next) return;
    const link = document.createElement("a");
    link.id = "handoffArrivalBundles";
    link.href = href;
    link.textContent = siteText("widget.arrival-see-bundles", "See the bundle that files this");
    next.replaceChildren(
      siteText(
        "widget.arrival-no-bundle",
        "Your account has no bundle that files this. What is in the form stays here for when you come back.",
      ),
      " ",
      link,
    );
  }

  /** The figures the panel names for a person who is signed in, or null. show() takes them back after the page has left. */
  function shownFigures() {
    return shown && isSignedIn() ? { ...shown } : null;
  }

  /**
   * Puts the one thing to do next in the panel.
   * @param {{text: string, links?: {text: string, href?: string}[], action?: {id: string, text: string, href?: string, onPress?: Function}}} step
   */
  function showStep({ text, links = [], action }) {
    const next = document.querySelector("#handoffArrival .handoff-arrival-next");
    const more = document.querySelector("#handoffArrival .handoff-arrival-more");
    if (!shown || !next || !more) return;
    if (next.textContent !== text) next.textContent = text;
    more.replaceChildren(...(links.length > 0 ? [listOf(links)] : []), ...(action ? [actionElement(action)] : []));
  }

  function listOf(links) {
    const list = document.createElement("ul");
    for (const { text, href } of links) {
      const item = document.createElement("li");
      if (href) {
        const link = document.createElement("a");
        link.href = href;
        link.textContent = text;
        item.append(link);
      } else item.textContent = text;
      list.append(item);
    }
    return list;
  }

  function actionElement({ id, text, href, onPress }) {
    const element = document.createElement(href ? "a" : "button");
    element.id = id;
    element.className = "btn";
    element.textContent = text;
    if (href) element.href = href;
    else {
      element.type = "button";
      element.addEventListener("click", onPress);
    }
    return element;
  }

  /** Takes the panel away, once the form no longer holds the figures it names or has sent them. */
  function clear() {
    shown = null;
    document.getElementById("handoffArrival")?.remove();
  }

  window.handoffArrival = {
    show,
    showNothingFilled,
    showNotPutIn,
    showBundleNeeded,
    showStep,
    shownFigures,
    listOf,
    periodText,
    bringIntoView,
    clear,
    parseHandoff,
    storedHandoff,
    isPlainObject,
    HandoffProblem,
    HANDOFF_KEY,
    SAMPLE_MARKER,
  };
})();
