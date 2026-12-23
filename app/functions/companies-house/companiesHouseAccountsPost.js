// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability CH-08 File micro-entity accounts to Companies House
// - **Use when:** a small company must submit its FRS 105 micro-entity accounts to the XML Gateway, or revised accounts that replace accounts it has filed.
// - **Does:** companiesHouseAccountsPost.js builds the XML submission via buildAccountsSubmissionRequest, submits it via postToGateway, and stores the async request in DynamoDB. companiesHouseAccountsGet.js polls that stored request for the filing's status. A request carrying a smallCompany section files FRS 102 section 1A small company accounts instead (buildSmallCompanyAccounts: profit and loss account, balance sheet sub-lines, fixed asset note, directors' report, optional prior-year comparatives, optional section 444 filleted copy) through the same two Lambdas and the fileSmallCompanyAccounts.html page; derive_small_company_accounts reads its figures from a Company book. A request carrying a revision section (read by readRevision in jointFiling.js: the original approval date, what was wrong with the original accounts and what the revised accounts change) files revised accounts under section 454 of the Companies Act 2006, which replace accounts already filed for the period; refuseRevisionWhenNotEnabled refuses it where the file-revised-accounts activity is not listed and the request is not a sandbox preview. A revision that names no receipt is checked against the register where the filing goes to the live gateway (refuseRevisionWithNothingToReplace in revisedAccountsRegister.js): the company must be on it with accounts made up to the period's end.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/functions/companies-house/companiesHouseAccountsPost.js:ingestHandler`; `app/functions/companies-house/companiesHouseAccountsGet.js:ingestHandler`
// - **Files:** app/functions/companies-house/companiesHouseAccountsPost.js, app/services/revisedAccountsRegister.js, web/public/lib/accounts-revision-register.js, app/functions/companies-house/companiesHouseAccountsGet.js, app/unit-tests/functions/companiesHouseAccountsPost.test.js, app/unit-tests/functions/companiesHouseAccountsGet.test.js, app/services/microEntityAccountsIxbrl.js, app/unit-tests/services/microEntityAccountsIxbrl.test.js, app/services/accountsIxbrlCommon.js, app/services/smallCompanyAccountsIxbrl.js, app/services/smallCompanyAccountsRequest.js, app/services/smallCompanyAccounts.js, app/unit-tests/services/smallCompanyAccountsIxbrl.test.js, web/public/companies-house/fileSmallCompanyAccounts.html, app/services/companiesHouseXmlGateway.js, app/unit-tests/services/companiesHouseXmlGateway.test.js, web/public/companies-house/fileMicroEntityAccounts.html, web/public/lib/services/companies-house-filing-service.js, behaviour-tests/companiesHouse/fileMicroEntityAccounts.behaviour.test.js, behaviour-tests/steps/behaviour-companies-house-filing-steps.js, app/unit-tests/http-simulator/routes/companies-house-xmlgw.test.js, app/system-tests/companiesHouseFilingSimulator.system.test.js, app/system-tests/companiesHouseSimulator.system.test.js
// - **Keywords:** companies house, micro-entity accounts, small company accounts, revised accounts, amended accounts, section 454, FRS 102, section 1A, filleted accounts, ixbrl, xml gateway, govtalk, async request, dynamodb, filing, presenter credential
// - **Related:** CH-07, CH-09, CH-11, CH-12, CH-13
// @end-capability

// app/functions/companies-house/companiesHouseAccountsPost.js
// Generates the FRS 105 micro-entity iXBRL, wraps it in a GovTalk envelope and submits it to the
// Companies House XML Gateway. The company authentication code the user types goes into the
// envelope's FormHeader only, is never logged, and is dropped once this call returns.

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  parseRequestBody,
  buildValidationError,
  http200OkResponse,
  http201CreatedResponse,
  http403ForbiddenResponse,
  http400BadRequestResponse,
  http500ServerErrorResponse,
  getHeader,
} from "../../lib/httpResponseHelper.js";
import {
  hasInvalidCompanyAuthenticationCodeError,
  INVALID_COMPANY_AUTHENTICATION_CODE_MESSAGE,
  INVALID_COMPANY_AUTHENTICATION_CODE_REASON,
} from "../../lib/companiesHouseGatewayErrors.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { refuseOversizedBody } from "../../lib/requestBodyLimit.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { isValidCompanyNumber, http403ForbiddenFromBundleEnforcement } from "../../services/companiesHouseApi.js";
import { isValidIsoDate } from "../../lib/hmrcValidation.js";
import { buildMicroEntityAccounts, DORMANT_TRADING_STATUSES } from "../../services/microEntityAccountsIxbrl.js";
import { SHARE_CLASSES, sharesIssuedFor } from "../../../web/public/lib/accounts-notes-check.js";
import { comparativesFinding, endsWithinFirstFinancialYear, isFirstAccountsPeriod } from "../../../web/public/lib/first-accounts.js";
import { buildSmallCompanyAccounts } from "../../services/smallCompanyAccountsIxbrl.js";
import {
  REGISTERED_OFFICE_FIELDS,
  readCommitments,
  readDirectorsAdvances,
  readDirectorsGuarantees,
  readGoingConcern,
} from "../../services/accountsIxbrlCommon.js";
import { fillRegisteredOffice } from "../../services/registeredOfficeFill.js";
import { checkWelshCompany, inAccountsLanguage, readDocumentLanguage } from "../../services/accountsLanguage.js";
import { getCompanyProfile } from "./companiesHouseCompanyGet.js";
import { extractAndValidateSmallCompany } from "../../services/smallCompanyAccountsRequest.js";
import {
  buildAccountsSubmission,
  allocateSubmissionNumber,
  resolvePresenterCredentials,
  postToGateway,
  gatewayRequestNotDelivered,
  parseGatewayResponse,
} from "../../services/companiesHouseXmlGateway.js";
import { withoutRequestValues } from "../../services/companiesHouseErrorText.js";
import { putAsyncRequest } from "../../data/dynamoDbAsyncRequestRepository.js";
import {
  recordSubmissionInProgress,
  recordOutcomeUnknown,
  companiesHouseFilingLockId,
  refuseWhileFilingInProgress,
  releaseFilingLock,
} from "../../services/companiesHouseSubmissionInProgress.js";
import { echoedValuesOf } from "../../services/companiesHouseEchoedValues.js";
import { publishActivityEvent, publishActivityFailureEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { initializeSalt } from "../../services/subHasher.js";
import { isClientAuthorisedForService } from "../../lib/hmrcAgentAuthorisation.js";
import { applyCodesEntry } from "../../services/companiesHouseCodesEntry.js";
import { readOwnPresenterFromBody } from "../../services/companiesHouseOwnPresenter.js";
import {
  readJointFilingId,
  jointFilingFields,
  readRevision,
  amendedFields,
  revisesReceiptFields,
  sanitiseFormRequest,
  formRequestFields,
} from "../../services/jointFiling.js";
import { refuseWhenOutOfTokens } from "../../services/tokenEnforcement.js";
import { refuseRevisionWhenNotEnabled, refuseJointFilingIdOnAccountsWhenNotOpen } from "../../services/ctClientScope.js";
import { capitalAndReservesMismatch, capitalAndReservesMessage, YEAR_NAMES } from "../../../web/public/lib/balance-sheet-check.js";
import {
  isApprovedAfterToday,
  approvalDateAfterTodayMessage,
  isPeriodEndAfterToday,
  periodEndAfterTodayMessage,
  isApprovedBeforePeriodEnd,
  approvedBeforePeriodEndMessage,
} from "../../../web/public/lib/approval-date-check.js";
import { refusalOf as revisedReceiptRefusal } from "../../../web/public/lib/accounts-revision.js";
import { refuseRevisionWithNothingToReplace } from "../../services/revisedAccountsRegister.js";
import { LOOKUP_CALLS, limitedLookup, lookupFailureResponse } from "../../services/companiesHouseLookupLimit.js";
import { getReceipt } from "../../data/dynamoDbReceiptRepository.js";

const logger = createLogger({ source: "app/functions/companies-house/companiesHouseAccountsPost.js" });

// The Agent Authorisation API only names HMRC services (MTD-VAT, MTD-IT); Companies House has no
// equivalent delegated-authority flow. A client that holds this key is authorised outright; any
// other client is authorised for one filing by the company authentication code the practice
// typed on the codes page, which reaches the route as a codesEntryId for that client.
const AGENT_AUTHORISATION_SERVICE = "CH-ACCOUNTS";

const MIN_COMPANY_AUTH_CODE_LENGTH = 6;
const MAX_COMPANY_AUTH_CODE_LENGTH = 8;

// Statutory micro format 1 headings a year may leave out; a figure given must be a number of pounds above zero.
const OPTIONAL_BALANCE_SHEET_FIELDS = [
  "calledUpShareCapitalNotPaid",
  "prepaymentsAccruedIncome",
  "provisionsForLiabilities",
  "accrualsDeferredIncome",
];

const BALANCE_SHEET_FIELDS = [
  "fixedAssets",
  "currentAssets",
  "creditorsWithinOneYear",
  "creditorsAfterOneYear",
  "calledUpShareCapital",
  "profitAndLossAccount",
  "capitalAndReserves",
];

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/companies-house/accounts", ingestHandler);
  registerLambdaRoute(app, "head", "/api/v1/companies-house/accounts", ingestHandler);
}
/* v8 ignore stop */

// The iXBRL document for a validated request: the regime the request named picks the builder, and
// the request's documentLanguage the language it is written in.
export function buildAccountsIxbrl(accounts) {
  return inAccountsLanguage(accounts.documentLanguage, () =>
    accounts.regime === "small-company" ? buildSmallCompanyAccounts(accounts) : buildMicroEntityAccounts(accounts),
  );
}

// The registered office is an object of address parts. Absent is allowed: the profile fills it.
export function readRegisteredOffice(value, errorMessages) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    errorMessages.push("Invalid registeredOffice - must be an object of address parts");
    return undefined;
  }
  const office = {};
  for (const [field, raw] of Object.entries(value)) {
    if (!REGISTERED_OFFICE_FIELDS.includes(field) || typeof raw !== "string") {
      errorMessages.push(`Invalid registeredOffice.${field}`);
    } else if (raw.trim()) {
      office[field] = raw.trim();
    }
  }
  if (!office.addressLine1 && Object.keys(office).length > 0) {
    errorMessages.push("Missing registeredOffice.addressLine1");
  }
  return Object.keys(office).length > 0 ? office : undefined;
}

// The accountants' report is optional; when present it needs the firm's name and the statement.
export function readAccountantsReport(value, errorMessages) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    errorMessages.push("Invalid accountantsReport - must be an object");
    return undefined;
  }
  const report = {};
  for (const field of ["accountantsName", "statement"]) {
    const text = typeof value[field] === "string" ? value[field].trim() : "";
    if (!text) errorMessages.push(`Missing accountantsReport.${field}`);
    report[field] = text;
  }
  return report;
}

// The micro-entity notes a request may carry beyond the figures: the commitments, guarantees,
// contingencies and off-balance sheet arrangements, and the guarantees given for the director who signs.
function readMicroEntityNotes({ commitments, directorsGuarantees }, directorName, errorMessages) {
  const validCommitments = readCommitments(commitments, "commitments", errorMessages);
  const validGuarantees = readDirectorsGuarantees(directorsGuarantees, "directorsGuarantees", errorMessages, { signerName: directorName });
  return {
    ...(validCommitments ? { commitments: validCommitments } : {}),
    ...(validGuarantees?.length ? { directorsGuarantees: validGuarantees } : {}),
  };
}

// The director's approval date against today and the period end, and the period end against today:
// Companies House takes no accounts for a period that has not ended, nor ones approved before it ended.
export function approvalDateProblems(dateApproved, periodEnd, today) {
  const problems = [];
  const periodEndValid = isValidIsoDate(periodEnd);
  if (!dateApproved || !isValidIsoDate(dateApproved)) {
    problems.push("Invalid or missing director.dateApproved - must be YYYY-MM-DD");
  } else if (isApprovedAfterToday(dateApproved, today)) {
    problems.push(approvalDateAfterTodayMessage(dateApproved));
  } else if (periodEndValid && isApprovedBeforePeriodEnd(dateApproved, periodEnd)) {
    problems.push(approvedBeforePeriodEndMessage(dateApproved, periodEnd));
  }
  if (periodEndValid && isPeriodEndAfterToday(periodEnd, today)) {
    problems.push(periodEndAfterTodayMessage(periodEnd));
  }
  return problems;
}

// Extracts and validates the accounts filing request. Shared with the render Lambda and the
// Company Tax Return request, which never need the company authentication code because they never
// reach the gateway.
export function extractAndValidateAccountsParameters(event, errorMessages, { requireCompanyAuthCode = true, clientId } = {}) {
  const parsedBody = parseRequestBody(event) || {};
  const {
    companyNumber,
    companyName,
    registeredOffice,
    accountantsReport,
    companyAuthCode,
    periodStart,
    periodEnd,
    balanceSheet,
    averageEmployees,
    priorAverageEmployees,
    director,
    statementsAccepted,
    dormant,
    dormantTradingStatus,
    shareClass,
    nominalValue,
    smallCompany,
    directorsAdvances,
    documentLanguage,
    dateOfIncorporation,
    goingConcernBasis,
    goingConcernStatement,
    goingConcernPreparationBasis,
    commitments,
    directorsGuarantees,
  } = parsedBody;

  // A client-scoped request resolves its company number from the client row instead, so the
  // body's own companyNumber is neither required nor validated here.
  let normalisedCompanyNumber;
  if (!clientId) {
    const { valid: companyNumberValid, normalised } = isValidCompanyNumber(companyNumber);
    if (!companyNumberValid) {
      errorMessages.push("Invalid company number - must be 8 characters");
    }
    normalisedCompanyNumber = normalised;
  }

  const trimmedCompanyName = typeof companyName === "string" ? companyName.trim() : "";
  if (!trimmedCompanyName) {
    errorMessages.push("Missing companyName");
  }
  const validRegisteredOffice = readRegisteredOffice(registeredOffice, errorMessages);
  const validAccountantsReport = readAccountantsReport(accountantsReport, errorMessages);

  let trimmedCompanyAuthCode;
  if (requireCompanyAuthCode) {
    trimmedCompanyAuthCode = typeof companyAuthCode === "string" ? companyAuthCode.trim() : "";
    if (trimmedCompanyAuthCode.length < MIN_COMPANY_AUTH_CODE_LENGTH || trimmedCompanyAuthCode.length > MAX_COMPANY_AUTH_CODE_LENGTH) {
      errorMessages.push(`Invalid companyAuthCode - must be ${MIN_COMPANY_AUTH_CODE_LENGTH} to ${MAX_COMPANY_AUTH_CODE_LENGTH} characters`);
    }
  }

  if (!periodStart || !isValidIsoDate(periodStart)) {
    errorMessages.push("Invalid or missing periodStart - must be YYYY-MM-DD");
  }
  if (!periodEnd || !isValidIsoDate(periodEnd)) {
    errorMessages.push("Invalid or missing periodEnd - must be YYYY-MM-DD");
  }

  const isSmallCompany = smallCompany !== undefined && smallCompany !== null;
  const language = readDocumentLanguage(documentLanguage, errorMessages);
  const languageField = language === "cy" ? { documentLanguage: "cy" } : {};
  if (isSmallCompany && dormant === true) {
    errorMessages.push("A dormant company files micro-entity accounts: dormant cannot be combined with smallCompany");
  }

  const { currentYear, priorYear } = isSmallCompany
    ? {}
    : readMicroBalanceSheet(balanceSheet, { dateOfIncorporation, periodStart }, errorMessages);

  const numericAverageEmployees = Number(averageEmployees);
  if (
    averageEmployees === undefined ||
    averageEmployees === null ||
    !Number.isFinite(numericAverageEmployees) ||
    numericAverageEmployees < 0
  ) {
    errorMessages.push("Invalid or missing averageEmployees - must be a non-negative number");
  }

  const directorName = typeof director?.name === "string" ? director.name.trim() : "";
  if (!directorName) {
    errorMessages.push("Missing director.name");
  }
  const dateApproved = director?.dateApproved;
  errorMessages.push(...approvalDateProblems(dateApproved, periodEnd, new Date()));

  const revision = readRevision(parsedBody, dateApproved, errorMessages);
  const revisionField = revision ? { revision } : {};

  if (isSmallCompany) {
    const small = extractAndValidateSmallCompany(smallCompany, statementsAccepted, errorMessages, periodStart);
    const smallPriorEmployees = priorEmployeesField(
      priorAverageEmployees,
      small.balanceSheet?.prior,
      "smallCompany.balanceSheet.priorYear",
      errorMessages,
    );
    return {
      regime: "small-company",
      companyNumber: normalisedCompanyNumber,
      companyName: trimmedCompanyName,
      registeredOffice: validRegisteredOffice,
      ...(validAccountantsReport ? { accountantsReport: validAccountantsReport } : {}),
      ...(requireCompanyAuthCode ? { companyAuthCode: trimmedCompanyAuthCode } : {}),
      periodStart,
      periodEnd,
      averageNumberOfEmployees: numericAverageEmployees,
      ...smallPriorEmployees,
      directorName,
      dateOfApproval: dateApproved,
      ...revisionField,
      ...languageField,
      ...small,
    };
  }

  const microPriorEmployees = priorEmployeesField(priorAverageEmployees, priorYear, "balanceSheet.priorYear", errorMessages);
  const validDirectorsAdvances = readDirectorsAdvances(directorsAdvances, "directorsAdvances", errorMessages, { signerName: directorName });
  const isDormant = dormant === true;
  const numericNominalValue = Number(nominalValue);
  if (isDormant) {
    validateDormantFiling({ currentYear, priorYear, dormantTradingStatus, shareClass, numericNominalValue, errorMessages });
  }

  const statements = {
    section477Exemption: statementsAccepted?.section477Exemption === true,
    membersNotRequiredAudit: statementsAccepted?.membersNotRequiredAudit === true,
    directorsResponsibilities: statementsAccepted?.directorsResponsibilities === true,
    microEntityProvisions: statementsAccepted?.microEntityProvisions === true,
  };
  for (const [statementKey, accepted] of Object.entries(statements)) {
    if (!accepted) {
      errorMessages.push(`The user must accept the ${statementKey} statement`);
    }
  }
  const goingConcern = readGoingConcern(
    { basis: goingConcernBasis, statement: goingConcernStatement, preparationBasis: goingConcernPreparationBasis },
    "",
    errorMessages,
  );
  const microNotes = readMicroEntityNotes({ commitments, directorsGuarantees }, directorName, errorMessages);

  return {
    regime: "micro-entity",
    companyNumber: normalisedCompanyNumber,
    companyName: trimmedCompanyName,
    registeredOffice: validRegisteredOffice,
    ...(validAccountantsReport ? { accountantsReport: validAccountantsReport } : {}),
    ...(requireCompanyAuthCode ? { companyAuthCode: trimmedCompanyAuthCode } : {}),
    periodStart,
    periodEnd,
    // buildMicroEntityAccounts() names the two years current/prior, not currentYear/priorYear.
    balanceSheet: { current: currentYear, ...(priorYear ? { prior: priorYear } : {}) },
    ...(dateOfIncorporation && !priorYear ? { dateOfIncorporation } : {}),
    averageNumberOfEmployees: numericAverageEmployees,
    ...microPriorEmployees,
    directorName,
    dateOfApproval: dateApproved,
    ...revisionField,
    ...languageField,
    statementsAccepted: statements,
    ...goingConcern,
    ...microNotes,
    ...(validDirectorsAdvances?.length ? { directorsAdvances: validDirectorsAdvances } : {}),
    ...(isDormant ? { dormant: true, dormantTradingStatus, shareClass, nominalValue: numericNominalValue } : {}),
  };
}

// The previous period's average number of employees, when the request gives it: a non-negative number,
// beside a prior-year balance sheet.
function priorEmployeesField(value, priorBalanceSheet, priorBalanceSheetName, errorMessages) {
  if (value === undefined || value === null || value === "") return {};
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) {
    errorMessages.push("Invalid priorAverageEmployees - must be a non-negative number");
    return {};
  }
  if (!priorBalanceSheet) {
    errorMessages.push(`priorAverageEmployees needs ${priorBalanceSheetName}`);
    return {};
  }
  return { priorAverageNumberOfEmployees: numeric };
}

// Accounts that give a date of incorporation leave out the prior year as the company's first, so the
// register must agree: the company was incorporated on that date, which is the period's start, and
// it holds no accounts but, on a revision, these. A request cannot make an established company's
// accounts one year by naming its period's start as the incorporation date.
function refuseFirstAccountsTheRegisterDoesNotHold(request, responseHeaders, accounts, profile) {
  if (
    profile?.dateOfCreation === accounts.dateOfIncorporation &&
    isFirstAccountsPeriod(profile, accounts.periodStart) &&
    endsWithinFirstFinancialYear(accounts.periodStart, accounts.periodEnd)
  ) {
    return undefined;
  }
  return buildValidationError(
    request,
    [
      "Companies House does not hold these as the company's first accounts: it was incorporated on " +
        `${profile?.dateOfCreation ?? "a date the register does not give"}, it has filed accounts before, or the period runs longer than a first financial year can, so these accounts must show the prior year`,
    ],
    responseHeaders,
  );
}

// The micro-entity balance sheet: this year, and the prior year unless the accounts are the first.
function readMicroBalanceSheet(balanceSheet, { dateOfIncorporation, periodStart }, errorMessages) {
  const currentYear = extractAndValidateBalanceSheetYear(balanceSheet?.currentYear, "currentYear", errorMessages);
  validateBalanceSheetAddsUp(currentYear, "currentYear", errorMessages);
  if (readMicroFirstAccounts(dateOfIncorporation, periodStart, balanceSheet?.priorYear, errorMessages)) return { currentYear };
  const priorYear = extractAndValidateBalanceSheetYear(balanceSheet?.priorYear, "priorYear", errorMessages);
  validateBalanceSheetAddsUp(priorYear, "priorYear", errorMessages);
  return { currentYear, priorYear };
}

// Micro-entity accounts show the prior year's balance sheet unless they are the company's first,
// which give the date of incorporation: it must be the period's start, and the accounts carry no
// prior year. Answers whether the request is first accounts.
function readMicroFirstAccounts(dateOfIncorporation, periodStart, priorYearValues, errorMessages) {
  if (dateOfIncorporation === undefined || dateOfIncorporation === null) return false;
  if (typeof dateOfIncorporation !== "string" || !isValidIsoDate(dateOfIncorporation)) {
    errorMessages.push("Invalid dateOfIncorporation - must be YYYY-MM-DD");
    return false;
  }
  const finding = comparativesFinding({ periodStart, dateOfIncorporation, hasPriorYear: Boolean(priorYearValues) });
  if (finding === "first-accounts-start-on-incorporation") {
    errorMessages.push("dateOfIncorporation must equal periodStart: a company's first accounts start on the day it was incorporated");
  } else if (finding === "first-accounts-have-no-prior-year") {
    errorMessages.push("dateOfIncorporation marks first accounts, which have no preceding year: leave out balanceSheet.priorYear");
  }
  return true;
}

// A dormant company had no significant accounting transaction in the period, so its profit and
// loss reserve and its capital and reserves end the period where they began.
function validateDormantFiling({ currentYear, priorYear, dormantTradingStatus, shareClass, numericNominalValue, errorMessages }) {
  if (!DORMANT_TRADING_STATUSES.includes(dormantTradingStatus)) {
    errorMessages.push(`Invalid or missing dormantTradingStatus - must be one of ${DORMANT_TRADING_STATUSES.join(", ")}`);
  }
  if (!SHARE_CLASSES.includes(shareClass)) {
    errorMessages.push(`Invalid or missing shareClass - must be one of ${SHARE_CLASSES.join(", ")}`);
  }
  if (!Number.isFinite(numericNominalValue) || numericNominalValue <= 0) {
    errorMessages.push("Invalid or missing nominalValue - must be a number above zero");
  } else if (
    Number.isFinite(currentYear.calledUpShareCapital) &&
    sharesIssuedFor(currentYear.calledUpShareCapital, numericNominalValue) === null
  ) {
    errorMessages.push("balanceSheet.currentYear.calledUpShareCapital is not a whole number of shares at the nominal value");
  }
  if (
    currentYear.calledUpShareCapitalNotPaid > 0 &&
    Number.isFinite(numericNominalValue) &&
    numericNominalValue > 0 &&
    (currentYear.calledUpShareCapitalNotPaid > currentYear.calledUpShareCapital ||
      sharesIssuedFor(currentYear.calledUpShareCapital - currentYear.calledUpShareCapitalNotPaid, numericNominalValue) === null)
  ) {
    errorMessages.push(
      "balanceSheet.currentYear.calledUpShareCapitalNotPaid must be a whole number of shares at the nominal value and no more than the called up share capital",
    );
  }
  if (
    Number.isFinite(currentYear.profitAndLossAccount) &&
    Number.isFinite(priorYear?.profitAndLossAccount) &&
    currentYear.profitAndLossAccount !== priorYear.profitAndLossAccount
  ) {
    errorMessages.push("A dormant company cannot report a profit or loss: profitAndLossAccount must equal the prior year");
  }
}

function extractAndValidateBalanceSheetYear(yearValues, yearLabel, errorMessages) {
  const year = {};
  for (const field of BALANCE_SHEET_FIELDS) {
    const rawValue = yearValues?.[field];
    const numericValue = Number(rawValue);
    if (rawValue === undefined || rawValue === null || !Number.isFinite(numericValue)) {
      errorMessages.push(`Invalid or missing balanceSheet.${yearLabel}.${field}`);
    }
    year[field] = numericValue;
  }
  for (const field of OPTIONAL_BALANCE_SHEET_FIELDS) {
    const rawValue = yearValues?.[field];
    if (rawValue === undefined || rawValue === null || rawValue === "") continue;
    const numericValue = Number(rawValue);
    if (!Number.isFinite(numericValue) || numericValue < 0) {
      errorMessages.push(`Invalid balanceSheet.${yearLabel}.${field} - must be a number of pounds, zero or more`);
    } else {
      year[field] = numericValue;
    }
  }
  return year;
}

// The page derives and shows these totals; the Lambda re-derives them so a filing can never
// reach the gateway with a balance sheet that does not balance, regardless of what the client sent.
function validateBalanceSheetAddsUp(year, yearLabel, errorMessages) {
  if (BALANCE_SHEET_FIELDS.some((field) => !Number.isFinite(year[field]))) {
    return; // Already reported as missing/invalid above.
  }
  const netCurrentAssets = year.currentAssets + (year.prepaymentsAccruedIncome ?? 0) - year.creditorsWithinOneYear;
  const totalAssetsLessCurrentLiabilities = (year.calledUpShareCapitalNotPaid ?? 0) + year.fixedAssets + netCurrentAssets;
  const netAssets =
    totalAssetsLessCurrentLiabilities -
    year.creditorsAfterOneYear -
    (year.provisionsForLiabilities ?? 0) -
    (year.accrualsDeferredIncome ?? 0);
  if (netAssets !== year.capitalAndReserves) {
    errorMessages.push(`balanceSheet.${yearLabel}.capitalAndReserves does not equal net assets (${netAssets})`);
  }
  const mismatch = capitalAndReservesMismatch(year);
  if (mismatch) errorMessages.push(capitalAndReservesMessage(mismatch, YEAR_NAMES[yearLabel]));
}

// The envelope left, so Companies House may have it. The filing stays pending with its request
// data, the page polls it by number, and a late ACCEPT still gets its receipt, email and charge.
async function submittedWithOutcomeUnknown({ request, responseHeaders, submissionNumber, userSub, clientId, error, data, lock }) {
  await recordOutcomeUnknown({ userSub, submissionNumber, kind: "accounts", data, lock });
  lock.kept = true;
  await recordSubmissionFailure({
    failure: "gateway-outcome-unknown",
    summary: "Companies House accounts sent with no answer from the gateway; kept pending",
    userSub,
    detail: { submissionNumber, error: error.message },
    clientId,
  });
  return http201CreatedResponse({ request, headers: { ...responseHeaders }, data: { submissionNumber } });
}

async function recordSubmissionFailure({ failure, summary, userSub, detail = {}, clientId }) {
  await publishActivityFailureEvent({
    event: "companies-house-accounts-failed",
    summary,
    failure,
    userSub,
    actor: resolveActorClass(),
    clientId,
    detail,
  });
}

// The register's profile gives the registered office a request leaves out, the jurisdiction Welsh
// accounts need and whether accounts that give a date of incorporation are the company's first. A
// filing reads it once, as one of the limited lookups. Answers {failure} with the
// JSON error of a read that was refused, failed or could not be made, and otherwise {profile}, which
// is null for a company the register does not hold.
async function readFilingProfile({ request, responseHeaders, userSub, companyNumber }) {
  const { answer, failure } = await limitedLookup({
    request,
    headers: responseHeaders,
    userSub,
    calls: LOOKUP_CALLS.profile,
    read: () => getCompanyProfile(companyNumber),
    notRead: {
      message: "The Companies House register could not be read, so the accounts were not filed. Try again later.",
      reason: "company-profile-not-read",
    },
  });
  if (failure) return { failure };
  // No company is a company with no profile; any other failed read is its own JSON error.
  if (!answer.profile && answer.chResponse && answer.chResponse.status !== 404) {
    return { failure: await lookupFailureResponse(request, answer.chResponse, responseHeaders) };
  }
  return { profile: answer.profile ?? null };
}

// The checks of the accounts against the register and the user's own receipts, in order: the one
// limited read of the company's profile (the registered office fill, the Welsh check and first
// accounts take it), a revision against the receipt it names, then the register's checks. Answers
// the response that refuses the filing, or undefined.
async function refuseAgainstTheRegister({ request, responseHeaders, userSub, accounts, errorMessages }) {
  let filingProfile = null;
  if (!accounts.registeredOffice?.addressLine1 || accounts.documentLanguage === "cy" || accounts.dateOfIncorporation) {
    const read = await readFilingProfile({ request, responseHeaders, userSub, companyNumber: accounts.companyNumber });
    if (read.failure) return read.failure;
    filingProfile = read.profile;
    await fillRegisteredOffice(accounts, errorMessages, { readProfile: async () => ({ profile: read.profile }) });
    if (accounts.documentLanguage === "cy") checkWelshCompany(read.profile?.jurisdiction, errorMessages);
  }
  // Revised accounts that name the receipt of the accounts they revise are checked against it, under
  // the signed-in user's own receipts, by the rules the page applies.
  const revisesReceipt = accounts.revision?.revisesReceipt;
  if (revisesReceipt) {
    const revisedReceipt = (await getReceipt(userSub, revisesReceipt.replace(/\.json$/, ""))) ?? null;
    const refusal = revisedReceiptRefusal(revisedReceipt, accounts.companyNumber, {
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
    });
    if (refusal) errorMessages.push(refusal);
  }
  if (errorMessages.length > 0) {
    return buildValidationError(request, errorMessages, responseHeaders);
  }
  // Revised accounts that name no receipt replace accounts filed another way, which the register holds.
  if (accounts.revision && !revisesReceipt) {
    const revisionRefusal = await refuseRevisionWithNothingToReplace({
      request,
      headers: responseHeaders,
      userSub,
      companyNumber: accounts.companyNumber,
      periodEnd: accounts.periodEnd,
    });
    if (revisionRefusal) return revisionRefusal;
  }
  if (accounts.dateOfIncorporation) {
    const notFirst = refuseFirstAccountsTheRegisterDoesNotHold(request, responseHeaders, accounts, filingProfile);
    if (notFirst) return notFirst;
  }
  return undefined;
}

async function refuseClientNotAuthorised({ request, responseHeaders, userSub, clientId }) {
  logger.warn({ message: "Client-scoped request refused: not authorised for Companies House filing", clientId });
  await recordSubmissionFailure({
    failure: "client-not-authorised",
    summary: "Companies House accounts blocked: client not authorised",
    userSub,
    clientId,
  });
  return http403ForbiddenResponse({
    request,
    headers: responseHeaders,
    message: "Client is not authorised for Companies House filing",
    error: { code: "client-not-authorised" },
  });
}

// HTTP request/response, aware Lambda ingestHandler function
// A lock the filing claimed and did not keep, because nothing reached Companies House or the
// gateway refused the envelope, is given back.
export async function ingestHandler(event) {
  const lock = { claimed: false, kept: false };
  try {
    return await fileAccounts(event, lock);
  } finally {
    if (!lock.kept) await releaseFilingLock(lock);
  }
}

async function fileAccounts(event, lock) {
  await initializeSalt();
  validateEnv(["COMPANIES_HOUSE_XMLGW_URI", "COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME", "COMPANIES_HOUSE_PACKAGE_REFERENCE"]);

  const { request, requestId } = extractRequest(event);
  const oversized = refuseOversizedBody(event, request);
  if (oversized) return oversized;
  const responseHeaders = { "Content-Type": "application/json" };

  // A practice acting for a client names the client instead of a company number; read early
  // so it can be passed into bundle enforcement's own practice check.
  const clientId = parseRequestBody(event)?.clientId || undefined;

  let userSub;
  let client;
  try {
    ({ userSub, client } = await enforceBundles(event, { clientId }));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  const revisionRefusal = refuseRevisionWhenNotEnabled(event, request, parseRequestBody(event)?.revision != null);
  if (revisionRefusal) return revisionRefusal;

  const jointFilingRefusal = await refuseJointFilingIdOnAccountsWhenNotOpen(event, request, parseRequestBody(event)?.jointFilingId != null);
  if (jointFilingRefusal) return jointFilingRefusal;

  if (event?.requestContext?.http?.method === "HEAD") {
    return http200OkResponse({
      request,
      headers: { ...responseHeaders },
      data: {},
    });
  }

  const needsCodesEntryAuthorisation = Boolean(clientId) && !isClientAuthorisedForService(client, AGENT_AUTHORISATION_SERVICE);
  if (needsCodesEntryAuthorisation && parseRequestBody(event)?.codesEntryId === undefined) {
    return refuseClientNotAuthorised({ request, responseHeaders, userSub, clientId });
  }

  const codes = await applyCodesEntry(event, {
    userSub,
    kind: "accounts",
    ...(clientId ? { clientScope: { companyNumber: client.identifiers?.companyNumber } } : {}),
  });
  if (codes.failure) {
    return buildValidationError(request, [codes.failure], responseHeaders);
  }
  const filingEvent = codes.event;

  const errorMessages = [];
  const accounts = extractAndValidateAccountsParameters(filingEvent, errorMessages, { clientId });
  const filingBody = parseRequestBody(filingEvent);
  // Held in this call only: it goes to the envelope builder and nowhere else.
  const ownPresenter = readOwnPresenterFromBody(filingBody, errorMessages);
  const jointFilingId = readJointFilingId(filingBody, errorMessages);
  const formRequest = sanitiseFormRequest(filingBody);

  if (errorMessages.length > 0) {
    return buildValidationError(request, errorMessages, responseHeaders);
  }

  // A client-scoped request resolves its company number from the client row, never from the
  // body: buildMicroEntityAccounts and buildAccountsSubmission below both read it off `accounts`.
  if (clientId) {
    accounts.companyNumber = client.identifiers?.companyNumber;
  }
  const registerRefusal = await refuseAgainstTheRegister({ request, responseHeaders, userSub, accounts, errorMessages });
  if (registerRefusal) return registerRefusal;

  // One accounts filing for a company and period at a time, before its tokens are checked.
  Object.assign(lock, {
    userSub,
    requestId,
    lockId: companiesHouseFilingLockId({ kind: "accounts", companyNumber: accounts.companyNumber, period: accounts.periodEnd }),
  });
  const inProgress = await refuseWhileFilingInProgress(lock, { request, responseHeaders });
  if (inProgress) return inProgress;

  const asyncRequestsTableName = process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME;
  // Forwarded to the gateway call so the simulator's Gov-Test-Scenario handling can be driven
  // from the page's developer-mode field; the real gateway ignores headers it does not know.
  const govTestScenario = getHeader(event.headers, "Gov-Test-Scenario");
  // The test and live gateways expect the opposite of each other on both: the test service wants
  // GatewayTest set and a package reference it has issued, the live service wants neither. Both
  // come from the deployment's own environment, never hardcoded here.
  const gatewayTest = process.env.COMPANIES_HOUSE_GATEWAY_TEST === "true";
  const packageReference = process.env.COMPANIES_HOUSE_PACKAGE_REFERENCE;

  const chargeActivityId = accounts.regime === "small-company" ? "file-small-company-accounts" : "file-micro-entity-accounts";
  // A joint filing sends the accounts and then the return, so the whole filing must be paid for
  // before Companies House receives anything.
  const tokenRefusal = await refuseWhenOutOfTokens({
    request,
    headers: responseHeaders,
    userId: userSub,
    activityId: chargeActivityId,
    alsoActivityIds: jointFilingId ? ["file-company-tax-return"] : [],
  });
  if (tokenRefusal) {
    await recordSubmissionFailure({
      failure: "tokens-exhausted",
      summary: "Companies House accounts blocked: submission allowance used up",
      userSub,
      clientId,
    });
    return tokenRefusal;
  }

  let submissionNumber;
  let envelopeSent = false;
  let inProgressData;
  try {
    const ixbrl = buildAccountsIxbrl(accounts);
    submissionNumber = await allocateSubmissionNumber();
    const { presenterId, presenterCode } = ownPresenter ?? (await resolvePresenterCredentials());

    const echoedValues = echoedValuesOf(accounts, userSub);
    inProgressData = {
      // The company whose cached register answers accepted accounts drop.
      companyNumber: accounts.companyNumber,
      // The period the accounts cover, which the receipt keeps for the receipts list.
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      filedDocument: ixbrl,
      chargeActivityId,
      // The keyed hashes of the names and addresses the accounts send, so a rejection read later can
      // be stripped of them.
      ...(echoedValues ? { echoedValues } : {}),
      ...jointFilingFields(jointFilingId),
      ...amendedFields(Boolean(accounts.revision)),
      ...revisesReceiptFields(accounts.revision?.revisesReceipt),
      ...formRequestFields(formRequest),
      // The document's own language, which the filing keeps; it does not follow the page language.
      ...(accounts.documentLanguage === "cy" ? { documentLanguage: "cy" } : {}),
      // The reader's language choice, so the receipt email of an accepted filing is in it.
      ...(getHeader(event.headers, "X-Site-Language") === "cy" ? { language: "cy" } : {}),
      // A practice's filing for a client: its receipt is the client's.
      ...(clientId ? { clientId } : {}),
    };
    await recordSubmissionInProgress({
      userSub,
      submissionNumber,
      kind: "accounts",
      underOwnPresenter: Boolean(ownPresenter),
      data: inProgressData,
      lock,
    });

    const submissionXml = buildAccountsSubmission({
      presenterId,
      presenterCode,
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      companyAuthenticationCode: accounts.companyAuthCode,
      packageReference,
      submissionNumber,
      dateSigned: accounts.dateOfApproval,
      ixbrl,
      gatewayTest,
      language: accounts.documentLanguage === "cy" ? "CY" : undefined,
    });

    envelopeSent = true;
    const gatewayResponse = await postToGateway(submissionXml, govTestScenario ? { "Gov-Test-Scenario": govTestScenario } : {});
    const parsed = parseGatewayResponse(gatewayResponse.data);

    if (parsed.errors?.length) {
      // What is kept and answered of a rejection: its texts with any value the request sent taken out.
      const answered = withoutRequestValues(parsed, { ...accounts, ownPresenter });
      await putAsyncRequest(
        userSub,
        submissionNumber,
        "failed",
        { ...answered, ...jointFilingFields(jointFilingId), ...amendedFields(Boolean(accounts.revision)) },
        asyncRequestsTableName,
      );
      await recordSubmissionFailure({
        failure: "gateway-rejected-envelope",
        summary: "Companies House accounts submission rejected by the gateway",
        userSub,
        detail: { errors: answered.errors },
        clientId,
      });
      if (hasInvalidCompanyAuthenticationCodeError(parsed.errors)) {
        return http400BadRequestResponse({
          request,
          headers: { ...responseHeaders },
          message: INVALID_COMPANY_AUTHENTICATION_CODE_MESSAGE,
          error: { reason: INVALID_COMPANY_AUTHENTICATION_CODE_REASON, submissionNumber, errors: answered.errors },
        });
      }
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: "Companies House rejected the accounts submission envelope",
        error: { submissionNumber, errors: answered.errors },
      });
    }

    lock.kept = true;
    await publishActivityEvent({
      event: "companies-house-accounts-submitted",
      summary: "Companies House micro-entity accounts submitted",
      userSub,
      clientId,
    });

    return http201CreatedResponse({
      request,
      headers: { ...responseHeaders },
      data: {
        submissionNumber,
        gatewayTimestamp: parsed.gatewayTimestamp,
        pollInterval: parsed.pollInterval,
      },
    });
  } catch (error) {
    logger.error({ message: "Unexpected error submitting Companies House accounts", error: error.message, stack: error.stack });
    if (envelopeSent && !gatewayRequestNotDelivered(error))
      return submittedWithOutcomeUnknown({
        request,
        responseHeaders,
        submissionNumber,
        userSub,
        clientId,
        error,
        data: inProgressData,
        lock,
      });
    if (submissionNumber) {
      await putAsyncRequest(userSub, submissionNumber, "failed", { message: "Internal server error" }, asyncRequestsTableName);
    }
    await recordSubmissionFailure({
      failure: "internal-error",
      summary: "Companies House accounts submission failed unexpectedly",
      userSub,
      clientId,
    });
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: "Internal server error",
      error: error.message,
    });
  }
}
