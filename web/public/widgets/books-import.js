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
//   kind "itsa-quarterly" fills the period summary fields for the period end on the form
//   kind "itsa-annual"    fills allowances and adjustments through the page's own hooks:
//                         { taxYear: () => string, fill: (figures) => { imported, unmapped } }
//   kind "uk-property-period"  fills the rental income and expense fields for the period dates on the form
//   kind "itsa-cis"       gives the page's fill each contractor's CIS deductions for the page's tax year,
//                         by tax month, from the book's sales lines (lib/cis-from-book.js):
//                         { taxYear: () => string, fill: (contractors) => void }
//   kind "uk-property-annual"  fills the adjustments and the itemised allowances through the page's own
//                         hooks: { taxYear: () => string, fill: (figures) => { imported, unmapped } }.
//                         The elections and the landlord facts stay with the customer.
//   kind "ct600"          fills the Company Tax Return form (period, computation figures, capital
//                         allowances, reliefs and the accounts section, small and micro-entity, with
//                         the regime the company's size gives) from a Company book; the
//                         page's hook { onFilled: (workingSheet) => void } receives the book's own
//                         trading profit and Corporation Tax for the page's check. It also accepts
//                         the figures JSON the diya-submit MCP tool derive_company_tax_return writes.
//   kind "micro-entity-accounts"  fills the period, the seven balance-sheet lines for both years, the
//                         average number of employees and the director from a Company book, and ticks the
//                         dormant box when the book shows no turnover, no costs and no change in reserves
//   kind "small-company-accounts"  fills the period, the current year's profit and loss account and
//                         balance sheet, the fixed asset note, the employees and the directors from a
//                         Company book; the book holds no prior year profit and loss, so the prior year stays blank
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
  // The receiptKind of each stored receipt that can fill a form: Company Tax Returns and the three kinds of accounts.
  const FILLING_RECEIPT_KIND_LIST = "company-tax-return,micro-entity-accounts,small-company-accounts,accounts";
  const MAX_UNMAPPED_SHOWN = 12;

  let bundlePromise = null;
  let drivePickerPromise = null;
  let mountedCard = null;

  // The heading fold the small company form's fill needs, loaded with the bundle: a fill always reads
  // accounts the bundle mapped, so it is there by the time one runs.
  let foldBalanceSheetHeadings = null;

  function loadBundle() {
    if (!bundlePromise) {
      bundlePromise = Promise.all([import("../lib/books-bundle.js"), import("../lib/balance-sheet-headings.js")])
        .then(([bundle, headings]) => {
          foldBalanceSheetHeadings = headings.foldBalanceSheetHeadings;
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

  function priorYearFields() {
    return Array.from(document.querySelectorAll('input[id^="prior"], #averageEmployeesPriorYear'));
  }

  // A field that holds a figure: neither empty nor at the value the page starts it with.
  function holdsFigure(input) {
    return input.value.trim() !== "" && input.value !== input.defaultValue;
  }

  // A field that still holds the figure a source put there: the company's last filed accounts
  // (lib/prior-year-fill.js) or an earlier file. A figure typed over it is the reader's own.
  function holdsSourceFigure(input) {
    return Boolean(input.dataset.priorYearSource) && input.value.replaceAll(",", "") === input.dataset.priorYearFigure;
  }

  // The prior year has one source at a time: a source that gives one empties the whole column, or sets
  // 0 where the form needs a figure, before it fills its own lines. Takes away the lines that name the
  // source before it. Answers the fields that held a figure someone typed.
  function emptyPriorYear() {
    const typed = priorYearFields().filter((input) => holdsFigure(input) && !holdsSourceFigure(input));
    priorYearFields()
      .filter(holdsFigure)
      .forEach((input) => setField(input.id, input.defaultValue));
    document.querySelectorAll(".prior-year-source").forEach((line) => line.remove());
    const note = document.getElementById("priorYearNote");
    if (note) {
      // The link to the company's other accounts form still stands; what the register filled does not.
      note.querySelectorAll("p").forEach((paragraph) => {
        if (!paragraph.querySelector('a[href*="Accounts.html"]')) paragraph.remove();
      });
      note.hidden = note.childElementCount === 0;
    }
    return typed;
  }

  // Marks the figures a file put into the prior year, and says above each table that holds one which
  // file they came from.
  function markPriorYearLoaded(fileName) {
    const loaded = priorYearFields().filter(holdsFigure);
    loaded.forEach((input) => {
      input.dataset.priorYearSource = "loaded";
      input.dataset.priorYearFigure = input.value.replaceAll(",", "");
    });
    const holdsAnAmount = loaded.filter((input) => Number(input.dataset.priorYearFigure) !== 0);
    new Set(holdsAnAmount.map((input) => input.closest("table")).filter(Boolean)).forEach((table) => {
      const text = siteText("widget.books-prior-source", "Last year's figures: from {file}.", { file: fileName });
      table.before(element("p", { class: "hint prior-year-source" }, text));
    });
  }

  // The sentence that names the typed prior-year figures the file gives nothing for.
  function clearedPriorSentence(typed) {
    const cleared = typed.filter((input) => !holdsFigure(input));
    if (cleared.length === 0) return "";
    return siteText("widget.books-small-prior-cleared-lines", "The prior-year figures these held before are cleared: {fields}.", {
      fields: cleared.map(priorFieldName).join("; "),
    });
  }

  // Says above a revision which typed prior-year figures its filed accounts do not give.
  function showClearedPriorYear(typed) {
    const sentence = clearedPriorSentence(typed);
    if (!sentence) return;
    const note = document.getElementById("priorYearNote");
    note.append(element("p", {}, sentence));
    note.hidden = false;
  }

  function noPriorYearSentence(fileName) {
    return siteText("widget.books-prior-none", "{file} gives no prior year, so the prior year on the form stays as it was.", {
      file: fileName,
    });
  }

  // Whether a book's accounts give a prior year. A book with no opening balances and no previous year
  // derives a prior year of nothing but zeros, which is no figure to put over the ones the form holds.
  function keepsPriorYear(accounts) {
    const given =
      Boolean(accounts.priorYearSource) ||
      typeof accounts.priorAverageNumberOfEmployees === "number" ||
      Object.values(accounts.balanceSheet.priorYear ?? {}).some((figure) => figure !== 0);
    return !given && priorYearFields().some(holdsFigure);
  }

  // Where the book's previous year came from, as the sentence that reports the fill names it.
  function bookPriorYearSentence(source) {
    if (source === "rolled") {
      return siteText("widget.books-prior-rolled", "The book's previous year is last year's, rolled forward.");
    }
    if (source === "filed") {
      return siteText("widget.books-prior-filed", "The book's previous year is its copy of the accounts filed at Companies House.");
    }
    if (source === "entered") {
      return siteText("widget.books-prior-entered", "The book's previous year holds the figures entered for it.");
    }
    return "";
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
    return `£${figureText(value)}`;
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
  function recordVatFill(fillSource, cells = {}, product) {
    vatFill = fillSource;
    onVatFill(fillSource, cells, product);
  }
  const VAT_PAGE = { boxes: VAT_BOX_FIELDS, fieldValue, setField, figureText, withoutFinalStop, refusal: (text) => new Refusal(text) };
  const loadVatFill = () => import("../lib/vat-fill.js");

  async function fillVat(loadedFile) {
    const filled = await (await loadVatFill()).fillVat(loadedFile, VAT_PAGE);
    recordVatFill(filled.fillSource, {}, filled.product);
    return filled.message;
  }

  async function applyVatHandoff(handoff) {
    const filled = await (await loadVatFill()).applyVatHandoff(handoff, VAT_PAGE);
    recordVatFill(filled.fillSource);
    return filled.message;
  }

  function figuresTheFormLacks(period) {
    const itemisedIds = window.selfEmploymentExpenses.ITEMISED_FIELDS.map((field) => field.id);
    const lacking = [];
    Object.entries(period.periodExpenses || {}).forEach(([name, value]) => {
      if (!itemisedIds.includes(name) && typeof value === "number" && value !== 0) lacking.push(`${name} ${poundsText(value)}`);
    });
    const disallowableIds = window.selfEmploymentExpenses.DISALLOWABLE_IDS;
    Object.entries(period.periodDisallowableExpenses || {}).forEach(([name, value]) => {
      if (!disallowableIds.includes(name) && typeof value === "number" && value !== 0) lacking.push(`${name} ${poundsText(value)}`);
    });
    return lacking;
  }

  // Writes a figure above or below nil and answers 1, or clears the box and answers 0: every expense box
  // the book has no figure for looks the same, and the page still sends cost of goods and other expenses as 0.
  function fillExpenseBox(id, figure) {
    if (typeof figure === "number" && figure !== 0) {
      setField(id, figureText(figure));
      return 1;
    }
    setField(id, "");
    return 0;
  }

  // Every itemised and disallowable expense box takes the book's figure or is cleared, and the
  // total-expenses box is cleared because HMRC takes one or the other.
  function fillExpenseFields(periodExpenses, periodDisallowableExpenses) {
    const { ITEMISED_FIELDS, CONSOLIDATED_FIELD, DISALLOWABLE_IDS } = window.selfEmploymentExpenses;
    let filled = 0;
    setField(CONSOLIDATED_FIELD, "");
    ITEMISED_FIELDS.forEach(({ id }) => {
      filled += fillExpenseBox(id, periodExpenses?.[id]);
    });
    DISALLOWABLE_IDS.forEach((id) => {
      filled += fillExpenseBox(id, periodDisallowableExpenses?.[id]);
    });
    window.selfEmploymentExpenses.revealFilledSections();
    window.selfEmploymentExpenses.hideEmptyDisallowable();
    return filled;
  }

  async function fillItsaQuarterly({ bundle, source, fileName }) {
    const derived = await bundle.deriveItsaQuarterlyUpdate(source.book, source.lines, {});
    const formTaxYear = fieldValue("taxYear");
    if (formTaxYear && formTaxYear !== derived.taxYear) {
      throw new Refusal(`${fileName} is for ${derived.taxYear}; this form is for ${formTaxYear}. Nothing filled.`);
    }
    const periodEnds = derived.periods.map((period) => period.periodDates.periodEndDate);
    const periodEnd = fieldValue("periodEndDate");
    if (!periodEnd) {
      throw new Refusal(
        `Enter the period end date and the figures fill from ${fileName}. This book's periods end on ${periodEnds.map(dayText).join(", ")}.`,
      );
    }
    const period = derived.periods.find((candidate) => candidate.periodDates.periodEndDate === periodEnd);
    if (!period) {
      throw new Refusal(
        `No period in ${fileName} ends on ${dayText(periodEnd)}. Its periods end on ${periodEnds.map(dayText).join(", ")}. Nothing filled.`,
      );
    }
    if (!formTaxYear) setField("taxYear", derived.taxYear);
    if (!fieldValue("periodStartDate")) setField("periodStartDate", period.periodDates.periodStartDate);
    return applyQuarterlyFigures(period, fileName, periodEnd);
  }

  function applyQuarterlyFigures(period, fileName, periodEnd) {
    // Turnover is required, so the income boxes show 0 when the book has none; a nil figure is not counted.
    const income = [period.periodIncome?.turnover ?? 0, period.periodIncome?.other ?? 0];
    setField("turnover", figureText(income[0]));
    setField("otherIncome", figureText(income[1]));
    const filledIncome = income.filter((figure) => figure !== 0).length;
    const filledExpenses = fillExpenseFields(period.periodExpenses, period.periodDisallowableExpenses);
    const lacking = figuresTheFormLacks(period);
    const lackingText = lacking.length ? ` The form has no field for these figures from the book: ${namedList(lacking)}.` : "";
    const filledText = siteText(
      "itsa.books-filled-quarter",
      "Filled {figures} from {file} for the period ending {end}. Check them, then submit.",
      {
        figures: figureCount(filledIncome + filledExpenses),
        file: fileName,
        end: dayText(periodEnd),
      },
    );
    return `${filledText}${lackingText}`;
  }

  const UK_PROPERTY_PERIOD_FIELDS = {
    "income.periodAmount": "periodAmount",
    "income.otherIncome": "otherIncome",
    "income.premiumsOfLeaseGrant": "premiumsOfLeaseGrant",
    "income.reversePremiums": "reversePremiums",
    "income.taxDeducted": "taxDeducted",
    "expenses.premisesRunningCosts": "premisesRunningCosts",
    "expenses.repairsAndMaintenance": "repairsAndMaintenance",
    "expenses.financialCosts": "financialCosts",
    "expenses.professionalFees": "professionalFees",
    "expenses.costOfServices": "costOfServices",
    "expenses.other": "otherExpenses",
    "expenses.residentialFinancialCost": "residentialFinancialCost",
    "expenses.travelCosts": "travelCosts",
    "expenses.consolidatedExpenses": "consolidatedExpenses",
  };

  function derivedFigureEntries(derived) {
    return Object.entries({ income: derived.income, expenses: derived.expenses }).flatMap(([group, figures]) =>
      Object.entries(figures || {}).map(([name, value]) => [`${group}.${name}`, value]),
    );
  }

  async function fillUkPropertyPeriod({ bundle, source, fileName }) {
    const periodStartDate = fieldValue("fromDate");
    const periodEndDate = fieldValue("toDate");
    if (!periodStartDate || !periodEndDate) {
      throw new Refusal(`Enter the period start and end dates and the figures fill from ${fileName}.`);
    }
    let derived;
    try {
      derived = await bundle.deriveUkPropertyPeriod(source.book, source.lines, { periodStartDate, periodEndDate });
    } catch (error) {
      throw new Refusal(`${withoutFinalStop(error.message)}. Nothing filled.`);
    }
    const entries = derivedFigureEntries(derived);
    const figures = new Map(entries);
    let filled = 0;
    Object.entries(UK_PROPERTY_PERIOD_FIELDS).forEach(([name, id]) => {
      const figure = figures.get(name);
      if (typeof figure === "number") {
        setField(id, figureText(figure));
        filled += 1;
      } else {
        setField(id, "");
      }
    });
    window.ukPropertyPeriodFields.setExpenseBasis(typeof figures.get("expenses.consolidatedExpenses") === "number" ? "total" : "itemised");
    window.ukPropertyPeriodFields.revealFilledSections();
    const lacking = entries
      .filter(([name, value]) => !(name in UK_PROPERTY_PERIOD_FIELDS) && typeof value === "number")
      .map(([name, value]) => `${name} ${poundsText(value)}`);
    const lackingText = lacking.length ? ` The form has no field for these figures from the book: ${namedList(lacking)}.` : "";
    const warningText = derived.warnings.map((warning) => ` ${upperFirst(withoutFinalStop(warning))}.`).join("");
    const filledText = siteText(
      "itsa.books-filled-period",
      "Filled {figures} from {file} for the period {start} to {end}. Check them, then submit.",
      {
        figures: figureCount(filled),
        file: fileName,
        start: dayText(periodStartDate),
        end: dayText(periodEndDate),
      },
    );
    return `${filledText}${lackingText}${warningText}`;
  }

  async function fillUkPropertyAnnual({ bundle, source, fileName, hooks }) {
    const taxYear = hooks.taxYear();
    if (!taxYear) throw new Refusal(`Load the annual submission for a tax year and the figures fill from ${fileName}.`);
    let derived;
    try {
      derived = await bundle.deriveUkPropertyAnnual(source.book, source.lines, { taxYear });
    } catch (error) {
      throw new Refusal(`${withoutFinalStop(error.message)}. Nothing imported.`);
    }
    const figures = { taxYear: derived.taxYear, allowances: derived.allowances, adjustments: derived.adjustments };
    if (Object.keys(figures.allowances).length === 0 && Object.keys(figures.adjustments).length === 0) {
      throw new Refusal(`${fileName} carries no allowances and no adjustments for ${derived.taxYear}. Nothing imported.`);
    }
    return applyAnnualFigures(figures, fileName, hooks);
  }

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

  function applyAnnualFigures(figures, fileName, hooks) {
    const formTaxYear = hooks.taxYear();
    if (formTaxYear && figures.taxYear !== formTaxYear) {
      throw new Refusal(`${fileName} is for ${figures.taxYear}; this form is for ${formTaxYear}. Nothing imported.`);
    }
    const allowances = withoutNilFigures(figures.allowances);
    const adjustments = withoutNilFigures(figures.adjustments);
    if (Object.keys(allowances).length === 0 && Object.keys(adjustments).length === 0) {
      throw new Refusal(`${fileName} carries no allowances and no adjustments above nil for ${figures.taxYear}. Nothing imported.`);
    }
    const { imported, unmapped } = hooks.fill({ ...figures, allowances, adjustments });
    const left = unmapped.length ? " Some fields were not on this form." : "";
    return `Imported ${plural(imported, "figure")} from ${fileName} for ${figures.taxYear}.${left}`;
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

  async function fillItsaAnnual({ bundle, source, fileName, hooks }) {
    const derived = await bundle.deriveItsaAnnualSubmission(source.book, source.lines, {});
    const figures = { taxYear: derived.taxYear, allowances: derived.allowances || {}, adjustments: derived.adjustments || {} };
    if (Object.keys(figures.allowances).length === 0 && Object.keys(figures.adjustments).length === 0) {
      throw new Refusal(`${fileName} carries no allowances and no adjustments for ${derived.taxYear}. Nothing imported.`);
    }
    return applyAnnualFigures(figures, fileName, hooks);
  }

  async function fillCt600({ bundle, source, fileName, hooks }) {
    if (source.ixbrl) return fillCt600FromIxbrl({ bundle, source, fileName, hooks });
    let figures;
    let accounts;
    let microAccounts;
    try {
      figures = await bundle.ct600FiguresFromBook(source.book, source.lines);
      accounts = await bundle.smallCompanyAccountsFromBook(source.book, source.lines);
      microAccounts = await bundle.microEntityAccountsFromBook(source.book, source.lines);
    } catch (error) {
      throw new Refusal(`${withoutFinalStop(error.message)}. Nothing filled.`);
    }
    const { formEntriesFromBook, applyFormEntries } = await import("../lib/ct600-fields.js");
    const filled = applyFormEntries(formEntriesFromBook(figures, accounts, microAccounts));
    hooks.onFilled(figures.workingSheet);
    return siteText(
      "ch.books-filled-ct-book",
      "Filled {fields} from {file} for the period {start} to {end}. Check them, add the UTR, the statements and the declaration, then preview.",
      { fields: fieldCount(filled), file: fileName, start: dayText(figures.periodStart), end: dayText(figures.periodEnd) },
    );
  }

  // The figures file is derive_company_tax_return's answer: { kind: "ct600", sourceFileName, packageVersion, period, figures }.
  async function applyCt600Figures(parsed, fileName, hooks) {
    if (!isPlainObject(parsed.figures) || !parsed.figures.periodStart || !parsed.figures.periodEnd) {
      throw new Refusal(`${fileName} names no period in its figures. Nothing filled.`);
    }
    const { formEntriesFromFigures, applyFormEntries } = await import("../lib/ct600-fields.js");
    const filled = applyFormEntries(formEntriesFromFigures(parsed.figures));
    hooks.onFilled(parsed.figures.workingSheet);
    return siteText(
      "ch.books-filled-ct-figures",
      "Filled {fields} from {file} for the period {start} to {end}. The file carries the profit and loss account only: fill the balance sheet and the rest of the accounts, then preview.",
      { fields: fieldCount(filled), file: fileName, start: dayText(parsed.figures.periodStart), end: dayText(parsed.figures.periodEnd) },
    );
  }

  // Both accounts pages name the company the customer looked up. A book for another company fills nothing.
  function refuseOtherCompany(accounts, fileName) {
    const formNumber = (document.getElementById("formCompanyNumber")?.textContent || "").trim().toUpperCase();
    const bookNumber = String(accounts.companyNumber || "")
      .trim()
      .toUpperCase();
    if (formNumber && bookNumber && formNumber !== bookNumber) {
      throw new Refusal(`${fileName} is for company ${bookNumber}; this form is for company ${formNumber}. Nothing filled.`);
    }
  }

  // While a form revises filed accounts its period is theirs, so a source for another period fills nothing.
  function refuseOtherPeriod({ periodStart, periodEnd }, fileName) {
    if (document.getElementById("revisionSection")?.hidden !== false) return;
    const revisedStart = fieldValue("periodStart");
    const revisedEnd = fieldValue("periodEnd");
    if (periodStart !== revisedStart || periodEnd !== revisedEnd) {
      throw new Refusal(
        `${siteText("widget.books-other-period", "{file} is for the period {from} to {to}; the accounts being revised are for {start} to {end}.", { file: fileName, from: dayText(periodStart), to: dayText(periodEnd), start: dayText(revisedStart), end: dayText(revisedEnd) })} ${siteText("widget.books-nothing-filled", "Nothing filled.")}`,
      );
    }
  }

  function setChecked(id, checked) {
    const box = document.getElementById(id);
    if (!box || box.checked === checked) return;
    box.checked = checked;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function upperFirst(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // Sets "<prefix><Field>" for each figure and returns how many fields it set.
  function setFigures(prefix, figures, names) {
    let filled = 0;
    names.forEach((name) => {
      if (typeof figures[name] === "number" && setField(prefix + upperFirst(name), figureText(figures[name]))) filled += 1;
    });
    return filled;
  }

  const MICRO_BALANCE_SHEET_LINES = [
    "calledUpShareCapitalNotPaid",
    "fixedAssets",
    "currentAssets",
    "prepaymentsAccruedIncome",
    "creditorsWithinOneYear",
    "creditorsAfterOneYear",
    "provisionsForLiabilities",
    "accrualsDeferredIncome",
    "calledUpShareCapital",
    "profitAndLossAccount",
    "capitalAndReserves",
  ];

  function showsNoActivity(accounts) {
    const { turnover, costs, profit } = accounts.profitAndLoss;
    const { currentYear, priorYear } = accounts.balanceSheet;
    return turnover === 0 && costs === 0 && profit === 0 && currentYear.profitAndLossAccount === priorYear.profitAndLossAccount;
  }

  function taxonomyText(suite) {
    const family = String(suite.family || "").replace("-", " ");
    const year = suite.date ? suite.date.slice(0, 4) : "";
    return year ? siteText("widget.books-taxonomy", "{family} {year} taxonomy", { family, year }) : family;
  }

  // Reads an iXBRL accounts document for the regime the page takes. A document for another company or
  // another regime, or one the reader cannot read, fills nothing.
  // Several files, or a zip of them, are read as one set; one file is read on its own.
  async function mapIxbrlForPage(bundle, input, regime, expectedPeriod = {}) {
    const formNumber = (document.getElementById("formCompanyNumber")?.textContent || "").trim();
    const expect = { regime, ...(formNumber ? { companyNumber: formNumber } : {}), ...expectedPeriod };
    try {
      if (Array.isArray(input)) return (await bundle.readBookSources(input, { expect })).accounts;
      return bundle.mapIxbrlAccounts(input, expect);
    } catch (error) {
      if (Array.isArray(input)) throw refusedSet(error);
      throw new Refusal(`${withoutFinalStop(error.message)}. Nothing filled.`);
    }
  }

  function ixbrlText(input) {
    const decoder = new TextDecoder();
    return Array.isArray(input) ? input.map((part) => decoder.decode(part.bytes)).join("\n") : decoder.decode(input);
  }

  // The balance sheet lines the books mapping does not give as the forms file them (the provisions,
  // creditors after one year without them, the creditor splits), read from the document itself as a
  // revision reads them, and filled over the mapping's figures.
  async function fillBalanceSheetLinesFromIxbrl(input) {
    const { balanceSheetLinesOf } = await import("/lib/accounts-revision.js");
    const text = ixbrlText(input);
    let filled = 0;
    for (const [prefix, lines] of Object.entries(balanceSheetLinesOf(text))) {
      if (prefix !== "current" && prefix !== "prior") continue;
      for (const [line, value] of Object.entries(lines)) {
        const box = document.getElementById(prefix + upperFirst(line));
        if (!box) continue;
        // A box the mapping filled was counted with its figures.
        if (box.value === "") filled += 1;
        setField(box.id, figureText(value));
      }
    }
    return filled;
  }

  // The director's going concern answer, from the facts the books mapping read and left unplaced
  // (so another product's attribute order or boolean format reads too), put into the form's
  // question. Answers how many fields it filled and the facts it placed.
  async function fillGoingConcernFromIxbrl(input, mapped) {
    const { goingConcernAnswerOf, fillGoingConcern, NOTE_GOING_CONCERN_FACTS } = await import("/lib/accounts-revision.js");
    const text = ixbrlText(input);
    const localName = (concept) => concept.slice(concept.indexOf(":") + 1);
    const valueOf = (concept) =>
      mapped.unmapped.find((fact) => fact.concept === localName(concept) && Object.keys(fact.dimensions ?? {}).length === 0)?.value ?? null;
    const answer = goingConcernAnswerOf(valueOf, text);
    if (!answer) return { filled: 0, placed: [] };
    return {
      filled: fillGoingConcern(answer),
      placed: Object.values(NOTE_GOING_CONCERN_FACTS)
        .filter((concept) => valueOf(concept) !== null)
        .map(localName),
    };
  }

  // A set that cannot be read shows one failure message (title, cause, next step) and the card's status line.
  function refusedSet(error) {
    const cause = `${withoutFinalStop(error.message)}.`;
    if (typeof window.showFailure === "function") {
      const failure = new Error(cause);
      failure.failure = {
        cause,
        next: { label: "Choose the files again", href: window.location.pathname },
      };
      window.showFailure(failure, "Could not read the accounts files");
    }
    return new Refusal(`${cause} Nothing filled.`);
  }

  // Statements the accounts forms make themselves, so a document's own copy of them is not left out.
  const FORM_STATEMENT_CONCEPTS = new Set([
    "ReportAnAmendedRevisedVersionPreviouslyFiledReportTruefalse",
    "AccountingStandardsAppliedMatchesTaxonomyEntry-pointTruefalse",
    "StatementComplianceWithApplicableReportingFramework",
    "ReportIncludesDetailedProfitLossStatementTruefalse",
    "EntityHasTakenExemptionUnderCompaniesActInNotPublishingItsOwnProfitLossAccountTruefalse",
    "ControllingPartyUltimateControllingPartyTruefalse",
  ]);

  // The notes on the document and the profit and loss account a form does not take, as text, and the
  // names of the other facts the form has no field for.
  function ixbrlLeftOut(mapped, formTakesProfitAndLoss, placed) {
    const unplaced = [...new Set(mapped.unmapped.map((fact) => fact.concept))].filter(
      (name) => !FORM_STATEMENT_CONCEPTS.has(name) && !placed.includes(name),
    );
    const notes = mapped.notes.map((note) => ` ${withoutFinalStop(note)}.`).join("");
    const profitAndLoss =
      mapped.profitAndLoss && !formTakesProfitAndLoss
        ? ` ${siteText("widget.books-ixbrl-profit-and-loss", "The document also holds the profit and loss account, which this form has no field for.")}`
        : "";
    let count = "";
    if (unplaced.length === 1) {
      count = ` ${siteText("widget.books-ixbrl-unplaced-one", "The document also holds 1 fact this form has no field for.")}`;
    } else if (unplaced.length > 1) {
      count = ` ${siteText("widget.books-ixbrl-unplaced", "The document also holds {count} facts this form has no field for.", { count: unplaced.length })}`;
    }
    return { text: notes + profitAndLoss + count, unplaced };
  }

  // placed names the facts the form took from the document itself, outside the books mapping.
  function ixbrlStatus(filled, fileName, mapped, advice, formTakesProfitAndLoss, placed = []) {
    const leftOut = ixbrlLeftOut(mapped, formTakesProfitAndLoss, placed);
    return {
      text:
        siteText("widget.books-filled-ixbrl", "Filled {fields} from {file} ({taxonomy}) for the period {start} to {end}.", {
          fields: fieldCount(filled),
          file: fileName,
          taxonomy: taxonomyText(mapped.suite),
          start: dayText(mapped.period.start),
          end: dayText(mapped.period.end),
        }) + `${leftOut.text} ${advice}`,
      unplaced: leftOut.unplaced,
    };
  }

  function takesIxbrl(kind) {
    return kind === "micro-entity-accounts" || kind === "small-company-accounts" || kind === "ct600";
  }

  // The CT600 form takes either regime from the document, and holds a period only once the customer or an earlier file has set it.
  async function fillCt600FromIxbrl({ bundle, source, fileName, hooks }) {
    const expectedPeriod = {};
    const heldStart = (document.getElementById("periodStart")?.value || "").trim();
    const heldEnd = (document.getElementById("periodEnd")?.value || "").trim();
    if (heldStart) expectedPeriod.periodStart = heldStart;
    if (heldEnd) expectedPeriod.periodEnd = heldEnd;
    const mapped = await mapIxbrlForPage(bundle, source.ixbrl, "any", expectedPeriod);
    const { formEntriesFromIxbrl, applyFormEntries } = await import("../lib/ct600-fields.js");
    const filled = applyFormEntries(formEntriesFromIxbrl(mapped));
    hooks.onFilled(undefined);
    return ixbrlStatus(
      filled,
      fileName,
      mapped,
      siteText("ch.books-advice-ct", "Check the figures, add the UTR, the statements and the declaration, then preview."),
      mapped.regime === "small",
    );
  }

  const TRADING_STATUS_OPTION = { EntityHasNeverTraded: "neverTraded", EntityNoLongerTradingButTradedInPast: "noLongerTrading" };
  const SHARE_CLASS_OPTION = {
    OrdinaryShareClass1: "ordinaryShares",
    PreferenceShareClass1: "preferenceShares",
    DeferredShareClass1: "deferredShares",
    OtherShareClass1: "otherShares",
  };

  async function fillMicroEntityAccountsFromIxbrl({ bundle, source, fileName }) {
    const mapped = await mapIxbrlForPage(bundle, source.ixbrl, "micro");
    refuseOtherPeriod({ periodStart: mapped.period.start, periodEnd: mapped.period.end }, fileName);
    const goingConcern = await fillGoingConcernFromIxbrl(source.ixbrl, mapped);
    const { filled, clearedSentence } = await fillFormFromIxbrl(fillMicroEntityFormFromMapped, mapped, source.ixbrl, fileName);
    let advice = siteText("ch.books-advice-micro", "Check them, add the date approved and the statements, then preview.");
    if (mapped.dormant) {
      advice = `${siteText("ch.books-advice-dormant", "The document is for a dormant company, so the dormant box is ticked: confirm the trading history, share class and nominal value.")} ${advice}`;
    }
    if (clearedSentence) advice = `${clearedSentence} ${advice}`;
    return ixbrlStatus(filled + goingConcern.filled, fileName, mapped, advice, false, goingConcern.placed);
  }

  function givesPriorYear(mapped) {
    return Object.keys(mapped.balanceSheet.priorYear).length > 0;
  }

  // Fills an accounts form from a loaded document, whose prior year, when it gives one, is then the
  // form's. Answers how many fields it filled and the sentence that names the typed figures it cleared.
  async function fillFormFromIxbrl(fillFromMapped, mapped, input, fileName) {
    const { priorAverageEmployeesOf } = await import("/lib/accounts-revision.js");
    const typed = givesPriorYear(mapped) ? emptyPriorYear() : [];
    let filled = fillFromMapped(mapped) + (await fillBalanceSheetLinesFromIxbrl(input));
    if (!givesPriorYear(mapped)) return { filled, clearedSentence: "" };
    filled += fillPriorEmployees(priorAverageEmployeesOf(ixbrlText(input), mapped.period.end) ?? undefined);
    markPriorYearLoaded(fileName);
    return { filled, clearedSentence: clearedPriorSentence(typed) };
  }

  // Fills the micro-entity form from mapped iXBRL accounts: the period, both years' balance sheets,
  // the employees, the director and the dormant facts. Answers how many fields it filled.
  function fillMicroEntityFormFromMapped(mapped) {
    let filled = 0;
    setField("periodStart", mapped.period.start);
    setField("periodEnd", mapped.period.end);
    filled += 2;
    filled += setFigures("current", mapped.balanceSheet.currentYear, MICRO_BALANCE_SHEET_LINES);
    filled += setFigures("prior", mapped.balanceSheet.priorYear, MICRO_BALANCE_SHEET_LINES);
    if (typeof mapped.averageEmployees === "number") {
      setField("averageEmployees", String(mapped.averageEmployees));
      filled += 1;
    }
    const directorName = mapped.signer || mapped.directors[0];
    if (directorName) {
      setField("directorName", directorName);
      filled += 1;
    }
    setChecked("dormant", mapped.dormant);
    if (mapped.dormant) {
      const status = TRADING_STATUS_OPTION[mapped.tradingStatus];
      const shareClass = SHARE_CLASS_OPTION[mapped.shareNote?.shareClass];
      if (status) setField("dormantTradingStatus", status);
      if (shareClass) setField("shareClass", shareClass);
      if (typeof mapped.shareNote?.nominalValue === "number") setField("nominalValue", figureText(mapped.shareNote.nominalValue));
    }
    return filled;
  }

  async function fillMicroEntityAccounts({ bundle, source, fileName }) {
    if (source.ixbrl) return fillMicroEntityAccountsFromIxbrl({ bundle, source, fileName });
    let accounts;
    try {
      accounts = await bundle.microEntityAccountsFromBook(source.book, source.lines);
    } catch (error) {
      throw new Refusal(`${withoutFinalStop(error.message)}. Nothing filled.`);
    }
    return applyMicroEntityAccounts(accounts, fileName);
  }

  // Fills the micro-entity form from the accounts a book derives, read here or sent in a link.
  // A book's accounts leave out an optional heading that is 0 in both years, so the heading keeps no
  // figure from an earlier fill or a revision.
  const MICRO_OPTIONAL_HEADINGS = [
    "calledUpShareCapitalNotPaid",
    "prepaymentsAccruedIncome",
    "provisionsForLiabilities",
    "accrualsDeferredIncome",
  ];
  function clearHeadingsTheBookLeavesOut(currentYear) {
    for (const heading of MICRO_OPTIONAL_HEADINGS) {
      if (typeof currentYear[heading] !== "number") setField("current" + upperFirst(heading), "");
    }
  }

  function applyMicroEntityAccounts(accounts, fileName) {
    refuseOtherCompany(accounts, fileName);
    refuseOtherPeriod(accounts, fileName);
    let filled = 0;
    setField("periodStart", accounts.periodStart);
    setField("periodEnd", accounts.periodEnd);
    filled += 2;
    filled += setFigures("current", accounts.balanceSheet.currentYear, MICRO_BALANCE_SHEET_LINES);
    const keepsPrior = keepsPriorYear(accounts);
    let clearedSentence = "";
    if (!keepsPrior) {
      const typed = emptyPriorYear();
      filled += setFigures("prior", accounts.balanceSheet.priorYear, MICRO_BALANCE_SHEET_LINES);
      filled += fillPriorEmployees(accounts.priorAverageNumberOfEmployees);
      markPriorYearLoaded(fileName);
      clearedSentence = clearedPriorSentence(typed);
    }
    clearHeadingsTheBookLeavesOut(accounts.balanceSheet.currentYear);
    setField("averageEmployees", String(accounts.averageNumberOfEmployees));
    filled += 1;
    if (accounts.directorName) {
      setField("directorName", accounts.directorName);
      filled += 1;
    }
    const dormant = showsNoActivity(accounts);
    if (dormant) setChecked("dormant", true);
    const dormantText = dormant
      ? "The book shows no turnover, no costs and no change in reserves, so the dormant box is ticked: confirm the company was dormant, then choose its trading history, share class and nominal value."
      : "";
    const filledText = siteText("ch.books-filled-micro", "Filled {fields} from {file} for the period {start} to {end}.", {
      fields: fieldCount(filled),
      file: fileName,
      start: dayText(accounts.periodStart),
      end: dayText(accounts.periodEnd),
    });
    const priorSentences = [
      bookPriorYearSentence(accounts.priorYearSource),
      keepsPrior ? noPriorYearSentence(fileName) : "",
      clearedSentence,
    ].filter(Boolean);
    const advice = siteText("ch.books-advice-micro", "Check them, add the date approved and the statements, then preview.");
    return [filledText, dormantText, ...priorSentences, advice].filter(Boolean).join(" ");
  }

  const SMALL_PROFIT_AND_LOSS_LINES = {
    1: [
      "turnover",
      "costOfSales",
      "distributionCosts",
      "administrativeExpenses",
      "otherOperatingIncome",
      "interestReceivable",
      "interestPayable",
      "tax",
    ],
    2: [
      "turnover",
      "changeInStocks",
      "ownWorkCapitalised",
      "otherOperatingIncome",
      "rawMaterialsConsumables",
      "otherExternalCharges",
      "staffCosts",
      "depreciation",
      "otherOperatingExpenses",
      "interestReceivable",
      "interestPayable",
      "tax",
    ],
  };

  function chosenProfitAndLossFormat() {
    return document.getElementById("profitAndLossFormat2")?.checked ? 2 : 1;
  }
  const SMALL_BALANCE_SHEET_LINES = [
    "fixedAssets",
    "stocks",
    "debtors",
    "cashAtBank",
    "bankLoansOverdrafts",
    "tradeCreditors",
    "corporationTax",
    "taxationSocialSecurity",
    "accruals",
    "otherCreditors",
    "creditorsAfterOneYear",
    "bankLoansAfterOneYear",
    "tradeDebtors",
    "otherDebtors",
    "prepayments",
    "amountsOwedToDirectors",
    "amountsOwedToGroupUndertakings",
    "provisionsForLiabilities",
    "calledUpShareCapital",
    "profitAndLossAccount",
    "debtorsAfterOneYear",
    "deferredTax",
    "calledUpShareCapitalNotPaidInDebtors",
  ];
  // The lines a book's accounts leave out when they are 0 in both years.
  const SMALL_LINES_LEFT_OUT_AT_ZERO = [
    "debtorsAfterOneYear",
    "provisionsForLiabilities",
    "deferredTax",
    "calledUpShareCapitalNotPaidInDebtors",
  ];
  const INTANGIBLE_ASSET_NOTE_LINES = [
    "costAtStart",
    "additions",
    "disposals",
    "amortisationAtStart",
    "amortisationCharge",
    "amortisationOnDisposals",
  ];
  const FIXED_ASSET_NOTE_LINES = [
    "costAtStart",
    "additions",
    "disposals",
    "depreciationAtStart",
    "depreciationCharge",
    "depreciationOnDisposals",
  ];

  async function fillSmallCompanyAccountsFromIxbrl({ bundle, source, fileName }) {
    const mapped = await mapIxbrlForPage(bundle, source.ixbrl, "small");
    refuseOtherPeriod({ periodStart: mapped.period.start, periodEnd: mapped.period.end }, fileName);
    const goingConcern = await fillGoingConcernFromIxbrl(source.ixbrl, mapped);
    const { filled, clearedSentence } = await fillFormFromIxbrl(fillSmallCompanyFormFromMapped, mapped, source.ixbrl, fileName);
    const advice = siteText(
      "ch.books-advice-small",
      "Check the figures, add the accounting policies, the date approved and the statements, then preview.",
    );
    return ixbrlStatus(
      filled + goingConcern.filled,
      fileName,
      mapped,
      clearedSentence ? `${clearedSentence} ${advice}` : advice,
      true,
      goingConcern.placed,
    );
  }

  // Fills the small company form from mapped iXBRL accounts: the period, the copy, the profit and
  // loss account a full copy holds, both years' balance sheets, the fixed asset note, the employees,
  // the principal activity and the directors. Answers how many fields it filled.
  function fillSmallCompanyFormFromMapped(mapped) {
    const currentYear = foldBalanceSheetHeadings(mapped.balanceSheet.currentYear, SMALL_BALANCE_SHEET_LINES);
    const priorYear = foldBalanceSheetHeadings(mapped.balanceSheet.priorYear, SMALL_BALANCE_SHEET_LINES);
    let filled = 0;
    setField("periodStart", mapped.period.start);
    setField("periodEnd", mapped.period.end);
    filled += 2;
    setChecked(mapped.filleted ? "copyFilleted" : "copyFull", true);
    const profitAndLossFormat = mapped.profitAndLoss?.format === 2 ? 2 : 1;
    setChecked(profitAndLossFormat === 2 ? "profitAndLossFormat2" : "profitAndLossFormat1", true);
    if (mapped.profitAndLoss) {
      filled += setFigures("current", mapped.profitAndLoss.currentYear, SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat]);
    }
    filled += setFigures("current", currentYear, SMALL_BALANCE_SHEET_LINES);
    const hasPrior = Object.keys(priorYear).length > 0;
    if (hasPrior) {
      setChecked("includeComparatives", true);
      filled += setFigures("prior", priorYear, SMALL_BALANCE_SHEET_LINES);
      if (mapped.profitAndLoss && !mapped.filleted)
        filled += setFigures("prior", mapped.profitAndLoss.priorYear, SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat]);
    }
    const noteClasses = Object.entries(mapped.fixedAssetNote || {});
    if (noteClasses.length > 0) {
      setChecked("includeFixedAssetNote", true);
      noteClasses.forEach(([className, figures]) => {
        filled += setFigures("note" + upperFirst(className), figures, FIXED_ASSET_NOTE_LINES);
      });
    }
    if (typeof mapped.averageEmployees === "number") {
      setField("averageEmployees", String(mapped.averageEmployees));
      filled += 1;
    }
    if (mapped.principalActivity) {
      setField("principalActivity", mapped.principalActivity);
      filled += 1;
    }
    if (mapped.directors.length > 0) {
      setField("directors", mapped.directors.join("\n"));
      filled += 1;
    }
    if (mapped.signer) {
      setField("directorName", mapped.signer);
      filled += 1;
    }
    return filled;
  }

  async function fillSmallCompanyAccounts({ bundle, source, fileName }) {
    if (source.ixbrl) return fillSmallCompanyAccountsFromIxbrl({ bundle, source, fileName });
    let accounts;
    try {
      accounts = await bundle.smallCompanyAccountsFromBook(source.book, source.lines);
    } catch (error) {
      throw new Refusal(`${withoutFinalStop(error.message)}. Nothing filled.`);
    }
    return applySmallCompanyAccounts(accounts, fileName);
  }

  function withLinesLeftOutAtZero(balanceSheet) {
    return { ...Object.fromEntries(SMALL_LINES_LEFT_OUT_AT_ZERO.map((line) => [line, 0])), ...balanceSheet };
  }

  // Fills the small company form from the accounts a book derives, read here or sent in a link.
  function applySmallCompanyAccounts(accounts, fileName) {
    refuseOtherCompany(accounts, fileName);
    refuseOtherPeriod(accounts, fileName);
    let filled = 0;
    setField("periodStart", accounts.periodStart);
    setField("periodEnd", accounts.periodEnd);
    filled += 2;
    const profitAndLossFormat = chosenProfitAndLossFormat();
    const bookProfitAndLoss = profitAndLossFormat === 2 ? accounts.profitAndLossFormat2 : accounts.profitAndLoss;
    filled += setFigures("current", bookProfitAndLoss.currentYear, SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat]);
    filled += setFigures("current", withLinesLeftOutAtZero(accounts.balanceSheet.currentYear), SMALL_BALANCE_SHEET_LINES);
    const prior = fillSmallCompanyPriorYearFromBook(accounts, bookProfitAndLoss, profitAndLossFormat, fileName);
    filled += prior.filled;
    filled += setFigures("current", { deferredTaxCharge: accounts.deferredTaxCharge?.currentYear ?? 0 }, ["deferredTaxCharge"]);
    const noteClasses = Object.entries(accounts.fixedAssetNote || {});
    if (noteClasses.length > 0) {
      setChecked("includeFixedAssetNote", true);
      noteClasses.forEach(([className, figures]) => {
        filled += setFigures("note" + upperFirst(className), figures, FIXED_ASSET_NOTE_LINES);
      });
    }
    if (accounts.intangibleAssetNote) {
      setChecked("includeIntangibleAssetNote", true);
      filled += setFigures("intangibleNote", accounts.intangibleAssetNote, INTANGIBLE_ASSET_NOTE_LINES);
    }
    if (accounts.securedDebts?.length) {
      const list = document.getElementById("securedDebtRows");
      accounts.securedDebts.forEach((debt, index) => {
        const row = list.querySelectorAll(".repeated-row")[index] ?? window.accountsFormSections.addRepeatedRow(list);
        for (const [field, value] of [
          ["line", debt.line],
          ["amount", String(debt.amount)],
          ["security", debt.security],
        ]) {
          const box = row.querySelector(`[data-row-field="${field}"]`);
          box.value = value;
          box.dispatchEvent(new Event("input", { bubbles: true }));
        }
        filled += 3;
      });
    }
    if (accounts.dividends) {
      setField("dividendsDeclared", String(accounts.dividends.declared));
      filled += 1;
      if (accounts.dividends.unpaidAtPeriodEnd) {
        setField("dividendsUnpaid", String(accounts.dividends.unpaidAtPeriodEnd));
        filled += 1;
      }
    }
    setField("averageEmployees", String(accounts.averageNumberOfEmployees));
    filled += 1;
    if (accounts.directors.length > 0) {
      setField("directors", accounts.directors.join("\n"));
      filled += 1;
    }
    if (accounts.directorName) {
      setField("directorName", accounts.directorName);
      filled += 1;
    }
    return [
      siteText("widget.books-small-filled", "Filled {count} fields from {file} for the period {start} to {end}.", {
        count: filled,
        file: fileName,
        start: dayText(accounts.periodStart),
        end: dayText(accounts.periodEnd),
      }),
      prior.sentence,
      siteText(
        "widget.books-small-next",
        "Check the figures, add the principal activity, the accounting policies, the date approved and the statements, then preview.",
      ),
    ].join(" ");
  }

  // A prior-year field as the reader finds it in the form's table: its line's name, or for a sub-line
  // ("Of which, ..."), the line it is part of and its own name. A row heading that leads with its
  // format item keeps the plain label in data-line-label; a heading without one is named by its text.
  function priorFieldName(input) {
    const row = input.closest("tr");
    const heading = row?.querySelector("th");
    if (!heading) {
      const label = document.querySelector(`label[for="${input.id}"]`);
      return (label?.dataset.plainLabel ?? label?.textContent ?? input.id).trim();
    }
    const text = (cell) => (cell.dataset.lineLabel ?? cell.textContent).replace(/\s+/g, " ").trim();
    if (!heading.classList.contains("ledger__part")) return text(heading);
    let lineRow = row.previousElementSibling;
    while (lineRow && lineRow.querySelector("th")?.classList.contains("ledger__part")) lineRow = lineRow.previousElementSibling;
    const line = lineRow?.querySelector("th");
    const part = text(heading).replace(/^[^,]+,\s*/, "");
    return line ? siteText("widget.books-line-part", "{line}, of which {part}", { line: text(line), part }) : text(heading);
  }

  // The prior year of the small company form from the book, when the form shows one: the balance
  // sheet from the book's opening balances, and the profit and loss account where the book holds it.
  // Answers how many fields it filled and the sentence that names the prior-year fields left for the
  // reader to type.
  function fillSmallCompanyPriorYearFromBook(accounts, bookProfitAndLoss, profitAndLossFormat, fileName) {
    if (!document.getElementById("includeComparatives")?.checked) {
      return {
        filled: 0,
        sentence: siteText(
          "widget.books-small-first-accounts",
          "These are the company's first accounts, so there is no prior year to fill.",
        ),
      };
    }
    if (keepsPriorYear(accounts)) return { filled: 0, sentence: noPriorYearSentence(fileName) };
    const balanceSheet = accounts.balanceSheet.priorYear ? withLinesLeftOutAtZero(accounts.balanceSheet.priorYear) : {};
    const profitAndLoss = bookProfitAndLoss.priorYear ?? {};
    // The count is not one of the lines the book is expected to give, so it is named only where one went.
    const employees = document.getElementById("averageEmployeesPriorYear");
    const heldEmployees = Boolean(employees) && holdsFigure(employees);
    const typed = emptyPriorYear();
    const priorEmployeesFilled = fillPriorEmployees(accounts.priorAverageNumberOfEmployees);
    const filled =
      setFigures("prior", balanceSheet, SMALL_BALANCE_SHEET_LINES) +
      setFigures("prior", profitAndLoss, SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat]) +
      setFigures("prior", { deferredTaxCharge: accounts.deferredTaxCharge?.priorYear ?? 0 }, ["deferredTaxCharge"]) +
      priorEmployeesFilled;
    markPriorYearLoaded(fileName);
    const filleted = document.getElementById("copyFilleted")?.checked;
    const unsourced = [
      ...SMALL_BALANCE_SHEET_LINES.filter((name) => typeof balanceSheet[name] !== "number"),
      ...(filleted ? [] : SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat].filter((name) => typeof profitAndLoss[name] !== "number")),
    ]
      .map((name) => document.getElementById("prior" + upperFirst(name)))
      .filter(Boolean);
    if (heldEmployees && priorEmployeesFilled === 0) unsourced.push(employees);
    const filledSentence =
      Object.keys(balanceSheet).length > 0
        ? siteText("widget.books-small-prior-filled", "The prior year's balance sheet is filled from the book's opening balances.")
        : "";
    const typeSentence =
      unsourced.length > 0
        ? siteText("widget.books-small-prior-type-lines", "The book holds no prior-year figure for these, so type them: {fields}.", {
            fields: unsourced.map(priorFieldName).join("; "),
          })
        : "";
    const sourceSentence = Object.keys(profitAndLoss).length > 0 ? bookPriorYearSentence(accounts.priorYearSource) : "";
    return {
      filled,
      sentence: [filledSentence, sourceSentence, typeSentence, clearedPriorSentence(typed)].filter(Boolean).join(" "),
    };
  }

  const HANDOFF_KEY = "booksHandoff";
  const MAX_HANDOFF_TEXT = 200;
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const TAX_YEAR = /^\d{4}-\d{2}$/;
  const FIGURE_NAME = /^[A-Za-z][A-Za-z0-9]*$/;

  class HandoffProblem extends Error {}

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
      if (!isKnownName(name)) throw new HandoffProblem(`${label} names ${JSON.stringify(name.slice(0, 40))}, which the form does not have`);
      if (typeof figure !== "number" || !Number.isFinite(figure)) throw new HandoffProblem(`${label} ${name} is not a number`);
      copy[name] = figure;
    });
    return copy;
  }

  function parseVatHandoff(period, figures) {
    const periodStart = requireDate(period.periodStart, "the period start");
    const periodEnd = requireDate(period.periodEnd, "the period end");
    const boxes = requireFigures(figures, "the VAT figures", (name) => VAT_BOX_FIELDS.includes(name));
    VAT_BOX_FIELDS.forEach((name) => {
      if (!(name in boxes)) throw new HandoffProblem(`the VAT figures carry no ${name}`);
    });
    return { period: { periodStart, periodEnd }, figures: boxes };
  }

  function parseQuarterlyHandoff(period, figures) {
    const { ITEMISED_FIELDS } = window.selfEmploymentExpenses;
    const itemisedIds = ITEMISED_FIELDS.map((field) => field.id);
    if (!isPlainObject(figures)) throw new HandoffProblem("the quarterly figures are missing");
    return {
      period: {
        taxYear: requireTaxYear(period.taxYear, "the tax year"),
        periodStartDate: requireDate(period.periodStartDate, "the period start date"),
        periodEndDate: requireDate(period.periodEndDate, "the period end date"),
      },
      figures: {
        periodIncome: requireFigures(figures.periodIncome, "the income figures", (name) => name === "turnover" || name === "other"),
        periodExpenses: requireFigures(figures.periodExpenses, "the expense figures", (name) => itemisedIds.includes(name)),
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
            throw new HandoffProblem(`${label} name ${JSON.stringify(name.slice(0, 40))}, which is not a figure name`);
          return [name, requireFiguresTree(entry, label, depth + 1)];
        }),
      );
    }
    throw new HandoffProblem(`${label} hold something that is not a figure`);
  }

  // The figures of a company's accounts or Company Tax Return, for the period the link names.
  function parseCompanyFiguresHandoff(period, figures, required) {
    const periodStart = requireDate(period.periodStart, "the period start");
    const periodEnd = requireDate(period.periodEnd, "the period end");
    if (!isPlainObject(figures)) throw new HandoffProblem("the figures are missing");
    const copy = requireFiguresTree(figures, "the figures");
    if (copy.periodStart !== periodStart || copy.periodEnd !== periodEnd) {
      throw new HandoffProblem("the figures are for another period than the link names");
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
    "ct600": (period, figures) => parseCompanyFiguresHandoff(period, figures, ["profitAndLoss"]),
    "micro-entity-accounts": (period, figures) =>
      parseCompanyFiguresHandoff(period, figures, ["profitAndLoss", "balanceSheet.currentYear", "balanceSheet.priorYear"]),
    "small-company-accounts": (period, figures) =>
      parseCompanyFiguresHandoff(period, figures, [
        "profitAndLoss.currentYear",
        "profitAndLossFormat2.currentYear",
        "balanceSheet.currentYear",
      ]),
  };

  // The forms that name a company: figures sent to one fill once the company is looked up.
  const COMPANY_KINDS = new Set(["ct600", "micro-entity-accounts", "small-company-accounts"]);

  // The fill route a hand-off names: an assistant's form link says "mcp-link", diya-gl.co.uk's summary
  // entry "summary-entry"; a hand-off from a DIYA-GL book page names none.
  const HANDOFF_ROUTES = ["diya-gl-book", "summary-entry", "mcp-link"];
  function handoffRoute(route) {
    if (route === undefined) return "diya-gl-book";
    if (!HANDOFF_ROUTES.includes(route))
      throw new HandoffProblem(`the route ${JSON.stringify(String(route).slice(0, 40))} is not one this site knows`);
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
      throw new HandoffProblem(`the kind of filing ${JSON.stringify(String(parsed.kind).slice(0, 40))} is not one this site fills`);
    if (!isPlainObject(parsed.period)) throw new HandoffProblem("the period is missing");
    return {
      kind: parsed.kind,
      sourceFileName: requireText(parsed.sourceFileName, "the source file name"),
      packageVersion: requireText(parsed.packageVersion, "the package version"),
      route: handoffRoute(parsed.route),
      sample: SAMPLE_MARKER in parsed && parsed[SAMPLE_MARKER] !== null,
      carried: { bookId: parsed.bookId, product: parsed.product, bookDeflated: parsed.bookDeflated },
      ...parser(parsed.period, parsed.figures),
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

  function applyQuarterlyHandoff(handoff) {
    const { taxYear, periodStartDate, periodEndDate } = handoff.period;
    setField("taxYear", taxYear);
    setField("periodStartDate", periodStartDate);
    setField("periodEndDate", periodEndDate);
    return applyQuarterlyFigures(handoff.figures, handoff.sourceFileName, periodEndDate);
  }

  function applyAnnualHandoff(handoff, hooks) {
    const formTaxYear = hooks.taxYear();
    if (formTaxYear !== handoff.period.taxYear) {
      throw new Refusal(`${handoff.sourceFileName} is for ${handoff.period.taxYear}; this form is for ${formTaxYear}. Nothing imported.`);
    }
    return applyAnnualFigures({ taxYear: handoff.period.taxYear, ...handoff.figures }, handoff.sourceFileName, hooks);
  }

  // JSON that is the figures file and not a book: null when it is anything else, so the book reader answers.
  function parseCt600Figures(text) {
    try {
      const parsed = JSON.parse(text);
      return isPlainObject(parsed) && parsed.kind === "ct600" ? parsed : null;
    } catch {
      return null;
    }
  }

  const FILLERS = {
    "vat": { fill: fillVat, applyHandoff: applyVatHandoff, watched: ["periodStart", "periodEnd"] },
    "itsa-quarterly": { fill: fillItsaQuarterly, applyHandoff: applyQuarterlyHandoff, watched: ["taxYear", "periodEndDate"] },
    "itsa-annual": { fill: fillItsaAnnual, applyHandoff: applyAnnualHandoff, watched: [] },
    "uk-property-period": { fill: fillUkPropertyPeriod, watched: ["fromDate", "toDate"] },
    "uk-property-annual": { fill: fillUkPropertyAnnual, watched: [] },
    "itsa-cis": { fill: fillItsaCis, watched: [] },
    "ct600": {
      fill: fillCt600,
      applyHandoff: (handoff, hooks) => applyCt600Figures({ figures: handoff.figures }, handoff.sourceFileName, hooks),
      watched: [],
    },
    "micro-entity-accounts": {
      fill: fillMicroEntityAccounts,
      applyHandoff: (handoff) => applyMicroEntityAccounts(handoff.figures, handoff.sourceFileName),
      watched: [],
    },
    "small-company-accounts": {
      fill: fillSmallCompanyAccounts,
      applyHandoff: (handoff) => applySmallCompanyAccounts(handoff.figures, handoff.sourceFileName),
      watched: [],
    },
  };

  const FILED_RECEIPT_KINDS = {
    "company-tax-return": () => siteText("widget.books-filed-kind-ct600", "Company Tax Return"),
    "companies-house-accounts": () => siteText("widget.books-filed-kind-accounts", "Accounts filed at Companies House"),
  };

  function dayText(isoDate) {
    return window.longDate.dayText(isoDate);
  }

  function filedReceiptLabel(receipt) {
    return siteText("widget.books-filed-option", "{kind}, {start} to {end}, filed {date}", {
      kind: FILED_RECEIPT_KINDS[receipt.kind](),
      start: dayText(receipt.periodStart),
      end: dayText(receipt.periodEnd),
      date: dayText(receipt.timestamp),
    });
  }

  // How the status line names the filing the figures came from.
  function filedReceiptName(receipt) {
    const dates = { start: dayText(receipt.periodStart), end: dayText(receipt.periodEnd) };
    return receipt.kind === "company-tax-return"
      ? siteText("widget.books-filed-name-ct600", "your Company Tax Return for {start} to {end}", dates)
      : siteText("widget.books-filed-name-accounts", "your accounts filed at Companies House for {start} to {end}", dates);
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
    const statusLine = element("p", {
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
    section.append(heading, hint, dropZone, savedBooks, filedReceipts, fileInput, statusLine, unplacedFacts);
    container.replaceChildren(section);
    if (kind === "vat") {
      const ownPage = { setField, figureText, loadBundle, recordFill: recordVatFill };
      import("../lib/vat-own-spreadsheet.js")
        .then((own) => own.mountOwnSpreadsheet(section, ownPage))
        .catch((error) => console.error("The own spreadsheet reader did not load", error));
    }

    let loaded = null;
    let working = false;

    // A status is text, or text with the names of the facts a document holds that the form has no field for.
    function say(status) {
      const { text, unplaced = [] } = typeof status === "string" ? { text: status } : status;
      statusLine.textContent = text;
      unplacedList.replaceChildren(...unplaced.map((name) => element("li", {}, name)));
      unplacedFacts.open = false;
      unplacedFacts.hidden = unplaced.length === 0;
    }

    // Every book the card reads (chosen, dropped, from Google Drive or saved in the account) fills from here.
    async function fillFromLoaded() {
      const book = loaded.source.book;
      if (book && SAMPLE_MARKER in book && book[SAMPLE_MARKER] !== null && !(await inSyntheticMode())) {
        const { fileName } = loaded;
        loaded = null;
        throw new Refusal(sampleBookRefusal(fileName));
      }
      const bundle = await loadBundle();
      return filler.fill({ bundle, ...loaded, hooks: options });
    }

    async function refill() {
      if (!loaded || working) return;
      working = true;
      try {
        say(await fillFromLoaded());
      } catch (error) {
        say(
          error instanceof Refusal
            ? error.message
            : siteText("widget.books-could-not-fill", "Could not fill from {file}: {reason}.", {
                file: loaded.fileName,
                reason: withoutFinalStop(error.message),
              }),
        );
      } finally {
        working = false;
      }
    }

    // Several files, or one zip, of iXBRL documents are one set. The reader refuses a set that mixes
    // companies, periods or facts, and the refusal shows as one failure message.
    async function readSet(bundle, files) {
      const documents = await Promise.all(
        files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })),
      );
      let read;
      try {
        read = await bundle.readBookSources(documents);
      } catch (error) {
        if (error && error.name === "IxbrlError") throw refusedSet(error);
        throw error;
      }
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
        if (read.figures) {
          say(applyAnnualFigures(read.figures, file.name, options));
        } else if (read.ct600Figures) {
          say(await applyCt600Figures(read.ct600Figures, file.name, options));
        } else {
          loaded = { source: read.source, fileName: file.name, fileSha256: await (await loadVatFill()).sha256OfOne(files) };
          say(await fillFromLoaded());
        }
      } catch (error) {
        say(
          error instanceof Refusal
            ? error.message
            : siteText("widget.books-could-not-import", "Could not import {file}: {reason}.", {
                file: file.name,
                reason: withoutFinalStop(error.message),
              }),
        );
      } finally {
        working = false;
        fileInput.value = "";
      }
    }

    // Figures a DIYA-GL page or an assistant's link sent: kept through sign-in in sessionStorage,
    // filled once the customer is signed in (and, on a company's form, once the company is looked
    // up), and dropped from storage once used or refused.
    async function applyPendingHandoff() {
      const stored = sessionStorage.getItem(HANDOFF_KEY);
      if (!stored) return;
      let handoff;
      try {
        const keptFragment = JSON.parse(stored);
        if (keptFragment.problem) throw new HandoffProblem(keptFragment.problem);
        handoff = parseHandoff(keptFragment.text);
      } catch (error) {
        if (!(error instanceof HandoffProblem)) throw error;
        sessionStorage.removeItem(HANDOFF_KEY);
        say(
          siteText(
            "widget.books-handoff-unusable",
            "The figures sent from your DIYA-GL book could not be used: {reason}. Nothing filled.",
            {
              reason: error.message,
            },
          ),
        );
        return;
      }
      if (handoff.kind !== kind) return;
      if (!localStorage.getItem("cognitoIdToken")) {
        say(
          siteText("widget.books-handoff-sign-in", "Sign in and the figures from {file} fill this form.", { file: handoff.sourceFileName }),
        );
        return;
      }
      if (handoff.sample && !(await inSyntheticMode())) {
        sessionStorage.removeItem(HANDOFF_KEY);
        say(sampleBookRefusal(handoff.sourceFileName));
        return;
      }
      if (kind === "itsa-annual" && !options.taxYear()) {
        say(`Load the annual submission for ${handoff.period.taxYear} and the figures from ${handoff.sourceFileName} fill the form.`);
        return;
      }
      if (COMPANY_KINDS.has(kind) && !(document.getElementById("formCompanyNumber")?.textContent || "").trim()) {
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
      try {
        say(await filler.applyHandoff(handoff, options));
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        say(error.message);
      } finally {
        sessionStorage.removeItem(HANDOFF_KEY);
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
        say(
          error instanceof Refusal
            ? error.message
            : siteText("widget.books-saved-failed", "Could not use the saved book: {reason}.", { reason: withoutFinalStop(error.message) }),
        );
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
        const clientQuery = clientId ? `clientId=${encodeURIComponent(clientId)}&` : "";
        const url = `/api/v1/hmrc/receipt?${clientQuery}receiptKind=${FILLING_RECEIPT_KIND_LIST}`;
        const response = await window.fetchWithIdToken(url, {});
        if (request !== filedReceiptsRequest || !response.ok) return null;
        const body = await response.json();
        const { receiptsForForm } = await import("../lib/filed-receipts.js");
        if (request !== filedReceiptsRequest) return null;
        filedReceiptsListed = receiptsForForm(body.receipts, {
          companyNumber,
          periodStart: fieldValue("periodStart"),
          periodEnd: fieldValue("periodEnd"),
        });
        for (const receipt of filedReceiptsListed) {
          filedReceiptsSelect.append(element("option", { value: receipt.name }, filedReceiptLabel(receipt)));
        }
        filedReceipts.hidden = filedReceiptsListed.length === 0;
        return body.receipts;
      } catch (error) {
        console.warn("Could not list the filings for this company:", error);
        return null;
      }
    }

    async function useFiledReceipt() {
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
        const { filedAccountsDocumentOf, filedBoxesOf } = await import("../lib/filed-receipts.js");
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
        const filledBoxes = applyFormEntries(formEntriesFromFiledBoxes(boxes));
        const boxesSentence = siteText("widget.books-filed-boxes", "The return's own answers as filed fill {count}.", {
          count: fieldCount(filledBoxes),
        });
        say(typeof status === "string" ? `${status} ${boxesSentence}` : { ...status, text: `${status.text} ${boxesSentence}` });
      } catch (error) {
        say(
          error instanceof Refusal
            ? error.message
            : siteText("widget.books-filed-failed", "Could not fill from {file}: {reason}.", {
                file: fileName,
                reason: withoutFinalStop(error.message),
              }),
        );
      } finally {
        working = false;
      }
    }
    filedReceiptsUse.addEventListener("click", useFiledReceipt);
    // A period typed after the lookup narrows the list to the filings of that period.
    for (const id of ["periodStart", "periodEnd"]) {
      document.getElementById(id)?.addEventListener("change", () => {
        if (filedReceiptsFor && !working) listFiledReceipts(filedReceiptsFor.companyNumber, filedReceiptsFor.clientId);
      });
    }

    mountedCard = { applyPendingHandoff, listSavedBooks, listFiledReceipts };
    const arrived = storedHandoff();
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
    parseHandoff,
    applyPendingHandoff,
    showSavedBooksFor,
    showFilingsFor,
    emptyPriorYear,
    showClearedPriorYear,
    fillMicroEntityFormFromMapped,
    fillSmallCompanyFormFromMapped,
    loadBundle,
    withoutNilFigures,
  };
})();
