// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/smallCompanyAccountsRequest.js
// Validates the `smallCompany` section of an accounts filing request and maps it to the input
// buildSmallCompanyAccounts takes. The page derives and shows the totals; this re-derives them so
// a filing never reaches the gateway with figures that do not hold together.

import {
  SMALL_COMPANY_BALANCE_SHEET_LINES,
  SMALL_COMPANY_OPTIONAL_BALANCE_SHEET_LINES,
  withOptionalProfitAndLossLines,
  SECURED_CREDITOR_LINES,
  exceptionalItemLinesOf,
  SMALL_COMPANY_POLICY_FIELDS,
  balanceSheetBreakdownProblems,
  PROFIT_AND_LOSS_FORMATS,
  profitAndLossLinesOf,
  FIXED_ASSET_CLASSES,
  FIXED_ASSET_CLASS_FIELDS,
  withBalanceSheetTotals,
  profitAndLossProblemsOf,
  fixedAssetNoteNetBookValue,
  INTANGIBLE_ASSET_FIELDS,
  intangibleAssetClosingFigures,
} from "./smallCompanyAccountsIxbrl.js";
import { SHARE_CLASSES, shareCapitalFindings, directorsAdvancesMissing } from "../../web/public/lib/accounts-notes-check.js";
import { readCommitments, readDirectorsAdvances, readDirectorsGuarantees, readGoingConcern } from "./accountsIxbrlCommon.js";
import { comparativesFinding } from "../../web/public/lib/first-accounts.js";
import { capitalAndReservesMismatch, capitalAndReservesMessage, YEAR_NAMES } from "../../web/public/lib/balance-sheet-check.js";

const SMALL_COMPANY_STATEMENT_FIELDS = [
  "section477Exemption",
  "membersNotRequiredAudit",
  "directorsResponsibilities",
  "smallCompaniesRegime",
];

function readFigures(values, lines, label, errorMessages) {
  const figures = {};
  for (const line of lines) {
    const raw = values?.[line];
    const numeric = Number(raw);
    if (raw === undefined || raw === null || raw === "" || !Number.isFinite(numeric)) {
      errorMessages.push(`Invalid or missing ${label}.${line}`);
    }
    figures[line] = numeric;
  }
  return figures;
}

// An optional line is absent (0) or a whole number of pounds that is not negative.
function readOptionalLines(values, label, errorMessages) {
  const figures = {};
  for (const line of SMALL_COMPANY_OPTIONAL_BALANCE_SHEET_LINES) {
    const raw = values?.[line];
    if (raw === undefined || raw === null || raw === "") {
      figures[line] = 0;
      continue;
    }
    const numeric = Number(raw);
    if (!Number.isInteger(numeric) || numeric < 0)
      errorMessages.push(`Invalid ${label}.${line} - must be a whole number of pounds, not negative`);
    figures[line] = numeric;
  }
  return figures;
}

function allFinite(figures) {
  return Object.values(figures).every((value) => Number.isFinite(value));
}

function readBalanceSheetYear(values, label, errorMessages) {
  const figures = {
    ...readFigures(values, SMALL_COMPANY_BALANCE_SHEET_LINES, label, errorMessages),
    ...readOptionalLines(values, label, errorMessages),
  };
  if (allFinite(figures)) {
    if (figures.bankLoansAfterOneYear > figures.creditorsAfterOneYear) {
      errorMessages.push(`${label}.bankLoansAfterOneYear must not be more than creditorsAfterOneYear`);
    }
    for (const problem of balanceSheetBreakdownProblems(figures)) errorMessages.push(`${label}: ${problem}`);
    const totals = withBalanceSheetTotals(figures);
    const netAssets =
      totals.fixedAssets +
      totals.currentAssets -
      totals.creditorsWithinOneYear -
      totals.creditorsAfterOneYear -
      totals.provisionsForLiabilities;
    if (netAssets !== figures.capitalAndReserves) {
      errorMessages.push(`${label}.capitalAndReserves does not equal net assets (${netAssets})`);
    }
    const mismatch = capitalAndReservesMismatch(figures);
    if (mismatch) errorMessages.push(capitalAndReservesMessage(mismatch, YEAR_NAMES[label.split(".").pop()]));
  }
  return figures;
}

function readProfitAndLossYear(values, format, label, errorMessages) {
  const stated = withOptionalProfitAndLossLines(values && typeof values === "object" ? values : undefined, format);
  const figures = readFigures(stated, profitAndLossLinesOf(format), label, errorMessages);
  if (allFinite(figures)) {
    for (const problem of profitAndLossProblemsOf(figures, format)) errorMessages.push(`${label}: ${problem}`);
  }
  return figures;
}

function readIntangibleAssetNote(values, fixedAssets, hasTangibleNote, errorMessages) {
  if (values === undefined || values === null) return undefined;
  const label = "smallCompany.intangibleAssetNote";
  const figures = readFigures(values, INTANGIBLE_ASSET_FIELDS, label, errorMessages);
  for (const field of INTANGIBLE_ASSET_FIELDS) {
    if (Number.isFinite(figures[field]) && figures[field] < 0) errorMessages.push(`${label}.${field} must not be negative`);
  }
  if (allFinite(figures) && Number.isFinite(fixedAssets) && !hasTangibleNote) {
    const { netBookValue } = intangibleAssetClosingFigures(figures);
    if (netBookValue !== fixedAssets) {
      errorMessages.push(
        `${label} net book value (${netBookValue}) does not equal balanceSheet.currentYear.fixedAssets (${fixedAssets}) and no tangible fixedAssetNote makes up the difference`,
      );
    }
  }
  return figures;
}

function readFixedAssetNote(values, fixedAssets, errorMessages, intangibleNetBookValue = 0) {
  if (values === undefined || values === null) return undefined;
  const note = {};
  for (const [className, classValues] of Object.entries(values)) {
    if (!FIXED_ASSET_CLASSES.includes(className)) {
      errorMessages.push(`Unknown fixedAssetNote class ${className} - must be one of ${FIXED_ASSET_CLASSES.join(", ")}`);
      continue;
    }
    const figures = readFigures(classValues, FIXED_ASSET_CLASS_FIELDS, `smallCompany.fixedAssetNote.${className}`, errorMessages);
    for (const field of FIXED_ASSET_CLASS_FIELDS) {
      if (Number.isFinite(figures[field]) && figures[field] < 0) {
        errorMessages.push(`smallCompany.fixedAssetNote.${className}.${field} must not be negative`);
      }
    }
    note[className] = figures;
  }
  const netBookValue = fixedAssetNoteNetBookValue(note) + intangibleNetBookValue;
  if (Object.values(note).every(allFinite) && Number.isFinite(fixedAssets) && netBookValue !== fixedAssets) {
    const intangiblePart = intangibleNetBookValue ? ` plus the intangible assets note (${intangibleNetBookValue})` : "";
    errorMessages.push(
      `smallCompany.fixedAssetNote net book value (${fixedAssetNoteNetBookValue(note)})${intangiblePart} does not equal balanceSheet.currentYear.fixedAssets (${fixedAssets})`,
    );
  }
  return note;
}

function requiredText(value, label, errorMessages) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) errorMessages.push(`Missing ${label}`);
  return text;
}

function readOptionalText(value, label, errorMessages) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    errorMessages.push(`Invalid ${label} - must be text`);
    return "";
  }
  return value.trim();
}

function readControllingParty(values, errorMessages) {
  if (values === undefined || values === null) return undefined;
  if (typeof values !== "object" || Array.isArray(values)) {
    errorMessages.push("Invalid smallCompany.controllingParty - must be an object");
    return undefined;
  }
  if (typeof values.ultimate !== "boolean") errorMessages.push("Invalid smallCompany.controllingParty.ultimate - must be true or false");
  const name = readOptionalText(values.name, "smallCompany.controllingParty.name", errorMessages);
  if (values.ultimate === true && !name) errorMessages.push("Missing smallCompany.controllingParty.name");
  return { ultimate: values.ultimate === true, ...(name ? { name } : {}) };
}

// A whole number of pounds that is not negative, or undefined when the field is absent.
function readOptionalPounds(raw, label, errorMessages) {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const numeric = Number(raw);
  if (!Number.isInteger(numeric) || numeric < 0) {
    errorMessages.push(`Invalid ${label} - must be a whole number of pounds, not negative`);
    return undefined;
  }
  return numeric;
}

// The deferred tax part of each year's tax charge: whole pounds, a credit negative, with a prior year
// only beside a prior-year profit and loss account.
function readDeferredTaxCharge(values, hasPriorProfitAndLoss, errorMessages) {
  const section = readObject(values, "smallCompany.deferredTaxCharge", errorMessages);
  if (!section) return undefined;
  const charge = {};
  for (const [field, year] of [
    ["currentYear", "current"],
    ["priorYear", "prior"],
  ]) {
    const raw = section[field];
    if (raw === undefined || raw === null || raw === "") continue;
    const numeric = Number(raw);
    if (!Number.isInteger(numeric)) {
      errorMessages.push(`Invalid smallCompany.deferredTaxCharge.${field} - must be a whole number of pounds`);
      continue;
    }
    if (field === "priorYear" && !hasPriorProfitAndLoss) {
      errorMessages.push("smallCompany.deferredTaxCharge.priorYear needs smallCompany.profitAndLoss.priorYear");
      continue;
    }
    charge[year] = numeric;
  }
  return Object.keys(charge).length > 0 ? charge : undefined;
}

function readObject(values, label, errorMessages) {
  if (values === undefined || values === null) return undefined;
  if (typeof values !== "object" || Array.isArray(values)) {
    errorMessages.push(`Invalid ${label} - must be an object`);
    return undefined;
  }
  return values;
}

// The exceptional items (Schedule 1 paragraph 61(2)), each on a profit and loss line of the format,
// at most one a line, with an amount the line's own figure bounds and a description of its nature.
function readExceptionalItems(values, currentProfitAndLoss, format, errorMessages) {
  if (values === undefined || values === null) return undefined;
  if (!Array.isArray(values) || values.length === 0) {
    errorMessages.push("Invalid smallCompany.exceptionalItems - must be a list of {line, description, amount}");
    return undefined;
  }
  const allowed = PROFIT_AND_LOSS_FORMATS.includes(format) ? exceptionalItemLinesOf(format) : [];
  const lines = new Set();
  return values.map((row, index) => {
    const label = `smallCompany.exceptionalItems[${index}]`;
    const line = row?.line;
    if (!allowed.includes(line)) errorMessages.push(`Invalid ${label}.line - must be one of ${allowed.join(", ")}`);
    else if (lines.has(line)) errorMessages.push(`${label}.line names ${line} again: give each profit and loss line one exceptional item`);
    lines.add(line);
    const amount = readOptionalPounds(row?.amount, `${label}.amount`, errorMessages);
    if (amount === undefined) errorMessages.push(`Missing ${label}.amount`);
    else if (allowed.includes(line) && Number.isFinite(currentProfitAndLoss?.[line]) && amount > currentProfitAndLoss[line]) {
      errorMessages.push(
        `${label}.amount (${amount}) must not be more than the profit and loss account's ${line} (${currentProfitAndLoss[line]})`,
      );
    }
    const description = requiredText(row?.description, `${label}.description`, errorMessages);
    return { line, description, amount };
  });
}

// The related party transactions (Schedule 1 paragraph 66(2)): each with the nature of the
// relationship, a description of the transaction and its amount.
function readRelatedPartyTransactions(values, errorMessages) {
  if (values === undefined || values === null) return undefined;
  if (!Array.isArray(values) || values.length === 0) {
    errorMessages.push("Invalid smallCompany.relatedPartyTransactions - must be a list of {relationship, description, amount}");
    return undefined;
  }
  return values.map((row, index) => {
    const label = `smallCompany.relatedPartyTransactions[${index}]`;
    const relationship = requiredText(row?.relationship, `${label}.relationship`, errorMessages);
    const description = requiredText(row?.description, `${label}.description`, errorMessages);
    const amount = readOptionalPounds(row?.amount, `${label}.amount`, errorMessages);
    if (amount === undefined) errorMessages.push(`Missing ${label}.amount`);
    return { relationship, description, amount };
  });
}

// The debts secured on the company's assets, one row for each creditor line that holds any
// (Schedule 1 paragraph 55(2)): the line, the amount, which the line's own figure bounds, and the
// security given.
function readSecuredDebts(values, currentBalanceSheet, errorMessages) {
  if (values === undefined || values === null) return undefined;
  if (!Array.isArray(values) || values.length === 0) {
    errorMessages.push("Invalid smallCompany.securedDebts - must be a list of {line, amount, security}");
    return undefined;
  }
  const lines = new Set();
  const rows = values.map((row, index) => {
    const label = `smallCompany.securedDebts[${index}]`;
    const line = row?.line;
    if (!Object.hasOwn(SECURED_CREDITOR_LINES, line)) {
      errorMessages.push(`Invalid ${label}.line - must be one of ${Object.keys(SECURED_CREDITOR_LINES).join(", ")}`);
    } else if (lines.has(line)) {
      errorMessages.push(`${label}.line names ${line} again: give each creditor line one row`);
    }
    lines.add(line);
    const amount = readOptionalPounds(row?.amount, `${label}.amount`, errorMessages);
    if (amount === undefined) errorMessages.push(`Missing ${label}.amount`);
    else if (Object.hasOwn(SECURED_CREDITOR_LINES, line) && amount > (currentBalanceSheet[line] ?? 0)) {
      errorMessages.push(
        `${label}.amount (${amount}) must not be more than the balance sheet's ${line} (${currentBalanceSheet[line] ?? 0})`,
      );
    }
    const security = requiredText(row?.security, `${label}.security`, errorMessages);
    return { line, amount, security };
  });
  return rows;
}

/**
 * The Schedule 1 notes of a small company: creditors due after more than five years, secured debts,
 * exceptional items, events after the period, the parent undertaking, related party transactions
 * and dividends. Each is left out when the request leaves it out.
 */
function readScheduleOneNotes(section, { currentBalanceSheet, currentProfitAndLoss, profitAndLossFormat }, errorMessages) {
  const notes = {};
  const creditorsAfterFiveYears = readOptionalPounds(
    section.creditorsAfterFiveYears,
    "smallCompany.creditorsAfterFiveYears",
    errorMessages,
  );
  if (creditorsAfterFiveYears !== undefined) {
    if (Number.isFinite(currentBalanceSheet.creditorsAfterOneYear) && creditorsAfterFiveYears > currentBalanceSheet.creditorsAfterOneYear) {
      errorMessages.push(
        `smallCompany.creditorsAfterFiveYears (${creditorsAfterFiveYears}) must not be more than creditorsAfterOneYear (${currentBalanceSheet.creditorsAfterOneYear})`,
      );
    }
    notes.creditorsAfterFiveYears = creditorsAfterFiveYears;
  }
  const securedDebts = readSecuredDebts(section.securedDebts, currentBalanceSheet, errorMessages);
  if (securedDebts) notes.securedDebts = securedDebts;
  const exceptionalItems = readExceptionalItems(section.exceptionalItems, currentProfitAndLoss, profitAndLossFormat, errorMessages);
  if (exceptionalItems) notes.exceptionalItems = exceptionalItems;
  const relatedPartyTransactions = readRelatedPartyTransactions(section.relatedPartyTransactions, errorMessages);
  if (relatedPartyTransactions) notes.relatedPartyTransactions = relatedPartyTransactions;
  const eventsAfterPeriod = readOptionalText(section.eventsAfterPeriod, "smallCompany.eventsAfterPeriod", errorMessages);
  if (eventsAfterPeriod) notes.eventsAfterPeriod = eventsAfterPeriod;
  const parent = readObject(section.parentUndertaking, "smallCompany.parentUndertaking", errorMessages);
  if (parent) {
    const name = requiredText(parent.name, "smallCompany.parentUndertaking.name", errorMessages);
    const registeredOffice = requiredText(parent.registeredOffice, "smallCompany.parentUndertaking.registeredOffice", errorMessages);
    if (name && registeredOffice) notes.parentUndertaking = { name, registeredOffice };
  }
  const dividends = readObject(section.dividends, "smallCompany.dividends", errorMessages);
  if (dividends) {
    const declared = readOptionalPounds(dividends.declared, "smallCompany.dividends.declared", errorMessages);
    const unpaidAtPeriodEnd = readOptionalPounds(dividends.unpaidAtPeriodEnd, "smallCompany.dividends.unpaidAtPeriodEnd", errorMessages);
    if (declared === undefined) errorMessages.push("Missing smallCompany.dividends.declared");
    if (declared !== undefined && unpaidAtPeriodEnd !== undefined && unpaidAtPeriodEnd > declared) {
      errorMessages.push(`smallCompany.dividends.unpaidAtPeriodEnd (${unpaidAtPeriodEnd}) must not be more than declared (${declared})`);
    }
    if (declared !== undefined) notes.dividends = { declared, ...(unpaidAtPeriodEnd ? { unpaidAtPeriodEnd } : {}) };
  }
  return notes;
}

function readShareCapital(values, calledUpShareCapital, errorMessages) {
  if (values === undefined || values === null) return undefined;
  const { shareClass } = values;
  const nominalValue = Number(values.nominalValue);
  const messages = {
    "share-class": `Invalid smallCompany.shareCapital.shareClass - must be one of ${SHARE_CLASSES.join(", ")}`,
    "nominal-value": "Invalid smallCompany.shareCapital.nominalValue - must be a positive number of pounds per share",
    "whole-shares": "smallCompany.shareCapital.nominalValue must divide calledUpShareCapital into a whole number of shares",
  };
  for (const { rule } of shareCapitalFindings({ shareClass, nominalValue }, calledUpShareCapital)) errorMessages.push(messages[rule]);
  return { shareClass, nominalValue };
}

/**
 * Validate the small-company section of a request body.
 * @param {object} smallCompany - the body's smallCompany object
 * @param {object} statementsAccepted - the body's statementsAccepted object
 * @param {string[]} errorMessages - validation messages are appended here
 * @param {string} [periodStart] - the accounts' period start, which decides whether the prior year is required
 * @returns {object} the buildSmallCompanyAccounts input fields this section supplies, plus the accepted statements
 */
export function extractAndValidateSmallCompany(smallCompany, statementsAccepted, errorMessages, periodStart) {
  const section = smallCompany && typeof smallCompany === "object" ? smallCompany : {};

  if (section.filleted !== undefined && typeof section.filleted !== "boolean") {
    errorMessages.push("Invalid smallCompany.filleted - must be true or false");
  }

  const principalActivity = requiredText(section.principalActivity, "smallCompany.principalActivity", errorMessages);
  const accountingPolicies = requiredText(section.accountingPolicies, "smallCompany.accountingPolicies", errorMessages);

  const directors = Array.isArray(section.directors) ? section.directors.map((name) => (typeof name === "string" ? name.trim() : "")) : [];
  if (directors.length === 0 || directors.some((name) => !name)) {
    errorMessages.push("smallCompany.directors must list at least one director name");
  }

  const currentBalanceSheet = readBalanceSheetYear(
    section.balanceSheet?.currentYear,
    "smallCompany.balanceSheet.currentYear",
    errorMessages,
  );
  const priorBalanceSheet = section.balanceSheet?.priorYear
    ? readBalanceSheetYear(section.balanceSheet.priorYear, "smallCompany.balanceSheet.priorYear", errorMessages)
    : undefined;
  const profitAndLossFormat = section.profitAndLossFormat ?? 1;
  if (!PROFIT_AND_LOSS_FORMATS.includes(profitAndLossFormat)) {
    errorMessages.push("Invalid smallCompany.profitAndLossFormat - must be 1 or 2");
  }
  const currentProfitAndLoss = readProfitAndLossYear(
    section.profitAndLoss?.currentYear,
    profitAndLossFormat,
    "smallCompany.profitAndLoss.currentYear",
    errorMessages,
  );
  const priorProfitAndLoss = section.profitAndLoss?.priorYear
    ? readProfitAndLossYear(section.profitAndLoss.priorYear, profitAndLossFormat, "smallCompany.profitAndLoss.priorYear", errorMessages)
    : undefined;
  const dateOfIncorporation = section.dateOfIncorporation;
  if (dateOfIncorporation !== undefined && !(typeof dateOfIncorporation === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateOfIncorporation))) {
    errorMessages.push("Invalid smallCompany.dateOfIncorporation - must be YYYY-MM-DD");
  }
  // The prior year's balance sheet is what a revision reads back, so the route requires it; the
  // Company Tax Return's book publishes no prior-year profit and loss account to require.
  const comparatives = comparativesFinding({
    periodStart,
    dateOfIncorporation,
    hasPriorYear: dateOfIncorporation ? Boolean(priorBalanceSheet || priorProfitAndLoss) : Boolean(priorBalanceSheet),
  });
  if (comparatives === "prior-year-required") {
    errorMessages.push(
      "smallCompany.balanceSheet.priorYear is required: accounts show the preceding year's figures unless they are the company's first, which give smallCompany.dateOfIncorporation",
    );
  } else if (comparatives === "first-accounts-start-on-incorporation") {
    errorMessages.push(
      "smallCompany.dateOfIncorporation must equal periodStart: a company's first accounts start on the day it was incorporated",
    );
  } else if (comparatives === "first-accounts-have-no-prior-year") {
    errorMessages.push(
      "smallCompany.dateOfIncorporation marks first accounts, which have no preceding year: leave out the priorYear figures",
    );
  }
  const intangibleAssetNote = readIntangibleAssetNote(
    section.intangibleAssetNote,
    currentBalanceSheet.fixedAssets,
    section.fixedAssetNote !== undefined && section.fixedAssetNote !== null,
    errorMessages,
  );
  const intangibleNetBookValue =
    intangibleAssetNote && allFinite(intangibleAssetNote) ? intangibleAssetClosingFigures(intangibleAssetNote).netBookValue : 0;
  const fixedAssetNote = readFixedAssetNote(section.fixedAssetNote, currentBalanceSheet.fixedAssets, errorMessages, intangibleNetBookValue);

  const deferredTaxCharge = readDeferredTaxCharge(section.deferredTaxCharge, Boolean(priorProfitAndLoss), errorMessages);
  const shareCapital = readShareCapital(section.shareCapital, currentBalanceSheet.calledUpShareCapital, errorMessages);
  const goingConcern = readGoingConcern(
    { basis: section.goingConcernBasis, statement: section.goingConcernStatement, preparationBasis: section.goingConcernPreparationBasis },
    "smallCompany.",
    errorMessages,
  );
  const commitments = readCommitments(section.commitments, "smallCompany.commitments", errorMessages);
  const directorsGuarantees = readDirectorsGuarantees(section.directorsGuarantees, "smallCompany.directorsGuarantees", errorMessages, {
    directorNames: directors,
  });
  const policies = {};
  for (const { field } of SMALL_COMPANY_POLICY_FIELDS) {
    const text = readOptionalText(section[field], `smallCompany.${field}`, errorMessages);
    if (text) policies[field] = text;
  }
  const controllingParty = readControllingParty(section.controllingParty, errorMessages);
  const scheduleOneNotes = readScheduleOneNotes(section, { currentBalanceSheet, currentProfitAndLoss, profitAndLossFormat }, errorMessages);
  const directorsAdvances = readDirectorsAdvances(section.directorsAdvances, "smallCompany.directorsAdvances", errorMessages, {
    directorNames: directors,
    amountsOwedByDirectors: currentBalanceSheet.amountsOwedByDirectors ?? 0,
  });
  if (
    directorsAdvancesMissing(
      directorsAdvances,
      [currentBalanceSheet, priorBalanceSheet].map((sheet) => sheet?.amountsOwedByDirectors),
    )
  ) {
    errorMessages.push("smallCompany.directorsAdvances is required when a balance sheet shows amountsOwedByDirectors");
  }

  const statements = {};
  for (const field of SMALL_COMPANY_STATEMENT_FIELDS) {
    statements[field] = statementsAccepted?.[field] === true;
    if (!statements[field]) errorMessages.push(`The user must accept the ${field} statement`);
  }

  return {
    filleted: section.filleted === true,
    profitAndLossFormat,
    principalActivity,
    accountingPolicies,
    directors,
    ...(dateOfIncorporation ? { dateOfIncorporation } : {}),
    balanceSheet: { current: currentBalanceSheet, ...(priorBalanceSheet ? { prior: priorBalanceSheet } : {}) },
    profitAndLoss: { current: currentProfitAndLoss, ...(priorProfitAndLoss ? { prior: priorProfitAndLoss } : {}) },
    ...(fixedAssetNote ? { fixedAssetNote } : {}),
    ...(intangibleAssetNote ? { intangibleAssetNote } : {}),
    ...(deferredTaxCharge ? { deferredTaxCharge } : {}),
    ...(shareCapital ? { shareCapital } : {}),
    ...goingConcern,
    ...(commitments ? { commitments } : {}),
    ...policies,
    ...(controllingParty ? { controllingParty } : {}),
    ...scheduleOneNotes,
    ...(directorsAdvances?.length ? { directorsAdvances } : {}),
    ...(directorsGuarantees?.length ? { directorsGuarantees } : {}),
    statementsAccepted: statements,
  };
}
