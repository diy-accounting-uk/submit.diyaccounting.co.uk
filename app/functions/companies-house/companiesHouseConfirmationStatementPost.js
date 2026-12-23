// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/companies-house/companiesHouseConfirmationStatementPost.js
// Builds the ConfirmationAndVerificationStatement body, wraps it in a GovTalk envelope and submits
// it to the Companies House XML Gateway. The company authentication code and every director's
// personal code the user types go into the envelope only, are never logged, and are dropped once
// this call returns - the same rule companiesHouseAccountsPost.js already follows for its own
// authentication code.

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  parseRequestBody,
  buildValidationError,
  http200OkResponse,
  http201CreatedResponse,
  http402PaymentRequiredResponse,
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
import { applyCodesEntry } from "../../services/companiesHouseCodesEntry.js";
import {
  isValidCompanyNumber,
  isValidCompaniesHousePersonalCode,
  http403ForbiddenFromBundleEnforcement,
} from "../../services/companiesHouseApi.js";
import { isValidIsoDate } from "../../lib/hmrcValidation.js";
import {
  buildConfirmationStatementBody,
  selectConfirmationStatementSchema,
} from "../../services/companiesHouseConfirmationStatementXml.js";
import {
  buildConfirmationStatementSubmission,
  buildPaymentPeriodsRequest,
  parsePaymentPeriodsResponse,
  allocateSubmissionNumber,
  resolvePresenterCredentials,
  postToGateway,
  gatewayRequestNotDelivered,
  parseGatewayResponse,
} from "../../services/companiesHouseXmlGateway.js";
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
import { hasPaidCharge, markChargeUsed, isAccountHeld, refuseHeldAccountFee, refusedChargeCode } from "../../services/activityCharges.js";
import { readOwnPresenterFromBody } from "../../services/companiesHouseOwnPresenter.js";
import { COMPANIES_HOUSE_FORMS } from "../../../web/public/lib/companies-house-forms.js";
import { gatewayFieldProblems } from "../../../web/public/lib/companies-house-gateway-text.js";
import { withoutRequestValues } from "../../services/companiesHouseErrorText.js";

const logger = createLogger({ source: "app/functions/companies-house/companiesHouseConfirmationStatementPost.js" });

const MIN_COMPANY_AUTH_CODE_LENGTH = 6;
const MAX_COMPANY_AUTH_CODE_LENGTH = 8;
const MAX_SIC_CODES = 4;
const MAX_OFFICERS = 50;

// Matches the activity id file-confirmation-statement carries in submit.catalogue.toml, and the
// subjectKey the fileConfirmationStatement.html journey sends billingActivityCheckoutPost.js when
// it opens the per-filing Stripe Checkout Session.
const CONFIRMATION_STATEMENT_ACTIVITY_ID = "file-confirmation-statement";

function buildConfirmationStatementChargeSubjectKey(companyNumber, reviewDate) {
  return `${companyNumber}:${reviewDate}`;
}

// COMPANIES_HOUSE_CS_FEE_WAIVED_COMPANY_NUMBERS lists the company numbers whose confirmation
// statement fee lands on DIY Accounting's own Companies House credit account, not on Stripe -
// scoped to specific companies so a value set for the operator's own filings never waives a
// customer's fee.
function parseFeeWaivedCompanyNumbers(rawValue) {
  return (rawValue || "")
    .split(",")
    .map((companyNumber) => companyNumber.trim())
    .filter((companyNumber) => companyNumber.length > 0);
}

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/companies-house/confirmation-statement", ingestHandler);
  registerLambdaRoute(app, "head", "/api/v1/companies-house/confirmation-statement", ingestHandler);
}
/* v8 ignore stop */

function validateOfficers(officers, errorMessages) {
  if (officers !== undefined && (!Array.isArray(officers) || officers.length > MAX_OFFICERS)) {
    errorMessages.push(`Invalid officers - must be an array of at most ${MAX_OFFICERS} entries`);
    return;
  }
  for (const officer of officers || []) {
    if (!officer || typeof officer !== "object" || Array.isArray(officer)) {
      errorMessages.push("Every officer entry must be an object");
    }
  }
}

// Normalises each director's personal code to the 11-character form the XML Gateway accepts
// (uppercase, hyphens stripped) and reports every code that still isn't 11 letters-and-digits once
// normalised - the shape behind GovTalk error 9999 "Invalid CompaniesHousePersonalCode format".
function validateAndNormaliseDirectors(directors, errorMessages) {
  if (!Array.isArray(directors) || directors.length === 0) {
    errorMessages.push("At least one director's verification statement is required");
    return directors;
  }
  return directors.map((director) => {
    const { valid: personalCodeValid, normalised: normalisedPersonalCode } = isValidCompaniesHousePersonalCode(director?.personalCode);
    if (!personalCodeValid) {
      errorMessages.push("Invalid director personalCode - must be the 11-character Companies House personal code, letters and digits");
    }
    if (!director?.forename || !director?.surname) {
      errorMessages.push("Every director requires a forename and surname");
    }
    if (!director?.dob || !isValidIsoDate(director.dob)) {
      errorMessages.push("Every director requires a valid date of birth (YYYY-MM-DD)");
    }
    return { ...director, personalCode: normalisedPersonalCode };
  });
}

// Extracts and validates a confirmation statement request. Shared with the render Lambda, which
// never needs the company authentication code because it never reaches the gateway.
export function extractAndValidateConfirmationStatementParameters(event, errorMessages, { requireCompanyAuthCode = true } = {}) {
  const parsedBody = parseRequestBody(event) || {};
  const {
    companyNumber,
    companyName,
    companyAuthCode,
    dateSigned,
    reviewDate,
    sicCodes,
    statementOfCapital,
    shareholdings,
    registeredEmailAddress,
    lawfulPurposeStatementAccepted,
    stateConfirmationAccepted,
    directors,
    officers,
  } = parsedBody;

  const { valid: companyNumberValid, normalised: normalisedCompanyNumber } = isValidCompanyNumber(companyNumber);
  if (!companyNumberValid) {
    errorMessages.push("Invalid company number - must be 8 characters");
  }

  const trimmedCompanyName = typeof companyName === "string" ? companyName.trim() : "";
  if (!trimmedCompanyName) {
    errorMessages.push("Missing companyName");
  }

  let trimmedCompanyAuthCode;
  if (requireCompanyAuthCode) {
    trimmedCompanyAuthCode = typeof companyAuthCode === "string" ? companyAuthCode.trim() : "";
    if (trimmedCompanyAuthCode.length < MIN_COMPANY_AUTH_CODE_LENGTH || trimmedCompanyAuthCode.length > MAX_COMPANY_AUTH_CODE_LENGTH) {
      errorMessages.push(`Invalid companyAuthCode - must be ${MIN_COMPANY_AUTH_CODE_LENGTH} to ${MAX_COMPANY_AUTH_CODE_LENGTH} characters`);
    }
  }

  if (!dateSigned || !isValidIsoDate(dateSigned)) {
    errorMessages.push("Invalid or missing dateSigned - must be YYYY-MM-DD");
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  if (!reviewDate || !isValidIsoDate(reviewDate)) {
    errorMessages.push("Invalid or missing reviewDate - must be YYYY-MM-DD");
  } else if (reviewDate > today) {
    errorMessages.push("reviewDate must not be in the future");
  }

  if (sicCodes !== undefined && (!Array.isArray(sicCodes) || sicCodes.length > MAX_SIC_CODES)) {
    errorMessages.push(`Invalid sicCodes - at most ${MAX_SIC_CODES} are allowed`);
  }

  for (const holding of shareholdings || []) {
    if (!holding?.shareClass) {
      errorMessages.push("Every shareholding must carry a shareClass");
    }
  }

  if (!lawfulPurposeStatementAccepted) {
    errorMessages.push("The user must accept the lawful purpose statement");
  }

  if (!stateConfirmationAccepted) {
    errorMessages.push("The user must accept the statement of confirmation");
  }

  validateOfficers(officers, errorMessages);

  // Directors carry a verification statement only for ConfirmationAndVerificationStatement-v1-0 -
  // once every officer is verified the statement uses ConfirmationStatement-v1-3, which carries no
  // verification block, so no director row is required.
  const requiresVerificationStatement = selectConfirmationStatementSchema(officers).rootElement === "ConfirmationAndVerificationStatement";
  const normalisedDirectors = requiresVerificationStatement ? validateAndNormaliseDirectors(directors, errorMessages) : directors;

  errorMessages.push(
    ...gatewayFieldProblems(
      { shareholdings, statementOfCapital, directors: normalisedDirectors },
      COMPANIES_HOUSE_FORMS["confirmation-statement"].textFields,
    ),
  );

  return {
    companyNumber: normalisedCompanyNumber,
    companyName: trimmedCompanyName,
    ...(requireCompanyAuthCode ? { companyAuthCode: trimmedCompanyAuthCode } : {}),
    dateSigned,
    reviewDate,
    sicCodes,
    statementOfCapital,
    shareholdings,
    registeredEmailAddress,
    stateConfirmationAccepted,
    directors: normalisedDirectors,
    officers,
  };
}

// The envelope left, so Companies House may have it. The filing stays pending with its request
// data, the page polls it by number, and a late ACCEPT still gets its receipt and email, and marks
// the paid fee used.
async function submittedWithOutcomeUnknown({ request, responseHeaders, submissionNumber, userSub, error, data, lock }) {
  await recordOutcomeUnknown({ userSub, submissionNumber, kind: "confirmation-statement", data, lock });
  lock.kept = true;
  await recordSubmissionFailure({
    failure: "gateway-outcome-unknown",
    summary: "Companies House confirmation statement sent with no answer from the gateway; kept pending",
    userSub,
    detail: { submissionNumber, error: error.message },
  });
  return http201CreatedResponse({ request, headers: { ...responseHeaders }, data: { submissionNumber } });
}

async function recordSubmissionFailure({ failure, summary, userSub, detail = {} }) {
  await publishActivityFailureEvent({
    event: "companies-house-confirmation-statement-failed",
    summary,
    failure,
    userSub,
    actor: resolveActorClass(),
    detail,
  });
}

// HTTP request/response, aware Lambda ingestHandler function
// A lock the filing claimed and did not keep, because nothing reached Companies House or the
// gateway refused the envelope, is given back.
export async function ingestHandler(event) {
  const lock = { claimed: false, kept: false };
  try {
    return await fileConfirmationStatement(event, lock);
  } finally {
    if (!lock.kept) await releaseFilingLock(lock);
  }
}

async function fileConfirmationStatement(event, lock) {
  await initializeSalt();
  validateEnv(["COMPANIES_HOUSE_XMLGW_URI", "COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME", "COMPANIES_HOUSE_PACKAGE_REFERENCE"]);

  const { request, requestId } = extractRequest(event);
  const oversized = refuseOversizedBody(event, request);
  if (oversized) return oversized;
  const responseHeaders = { "Content-Type": "application/json" };

  let userSub;
  try {
    ({ userSub } = await enforceBundles(event));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  if (event?.requestContext?.http?.method === "HEAD") {
    return http200OkResponse({
      request,
      headers: { ...responseHeaders },
      data: {},
    });
  }

  const codes = await applyCodesEntry(event, { userSub, kind: "confirmation-statement" });
  if (codes.failure) {
    return buildValidationError(request, [codes.failure], responseHeaders);
  }
  const filingEvent = codes.event;

  const errorMessages = [];
  const statement = extractAndValidateConfirmationStatementParameters(filingEvent, errorMessages);
  // Held in this call only: it goes to the envelope builders and nowhere else.
  const ownPresenter = readOwnPresenterFromBody(parseRequestBody(filingEvent), errorMessages);

  if (errorMessages.length > 0) {
    return buildValidationError(request, errorMessages, responseHeaders);
  }

  const asyncRequestsTableName = process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME;
  const gatewayTest = process.env.COMPANIES_HOUSE_GATEWAY_TEST === "true";
  const packageReference = process.env.COMPANIES_HOUSE_PACKAGE_REFERENCE;
  // Forwarded to the gateway call so the simulator's Gov-Test-Scenario handling can be driven
  // from the page's developer-mode field; the real gateway ignores headers it does not know.
  const govTestScenario = getHeader(event.headers, "Gov-Test-Scenario");

  // One confirmation statement for a company at a time, before its fee is checked: a twin would
  // pass the fee check, which marks the fee used only on acceptance.
  Object.assign(lock, {
    userSub,
    requestId,
    lockId: companiesHouseFilingLockId({ kind: "confirmation-statement", companyNumber: statement.companyNumber }),
  });
  const inProgress = await refuseWhileFilingInProgress(lock, { request, responseHeaders });
  if (inProgress) return inProgress;

  let submissionNumber;
  let envelopeSent = false;
  let inProgressData = {};
  try {
    const { presenterId, presenterCode } = ownPresenter ?? (await resolvePresenterCredentials());
    const gatewayHeaders = govTestScenario ? { "Gov-Test-Scenario": govTestScenario } : {};
    const subjectKey = buildConfirmationStatementChargeSubjectKey(statement.companyNumber, statement.reviewDate);

    const feeWaivedCompanyNumbers = parseFeeWaivedCompanyNumbers(process.env.COMPANIES_HOUSE_CS_FEE_WAIVED_COMPANY_NUMBERS || "");
    let shouldMarkChargeUsed = false;
    // Under the customer's own presenter, Companies House charges its fee to the credit account
    // behind that presenter, so Submit takes no fee of its own, the same as for a waived company.
    if (!ownPresenter && !feeWaivedCompanyNumbers.includes(statement.companyNumber)) {
      const paymentPeriodsXml = buildPaymentPeriodsRequest({
        presenterId,
        presenterCode,
        companyNumber: statement.companyNumber,
        companyAuthenticationCode: statement.companyAuthCode,
        gatewayTest,
      });
      // Never carries the caller's own Gov-Test-Scenario: that header drives the outcome of the
      // submission this fee check gates, and this is our own gate, not part of what a developer
      // is testing when they set it.
      const paymentPeriodsGatewayResponse = await postToGateway(paymentPeriodsXml, {});
      const paymentPeriodsParsed = parseGatewayResponse(paymentPeriodsGatewayResponse.data);
      const paymentPeriodsAnswered = withoutRequestValues(paymentPeriodsParsed, { ...statement, ownPresenter });

      if (paymentPeriodsParsed.errors?.length) {
        logger.warn({
          message: "Companies House rejected the PaymentPeriodsRequest",
          companyNumber: statement.companyNumber,
          errors: paymentPeriodsAnswered.errors,
        });
        if (hasInvalidCompanyAuthenticationCodeError(paymentPeriodsParsed.errors)) {
          return http400BadRequestResponse({
            request,
            headers: { ...responseHeaders },
            message: INVALID_COMPANY_AUTHENTICATION_CODE_MESSAGE,
            error: { reason: INVALID_COMPANY_AUTHENTICATION_CODE_REASON, errors: paymentPeriodsAnswered.errors },
          });
        }
        return http500ServerErrorResponse({
          request,
          headers: { ...responseHeaders },
          message: "Companies House rejected the payment periods request",
          error: { errors: paymentPeriodsAnswered.errors },
        });
      }

      const paymentPeriods = parsePaymentPeriodsResponse(paymentPeriodsGatewayResponse.data);
      const paymentPeriodPaid = paymentPeriods?.periods?.[0]?.periodPaid ?? false;

      if (!paymentPeriodPaid) {
        if (!(await hasPaidCharge(userSub, CONFIRMATION_STATEMENT_ACTIVITY_ID, subjectKey))) {
          const refusedCode = await refusedChargeCode(userSub, CONFIRMATION_STATEMENT_ACTIVITY_ID, subjectKey);
          return http402PaymentRequiredResponse({
            request,
            headers: { ...responseHeaders },
            message: "This confirmation statement's payment period carries a fee - pay before submitting",
            error: { code: refusedCode ?? "fee-due" },
          });
        }
        // A held account's paid fee is refunded and nothing is sent, so Submit keeps no fee it cannot file.
        if (await isAccountHeld(userSub)) {
          const refusal = await refuseHeldAccountFee(userSub, CONFIRMATION_STATEMENT_ACTIVITY_ID, subjectKey, "the fee");
          return http403ForbiddenResponse({ request, headers: { ...responseHeaders }, ...refusal });
        }
        shouldMarkChargeUsed = true;
      }
    }

    const statementXml = buildConfirmationStatementBody({
      reviewDate: statement.reviewDate,
      sicCodes: statement.sicCodes,
      statementOfCapital: statement.statementOfCapital,
      shareholdings: statement.shareholdings,
      registeredEmailAddress: statement.registeredEmailAddress,
      stateConfirmationAccepted: statement.stateConfirmationAccepted,
      directors: statement.directors,
      officers: statement.officers,
    });
    // The envelope's FormIdentifier must name the same schema the body was built against, or the
    // gateway rejects the submission with error 604.
    const { rootElement: formIdentifier } = selectConfirmationStatementSchema(statement.officers);

    submissionNumber = await allocateSubmissionNumber();

    // The reader's language choice, so the receipt email of an accepted filing is in it.
    const welsh = getHeader(event.headers, "X-Site-Language") === "cy";
    const echoedValues = echoedValuesOf(statement, userSub);
    inProgressData = {
      // The company whose cached register answers an accepted statement drops.
      companyNumber: statement.companyNumber,
      // The date the statement is made up to, which its receipt names as the period it covers.
      madeUpDate: statement.reviewDate,
      ...(welsh ? { language: "cy" } : {}),
      // The keyed hashes of the names and addresses the statement sends, so a rejection read later
      // can be stripped of them.
      ...(echoedValues ? { echoedValues } : {}),
      // A statement accepted after its envelope got no answer marks the paid fee used then.
      ...(shouldMarkChargeUsed ? { feeCharge: { activityId: CONFIRMATION_STATEMENT_ACTIVITY_ID, subjectKey } } : {}),
    };
    await recordSubmissionInProgress({
      userSub,
      submissionNumber,
      kind: "confirmation-statement",
      underOwnPresenter: Boolean(ownPresenter),
      data: inProgressData,
      lock,
    });

    const submissionXml = buildConfirmationStatementSubmission({
      presenterId,
      presenterCode,
      companyNumber: statement.companyNumber,
      companyName: statement.companyName,
      companyAuthenticationCode: statement.companyAuthCode,
      packageReference,
      formIdentifier,
      submissionNumber,
      dateSigned: statement.dateSigned,
      statementXml,
      gatewayTest,
    });

    envelopeSent = true;
    const gatewayResponse = await postToGateway(submissionXml, gatewayHeaders);
    const parsed = parseGatewayResponse(gatewayResponse.data);
    // What is kept and answered of a rejection: its texts with any value the request sent taken out.
    const answered = withoutRequestValues(parsed, { ...statement, ownPresenter });

    if (parsed.errors?.length) {
      await putAsyncRequest(userSub, submissionNumber, "failed", answered, asyncRequestsTableName);
      await recordSubmissionFailure({
        failure: "gateway-rejected-envelope",
        summary: "Companies House confirmation statement rejected by the gateway",
        userSub,
        detail: { errors: answered.errors },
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
        message: "Companies House rejected the confirmation statement submission envelope",
        error: { submissionNumber, errors: answered.errors },
      });
    }

    if (shouldMarkChargeUsed) {
      await markChargeUsed(userSub, CONFIRMATION_STATEMENT_ACTIVITY_ID, subjectKey);
    }

    lock.kept = true;
    await publishActivityEvent({
      event: "companies-house-confirmation-statement-submitted",
      summary: "Companies House confirmation statement submitted",
      userSub,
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
    logger.error({
      message: "Unexpected error submitting Companies House confirmation statement",
      error: error.message,
      stack: error.stack,
    });
    if (envelopeSent && !gatewayRequestNotDelivered(error))
      return submittedWithOutcomeUnknown({ request, responseHeaders, submissionNumber, userSub, error, data: inProgressData, lock });
    if (submissionNumber) {
      await putAsyncRequest(userSub, submissionNumber, "failed", { message: "Internal server error" }, asyncRequestsTableName);
    }
    await recordSubmissionFailure({
      failure: "internal-error",
      summary: "Companies House confirmation statement submission failed unexpectedly",
      userSub,
    });
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: "Internal server error",
      error: error.message,
    });
  }
}
