// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-accounts-fill.js
// Fills the micro-entity and the small company accounts forms from the accounts that a DIYA-GL book derives. `page` holds
// the card's helpers (widgets/books-import.js) and the lines of each form.

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/** Fills the micro-entity form from the accounts a book derives, read by the card or sent in a link. */
export function microEntityFill(page, accounts, fileName, size) {
  let filled = 0;
  page.setField("periodStart", accounts.periodStart);
  page.setField("periodEnd", accounts.periodEnd);
  filled += 2;
  filled += page.setFigures("current", accounts.balanceSheet.currentYear, page.MICRO_BALANCE_SHEET_LINES);
  const keepsPrior = window.priorYearColumn.keepsPriorYear(accounts);
  let clearedSentence = "";
  if (!keepsPrior) {
    const typed = window.priorYearColumn.emptyPriorYear();
    filled += page.setFigures("prior", accounts.balanceSheet.priorYear, page.MICRO_BALANCE_SHEET_LINES);
    filled += page.fillPriorEmployees(accounts.priorAverageNumberOfEmployees);
    window.priorYearColumn.markPriorYearLoaded(fileName);
    clearedSentence = window.priorYearColumn.clearedPriorSentence(typed);
  }
  page.setField("averageEmployees", String(accounts.averageNumberOfEmployees));
  filled += 1;
  if (accounts.directorName) {
    page.setField("directorName", accounts.directorName);
    filled += 1;
  }
  const dormant = page.showsNoActivity(accounts);
  if (dormant) page.setChecked("dormant", true);
  const tradingText = document.getElementById("dormant")?.checked
    ? siteText(
        "ch.books-dormant-trading",
        "The dormant box is ticked, and the book shows entries in the year. Was the company dormant? If not, untick the box.",
      )
    : "";
  const dormantText = dormant
    ? siteText(
        "ch.books-dormant",
        "The book shows no turnover, no costs and no change in reserves, so the dormant box is ticked: confirm the company was dormant, then choose its trading history, share class and nominal value.",
      )
    : tradingText;
  const filledText = siteText("ch.books-filled-micro", "Filled {fields} from {file} for the period {start} to {end}.", {
    fields: page.fieldCount(filled),
    file: fileName,
    start: page.dayText(accounts.periodStart),
    end: page.dayText(accounts.periodEnd),
  });
  const overMicro = size === "micro" ? "" : page.overMicroFileText(fileName);
  const priorSentences = [
    window.priorYearColumn.bookPriorYearSentence(accounts.priorYearSource),
    keepsPrior ? window.priorYearColumn.noPriorYearSentence(fileName) : "",
    clearedSentence,
  ].filter(Boolean);
  return { text: [filledText, overMicro, dormantText, ...priorSentences].filter(Boolean).join(" "), next: page.microAdvice() };
}

function withLinesLeftOutAtZero(page, balanceSheet) {
  return { ...Object.fromEntries(page.SMALL_LINES_LEFT_OUT_AT_ZERO.map((line) => [line, 0])), ...balanceSheet };
}

/** Fills the small company form from the accounts a book derives, read by the card or sent in a link. */
export function smallCompanyFill(page, accounts, fileName) {
  let filled = 0;
  page.setField("periodStart", accounts.periodStart);
  page.setField("periodEnd", accounts.periodEnd);
  filled += 2;
  const profitAndLossFormat = page.chosenProfitAndLossFormat();
  const bookProfitAndLoss = profitAndLossFormat === 2 ? accounts.profitAndLossFormat2 : accounts.profitAndLoss;
  filled += page.setFigures("current", bookProfitAndLoss.currentYear, page.SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat]);
  filled += page.setFigures("current", withLinesLeftOutAtZero(page, accounts.balanceSheet.currentYear), page.SMALL_BALANCE_SHEET_LINES);
  const prior = fillSmallCompanyPriorYearFromBook(page, accounts, bookProfitAndLoss, profitAndLossFormat, fileName);
  filled += prior.filled;
  filled += page.setFigures("current", { deferredTaxCharge: accounts.deferredTaxCharge?.currentYear ?? 0 }, ["deferredTaxCharge"]);
  const noteClasses = Object.entries(accounts.fixedAssetNote || {});
  if (noteClasses.length > 0) {
    page.setChecked("includeFixedAssetNote", true);
    noteClasses.forEach(([className, figures]) => {
      filled += page.setFigures("note" + page.upperFirst(className), figures, page.FIXED_ASSET_NOTE_LINES);
    });
  }
  if (accounts.intangibleAssetNote) {
    page.setChecked("includeIntangibleAssetNote", true);
    filled += page.setFigures("intangibleNote", accounts.intangibleAssetNote, page.INTANGIBLE_ASSET_NOTE_LINES);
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
    page.setField("dividendsDeclared", String(accounts.dividends.declared));
    filled += 1;
    if (accounts.dividends.unpaidAtPeriodEnd) {
      page.setField("dividendsUnpaid", String(accounts.dividends.unpaidAtPeriodEnd));
      filled += 1;
    }
  }
  page.setField("averageEmployees", String(accounts.averageNumberOfEmployees));
  filled += 1;
  if (accounts.directors.length > 0) {
    page.setField("directors", accounts.directors.join("\n"));
    filled += 1;
  }
  if (accounts.directorName) {
    page.setField("directorName", accounts.directorName);
    filled += 1;
  }
  const filledText = siteText("widget.books-small-filled", "Filled {count} fields from {file} for the period {start} to {end}.", {
    count: filled,
    file: fileName,
    start: page.dayText(accounts.periodStart),
    end: page.dayText(accounts.periodEnd),
  });
  const next = siteText(
    "widget.books-small-next",
    "Check the figures, add the principal activity, the accounting policies, the date approved, the going concern answer and the statements, then preview.",
  );
  return { text: `${filledText} ${prior.sentence}`, toType: prior.toType, next };
}

// The prior year of the small company form from the book, when the form shows one: the balance
// sheet from the book's opening balances, and the profit and loss account where the book holds it.
// Answers how many fields it filled, the sentence about it and the prior-year fields left for the reader to type.
function fillSmallCompanyPriorYearFromBook(page, accounts, bookProfitAndLoss, profitAndLossFormat, fileName) {
  if (!document.getElementById("includeComparatives")?.checked) {
    return {
      filled: 0,
      sentence: siteText("widget.books-small-first-accounts", "These are the company's first accounts, so there is no prior year to fill."),
    };
  }
  if (window.priorYearColumn.keepsPriorYear(accounts)) return { filled: 0, sentence: window.priorYearColumn.noPriorYearSentence(fileName) };
  const balanceSheet = accounts.balanceSheet.priorYear ? withLinesLeftOutAtZero(page, accounts.balanceSheet.priorYear) : {};
  const profitAndLoss = bookProfitAndLoss.priorYear ?? {};
  // The count is not one of the lines the book is expected to give, so it is named only where one went.
  const employees = document.getElementById("averageEmployeesPriorYear");
  const heldEmployees = Boolean(employees) && window.priorYearColumn.holdsFigure(employees);
  const typed = window.priorYearColumn.emptyPriorYear();
  const priorEmployeesFilled = page.fillPriorEmployees(accounts.priorAverageNumberOfEmployees);
  const filled =
    page.setFigures("prior", balanceSheet, page.SMALL_BALANCE_SHEET_LINES) +
    page.setFigures("prior", profitAndLoss, page.SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat]) +
    page.setFigures("prior", { deferredTaxCharge: accounts.deferredTaxCharge?.priorYear ?? 0 }, ["deferredTaxCharge"]) +
    priorEmployeesFilled;
  window.priorYearColumn.markPriorYearLoaded(fileName);
  const filleted = document.getElementById("copyFilleted")?.checked;
  const unsourced = [
    ...page.SMALL_BALANCE_SHEET_LINES.filter((name) => typeof balanceSheet[name] !== "number"),
    ...(filleted ? [] : page.SMALL_PROFIT_AND_LOSS_LINES[profitAndLossFormat].filter((name) => typeof profitAndLoss[name] !== "number")),
  ]
    .map((name) => document.getElementById("prior" + page.upperFirst(name)))
    .filter(Boolean);
  if (heldEmployees && priorEmployeesFilled === 0) unsourced.push(employees);
  const filledSentence =
    Object.keys(balanceSheet).length > 0
      ? siteText("widget.books-small-prior-filled", "The prior year's balance sheet is filled from the book's opening balances.")
      : "";
  const typeSentence =
    unsourced.length > 0
      ? siteText("widget.books-small-prior-type-these", "The book holds no prior-year figure for these, so type them:")
      : "";
  const sourceSentence =
    Object.keys(profitAndLoss).length > 0 ? window.priorYearColumn.bookPriorYearSentence(accounts.priorYearSource) : "";
  return {
    filled,
    sentence: [filledSentence, sourceSentence, window.priorYearColumn.clearedPriorSentence(typed), typeSentence].filter(Boolean).join(" "),
    toType: unsourced.map(window.priorYearColumn.priorFieldName),
  };
}
