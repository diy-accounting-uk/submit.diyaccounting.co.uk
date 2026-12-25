// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/books-import.js
// The "Fill from your records" card: a drop zone and a file dialog that read a DIYA-GL book in
// the browser (a DIYA-GL zip, a spreadsheets workbook or package zip, or a book as JSON) and fill
// the filing form on the page from the figures the book derives for the period the form names.
// The book never leaves the browser; only what the customer files reaches the server.
//
// Pages mount the card with window.booksImport.mount(container, { kind, ... }):
//   kind "vat"            fills the nine VAT boxes for the period end on the form
//   kind "itsa-quarterly" fills the period summary fields for the period end on the form, or for the one the page's
//                         hook { periodEnd: () => string } gives
//   kind "itsa-annual"    fills allowances and adjustments through the page's own hooks: { taxYear: () => string,
//                         fill: (figures) => { imported, unmapped }, holdsRecordsFigures: () => boolean }
//   kind "itsa-adjustments"  gives the page's fill the year-end adjustments that the book's journals make:
//                         { taxYear: () => string, fill: ({ income, expenses }) => number }
//                         The page's hook { onRecordsFill: (fillSource, notes) => void } on these three kinds receives where the
//                         figures came from
//   kind "uk-property-period"  fills the rental income and expense fields for the period of the page's hook
//                         { period: () => { periodStart, periodEnd }, periodProblem: () => { message } | null }
//   kind "uk-property-adjustments"  gives the page's fill the year-end adjustments that the journals of the
//                         accounting period hold (lib/uk-property-journals.js), as text by HMRC's dotted name:
//                         { period: () => { periodStart, periodEnd }, holdsOneTotal: () => boolean, fill: (figures) => void }
//   kinds "foreign-property", "foreign-property-amend", "foreign-property-annual" and
//   "foreign-property-adjustments"  give the page the figures of each country or property, through its hooks
//                         (lib/foreign-property-fill.js)
//   kind "itsa-cis"       gives the page's fill each contractor's CIS deductions for the page's tax year,
//                         by tax month, from the book's sales lines (lib/cis-from-book.js):
//                         { taxYear: () => string, fill: (contractors) => void }
//   kind "uk-property-annual"  fills the adjustments and the itemised allowances through the page's own
//                         hooks: { taxYear: () => string, fill: (figures) => void, keepsAllowancesBack: () => boolean }.
//                         The elections and the landlord facts stay with the customer.
//   kind "ct600"          fills the Company Tax Return form (period, computation figures, capital
//                         allowances, reliefs and the accounts section, small and micro-entity, with
//                         the regime the company's size gives) from a Company book; the
//                         page's hook { onFilled: (workingSheet, followAnswers) => void } receives the book's own
//                         trading profit and Corporation Tax for the page's check. It also accepts
//                         the figures JSON the diya-submit MCP tool derive_company_tax_return writes.
//   kind "micro-entity-accounts"  fills the period, the seven balance-sheet lines for both years, the
//                         average number of employees and the director from a Company book, and ticks the
//                         dormant box when the book shows no turnover, no costs and no change in reserves
//   kind "small-company-accounts"  fills the period, the current year's profit and loss account and
//                         balance sheet, the fixed asset note, the employees and the directors from a
//                         Company book; the book holds no prior year profit and loss, so the prior year stays blank
// A page can give the hook { onRefused: () => void }: it runs when a file fills nothing, so that the page empties
// the figures of the file before it. booksImport.forgetBook() drops the book the card holds.
//
// The two accounts kinds and the ct600 kind also read an iXBRL accounts document (.xhtml, .html or .xml)
// in the browser: the figures it tags fill the same form fields, and the status line names the taxonomy
// it read and the facts the form has no field for. A document for another company, or for the other
// regime on an accounts page, fills nothing. The ct600 kind takes either regime from the document, fills
// the accounts section and sets the depreciation added back to the fixed asset note's charge, and also
// refuses a document whose period differs from the period the form already holds.
//
// The two accounts kinds and the ct600 kind also fill from a filing the person made: once the page
// names its company (showFilingsFor), the card lists their Company Tax Return and Companies House
// accounts receipts for that company and the period the form holds, and the chosen one fills the
// form from the accounts document it filed; a Company Tax Return also gives the ct600 kind its boxes.
//
// The two accounts pages load lib/prior-year-column.js before this file, for the prior-year column.
//
// The annual card also accepts the derived-figures JSON the diya-submit MCP tool
// derive_itsa_annual_submission writes.
//
// Where the page's environment carries a Google Drive client id and Picker key, a "Choose from
// Google Drive" button sits beside the file dialog. It opens the customer's own Drive in the
// Google Picker and reads the chosen file the way a dropped one is read.
//
// The reader and the three derivations load from lib/books-bundle.js on the first file, not on
// page load.
//
// A DIYA-GL page can also send figures it derived itself. They arrive in the URL fragment as
// "#books=<base64url JSON>"; lib/auth-url-builder.js keeps the decoded text in sessionStorage
// through sign-in, and mounting the card fills the form from it and drops the stored copy. The JSON:
//   { kind, sourceFileName, packageVersion, period, figures, "diya-gl:sample"? }
// The kind "foreign-property" takes a link that holds the DIYA-GL book and no figures, for a period
// { taxYear, periodStart, periodEnd }. The three company kinds also take a link that holds the DIYA-GL book and no figures (lib/book-handoff.js):
//   { kind, sourceFileName, packageVersion, period { periodStart, periodEnd }, bookId, product, bookDeflated? }
// The form then fills as it does from a file, and the page's hook { lookUpCompany: () => void } looks up the
// book's company. While its hook { filingUnderWay: () => boolean } answers true, the book waits for the next form.
// A micro-entity-accounts link goes on to the small company form when the company is over the limits.
// A hand-off from a sample DIYA-GL book carries the book's "diya-gl:sample" marker; the card fills
// the form from it only in a test account's synthetic mode and refuses it otherwise.
//   kind "vat"             period { periodStart, periodEnd }
//                          figures { vatDueSales, vatDueAcquisitions, vatReclaimedCurrPeriod,
//                                    totalValueSalesExVAT, totalValuePurchasesExVAT,
//                                    totalValueGoodsSuppliedExVAT, totalAcquisitionsExVAT }
//   kind "itsa-quarterly"  period { taxYear, periodStartDate, periodEndDate }
//                          figures { periodIncome, periodExpenses, periodDisallowableExpenses }
//   kind "itsa-annual"     period { taxYear }, figures { allowances, adjustments }

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  const ACCEPTED_FILES = ".zip,.xlsx,.xls,.json,application/zip,application/json";
  const ACCEPTED_ACCOUNTS_FILES = `${ACCEPTED_FILES},.xhtml,.html,.htm,.xml,application/xhtml+xml,text/html,text/xml,application/xml`;
  const IXBRL_FILE_NAME = /\.(xhtml|html|htm|xml)$/i;
  const ZIP_FILE_NAME = /\.zip$/i;
  const MAX_UNMAPPED_SHOWN = 12;

  let bundlePromise = null;
  let drivePickerPromise = null;
  let mountedCard = null;

  // The size rule of the Companies Act (lib/company-size.js), loaded with the bundle.
  let companySizes = null;

  function loadBundle() {
    if (!bundlePromise) {
      bundlePromise = Promise.all([import("../lib/books-bundle.js"), import("../lib/company-size.js"), loadCompanyForms()])
        .then(([bundle, sizes]) => {
          companySizes = sizes;
          return bundle;
        })
        .catch((error) => {
          bundlePromise = null;
          throw error;
        });
    }
    return bundlePromise;
  }

  function loadDrivePicker() {
    if (!drivePickerPromise) {
      drivePickerPromise = import("../lib/google-drive-picker.js").catch((error) => {
        drivePickerPromise = null;
        throw error;
      });
    }
    return drivePickerPromise;
  }

  // An answer for the customer, as opposed to a fault in the code: shown as the status line.
  class Refusal extends Error {}

  // A file the card cannot use, shown as "Could not import <file>: <reason>."
  class FileProblem extends Error {}

  function fieldValue(id) {
    const element = document.getElementById(id);
    return element ? element.value.trim() : "";
  }

  function figureText(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }

  function setField(id, text) {
    const element = document.getElementById(id);
    if (!element) return false;
    element.value = text;
    delete element.dataset.priorYearSource;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  // The previous period's average number of employees, where the source states it. Answers how many fields it filled.
  function fillPriorEmployees(count) {
    const input = document.getElementById("averageEmployeesPriorYear");
    if (!input || input.closest("[hidden]") || typeof count !== "number") return 0;
    setField(input.id, String(count));
    return 1;
  }

  function plural(count, singular) {
    return `${count} ${singular}${count === 1 ? "" : "s"}`;
  }

  // How many fields or figures a file filled, as the sentence that reports the fill reads it.
  function fieldCount(count) {
    return count === 1
      ? siteText("widget.books-count-field-one", "1 field")
      : siteText("widget.books-count-fields", "{count} fields", { count });
  }

  function figureCount(count) {
    return count === 1
      ? siteText("widget.books-count-figure-one", "1 figure")
      : siteText("widget.books-count-figures", "{count} figures", { count });
  }

  function withoutFinalStop(text) {
    let end = String(text).length;
    while (end > 0 && /[.\s]/.test(text[end - 1])) end -= 1;
    return String(text).slice(0, end);
  }

  function poundsText(value) {
    return `${value < 0 ? "-" : ""}£${figureText(Math.abs(value))}`;
  }

  function namedList(names) {
    const shown = names.slice(0, MAX_UNMAPPED_SHOWN).join(", ");
    return names.length > MAX_UNMAPPED_SHOWN ? `${shown} and ${names.length - MAX_UNMAPPED_SHOWN} more` : shown;
  }

  // Boxes 3 and 5 are computed by the page from the boxes it is given.
  const VAT_BOX_FIELDS = [
    "vatDueSales",
    "vatDueAcquisitions",
    "vatReclaimedCurrPeriod",
    "totalValueSalesExVAT",
    "totalValuePurchasesExVAT",
    "totalValueGoodsSuppliedExVAT",
    "totalAcquisitionsExVAT",
  ];

  // How the read-only boxes were filled, sent with the return; "typed" until a fill, which the API refuses.
  const TYPED_FILL = Object.freeze({ route: "typed" });
  let vatFill = TYPED_FILL;
  let onVatFill = () => {};
  function recordVatFill(fillSource, cells = {}, { product, vatNumber, linkCheck, notes } = {}) {
    vatFill = fillSource;
    onVatFill(fillSource, cells, { product, vatNumber, linkCheck, notes });
  }
  const VAT_PAGE = { boxes: VAT_BOX_FIELDS, fieldValue, setField, figureText, withoutFinalStop, refusal: (text) => new Refusal(text) };
  const loadVatFill = () => import("../lib/vat-fill.js");
  const loadFormFill = () => import("../lib/company-form-fill.js");

  async function fillVat(loadedFile) {
    const filled = await (await loadVatFill()).fillVat(loadedFile, VAT_PAGE);
    recordVatFill(filled.fillSource, {}, filled);
    return filled.message;
  }

  async function applyVatHandoff(handoff, hooks, answers) {
    const filled = await (await loadVatFill()).applyVatHandoff(handoff, { ...VAT_PAGE, loadBundle }, answers);
    // The line at the top names the amount, so it follows the boxes.
    if (filled.linkCheck?.differs.length || filled.fillSource.otherFileName)
      window.handoffArrival.show("vat", { ...handoff, figures: filled.figures });
    recordVatFill(filled.fillSource, {}, filled);
    return filled.message;
  }

  // The self-employment forms: lib/self-employment-fill.js fills them, and the page shows where the figures came from.
  const loadSelfEmploymentFill = () => import("../lib/self-employment-fill.js");
  async function selfEmploymentFill(fillerName, given, hooks, answers) {
    const page = {
      fieldValue,
      setField,
      figureText,
      figureCount,
      poundsText,
      namedList,
      withoutFinalStop,
      withoutNilFigures,
      loadBundle,
      refusal: (text) => new Refusal(text),
    };
    const { message, fillSource, notes } = await (await loadSelfEmploymentFill())[fillerName](given, page, hooks, answers);
    hooks.onRecordsFill?.(fillSource, notes);
    return message;
  }
  const fillsSelfEmployment = (fillerName) => (loadedFile) => selfEmploymentFill(fillerName, loadedFile, loadedFile.hooks);
  const takesSelfEmploymentLink = (fillerName) => (handoff, hooks, answers) => selfEmploymentFill(fillerName, handoff, hooks, answers);

  // What the UK property fills use of the card (lib/uk-property-fill.js).
  const UK_PROPERTY_CARD = {
    fieldValue,
    setField,
    figureText,
    figureCount,
    dayText,
    poundsText,
    namedList,
    upperFirst,
    withoutFinalStop,
    noAccounts,
    refusal: (text) => new Refusal(text),
  };
  const foreignPropertyFill = (name) => async (loadedFile) =>
    (await import("../lib/foreign-property-fill.js"))[name](loadedFile, UK_PROPERTY_CARD);
  const ukPropertyFill = (name) => async (loadedFile) => (await import("../lib/uk-property-fill.js"))[name](loadedFile, UK_PROPERTY_CARD);

  // The derived-figures file is derive_itsa_annual_submission's answer: { taxYear, allowances,
  // adjustments, omitted, warnings }. Only allowances and adjustments reach the form.
  function parseDerivedFigures(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new FileProblem("the file is not JSON");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new FileProblem("the file does not hold an object");
    if (typeof parsed.taxYear !== "string") throw new FileProblem("the file names no taxYear");
    const allowances = parsed.allowances && typeof parsed.allowances === "object" ? parsed.allowances : {};
    const adjustments = parsed.adjustments && typeof parsed.adjustments === "object" ? parsed.adjustments : {};
    if (Object.keys(allowances).length === 0 && Object.keys(adjustments).length === 0) {
      throw new FileProblem("the file carries no allowances and no adjustments");
    }
    return { taxYear: parsed.taxYear, allowances, adjustments };
  }

  // A nil figure in a package is the package's blank cell: it neither fills a box nor counts as imported,
  // so it never writes over a figure the form loaded from HMRC.
  function withoutNilFigures(group) {
    return Object.fromEntries(Object.entries(group || {}).filter(([, value]) => (Array.isArray(value) ? value.length > 0 : value !== 0)));
  }

  async function fillItsaCis({ source, fileName, hooks }) {
    const taxYear = hooks.taxYear();
    if (!taxYear) throw new Refusal(`Load a tax year's CIS deductions and the form fills from ${fileName}.`);
    const { cisDeductionsFromLines } = await import("../lib/cis-from-book.js");
    const contractors = cisDeductionsFromLines(source.lines, taxYear);
    if (contractors.length === 0) throw new Refusal(`${fileName} holds no CIS deductions for ${taxYear}. Nothing filled.`);
    hooks.fill(contractors);
    return `Filled the CIS deductions of ${plural(contractors.length, "contractor")} from ${fileName} for ${taxYear}.`;
  }

  const notReadReason = async (error) => (await import("../lib/later-format.js")).notReadReason(error);

  // A book or a document that gives no accounts, in the reader's own words for the cause.
  function noAccounts({ message }) {
    return new Refusal(`${withoutFinalStop(message)}. ${siteText("widget.books-nothing-filled", "Nothing filled.")}`);
  }

  function upperFirst(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function takesIxbrl(kind) {
    return kind === "micro-entity-accounts" || kind === "small-company-accounts" || kind === "ct600";
  }

  // What the company forms' fills use of the card (lib/company-books-fill.js).
  const COMPANY_CARD = {
    Refusal,
    dayText,
    fieldCount,
    fieldValue,
    figureText,
    fillPriorEmployees,
    loadFormFill,
    noAccounts,
    setField,
    upperFirst,
    withoutFinalStop,
  };
  let companyForms = null;
  async function loadCompanyForms() {
    companyForms ??= (await import("../lib/company-books-fill.js")).companyFills(COMPANY_CARD);
    return companyForms;
  }
  const companyFill = (name) => async (loadedFile) => (await loadCompanyForms())[name](loadedFile);

  // The forms that name a company: figures sent to one fill once the company is looked up.
  const COMPANY_KINDS = new Set(["ct600", "micro-entity-accounts", "small-company-accounts"]);

  // Only a test account's synthetic mode files from a sample DIYA-GL book. A page without
  // developer-mode.js has no account to ask, so it is not in synthetic mode.
  async function inSyntheticMode() {
    if (typeof window.readHmrcAccount !== "function") return false;
    return (await window.readHmrcAccount()) === "synthetic";
  }

  function sampleBookRefusal(fileName) {
    return siteText(
      "widget.books-handoff-sample",
      "The figures from {file} come from a sample DIYA-GL book, so they are not filled: a sample book files only in a test account's synthetic mode. Nothing filled.",
      { file: fileName },
    );
  }

  // JSON that is the figures file and not a book: null when it is anything else, so the book reader answers.
  function parseCt600Figures(text) {
    try {
      const parsed = JSON.parse(text);
      return window.handoffArrival.isPlainObject(parsed) && parsed.kind === "ct600" ? parsed : null;
    } catch {
      return null;
    }
  }

  const FILLERS = {
    "vat": { fill: fillVat, applyHandoff: applyVatHandoff, watched: ["periodStart", "periodEnd"] },
    "itsa-quarterly": {
      fill: fillsSelfEmployment("fillItsaQuarterly"),
      applyHandoff: takesSelfEmploymentLink("applyQuarterlyHandoff"),
      watched: ["taxYear", "periodEndDate", "periodId"],
    },
    "itsa-annual": {
      fill: fillsSelfEmployment("fillItsaAnnual"),
      applyHandoff: takesSelfEmploymentLink("applyAnnualHandoff"),
      watched: [],
    },
    "itsa-adjustments": { fill: fillsSelfEmployment("fillItsaAdjustments"), watched: [] },
    "uk-property-period": { fill: ukPropertyFill("fillUkPropertyPeriod"), watched: ["fromDate", "toDate", "taxYear", "reportsAnnually"] },
    "uk-property-annual": { fill: ukPropertyFill("fillUkPropertyAnnual"), watched: [] },
    "uk-property-adjustments": { fill: ukPropertyFill("fillUkPropertyAdjustments"), watched: [] },
    "foreign-property": {
      fill: foreignPropertyFill("fillForeignPeriod"),
      sourceOfHandoff: async (handoff, hooks) =>
        (await import("../lib/foreign-property-fill.js")).bookOfForeignHandoff(handoff, hooks, UK_PROPERTY_CARD),
      watched: ["fromDate", "toDate", "taxYear", "reportsAnnually"],
    },
    "foreign-property-amend": { fill: foreignPropertyFill("fillForeignPeriod"), watched: [] },
    "foreign-property-annual": { fill: foreignPropertyFill("fillForeignAnnual"), watched: [] },
    "foreign-property-adjustments": { fill: foreignPropertyFill("fillForeignAdjustments"), watched: [] },
    "itsa-cis": { fill: fillItsaCis, watched: [] },
    "ct600": {
      fill: companyFill("fillCt600"),
      applyHandoff: async (handoff, hooks) => (await loadCompanyForms()).applyCt600Figures(handoff, handoff.sourceFileName, hooks),
      watched: [],
    },
    "micro-entity-accounts": {
      fill: companyFill("fillMicroEntityAccounts"),
      applyHandoff: async ({ figures, sourceFileName }) => {
        companySizes = await import("../lib/company-size.js");
        return (await loadCompanyForms()).applyMicroEntityAccounts(figures, sourceFileName, companySizes.sizeOfBookCompany(figures));
      },
      watched: [],
    },
    "small-company-accounts": {
      fill: companyFill("fillSmallCompanyAccounts"),
      applyHandoff: async ({ figures, sourceFileName }) => {
        companySizes = await import("../lib/company-size.js");
        (await loadCompanyForms()).refuseLargerCompany(companySizes.sizeOfSmallAccounts(figures), sourceFileName);
        return companyForms.applySmallCompanyAccounts(figures, sourceFileName);
      },
      watched: [],
    },
  };

  function dayText(isoDate) {
    return window.longDate.dayText(isoDate);
  }

  function element(tag, attributes = {}, text = "") {
    const created = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => created.setAttribute(name, value));
    if (text) created.textContent = text;
    return created;
  }

  function mount(container, options) {
    const { kind } = options;
    const filler = FILLERS[kind];
    if (!container || !filler) throw new Error(`booksImport.mount: unknown kind ${kind}`);
    if (options.onVatFill) onVatFill = options.onVatFill;

    const heading = element(
      "h2",
      { id: "booksImportHeading" },
      options.heading ?? siteText("widget.books-heading", "Fill from your records"),
    );
    const hint = element(
      "p",
      { id: "booksImportHint", class: "hint" },
      // A Company book saves as a package of several workbooks, so the forms that take one ask for the package zip.
      (takesIxbrl(kind)
        ? siteText(
            "widget.books-hint-company",
            "Drop your DIYA-GL book or spreadsheets package zip here, or choose a file. It is read in this browser and never uploaded; only the figures you file are sent.",
          )
        : siteText(
            "widget.books-hint",
            "Drop your DIYA-GL book, spreadsheets workbook or package zip here, or choose a file. It is read in this browser and never uploaded; only the figures you file are sent.",
          )) +
        (takesIxbrl(kind)
          ? " " +
            siteText(
              "widget.books-hint-ixbrl",
              "An iXBRL accounts document (.xhtml) fills the same form. A set of iXBRL documents fills it too: choose all its files together, or one zip.",
            )
          : ""),
    );
    const dropZone = element("div", { "id": "booksImportDrop", "class": "books-import-drop", "aria-describedby": "booksImportHint" });
    const chooseButton = element(
      "button",
      { type: "button", id: "booksImportChoose", class: options.chooseClass ?? "secondary-button" },
      options.chooseLabel ?? siteText("widget.books-choose", "Choose a file"),
    );
    const dropText = element("span", {}, siteText("widget.books-drop", "Drop a file here"));
    dropZone.append(dropText, chooseButton);
    const fileInput = element("input", {
      "type": "file",
      "id": "booksImportFile",
      "name": "booksImportFile",
      "aria-label": siteText("widget.books-file-label", "File to import"),
      "accept": takesIxbrl(kind) ? ACCEPTED_ACCOUNTS_FILES : ACCEPTED_FILES,
      ...(takesIxbrl(kind) ? { multiple: "" } : {}),
      "class": "books-import-file",
      "tabindex": "-1",
      "hidden": "",
    });
    const statusLine = element("div", {
      "id": "booksImportStatus",
      "class": "hint books-import-status",
      "role": "status",
      "aria-live": "polite",
    });
    const unplacedFacts = element("details", { id: "booksImportUnplaced", class: "hint books-import-unplaced" });
    unplacedFacts.hidden = true;
    const unplacedList = element("ul", {});
    unplacedFacts.append(
      element("summary", {}, siteText("widget.books-ixbrl-unplaced-names", "The facts this form has no field for")),
      unplacedList,
    );
    const section = element("section", { "class": "books-import", "aria-labelledby": "booksImportHeading" });
    const savedBooks = element("div", { id: "savedBooks", class: "form-group" });
    savedBooks.hidden = true;
    const savedBooksLabel = element(
      "label",
      { for: "savedBooksSelect" },
      siteText("widget.books-saved-label", "Or use one of the client's saved DIYA-GL books"),
    );
    const savedBooksSelect = element("select", { id: "savedBooksSelect", name: "savedBooksSelect" });
    const savedBooksUse = element(
      "button",
      { type: "button", id: "savedBooksUse", class: "secondary-button" },
      siteText("widget.books-saved-use", "Fill from this book"),
    );
    savedBooks.append(savedBooksLabel, savedBooksSelect, savedBooksUse);
    const filedReceipts = element("div", { id: "filedReceipts", class: "form-group" });
    filedReceipts.hidden = true;
    const filedReceiptsSelect = element("select", { id: "filedReceiptsSelect", name: "filedReceiptsSelect" });
    const filedReceiptsUse = element(
      "button",
      { type: "button", id: "filedReceiptsUse", class: "secondary-button" },
      siteText("widget.books-filed-use", "Fill from this filing"),
    );
    filedReceipts.append(
      element("label", { for: "filedReceiptsSelect" }, siteText("widget.books-filed-label", "Or fill from a filing you made")),
      filedReceiptsSelect,
      filedReceiptsUse,
    );
    const nilButton = element("button", { type: "button", id: "booksImportNil", class: "secondary-button", hidden: "" });
    section.append(heading, hint, dropZone, savedBooks, filedReceipts, fileInput, statusLine, nilButton, unplacedFacts);
    container.replaceChildren(section);
    if (kind === "vat") {
      const recordFill = (...fill) => {
        loaded = null;
        say("");
        window.handoffArrival.clear();
        recordVatFill(...fill);
      };
      const onRefused = (fileName) => {
        loaded = null;
        say("");
        options.onFileRefused?.(fileName);
      };
      const ownPage = { fieldValue, setField, figureText, loadBundle, recordFill, onRefused };
      import("../lib/vat-own-spreadsheet.js")
        .then((own) => own.mountOwnSpreadsheet(section, ownPage))
        .catch((error) => console.error("The own spreadsheet reader did not load", error));
    }

    let loaded = null;
    let working = false;
    // The period changed during a read or a fill, so the source fills again when that one ends.
    let refillWaits = false;
    let statusSaid = 0;
    // The questions that a VAT return or a quarterly update leaves open; null until the first of them.
    let questions = null;
    const cardQuestions = async () =>
      (questions ??= (await import("../lib/vat-card-questions.js")).questionsOfCard({
        section,
        accept: fileInput.accept,
        hooks: options,
        page: VAT_PAGE,
        periodFields: kind === "vat" ? ["periodStart", "periodEnd"] : ["periodStartDate", "periodEndDate"],
        loadBundle,
        readFile,
        say,
        statusLine,
        isWorking: () => working,
        startWork: () => {
          working = true;
        },
        endWork,
        fillFromHandoff,
        fillAgain: (answers) => {
          loaded.answers = answers;
          return refill();
        },
      }));

    // A status is text, or text with a list of the fields to type and what to do next, or text with the names of the
    // facts a document holds that the form has no field for.
    function say(status) {
      statusSaid += 1;
      nilButton.hidden = true;
      options.onNilAsked?.(false);
      questions?.close();
      delete statusLine.dataset.nothingFilled;
      const { text, toType = [], next = "", unplaced = [] } = typeof status === "string" ? { text: status } : status;
      statusLine.textContent = toType.length > 0 || !next ? text : `${text} ${next}`;
      if (toType.length > 0) {
        const list = element("ul");
        list.append(...toType.map((name) => element("li", {}, name)));
        statusLine.append(list, next);
      }
      unplacedList.replaceChildren(...unplaced.map((name) => element("li", {}, name)));
      unplacedFacts.open = false;
      unplacedFacts.hidden = unplaced.length === 0;
    }

    // The page opens a closed card first (options.onNothingFilled): a screen reader reads a line that shows before its text.
    // After a file is chosen or dropped the line comes onto the screen, because it stands under the page's picture. A
    // change of period says it too, and there the reader stays at the date.
    async function sayNothingFilled(message, { bringIntoView = false, spreadsheetProduct, nilPeriod } = {}) {
      const said = ++statusSaid;
      statusLine.dataset.nothingFilled = "true";
      options.onRefused?.();
      if (options.onNothingFilled) {
        await options.onNothingFilled(spreadsheetProduct);
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (said !== statusSaid) return;
      }
      say(message);
      statusLine.dataset.nothingFilled = "true";
      if (nilPeriod) offerNil(nilPeriod);
      if (bringIntoView && options.onNothingFilled && message) window.handoffArrival.bringIntoView(statusLine);
    }

    // The person chose this file in place of the one before it, so a refusal of it leaves none of the figures of the one
    // before ready to send. Answers what the person reads after the reason. A refusal with no text gives way to another fill.
    async function takeOutEarlierFigures(refusedFile, { message }) {
      if (!message) return "";
      options.onFileRefused?.(refusedFile);
      if (!COMPANY_KINDS.has(kind)) return "";
      const file = (await loadFormFill()).takeOutFill();
      if (!file) return "";
      document.getElementById("companyTaxDifferences")?.remove();
      options.onFilled?.(undefined);
      window.handoffArrival.clear();
      const values = { refused: refusedFile, file };
      return ` ${siteText("widget.books-earlier-out", "{refused} filled nothing, so the figures from {file} are gone too: the form is as it was before that file.", values)}`;
    }

    // The person says that there was nothing to declare for the period, and the boxes then fill with nil.
    function offerNil(period) {
      nilButton.textContent = siteText("vat.books-nothing-to-declare", "I had nothing to declare for {start} to {end}", {
        start: dayText(period.periodStart),
        end: dayText(period.periodEnd),
      });
      nilButton.hidden = false;
      options.onNilAsked?.(true);
      nilButton.onclick = () => {
        if (!loaded) return;
        loaded.nilDeclaredFor = period;
        refill();
      };
    }

    // Every book the card reads (chosen, dropped, from Google Drive or saved in the account) fills from here.
    async function fillFromLoaded() {
      const { SAMPLE_MARKER } = window.handoffArrival;
      const book = loaded.source.book;
      if (book && SAMPLE_MARKER in book && book[SAMPLE_MARKER] !== null && !(await inSyntheticMode())) {
        const { fileName } = loaded;
        loaded = null;
        throw new Refusal(sampleBookRefusal(fileName));
      }
      const bundle = await loadBundle();
      stopIfReplaced();
      statusSaid += 1;
      delete statusLine.dataset.nothingFilled;
      const status = await filler.fill({ bundle, ...loaded, hooks: options });
      window.handoffArrival.clear();
      refillWaits = false;
      return status;
    }

    // A page mounts the card again when it changes company: what the card before it still reads fills nothing.
    function stopIfReplaced() {
      if (mountedCard !== card) throw new Refusal("");
    }

    function endWork() {
      working = false;
      if (refillWaits) refill();
    }

    async function refill() {
      refillWaits = working;
      if (working || mountedCard !== card) return;
      questions?.leaveOtherPeriod();
      if (!loaded) return;
      working = true;
      try {
        say(await fillFromLoaded());
      } catch (error) {
        if (error.question) (await cardQuestions()).ask(error, { answers: loaded.answers });
        else
          sayNothingFilled(
            error instanceof Refusal
              ? error.message
              : siteText("widget.books-could-not-fill", "Could not fill from {file}: {reason}.", {
                  file: loaded.fileName,
                  reason: withoutFinalStop(error.message),
                }),
            { spreadsheetProduct: error.spreadsheetProduct, nilPeriod: error.nilPeriod },
          );
      } finally {
        endWork();
      }
    }

    // Several files, or one zip, of iXBRL documents are one set. The reader refuses a set that mixes
    // companies, periods or facts, and the refusal shows as one failure message.
    async function readSet(bundle, files) {
      const documents = await Promise.all(
        files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })),
      );
      const read = await bundle.readBookSources(documents).catch((error) => {
        throw error?.name === "IxbrlError" ? companyForms.refusedSet(error) : error;
      });
      return read.accounts ? { source: { ixbrl: documents } } : { source: read };
    }

    async function readFile(file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const startsLikeJson = bytes[0] === 0x7b || /\.json$/i.test(file.name);
      if (kind === "itsa-annual" && startsLikeJson) {
        const text = new TextDecoder().decode(bytes);
        let document;
        try {
          document = JSON.parse(text);
        } catch {
          throw new FileProblem("the file is not JSON");
        }
        if (!document || typeof document !== "object" || Array.isArray(document) || !("book" in document)) {
          return { figures: parseDerivedFigures(text) };
        }
      }
      if (kind === "ct600" && startsLikeJson) {
        const parsed = parseCt600Figures(new TextDecoder().decode(bytes));
        if (parsed) return { ct600Figures: parsed };
      }
      const bundle = await loadBundle();
      if (takesIxbrl(kind) && IXBRL_FILE_NAME.test(file.name)) {
        return { source: { ixbrl: bytes } };
      }
      if (takesIxbrl(kind) && ZIP_FILE_NAME.test(file.name)) return readSet(bundle, [file]);
      if (kind === "vat") return { source: await (await loadVatFill()).readVatSource(bundle, bytes, file.name) };
      return { source: await bundle.readBookSource(bytes, file.name) };
    }

    async function readFiles(files) {
      if (files.length === 1) return readFile(files[0]);
      if (!takesIxbrl(kind)) throw new FileProblem("this page reads one file at a time");
      return readSet(await loadBundle(), files);
    }

    function namesOf(files) {
      return files.length <= 3 ? files.map((file) => file.name).join(", ") : `${files.length} files`;
    }

    async function handleFiles(fileList) {
      const files = Array.from(fileList || []);
      if (files.length === 0 || working) return;
      const file = { name: namesOf(files) };
      working = true;
      loaded = null;
      say(siteText("widget.books-reading", "Reading {file}...", { file: file.name }));
      try {
        const read = await readFiles(files);
        stopIfReplaced();
        if (read.figures) {
          say(await selfEmploymentFill("applyAnnualFile", { figures: read.figures, fileName: file.name }, options));
        } else if (read.ct600Figures) {
          say(await (await loadCompanyForms()).applyCt600Figures(read.ct600Figures, file.name, options));
        } else {
          loaded = { source: read.source, fileName: file.name, fileSha256: await (await loadVatFill()).sha256OfOne(files) };
          say(await fillFromLoaded());
        }
      } catch (error) {
        if (error.question) {
          (await cardQuestions()).ask(error, {});
          return;
        }
        const earlier = await takeOutEarlierFigures(file.name, error);
        const reason =
          error instanceof Refusal
            ? error.message
            : siteText("widget.books-could-not-import", "Could not import {file}: {reason}.", {
                file: file.name,
                reason: withoutFinalStop(await notReadReason(error)),
              });
        sayNothingFilled(reason + earlier, {
          bringIntoView: true,
          spreadsheetProduct: error.spreadsheetProduct,
          nilPeriod: error.nilPeriod,
        });
      } finally {
        fileInput.value = "";
        endWork();
      }
    }

    // The panel at the top leads to the card's line, so the line has its text and the page has opened the card first.
    async function sayHandoffFilledNothing(message) {
      options.onLinkRefused?.();
      window.handoffArrival.clear();
      await sayNothingFilled(message);
      if (statusLine.dataset.nothingFilled) window.handoffArrival.showNothingFilled(statusLine);
    }

    const formHasCompany = () => Boolean((document.getElementById("formCompanyNumber")?.textContent || "").trim());

    // Waits for the page's own services, which the account's copy of a book and the company lookup need.
    function pageReady() {
      if (window.__submitReady__) return Promise.resolve();
      return new Promise((resolve) => document.addEventListener("submit-ready", resolve, { once: true }));
    }

    function refuseOtherPeriodThanLink({ periodStart, periodEnd }, { documentInfo }) {
      const { HandoffProblem } = window.handoffArrival;
      const day = (value) => new Date(value).toISOString().slice(0, 10);
      if (day(documentInfo.periodCoveredStart) === periodStart && day(documentInfo.periodCoveredEnd) === periodEnd) return;
      throw new Refusal(new HandoffProblem("the book is for another period than the link names", "other-period").personText);
    }

    // Before the lookup and before anything fills: a larger company's book is refused, and the book of a company over the
    // micro-entity limits goes on to the small company form.
    async function goesToSmallCompanyForm(bundle, { book, lines }, fileName) {
      let size;
      try {
        size = companySizes.sizeOfBookCompany(await bundle.microEntityAccountsFromBook(book, lines));
      } catch (error) {
        throw noAccounts(error);
      }
      companyForms.refuseLargerCompany(size, fileName, kind);
      if (kind !== "micro-entity-accounts" || size === "micro") return false;
      const { HANDOFF_KEY } = window.handoffArrival;
      const { text } = JSON.parse(sessionStorage.getItem(HANDOFF_KEY));
      const sentOn = { text: JSON.stringify({ ...JSON.parse(text), kind: "small-company-accounts" }), sentOn: true };
      sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(sentOn));
      window.location.replace("fileSmallCompanyAccounts.html");
      return true;
    }

    // Puts the book's company number in the empty lookup. Answers whether the lookup is for the book's company.
    function offerBookCompany(book) {
      const number = String(book.entityInformation?.["diya-gl:companyNumber"] ?? "").trim();
      const input = document.getElementById("companyNumber");
      if (!number || !input) return false;
      if (!input.value) input.value = number;
      return input.value.trim() === number;
    }

    // The book of a link, once read: the company lookup comes between the read and the fill.
    let linkedBook = null;
    let readingLink = false;

    // Answers whether the page is to look up the book's company, after which this runs again and fills the form.
    async function fillFromLinkedBook(handoff, { sentOn }) {
      const fileName = handoff.sourceFileName;
      const [bundle, reader] = await Promise.all([loadBundle(), import("../lib/book-handoff.js"), pageReady()]);
      linkedBook ??= await reader.bookOfHandoff(bundle, handoff).catch((error) => {
        throw error instanceof reader.BookNotUsed ? new Refusal(error.message) : error;
      });
      stopIfReplaced();
      refuseOtherPeriodThanLink(handoff.period, linkedBook.book);
      if (await goesToSmallCompanyForm(bundle, linkedBook, fileName)) return false;
      if (!formHasCompany() || options.filingUnderWay?.()) {
        const isBookCompany = offerBookCompany(linkedBook.book);
        say(
          siteText("widget.books-handoff-company", "Look up the company and the figures from {file} fill this form.", { file: fileName }),
        );
        return isBookCompany && !formHasCompany() && Boolean(options.lookUpCompany);
      }
      loaded = { source: linkedBook, fileName };
      const status = await fillFromLoaded();
      say(sentOn ? { ...status, text: `${companySizes.overMicroLinkText()} ${status.text}` } : status);
      sessionStorage.removeItem(window.handoffArrival.HANDOFF_KEY);
      window.handoffArrival.show(kind, {
        ...handoff,
        figures: { companyNumber: document.getElementById("formCompanyNumber").textContent.trim() },
      });
      if ((await window.EntitlementStatus?.activityBundleHeld()) === false) window.handoffArrival.showBundleNeeded(window.bundlesHref());
      return false;
    }

    async function applyLinkedBook(handoff, kept) {
      if (readingLink) return;
      readingLink = true;
      let looksUp = false;
      say(siteText("widget.books-reading", "Reading {file}...", { file: handoff.sourceFileName }));
      try {
        looksUp = await fillFromLinkedBook(handoff, kept);
      } catch (error) {
        if (mountedCard !== card) return;
        // A part of the page or the account that did not answer: the link stays kept, and the book goes in on the next load.
        if (!(error instanceof Refusal)) {
          say("");
          window.handoffArrival.showNotPutIn();
          throw error;
        }
        sessionStorage.removeItem(window.handoffArrival.HANDOFF_KEY);
        await sayHandoffFilledNothing(error.message);
      } finally {
        readingLink = false;
      }
      if (looksUp && !formHasCompany()) options.lookUpCompany();
    }

    // Figures a DIYA-GL page or an assistant's link sent: kept through sign-in in sessionStorage,
    // filled once the customer is signed in (and, on a company's form, once the company is looked
    // up), and dropped from storage once used or refused.
    async function applyPendingHandoff() {
      const { HANDOFF_KEY, HandoffProblem, parseHandoff } = window.handoffArrival;
      const stored = sessionStorage.getItem(HANDOFF_KEY);
      if (!stored) return;
      let handoff;
      let keptFragment;
      try {
        keptFragment = JSON.parse(stored);
        if (keptFragment.problem) throw new HandoffProblem(keptFragment.problem);
        handoff = parseHandoff(keptFragment.text);
      } catch (error) {
        if (!(error instanceof HandoffProblem)) throw error;
        sessionStorage.removeItem(HANDOFF_KEY);
        console.warn("The figures of a link could not be used:", error.message);
        await sayHandoffFilledNothing(error.personText);
        return;
      }
      if (handoff.kind !== kind) return;
      if (!localStorage.getItem("cognitoIdToken")) {
        sayNothingFilled(
          siteText("widget.books-handoff-sign-in", "Sign in and the figures from {file} fill this form.", { file: handoff.sourceFileName }),
        );
        return;
      }
      if (handoff.sample && !(await inSyntheticMode())) {
        sessionStorage.removeItem(HANDOFF_KEY);
        options.onLinkRefused?.();
        sayNothingFilled(sampleBookRefusal(handoff.sourceFileName));
        return;
      }
      if (handoff.figures === null && !filler.sourceOfHandoff) {
        await applyLinkedBook(handoff, keptFragment);
        return;
      }
      if (kind === "itsa-annual" && !options.taxYear()) {
        say(`Load the annual submission for ${handoff.period.taxYear} and the figures from ${handoff.sourceFileName} fill the form.`);
        return;
      }
      if (COMPANY_KINDS.has(kind) && !formHasCompany()) {
        const companyNumberInput = document.getElementById("companyNumber");
        if (companyNumberInput && !companyNumberInput.value && typeof handoff.figures.companyNumber === "string") {
          companyNumberInput.value = handoff.figures.companyNumber;
        }
        say(
          siteText("widget.books-handoff-company", "Look up the company and the figures from {file} fill this form.", {
            file: handoff.sourceFileName,
          }),
        );
        return;
      }
      await fillFromHandoff(handoff, keptFragment);
    }

    async function fillFromHandoff(handoff, keptFragment, answers) {
      const { HANDOFF_KEY } = window.handoffArrival;
      loaded = null;
      delete statusLine.dataset.nothingFilled;
      try {
        if (filler.sourceOfHandoff) {
          loaded = { source: await filler.sourceOfHandoff(handoff, options), fileName: handoff.sourceFileName, route: handoff.route };
          say(await fillFromLoaded());
          window.handoffArrival.show(kind, handoff);
        } else {
          say(await filler.applyHandoff(handoff, options, answers));
        }
        sessionStorage.removeItem(HANDOFF_KEY);
      } catch (error) {
        // A part of the page that did not load: the figures stay kept, and go in when the page loads again.
        if (!(error instanceof Refusal)) {
          window.handoffArrival.showNotPutIn();
          throw error;
        }
        if (error.question) {
          (await cardQuestions()).ask(error, { handoff, keptFragment, answers });
          return;
        }
        sessionStorage.removeItem(HANDOFF_KEY);
        await sayHandoffFilledNothing(error.message);
      }
    }
    // A practice filing for a client sees that client's saved books; the chosen version is read as a dropped file is.
    // Each call counts as the latest; an answer to an earlier call that lands after it is dropped, so
    // the list holds only the books of the client now chosen.
    let savedBooksRequest = 0;
    async function listSavedBooks(clientId) {
      const request = ++savedBooksRequest;
      savedBooks.hidden = true;
      savedBooksSelect.replaceChildren();
      if (!clientId) return;
      try {
        const response = await window.fetchWithIdToken(`/api/v1/diya-gl?clientId=${encodeURIComponent(clientId)}`, {});
        if (request !== savedBooksRequest || !response.ok) return;
        const body = await response.json();
        if (request !== savedBooksRequest) return;
        const books = Array.isArray(body.books) ? body.books : [];
        for (const book of books) {
          const option = element(
            "option",
            { value: book.bookId },
            siteText("widget.books-saved-option", "{title} (version {version})", {
              title: book.title || book.bookId,
              version: book.latestVersion,
            }),
          );
          savedBooksSelect.append(option);
        }
        savedBooks.hidden = books.length === 0;
      } catch (error) {
        console.warn("Could not list the client's saved books:", error);
      }
    }

    async function useSavedBook() {
      const clientId = options.clientId?.();
      if (!clientId || !savedBooksSelect.value || working) return;
      const bookId = savedBooksSelect.value;
      working = true;
      loaded = null;
      say(siteText("widget.books-reading-saved", "Reading the saved book..."));
      try {
        const response = await window.fetchWithIdToken(
          `/api/v1/diya-gl/${encodeURIComponent(bookId)}/versions/latest?clientId=${encodeURIComponent(clientId)}`,
          {},
        );
        if (!response.ok) throw new Error(`the book could not be read (${response.status})`);
        const { zipBase64 } = await response.json();
        const bytes = Uint8Array.from(atob(zipBase64), (character) => character.charCodeAt(0));
        const bundle = await loadBundle();
        const fileName = `${bookId}.zip`;
        const fileSha256 = await (await loadVatFill()).sha256Hex(bytes);
        loaded = { source: await bundle.readBookSource(bytes, fileName), fileName, fileSha256, bookId };
        say(await fillFromLoaded());
      } catch (error) {
        if (error.question) {
          (await cardQuestions()).ask(error, {});
          return;
        }
        options.onRefused?.();
        const earlier = await takeOutEarlierFigures(savedBooksSelect.selectedOptions[0].textContent, error);
        const reason =
          error instanceof Refusal
            ? error.message
            : siteText("widget.books-saved-failed", "Could not use the saved book: {reason}.", {
                reason: withoutFinalStop(await notReadReason(error)),
              });
        say(reason + earlier);
      } finally {
        working = false;
      }
    }
    savedBooksUse.addEventListener("click", useSavedBook);

    // The person's filings for the company on the page, and the period the form holds when it holds one.
    let filedReceiptsListed = [];
    let filedReceiptsFor = null;
    // Each call counts as the latest; an answer to an earlier call that lands after it is dropped, so
    // the block shows only the filings of the company now on the page.
    let filedReceiptsRequest = 0;
    async function listFiledReceipts(companyNumber, clientId) {
      const request = ++filedReceiptsRequest;
      filedReceiptsFor = { companyNumber, clientId };
      filedReceipts.hidden = true;
      filedReceiptsSelect.replaceChildren();
      filedReceiptsListed = [];
      if (!takesIxbrl(kind) || !companyNumber) return null;
      try {
        const reader = await import("../lib/filed-receipts.js");
        filedReceiptsUse.onclick = () => useFiledReceipt(reader);
        const receipts = await reader.fetchFillingReceipts(clientId);
        if (request !== filedReceiptsRequest || !receipts) return null;
        filedReceiptsListed = reader.receiptsForForm(receipts, {
          companyNumber,
          periodStart: fieldValue("periodStart"),
          periodEnd: fieldValue("periodEnd"),
        });
        filedReceiptsSelect.append(
          ...filedReceiptsListed.map((listed) => element("option", { value: listed.name }, reader.filedReceiptLabel(listed))),
        );
        filedReceipts.hidden = filedReceiptsListed.length === 0;
        return receipts;
      } catch (error) {
        console.warn("Could not list the filings for this company:", error);
        return null;
      }
    }

    async function useFiledReceipt({ filedAccountsDocumentOf, filedBoxesOf, filedReceiptName }) {
      const receipt = filedReceiptsListed.find((listed) => listed.name === filedReceiptsSelect.value);
      if (!receipt || working) return;
      working = true;
      loaded = null;
      const fileName = filedReceiptName(receipt);
      say(siteText("widget.books-reading", "Reading {file}...", { file: fileName }));
      try {
        const response = await window.fetchWithIdToken(`/api/v1/hmrc/receipt/${encodeURIComponent(receipt.name)}`, {});
        if (!response.ok) throw new Error(`the filing could not be read (${response.status})`);
        const record = await response.json();
        const filedDocument = filedAccountsDocumentOf(record);
        if (!filedDocument) {
          throw new Refusal(
            siteText("widget.books-filed-no-document", "{file} kept no accounts document, so nothing filled.", { file: fileName }),
          );
        }
        loaded = { source: { ixbrl: new TextEncoder().encode(filedDocument) }, fileName };
        const status = await fillFromLoaded();
        const boxes = kind === "ct600" ? filedBoxesOf(record) : null;
        if (!boxes) {
          say(status);
          return;
        }
        const { formEntriesFromFiledBoxes, applyFormEntries } = await import("../lib/ct600-fields.js");
        stopIfReplaced();
        const { result: filledBoxes } = await (
          await loadFormFill()
        ).loadIntoForm("ct600", { fileName, wholeBook: false, addsToLast: true }, () => applyFormEntries(formEntriesFromFiledBoxes(boxes)));
        const boxesSentence = siteText("widget.books-filed-boxes", "The return's own answers as filed fill {count}.", {
          count: fieldCount(filledBoxes),
        });
        say(typeof status === "string" ? `${status} ${boxesSentence}` : { ...status, text: `${status.text} ${boxesSentence}` });
      } catch (error) {
        const earlier = await takeOutEarlierFigures(fileName, error);
        const reason =
          error instanceof Refusal
            ? error.message
            : siteText("widget.books-filed-failed", "Could not fill from {file}: {reason}. Choose Fill from this filing to try again.", {
                file: fileName,
                reason: withoutFinalStop(error.message),
              });
        say(reason + earlier);
      } finally {
        working = false;
      }
    }
    // A period typed after the lookup narrows the list to the filings of that period.
    for (const id of ["periodStart", "periodEnd"]) {
      document.getElementById(id)?.addEventListener("change", () => {
        if (filedReceiptsFor && !working && mountedCard === card)
          listFiledReceipts(filedReceiptsFor.companyNumber, filedReceiptsFor.clientId);
      });
    }

    const forgetBook = () => {
      loaded = null;
      say("");
    };
    const card = { applyPendingHandoff, listSavedBooks, listFiledReceipts, forgetBook };
    // A page mounts the card again for a form that starts again.
    if (mountedCard && COMPANY_KINDS.has(kind)) {
      loadFormFill()
        .then((fields) => fields.forgetFill())
        .catch((error) => console.error("The record of the fields that a file filled did not load", error));
    }
    mountedCard = card;
    const arrived = window.handoffArrival.storedHandoff();
    // A sample DIYA-GL book files only in a test account's synthetic mode; the panel says so before the fill does
    if (arrived) (async () => window.handoffArrival.show(kind, arrived, { sampleRefused: arrived.sample && !(await inSyntheticMode()) }))();
    applyPendingHandoff();

    // The Drive button exists only where the page's environment carries the Drive configuration.
    async function offerDrive() {
      if (!window.envReady) return;
      let driveConfig;
      let drivePicker;
      try {
        const env = await window.envReady;
        drivePicker = await loadDrivePicker();
        driveConfig = drivePicker.driveConfig(env);
      } catch {
        return;
      }
      if (!driveConfig) return;
      const driveButton = element(
        "button",
        { type: "button", id: "booksImportDrive", class: "secondary-button" },
        siteText("widget.books-drive", "Choose from Google Drive"),
      );
      dropZone.append(driveButton);
      let choosing = false;
      driveButton.addEventListener("pointerenter", () => drivePicker.preload());
      driveButton.addEventListener("focus", () => drivePicker.preload());
      driveButton.addEventListener("click", async () => {
        if (choosing || working) return;
        choosing = true;
        driveButton.disabled = true;
        say(siteText("widget.books-drive-waiting", "Waiting for Google Drive..."));
        try {
          const token = await drivePicker.connect(driveConfig);
          const picked = await drivePicker.pick(driveConfig, token);
          if (!picked) {
            say("");
            return;
          }
          if (picked.mimeType === drivePicker.GOOGLE_SHEET_MIME_TYPE) {
            say(
              siteText(
                "widget.books-drive-sheet",
                "Could not import {file}: it is a Google Sheet. Choose the DIYA-GL book, the spreadsheets workbook (.xlsx) or the package zip instead.",
                { file: picked.name },
              ),
            );
            return;
          }
          say(siteText("widget.books-reading", "Reading {file}...", { file: picked.name }));
          await handleFiles([await drivePicker.download(picked, token)]);
        } catch (error) {
          say(siteText("widget.books-drive-failed", "Could not open Google Drive: {reason}.", { reason: withoutFinalStop(error.message) }));
        } finally {
          choosing = false;
          driveButton.disabled = false;
        }
      });
    }
    offerDrive();

    chooseButton.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => handleFiles(fileInput.files));
    ["dragenter", "dragover"].forEach((name) =>
      dropZone.addEventListener(name, (event) => {
        event.preventDefault();
        dropZone.classList.add("books-import-drop--over");
      }),
    );
    ["dragleave", "drop"].forEach((name) =>
      dropZone.addEventListener(name, (event) => {
        event.preventDefault();
        dropZone.classList.remove("books-import-drop--over");
      }),
    );
    dropZone.addEventListener("drop", (event) => handleFiles(event.dataTransfer && event.dataTransfer.files));

    filler.watched.forEach((id) => {
      const watchedField = document.getElementById(id);
      if (!watchedField) return;
      watchedField.addEventListener("change", refill);
      watchedField.addEventListener("input", refill);
    });
  }

  // The annual page calls this once its tax year has loaded, so figures that waited fill then.
  function applyPendingHandoff() {
    if (mountedCard) mountedCard.applyPendingHandoff();
  }

  // The CT600 page calls this when the practice chooses a client, or none, so the card lists that client's saved books.
  // The pages call this once they know the company, so the card lists the filings made for it.
  function showFilingsFor(companyNumber, clientId) {
    if (mountedCard) return mountedCard.listFiledReceipts(companyNumber, clientId);
    return null;
  }

  function showSavedBooksFor(clientId) {
    if (mountedCard) return mountedCard.listSavedBooks(clientId);
    return undefined;
  }

  window.booksImport = {
    mount,
    vatFillSource: () => ({ ...vatFill }),
    restoreVatFill: recordVatFill,
    dropVatFill: () => (vatFill = TYPED_FILL),
    VAT_BOX_FIELDS,
    applyPendingHandoff,
    // A return that is filed, or a change of business, leaves the file behind: the form does not fill from it again.
    forgetBook: () => mountedCard?.forgetBook(),
    showSavedBooksFor,
    showFilingsFor,
    fillMicroEntityFormFromMapped: async (mapped) => (await loadCompanyForms()).fillMicroEntityFormFromMapped(mapped),
    fillSmallCompanyFormFromMapped: async (mapped) => (await loadCompanyForms()).fillSmallCompanyFormFromMapped(mapped),
    loadBundle,
    withoutNilFigures,
  };
})();
