// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-books-fill.js
// The part of the "Fill from your records" card (widgets/books-import.js) that fills the three company forms: the Company Tax
// Return, the micro-entity accounts and the small company accounts, each from a DIYA-GL book, from the figures of a link
// and from an iXBRL accounts document.

import { foldBalanceSheetHeadings } from "./balance-sheet-headings.js";
import * as companySizes from "./company-size.js";
import { clearTaxDifferences, showTaxDifferences } from "./company-tax-differences.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/**
 * The fills of the company forms.
 * @param {object} card - the card's own helpers and its Refusal, the error whose message the card shows
 */
export function companyFills(card) {
  const {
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
  } = card;

  async function fillCt600({ bundle, source, fileName, hooks }) {
    if (source.ixbrl) return fillCt600FromIxbrl({ bundle, source, fileName, hooks });
    const derive = (answers) => bundle.companyFormFiguresFromBook(source.book, source.lines, answers);
    let derived;
    try {
      derived = await derive();
    } catch (error) {
      throw noAccounts(error);
    }
    const { figures, accounts, microAccounts, workbookDifferences } = derived;
    refuseEmptyBook(accounts, fileName);
    refuseLargerCompany(companySizes.sizeOfBookCompany(microAccounts), fileName, "ct600");
    await refuseOtherCompany(accounts, fileName, source.kind);
    await refuseRefunds(derived);
    const { formEntriesFromBook, applyFormEntries } = await import("./ct600-fields.js");
    const { associatedCompaniesText } = await loadFormFill();
    const entriesOf = (from) => formEntriesFromBook(from.figures, from.accounts, from.microAccounts);
    const { result: filled, keptSentence } = await loadIntoForm("ct600", { fileName, wholeBook: true }, () =>
      applyFormEntries(entriesOf(derived)),
    );
    showTaxDifferences(workbookDifferences);
    hooks.onFilled(figures.workingSheet, taxFollower({ derive, derived, entriesOf, fileName, applyFormEntries }));
    const filledText = siteText("ch.books-filled-ct-book", "Filled {fields} from {file} for the period {start} to {end}.", {
      fields: fieldCount(filled),
      file: fileName,
      start: dayText(accounts.periodStart),
      end: dayText(accounts.periodEnd),
    });
    const next = siteText(
      "ch.books-ct-next",
      "Check the figures, add the UTR, the going concern answer, the statements and the declaration, then preview.",
    );
    return { text: [filledText, associatedCompaniesText(figures), keptSentence].filter(Boolean).join(" "), next };
  }

  // Works the book's tax again when the person gives an answer that the book does not hold: the number of associated
  // companies in each accounting period, the losses of earlier years, or how much of each period's loss is claimed. Only a
  // field that still holds what the book gave it takes the new figure. While the form's dates make another number of
  // accounting periods than the book's, its answers are for other periods and the book's tax stays.
  function taxFollower({ derive, derived, entriesOf, fileName, applyFormEntries }) {
    let shown = new Map(entriesOf(derived));
    let latest = 0;
    const periods = derived.figures.accountingPeriods ?? [derived.figures];
    let worked = JSON.stringify({
      associatedCompanies: periods.map(({ associatedCompanies = 0 }) => associatedCompanies),
      lossesBroughtForward: 0,
      claimLossAgainstTotalProfits: periods.map(() => 0),
    });
    return async (answers, isCurrent) => {
      const turn = ++latest;
      if (answers.associatedCompanies.length !== periods.length || JSON.stringify(answers) === worked) return null;
      const next = await derive(answers);
      if (turn !== latest || !isCurrent()) return null;
      worked = JSON.stringify(answers);
      const entries = new Map(entriesOf(next));
      const changed = Array.from(entries).filter(([id, value]) => value !== shown.get(id) && fieldValue(id) === shown.get(id));
      const { loadIntoForm: load } = await loadFormFill();
      await load("ct600", { fileName, wholeBook: false, addsToLast: true }, () => applyFormEntries(changed));
      shown = entries;
      showTaxDifferences(next.workbookDifferences);
      return { workingSheet: next.figures.workingSheet };
    };
  }

  // The figures file is derive_company_tax_return's answer: { kind: "ct600", sourceFileName, packageVersion, period, figures,
  // workbookDifferences }.
  async function applyCt600Figures(parsed, fileName, hooks) {
    if (!window.handoffArrival.isPlainObject(parsed.figures) || !parsed.figures.periodStart || !parsed.figures.periodEnd) {
      throw new Refusal(
        siteText("widget.books-figures-no-period", "{file} names no period in its figures. Nothing filled.", { file: fileName }),
      );
    }
    await refuseOtherCompany(parsed.figures, fileName);
    await refuseRefunds(parsed);
    const { formEntriesFromFigures, applyFormEntries } = await import("./ct600-fields.js");
    const { result: filled } = await loadIntoForm("ct600", { fileName, wholeBook: false }, () =>
      applyFormEntries(formEntriesFromFigures(parsed.figures)),
    );
    showTaxDifferences(parsed.workbookDifferences);
    hooks.onFilled(parsed.figures.workingSheet);
    return siteText(
      "ch.books-filled-ct-figures",
      "Filled {fields} from {file} for the period {start} to {end}. The file carries the profit and loss account only: fill the balance sheet and the rest of the accounts, then preview.",
      { fields: fieldCount(filled), file: fileName, start: dayText(parsed.figures.periodStart), end: dayText(parsed.figures.periodEnd) },
    );
  }

  // Each company form names the company the customer looked up. A source for another company fills nothing,
  // and one that gives no company number fills nothing until the person says that it is this company's.
  async function refuseOtherCompany({ companyNumber, companyName }, fileName, fileKind) {
    const form = (document.getElementById("formCompanyNumber")?.textContent || "").trim().toUpperCase();
    const book = String(companyNumber || "")
      .trim()
      .toUpperCase();
    if (!form || form === book) return;
    if (!book) {
      const { bookIsFormCompanys } = await import("./book-company-question.js");
      const formCompany = document.getElementById("formCompanyName")?.textContent ?? "";
      const names = { fileName, fileKind, bookCompany: companyName, formCompany, formNumber: form };
      if (await bookIsFormCompanys(document.getElementById("booksImportStatus"), names)) return;
      throw new Refusal(
        siteText("widget.books-company-not-this", "{file} is not for the company on this form. Nothing filled.", {
          file: fileName,
        }),
      );
    }
    throw new Refusal(
      siteText("widget.books-other-company", "{file} is for company {book}; this form is for company {form}. Nothing filled.", {
        file: fileName,
        book,
        form,
      }),
    );
  }

  // An entry on the side of a refund is counted as a sale or a purchase, so the person says that it is one first.
  async function refuseRefunds({ sideUnclear = [], sideUnclearCount }) {
    if (sideUnclear.length === 0) return;
    const { noneIsARefund } = await import("./book-side-question.js");
    const entries = { lines: sideUnclear, count: sideUnclearCount, dayText };
    if (await noneIsARefund(document.getElementById("booksImportStatus"), entries)) return;
    throw new Refusal(
      siteText(
        "vat.side-unclear-record",
        "Enter each refund in your records as a credit note, then load your records again. Nothing filled.",
      ),
    );
  }

  // The preview asks for the going concern answer, which a book does not hold and a document can.
  const goingConcernAnswered = () => Boolean(document.querySelector('input[name="goingConcernBasis"]:checked'));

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

  // Submit files the accounts of a micro-entity or a small company, so a book of a larger company fills nothing.
  function refuseLargerCompany(size, fileName, kind) {
    if (size === "larger") throw new Refusal(companySizes.largerCompanyText(fileName, kind));
  }

  function showsNoActivity(accounts) {
    const { turnover, costs, profit } = accounts.profitAndLoss;
    const { currentYear, priorYear } = accounts.balanceSheet;
    return turnover === 0 && costs === 0 && profit === 0 && currentYear.profitAndLossAccount === priorYear.profitAndLossAccount;
  }

  // A book with no entry gives nothing but zeros. The micro-entity form asks whether its company was dormant.
  function refuseEmptyBook(accounts, fileName) {
    const { profitAndLoss, balanceSheet } = accounts;
    const years = [profitAndLoss.currentYear, balanceSheet.currentYear, balanceSheet.priorYear ?? {}];
    if (years.some((year) => Object.values(year).some((figure) => figure !== 0))) return;
    throw new Refusal(
      siteText("ch.books-empty", "{file} has no entries for the period {start} to {end}. Nothing filled.", {
        file: fileName,
        start: dayText(accounts.periodStart),
        end: dayText(accounts.periodEnd),
      }),
    );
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
      throw noAccounts(error);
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
        next: { label: siteText("widget.books-choose-again", "Choose the files again"), href: window.location.pathname },
      };
      window.showFailure(failure, siteText("widget.books-set-unread", "Could not read the accounts files"));
    }
    return noAccounts(error);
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

  // The CT600 form takes either regime from the document, and holds a period only once the customer or an earlier file has set it.
  async function fillCt600FromIxbrl({ bundle, source, fileName, hooks }) {
    const expectedPeriod = {};
    const heldStart = (document.getElementById("periodStart")?.value || "").trim();
    const heldEnd = (document.getElementById("periodEnd")?.value || "").trim();
    if (heldStart) expectedPeriod.periodStart = heldStart;
    if (heldEnd) expectedPeriod.periodEnd = heldEnd;
    const mapped = await mapIxbrlForPage(bundle, source.ixbrl, "any", expectedPeriod);
    const { formEntriesFromIxbrl, applyFormEntries } = await import("./ct600-fields.js");
    const { result: filled } = await loadIntoForm("ct600", { fileName, wholeBook: false }, () =>
      applyFormEntries(formEntriesFromIxbrl(mapped)),
    );
    hooks.onFilled(undefined);
    return ixbrlStatus(
      filled,
      fileName,
      mapped,
      siteText(
        "ch.books-advice-ct",
        "Check the figures, add the UTR, the going concern answer, the statements and the declaration, then preview.",
      ),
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

  function microAdvice() {
    return goingConcernAnswered()
      ? siteText("ch.books-advice-micro", "Check the figures, add the date approved and the statements, then preview.")
      : siteText(
          "ch.books-advice-micro-asked",
          "Check the figures, add the date approved, the going concern answer and the statements, then preview.",
        );
  }

  async function fillMicroEntityAccountsFromIxbrl({ bundle, source, fileName }) {
    const mapped = await mapIxbrlForPage(bundle, source.ixbrl, "micro");
    refuseOtherPeriod({ periodStart: mapped.period.start, periodEnd: mapped.period.end }, fileName);
    const { result } = await loadIntoForm("micro-entity-accounts", { fileName, wholeBook: false }, async () => ({
      goingConcern: await fillGoingConcernFromIxbrl(source.ixbrl, mapped),
      ...(await fillFormFromIxbrl(fillMicroEntityFormFromMapped, mapped, source.ixbrl, fileName)),
    }));
    const { goingConcern, filled, clearedSentence } = result;
    let advice = microAdvice();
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
    const typed = givesPriorYear(mapped) ? window.priorYearColumn.emptyPriorYear() : [];
    let filled = fillFromMapped(mapped) + (await fillBalanceSheetLinesFromIxbrl(input));
    if (!givesPriorYear(mapped)) return { filled, clearedSentence: "" };
    filled += fillPriorEmployees(priorAverageEmployeesOf(ixbrlText(input), mapped.period.end) ?? undefined);
    window.priorYearColumn.markPriorYearLoaded(fileName);
    return { filled, clearedSentence: window.priorYearColumn.clearedPriorSentence(typed) };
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
      throw noAccounts(error);
    }
    return applyMicroEntityAccounts(accounts, fileName, companySizes.sizeOfBookCompany(accounts), source.kind);
  }

  // One file at a time fills a company form: lib/company-form-fill.js empties what the file before it left.
  async function loadIntoForm(form, file, apply) {
    clearTaxDifferences();
    return (await loadFormFill()).loadIntoForm(form, file, apply);
  }

  // The prior year's sentence ends by naming the figures to type, so it stands last, beside their list.
  function withKeptSentence({ prior = "", ...status }, keptSentence) {
    return { ...status, text: [status.text, keptSentence, prior].filter(Boolean).join(" ") };
  }

  async function applyMicroEntityAccounts(accounts, fileName, size, fileKind) {
    refuseLargerCompany(size, fileName);
    refuseOtherPeriod(accounts, fileName);
    await refuseOtherCompany(accounts, fileName, fileKind);
    await refuseRefunds(accounts);
    const { microEntityFill } = await import("./company-accounts-fill.js");
    const page = { ...ACCOUNTS_PAGE, overMicroFileText: companySizes.overMicroFileText };
    const file = { fileName, wholeBook: true };
    const { result, keptSentence } = await loadIntoForm("micro-entity-accounts", file, () =>
      microEntityFill(page, accounts, fileName, size),
    );
    showTaxDifferences(accounts.workbookDifferences);
    return withKeptSentence(result, keptSentence);
  }

  async function applySmallCompanyAccounts(accounts, fileName, fileKind) {
    refuseEmptyBook(accounts, fileName);
    refuseOtherPeriod(accounts, fileName);
    await refuseOtherCompany(accounts, fileName, fileKind);
    await refuseRefunds(accounts);
    const { smallCompanyFill } = await import("./company-accounts-fill.js");
    const file = { fileName, wholeBook: true };
    const { result, keptSentence } = await loadIntoForm("small-company-accounts", file, () =>
      smallCompanyFill(ACCOUNTS_PAGE, accounts, fileName),
    );
    showTaxDifferences(accounts.workbookDifferences);
    return withKeptSentence(result, keptSentence);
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

  // What lib/company-accounts-fill.js fills the two accounts forms with.
  const ACCOUNTS_PAGE = {
    ...{ setField, setFigures, fillPriorEmployees, upperFirst, setChecked, fieldCount, dayText, microAdvice, showsNoActivity },
    ...{ chosenProfitAndLossFormat, MICRO_BALANCE_SHEET_LINES, SMALL_PROFIT_AND_LOSS_LINES, SMALL_BALANCE_SHEET_LINES },
    ...{ SMALL_LINES_LEFT_OUT_AT_ZERO, INTANGIBLE_ASSET_NOTE_LINES, FIXED_ASSET_NOTE_LINES },
  };

  async function fillSmallCompanyAccountsFromIxbrl({ bundle, source, fileName }) {
    const mapped = await mapIxbrlForPage(bundle, source.ixbrl, "small");
    refuseOtherPeriod({ periodStart: mapped.period.start, periodEnd: mapped.period.end }, fileName);
    const { result } = await loadIntoForm("small-company-accounts", { fileName, wholeBook: false }, async () => ({
      goingConcern: await fillGoingConcernFromIxbrl(source.ixbrl, mapped),
      ...(await fillFormFromIxbrl(fillSmallCompanyFormFromMapped, mapped, source.ixbrl, fileName)),
    }));
    const { goingConcern, filled, clearedSentence } = result;
    const advice = goingConcernAnswered()
      ? siteText(
          "ch.books-advice-small",
          "Check the figures, add the accounting policies, the date approved and the statements, then preview.",
        )
      : siteText(
          "ch.books-advice-small-asked",
          "Check the figures, add the accounting policies, the date approved, the going concern answer and the statements, then preview.",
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
    let microAccounts;
    try {
      accounts = await bundle.smallCompanyAccountsFromBook(source.book, source.lines);
      microAccounts = await bundle.microEntityAccountsFromBook(source.book, source.lines);
    } catch (error) {
      throw noAccounts(error);
    }
    refuseLargerCompany(companySizes.sizeOfBookCompany(microAccounts), fileName);
    return applySmallCompanyAccounts(accounts, fileName, source.kind);
  }

  return {
    fillCt600,
    applyCt600Figures,
    refuseLargerCompany,
    refusedSet,
    fillMicroEntityFormFromMapped,
    fillMicroEntityAccounts,
    applyMicroEntityAccounts,
    applySmallCompanyAccounts,
    fillSmallCompanyFormFromMapped,
    fillSmallCompanyAccounts,
  };
}
