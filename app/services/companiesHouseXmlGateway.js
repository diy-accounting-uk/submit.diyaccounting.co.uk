// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companiesHouseXmlGateway.js
// Builds and sends GovTalk envelopes for the Companies House XML Gateway (accounts filing and
// submission status polling). Separate from companiesHouseFilingApi.js, which is the OAuth-
// authorised REST filing client: the XML Gateway is a different transport (XML over HTTP, a
// presenter id/code instead of a bearer token) for a different resource (accounts, not the
// transaction-based filings the REST API carries).

import { createHash } from "node:crypto";
import { createLogger } from "../lib/logger.js";
import { DEFAULT_TIMEOUTS } from "../lib/httpFetch.js";
import { sendXmlToCompaniesHouse } from "./companiesHouseSend.js";
import { readSecret } from "../lib/cachedSecret.js";
import { executeDynamoDbCommand } from "../lib/dynamoDbClient.js";
import { withXmlDocument, firstElementText, firstElement, allElements, escapeXmlText } from "../lib/xmlDom.js";

const logger = createLogger({ source: "app/services/companiesHouseXmlGateway.js" });

const DEFAULT_XML_GATEWAY_URI = "https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway";

// The atomic counter backing allocateSubmissionNumber() lives in the same async-requests table
// the Lambda records the submission itself under (COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME),
// keyed apart from any real request id so it never collides with one. Submission numbers are
// unique per presenter across every form (accounts, confirmation statements, ...), so every form
// draws from this one counter; the key's own "accounts-submission-number-counter" text stays as
// the item's id, because renaming it would restart numbering and collide with numbers already used.
const SUBMISSION_NUMBER_COUNTER_KEY = { hashedSub: "companies-house-xmlgw", requestId: "accounts-submission-number-counter" };

// The gateway's GovTalk error number for an authorisation failure.
const GATEWAY_AUTHORISATION_FAILURE = 502;

// The presenter credentials the last resolvePresenterCredentials call returned, so a retry can
// tell an envelope built from our own secrets from one built from a user's own presenter.
let lastResolvedPresenter = null;

async function resolveSecret({ envVar, envArnVar, forceRefresh = false }) {
  if (process.env[envVar]) {
    return process.env[envVar];
  }
  const secretArn = process.env[envArnVar];
  if (!secretArn) {
    throw new Error(`Missing required environment variable ${envVar} or ${envArnVar}`);
  }
  return readSecret(secretArn, { forceRefresh });
}

const PRESENTER_SECRETS = {
  presenterId: { envVar: "COMPANIES_HOUSE_PRESENTER_ID", envArnVar: "COMPANIES_HOUSE_PRESENTER_ID_ARN" },
  presenterCode: { envVar: "COMPANIES_HOUSE_PRESENTER_CODE", envArnVar: "COMPANIES_HOUSE_PRESENTER_CODE_ARN" },
};

/**
 * Resolve the Companies House presenter id and authentication code, each cached for five minutes
 * the same way companiesHouseFilingApi.js's resolveClientSecret does.
 * @returns {Promise<{presenterId: string, presenterCode: string}>}
 */
export async function resolvePresenterCredentials() {
  const presenterId = await resolveSecret(PRESENTER_SECRETS.presenterId);
  const presenterCode = await resolveSecret(PRESENTER_SECRETS.presenterCode);
  lastResolvedPresenter = { presenterId, presenterCode };
  return { presenterId, presenterCode };
}

/**
 * The lowercase MD5 hex digest of a presenter credential. The gateway's IDAuthentication carries
 * this, not the credential itself: SenderID is the hashed presenter id, Authentication/Value is
 * the hashed presenter authentication code. Hash first, then lowercase - the wrong order returns
 * error 502, authorisation failure.
 * @param {string} value
 * @returns {string}
 */
export function hashPresenterCredential(value) {
  // MD5 is the Companies House XML Gateway protocol's own required digest for IDAuthentication,
  // not a security control this code chooses.
  // eslint-disable-next-line sonarjs/hashing
  return createHash("md5").update(String(value), "utf8").digest("hex").toLowerCase();
}

function buildHeaderXml({ requestClass, transactionId, gatewayTest, presenterId, presenterCode }) {
  return `<Header>
    <MessageDetails>
      <Class>${requestClass}</Class>
      <Qualifier>request</Qualifier>
      <TransactionID>${escapeXmlText(transactionId)}</TransactionID>
${gatewayTest ? "      <GatewayTest>1</GatewayTest>\n" : ""}    </MessageDetails>
    <SenderDetails>
      <IDAuthentication>
        <SenderID>${hashPresenterCredential(presenterId)}</SenderID>
        <Authentication>
          <Method>clear</Method>
          <Value>${hashPresenterCredential(presenterCode)}</Value>
        </Authentication>
      </IDAuthentication>
    </SenderDetails>
  </Header>`;
}

function buildEnvelopeXml({ requestClass, transactionId, gatewayTest, presenterId, presenterCode, bodyXml }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope">
  <EnvelopeVersion>1.0</EnvelopeVersion>
  ${buildHeaderXml({ requestClass, transactionId, gatewayTest, presenterId, presenterCode })}
  <GovTalkDetails>
    <Keys/>
  </GovTalkDetails>
  <Body>
    ${bodyXml}
  </Body>
</GovTalkMessage>
`;
}

/**
 * Build the GovTalk envelope for a FormSubmission: FormHeader, DateSigned, and either a Form body
 * (a form's own XML, e.g. the ConfirmationAndVerificationStatement element) or a Document (a
 * base64 attachment, e.g. iXBRL accounts), matching FormSubmission-v2-11.xsd's own sequence.
 *
 * The root FormSubmission element carries its own xsi:schemaLocation, naming
 * FormSubmission-v2-11.xsd, exactly as every published Companies House example
 * (fixtures/companies-house-xmlgw/ConfirmationStatement*.xml, ConfirmationAndVerificationStatement.xml)
 * shows it. Without it the gateway answers error 505 "Invalid schema URI supplied" on every form
 * this function submits, even though the inner Form element's own schemaLocation is correct.
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} input.companyNumber
 * @param {string} input.companyName
 * @param {string} input.companyAuthenticationCode
 * @param {string} input.packageReference - the value Companies House's XML team issues per
 *   environment (the test service and the live service each expect a different one); the caller
 *   resolves it from configuration. A blank or missing value throws rather than reaching the
 *   gateway, which otherwise answers every case with error 9999 "The package reference '' is
 *   invalid".
 * @param {string} input.gatewayClass - the GovTalk Class the gateway routes the envelope by, from
 *   the TIS's list of Class values, e.g. "Accounts" or "ReturnOfAllotmentShares"
 * @param {string} input.formIdentifier - the FormHeader's FormIdentifier, the name of the form's
 *   root element inside Form, e.g. "ConfirmationAndVerificationStatement" or "ReturnofAllotmentShares"
 * @param {"EN"|"CY"} [input.language] - the FormHeader Language, sent only when given
 * @param {string} input.submissionNumber - exactly 6 characters
 * @param {string} input.dateSigned - ISO date the director signed
 * @param {string} [input.formXml] - the form's own XML, sent inside Form
 * @param {object} [input.document] - sent inside Document when given
 * @param {string} input.document.data - the attachment's content, already base64-encoded
 * @param {string} input.document.date
 * @param {string} input.document.filename
 * @param {string} input.document.contentType
 * @param {string} input.document.category
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest] - true against the test service
 * @returns {string} the envelope XML
 */
export function buildFormSubmission({
  presenterId,
  presenterCode,
  companyNumber,
  companyName,
  companyAuthenticationCode,
  packageReference,
  gatewayClass,
  formIdentifier,
  language,
  submissionNumber,
  dateSigned,
  formXml = "",
  document,
  transactionId = String(Date.now()),
  gatewayTest = false,
}) {
  if (!packageReference || !packageReference.trim()) {
    throw new Error(`Missing or blank packageReference for FormSubmission ${formIdentifier}`);
  }
  if (!gatewayClass) throw new Error(`Missing gatewayClass for FormSubmission ${formIdentifier}`);

  const documentXml = document
    ? `
      <Document>
        <Data>${document.data}</Data>
        <Date>${document.date}</Date>
        <Filename>${escapeXmlText(document.filename)}</Filename>
        <ContentType>${escapeXmlText(document.contentType)}</ContentType>
        <Category>${escapeXmlText(document.category)}</Category>
      </Document>`
    : "";

  const bodyXml = `<FormSubmission xmlns="http://xmlgw.companieshouse.gov.uk/Header" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://xmlgw.companieshouse.gov.uk/Header http://xmlgw.companieshouse.gov.uk/v1-0/schema/forms/FormSubmission-v2-11.xsd">
      <FormHeader>
        <CompanyNumber>${escapeXmlText(companyNumber)}</CompanyNumber>
        <CompanyName>${escapeXmlText(companyName)}</CompanyName>
        <CompanyAuthenticationCode>${escapeXmlText(companyAuthenticationCode)}</CompanyAuthenticationCode>
        <PackageReference>${escapeXmlText(packageReference)}</PackageReference>${
          language
            ? `
        <Language>${escapeXmlText(language)}</Language>`
            : ""
        }
        <FormIdentifier>${escapeXmlText(formIdentifier)}</FormIdentifier>
        <SubmissionNumber>${escapeXmlText(submissionNumber)}</SubmissionNumber>
      </FormHeader>
      <DateSigned>${dateSigned}</DateSigned>
      <Form>
      ${formXml}
      </Form>${documentXml}
    </FormSubmission>`;

  return buildEnvelopeXml({ requestClass: gatewayClass, transactionId, gatewayTest, presenterId, presenterCode, bodyXml });
}

/**
 * Build the GovTalk envelope for an Accounts submission: a FormSubmission whose Document carries
 * the base64-encoded iXBRL.
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} input.companyNumber
 * @param {string} input.companyName
 * @param {string} input.companyAuthenticationCode
 * @param {string} input.packageReference
 * @param {string} input.submissionNumber - exactly 6 characters
 * @param {string} input.dateSigned - ISO date the director signed
 * @param {string} input.ixbrl - the generated iXBRL document, not yet base64-encoded
 * @param {string} [input.filename]
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest] - true against the test service
 * @param {"EN"|"CY"} [input.language] - "CY" for accounts written in Welsh, which FormSubmission v2-11 names in its Language element
 * @returns {string} the envelope XML
 */
export function buildAccountsSubmission({
  presenterId,
  presenterCode,
  companyNumber,
  companyName,
  companyAuthenticationCode,
  packageReference,
  submissionNumber,
  dateSigned,
  ixbrl,
  filename = "Accounts.xml",
  transactionId = String(Date.now()),
  gatewayTest = false,
  language,
}) {
  const data = Buffer.from(ixbrl, "utf8").toString("base64");

  return buildFormSubmission({
    presenterId,
    presenterCode,
    companyNumber,
    companyName,
    companyAuthenticationCode,
    packageReference,
    gatewayClass: "Accounts",
    formIdentifier: "Accounts",
    language,
    submissionNumber,
    dateSigned,
    document: { data, date: dateSigned, filename, contentType: "application/xml", category: "ACCOUNTS" },
    transactionId,
    gatewayTest,
  });
}

/**
 * Build the GovTalk envelope for a confirmation statement submission: a FormSubmission whose Form
 * carries the already-built ConfirmationAndVerificationStatement (or, once every officer is
 * verified, ConfirmationStatement) element.
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} input.companyNumber
 * @param {string} input.companyName
 * @param {string} input.companyAuthenticationCode
 * @param {string} input.packageReference
 * @param {string} input.submissionNumber - exactly 6 characters
 * @param {string} input.dateSigned - ISO date the director signed
 * @param {string} input.statementXml - the built ConfirmationAndVerificationStatement element,
 *   e.g. from companiesHouseConfirmationStatementXml.js's buildConfirmationStatementBody()
 * @param {string} [input.formIdentifier] - "ConfirmationAndVerificationStatement" or, once every
 *   officer is verified, "ConfirmationStatement"
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest] - true against the test service
 * @returns {string} the envelope XML
 */
export function buildConfirmationStatementSubmission({
  presenterId,
  presenterCode,
  companyNumber,
  companyName,
  companyAuthenticationCode,
  packageReference,
  submissionNumber,
  dateSigned,
  statementXml,
  formIdentifier = "ConfirmationAndVerificationStatement",
  transactionId = String(Date.now()),
  gatewayTest = false,
}) {
  return buildFormSubmission({
    presenterId,
    presenterCode,
    companyNumber,
    companyName,
    companyAuthenticationCode,
    packageReference,
    gatewayClass: formIdentifier,
    formIdentifier,
    submissionNumber,
    dateSigned,
    formXml: statementXml,
    transactionId,
    gatewayTest,
  });
}

/**
 * Build the GovTalk envelope for a PSC verification statement submission: a FormSubmission whose
 * Form carries the already-built PSCVerificationStatement element - one director who is also a
 * person with significant control, filed separately from the confirmation statement's own
 * VerificationStatement.
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} input.companyNumber
 * @param {string} input.companyName
 * @param {string} input.companyAuthenticationCode
 * @param {string} input.packageReference
 * @param {string} input.submissionNumber - exactly 6 characters
 * @param {string} input.dateSigned - ISO date the PSC's verification was signed
 * @param {string} input.statementXml - the built PSCVerificationStatement element, e.g. from
 *   companiesHousePscVerificationStatementXml.js's buildPscVerificationStatementBody()
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest] - true against the test service
 * @returns {string} the envelope XML
 */
export function buildPscVerificationStatementSubmission({
  presenterId,
  presenterCode,
  companyNumber,
  companyName,
  companyAuthenticationCode,
  packageReference,
  submissionNumber,
  dateSigned,
  statementXml,
  transactionId = String(Date.now()),
  gatewayTest = false,
}) {
  return buildFormSubmission({
    presenterId,
    presenterCode,
    companyNumber,
    companyName,
    companyAuthenticationCode,
    packageReference,
    gatewayClass: "PSCVerificationStatement",
    formIdentifier: "PSCVerificationStatement",
    submissionNumber,
    dateSigned,
    formXml: statementXml,
    transactionId,
    gatewayTest,
  });
}

/**
 * Build the GovTalk envelope for a CompanyDataRequest: the pre-populated register data a
 * confirmation statement form is built from (MadeUpDate, NextDueDate, SIC codes, officers, PSCs,
 * statement of capital, shareholdings, registered email), free and synchronous.
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} input.companyNumber
 * @param {string} input.companyAuthenticationCode - the company's own authentication code, not
 *   the presenter's
 * @param {string} [input.companyType] - the company type prefix (EW, SC, NI, R, OC, SO, NC)
 * @param {string} input.madeUpDate
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest] - true against the test service
 * @returns {string} the envelope XML
 */
export function buildCompanyDataRequest({
  presenterId,
  presenterCode,
  companyNumber,
  companyAuthenticationCode,
  companyType,
  madeUpDate,
  transactionId = String(Date.now()),
  gatewayTest = false,
}) {
  const companyTypeXml = companyType ? `\n      <CompanyType>${escapeXmlText(companyType)}</CompanyType>` : "";

  const bodyXml = `<CompanyDataRequest xmlns="http://xmlgw.companieshouse.gov.uk" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://xmlgw.companieshouse.gov.uk http://xmlgw.companieshouse.gov.uk/v1-0/schema/CompanyData-v3-6.xsd">
      <CompanyNumber>${escapeXmlText(companyNumber)}</CompanyNumber>${companyTypeXml}
      <CompanyAuthenticationCode>${escapeXmlText(companyAuthenticationCode)}</CompanyAuthenticationCode>
      <MadeUpDate>${madeUpDate}</MadeUpDate>
    </CompanyDataRequest>`;

  return buildEnvelopeXml({ requestClass: "CompanyDataRequest", transactionId, gatewayTest, presenterId, presenterCode, bodyXml });
}

/**
 * Build the GovTalk envelope for a PaymentPeriodsRequest: whether the confirmation statement's
 * payment period is already paid, free and synchronous.
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} input.companyNumber
 * @param {string} input.companyAuthenticationCode - the company's own authentication code, not
 *   the presenter's
 * @param {string} [input.companyType] - the company type prefix (EW, SC, NI, R, OC, SO, NC)
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest] - true against the test service
 * @returns {string} the envelope XML
 */
export function buildPaymentPeriodsRequest({
  presenterId,
  presenterCode,
  companyNumber,
  companyAuthenticationCode,
  companyType,
  transactionId = String(Date.now()),
  gatewayTest = false,
}) {
  const companyTypeXml = companyType ? `\n      <CompanyType>${escapeXmlText(companyType)}</CompanyType>` : "";

  const bodyXml = `<PaymentPeriodsRequest xmlns="http://xmlgw.companieshouse.gov.uk" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://xmlgw.companieshouse.gov.uk http://xmlgw.companieshouse.gov.uk/v1-0/schema/PaymentPeriods-v1-0.xsd">
      <CompanyNumber>${escapeXmlText(companyNumber)}</CompanyNumber>${companyTypeXml}
      <CompanyAuthenticationCode>${escapeXmlText(companyAuthenticationCode)}</CompanyAuthenticationCode>
    </PaymentPeriodsRequest>`;

  return buildEnvelopeXml({ requestClass: "PaymentPeriodsRequest", transactionId, gatewayTest, presenterId, presenterCode, bodyXml });
}

/**
 * Build the GovTalk envelope for a GetSubmissionStatus poll. The Technical Interface Specification
 * (v5.3, section 2.5) names three options: 1, one submission (submissionNumber); 2, every completed
 * submission for the presenter (neither); 3, every completed submission for one company from the
 * presenter (companyNumber). Options 2 and 3 answer each completed submission once, provided a
 * StatusAck follows the poll.
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} [input.submissionNumber] - option 1
 * @param {string} [input.companyNumber] - option 3, when no submissionNumber is given
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest]
 * @returns {string} the envelope XML
 */
export function buildStatusRequest({
  presenterId,
  presenterCode,
  submissionNumber,
  companyNumber,
  transactionId = String(Date.now()),
  gatewayTest = false,
}) {
  let identifierXml = "";
  if (submissionNumber) identifierXml = `<SubmissionNumber>${escapeXmlText(submissionNumber)}</SubmissionNumber>\n      `;
  else if (companyNumber) identifierXml = `<CompanyNumber>${escapeXmlText(companyNumber)}</CompanyNumber>\n      `;

  const bodyXml = `<GetSubmissionStatus xmlns="http://xmlgw.companieshouse.gov.uk">
      ${identifierXml}<PresenterID>${escapeXmlText(presenterId)}</PresenterID>
    </GetSubmissionStatus>`;

  return buildEnvelopeXml({ requestClass: "GetSubmissionStatus", transactionId, gatewayTest, presenterId, presenterCode, bodyXml });
}

/**
 * Build the GovTalk envelope for a GetStatusAck: the acknowledgement that must follow every
 * presenter or company GetSubmissionStatus poll, or the gateway answers the same submissions
 * again on the next poll. The schema's root element is StatusAck, and so is the Class
 * (GetStatusAck-v1-1.xsd and the published GetStatusAck.xml example).
 *
 * @param {object} input
 * @param {string} input.presenterId
 * @param {string} input.presenterCode
 * @param {string} [input.transactionId] - defaults to the current epoch milliseconds
 * @param {boolean} [input.gatewayTest]
 * @returns {string} the envelope XML
 */
export function buildStatusAckRequest({ presenterId, presenterCode, transactionId = String(Date.now()), gatewayTest = false }) {
  const bodyXml = `<StatusAck xmlns="http://xmlgw.companieshouse.gov.uk" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://xmlgw.companieshouse.gov.uk http://xmlgw.companieshouse.gov.uk/v1-0/schema/forms/GetStatusAck-v1-1.xsd"></StatusAck>`;

  return buildEnvelopeXml({ requestClass: "StatusAck", transactionId, gatewayTest, presenterId, presenterCode, bodyXml });
}

// GovTalk Error 8026: a GetSubmissionStatus poll found no accepted or rejected submission to
// report, though some may still be in processing. It is identified by its number, because its text
// carries irregular spacing.
export const NOTHING_COMPLETED_ERROR_NUMBER = 8026;

/**
 * Whether a gateway error says only that nothing has completed yet.
 * @param {{number?: number}} error - an entry of parseGatewayResponse's errors
 * @returns {boolean}
 */
export function isNothingCompletedError(error) {
  return error?.number === NOTHING_COMPLETED_ERROR_NUMBER;
}

// GovTalk Error 8023, "EF documents not found": a GetSubmissionStatus poll for a submission number
// Companies House has not yet indexed. Its first poll after a submission can get it.
export const NOT_YET_INDEXED_ERROR_NUMBER = 8023;

/**
 * Whether a GovTalk error is Error 8023, which a poll of a submission Companies House has not yet
 * indexed gets.
 * @param {{number?: number}} error
 * @returns {boolean}
 */
export function isNotYetIndexedError(error) {
  return error?.number === NOT_YET_INDEXED_ERROR_NUMBER;
}

/**
 * Parse a GovTalk response envelope (an acknowledgement, a GetSubmissionStatus answer, or a
 * GovTalkErrors block) into a plain object.
 *
 * @param {string} xml
 * @returns {{
 *   qualifier: string|undefined,
 *   transactionId: string|undefined,
 *   gatewayTimestamp: string|undefined,
 *   pollInterval: number|undefined,
 *   errors: Array<{raisedBy: string, number: number|undefined, type: string, text: string, location: string|undefined}>,
 *   statuses: Array<{submissionNumber: string, statusCode: string, companyNumber: string|undefined, rejections: Array<{rejectCode: string, description: string, instanceNumber: string}>}>
 * }}
 */
export function parseGatewayResponse(xml) {
  return withXmlDocument(xml, gatewayResponseFields);
}

function gatewayResponseFields(document) {
  const responseEndPoint = firstElement(document, "ResponseEndPoint");
  const pollIntervalAttribute = responseEndPoint ? responseEndPoint.getAttribute("PollInterval") : undefined;

  const errors = allElements(document, "Error").map((errorElement) => {
    const numberText = firstElementText(errorElement, "Number");
    return {
      raisedBy: firstElementText(errorElement, "RaisedBy"),
      number: numberText !== undefined ? Number(numberText) : undefined,
      type: firstElementText(errorElement, "Type"),
      text: firstElementText(errorElement, "Text"),
      location: firstElementText(errorElement, "Location"),
    };
  });

  const statuses = allElements(document, "Status").map((statusElement) => ({
    submissionNumber: firstElementText(statusElement, "SubmissionNumber"),
    statusCode: firstElementText(statusElement, "StatusCode"),
    companyNumber: firstElementText(statusElement, "CompanyNumber"),
    rejections: allElements(statusElement, "Reject").map((rejectElement) => ({
      rejectCode: firstElementText(rejectElement, "RejectCode"),
      description: firstElementText(rejectElement, "Description"),
      instanceNumber: firstElementText(rejectElement, "InstanceNumber"),
    })),
  }));

  return {
    qualifier: firstElementText(document, "Qualifier"),
    transactionId: firstElementText(document, "TransactionID"),
    gatewayTimestamp: firstElementText(document, "GatewayTimestamp"),
    pollInterval: pollIntervalAttribute !== undefined && pollIntervalAttribute !== null ? Number(pollIntervalAttribute) : undefined,
    errors,
    statuses,
  };
}

/**
 * The fields of a parsed GetSubmissionStatus answer that a log line carries: the qualifier, each
 * error's number and text, and each status's submission number and code.
 *
 * @param {ReturnType<typeof parseGatewayResponse>} parsed
 * @returns {{qualifier: string|undefined, errors: Array<{number: number|undefined, text: string|undefined}>, statuses: Array<{submissionNumber: string|undefined, statusCode: string|undefined}>}}
 */
export function summariseGatewayResponse(parsed) {
  return {
    qualifier: parsed.qualifier,
    errors: parsed.errors.map(({ number, text }) => ({ number, text })),
    statuses: parsed.statuses.map(({ submissionNumber, statusCode }) => ({ submissionNumber, statusCode })),
  };
}

function parseAddressElement(addressElement) {
  if (!addressElement) {
    return undefined;
  }
  return {
    premise: firstElementText(addressElement, "Premise"),
    street: firstElementText(addressElement, "Street"),
    thoroughfare: firstElementText(addressElement, "Thoroughfare"),
    postTown: firstElementText(addressElement, "PostTown"),
    county: firstElementText(addressElement, "County"),
    country: firstElementText(addressElement, "Country"),
    postcode: firstElementText(addressElement, "Postcode"),
  };
}

function parseOfficerElement(officerElement, role) {
  const personElement = firstElement(officerElement, "Person");
  const appointmentDate = firstElementText(officerElement, "AppointmentDate");
  const resignationDate = firstElementText(officerElement, "ResignationDate");
  if (personElement) {
    return {
      role,
      type: "person",
      forename: firstElementText(personElement, "Forename"),
      surname: firstElementText(personElement, "Surname"),
      dob: firstElementText(personElement, "DOB"),
      nationality: firstElementText(personElement, "Nationality"),
      countryOfResidence: firstElementText(personElement, "CountryOfResidence"),
      appointmentDate,
      resignationDate,
    };
  }
  const corporateElement = firstElement(officerElement, "Corporate");
  return {
    role,
    type: "corporate",
    corporateName: firstElementText(corporateElement, "CorporateName"),
    appointmentDate,
    resignationDate,
  };
}

// A share class row inside StatementOfCapital/Capital: matches buildStatementOfCapitalXml's
// `shares` field shape exactly, so a form can be pre-filled with the register's own values and
// resubmitted through the same builder unchanged.
function parseShareClassElement(sharesElement) {
  return {
    shareClass: firstElementText(sharesElement, "ShareClass"),
    prescribedParticulars: firstElementText(sharesElement, "PrescribedParticulars"),
    numShares: firstElementText(sharesElement, "NumShares"),
    aggregateNominalValue: firstElementText(sharesElement, "AggregateNominalValue"),
  };
}

function parseStatementOfCapitalElement(statementOfCapitalElement) {
  if (!statementOfCapitalElement) {
    return undefined;
  }
  const capitalElement = firstElement(statementOfCapitalElement, "Capital");
  if (!capitalElement) {
    return undefined;
  }
  return parseCapitalElement(capitalElement);
}

// Every Capital of a statement of capital, one for each currency the company's shares are in.
function parseStatementsOfCapitalElement(statementOfCapitalElement) {
  return statementOfCapitalElement ? allElements(statementOfCapitalElement, "Capital").map(parseCapitalElement) : [];
}

function parseCapitalElement(capitalElement) {
  return {
    totalAmountUnpaid: firstElementText(capitalElement, "TotalAmountUnpaid"),
    totalNumberOfIssuedShares: firstElementText(capitalElement, "TotalNumberOfIssuedShares"),
    shareCurrency: firstElementText(capitalElement, "ShareCurrency"),
    totalAggregateNominalValue: firstElementText(capitalElement, "TotalAggregateNominalValue"),
    shares: allElements(capitalElement, "Shares").map(parseShareClassElement),
  };
}

// A shareholder's Name is either a Surname/Forename pair or a single AmalgamatedName, matching
// buildShareholderNameXml's two shapes.
function parseShareholderNameElement(nameElement) {
  if (!nameElement) {
    return {};
  }
  const amalgamatedName = firstElementText(nameElement, "AmalgamatedName");
  if (amalgamatedName) {
    return { amalgamatedName };
  }
  return {
    surname: firstElementText(nameElement, "Surname"),
    forename: firstElementText(nameElement, "Forename"),
  };
}

function parseShareholderElement(shareholderElement) {
  return {
    ...parseShareholderNameElement(firstElement(shareholderElement, "Name")),
    address: parseAddressElement(firstElement(shareholderElement, "Address")),
  };
}

function parseTransferElement(transferElement) {
  return {
    dateOfTransfer: firstElementText(transferElement, "DateOfTransfer"),
    numberSharesTransferred: firstElementText(transferElement, "NumberSharesTransferred"),
  };
}

// One Shareholdings element per share class, matching buildShareholdingXml's input shape.
function parseShareholdingElement(shareholdingElement) {
  return {
    shareClass: firstElementText(shareholdingElement, "ShareClass"),
    numberHeld: firstElementText(shareholdingElement, "NumberHeld"),
    transfers: allElements(shareholdingElement, "Transfers").map(parseTransferElement),
    shareholders: allElements(shareholdingElement, "Shareholders").map(parseShareholderElement),
  };
}

/**
 * Parse a CompanyDataRequest answer (the register data a confirmation statement form is built
 * from) into a plain object.
 *
 * @param {string} xml
 * @returns {object|undefined} undefined when the response carries no CompanyData element (e.g. a
 *   GovTalkErrors-only response; the caller reads parseGatewayResponse()'s errors for that case)
 */
export function parseCompanyDataResponse(xml) {
  return withXmlDocument(xml, companyDataFields);
}

function companyDataFields(document) {
  const companyDataElement = firstElement(document, "CompanyData");
  if (!companyDataElement) {
    return undefined;
  }

  const sicCodesElement = firstElement(companyDataElement, "SICCodes");

  return {
    companyNumber: firstElementText(companyDataElement, "CompanyNumber"),
    companyName: firstElementText(companyDataElement, "CompanyName"),
    companyCategory: firstElementText(companyDataElement, "CompanyCategory"),
    jurisdiction: firstElementText(companyDataElement, "Jurisdiction"),
    tradingOnMarket: firstElementText(companyDataElement, "TradingOnMarket") === "true",
    dtr5Applies: firstElementText(companyDataElement, "DTR5Applies") === "true",
    madeUpDate: firstElementText(companyDataElement, "MadeUpDate"),
    nextDueDate: firstElementText(companyDataElement, "NextDueDate"),
    registeredOfficeAddress: parseAddressElement(firstElement(companyDataElement, "RegisteredOfficeAddress")),
    registeredEmailAddress: firstElementText(companyDataElement, "RegisteredEmailAddress"),
    sicCodes: sicCodesElement ? allElements(sicCodesElement, "SICCode").map((element) => element.textContent) : [],
    statementOfCapital: parseStatementOfCapitalElement(firstElement(companyDataElement, "StatementOfCapital")),
    statementsOfCapital: parseStatementsOfCapitalElement(firstElement(companyDataElement, "StatementOfCapital")),
    shareholdings: allElements(companyDataElement, "Shareholdings").map(parseShareholdingElement),
    officers: [
      ...allElements(companyDataElement, "Director").map((element) => parseOfficerElement(element, "director")),
      ...allElements(companyDataElement, "Secretary").map((element) => parseOfficerElement(element, "secretary")),
    ],
  };
}

/**
 * Parse a PaymentPeriods answer (whether the confirmation statement's payment period is already
 * paid) into a plain object.
 *
 * @param {string} xml
 * @returns {{periods: Array<{startDate: string|undefined, endDate: string|undefined, periodPaid: boolean}>}|undefined}
 *   undefined when the response carries no PaymentPeriods element
 */
export function parsePaymentPeriodsResponse(xml) {
  return withXmlDocument(xml, paymentPeriodsFields);
}

function paymentPeriodsFields(document) {
  const paymentPeriodsElement = firstElement(document, "PaymentPeriods");
  if (!paymentPeriodsElement) {
    return undefined;
  }

  const periods = allElements(paymentPeriodsElement, "PaymentPeriod").map((periodElement) => ({
    startDate: firstElementText(periodElement, "StartDate"),
    endDate: firstElementText(periodElement, "EndDate"),
    periodPaid: firstElementText(periodElement, "PeriodPaid") === "true",
  }));

  return { periods };
}

/**
 * Allocate the next submission number: base36, zero-padded to 6 characters, from an atomic
 * counter item in the accounts async-requests table. Unique per presenter forever - reusing one
 * is rejected by the gateway.
 * @returns {Promise<string>}
 */
export async function allocateSubmissionNumber() {
  const tableName = process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME;
  if (!tableName) {
    throw new Error("Missing required environment variable COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME");
  }

  const result = await executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: tableName,
        Key: SUBMISSION_NUMBER_COUNTER_KEY,
        UpdateExpression: "ADD #value :increment",
        ExpressionAttributeNames: { "#value": "value" },
        ExpressionAttributeValues: { ":increment": 1 },
        ReturnValues: "UPDATED_NEW",
      }),
  );

  return result.Attributes.value.toString(36).toUpperCase().padStart(6, "0");
}

/**
 * Redact the presenter id and presenter authentication value from a GovTalk envelope before it is
 * logged: the plaintext PresenterID a GetSubmissionStatus request body carries, and the hashed
 * SenderID / IDAuthentication Authentication Value every envelope's Header carries (request and
 * response alike, the response echoing the request's SenderDetails).
 * @param {string} xml
 * @returns {string}
 */
export function redactPresenterCredentials(xml) {
  if (typeof xml !== "string") {
    return xml;
  }
  return xml
    .replace(/(<PresenterID>)[\s\S]*?(<\/PresenterID>)/g, "$1***$2")
    .replace(/(<SenderID>)[\s\S]*?(<\/SenderID>)/g, "$1***$2")
    .replace(/(<Authentication>[\s\S]*?<Value>)[\s\S]*?(<\/Value>[\s\S]*?<\/Authentication>)/g, "$1***$2");
}

/**
 * The XML Gateway endpoint: one URL for both submit and poll. Overridable so a Lambda under test
 * (or against the simulator) can point somewhere other than the real gateway; the test service
 * itself uses this same URL with GatewayTest in the envelope, not a different address.
 * @returns {string}
 */
export function getXmlGatewayUri() {
  return process.env.COMPANIES_HOUSE_XMLGW_URI || DEFAULT_XML_GATEWAY_URI;
}

/**
 * POST a GovTalk envelope to the XML Gateway and return the raw text response.
 * @param {string} xml
 * @param {object} [extraHeaders] - e.g. a developer-mode Gov-Test-Scenario override; the real
 *   gateway ignores headers it does not know, so the same call shape reaches both.
 * @returns {Promise<{ok: boolean, status: number, data: string, headers: object, duration: number}>}
 */
// Node's fetch (undici) fails with TypeError("fetch failed") and puts the system error in cause.
// These codes come before a byte of the request leaves: the name does not resolve (getaddrinfo),
// the connection is refused or unreachable (connect), the connect phase times out (undici), or
// the TLS handshake fails. A timeout or reset after that may follow a delivered request.
const NOT_DELIVERED_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EADDRNOTAVAIL",
  "UND_ERR_CONNECT_TIMEOUT",
  "CERT_HAS_EXPIRED",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
]);

/**
 * Whether a postToGateway failure proves the envelope never reached Companies House.
 * @param {Error} error - what postToGateway threw
 * @returns {boolean} true for a DNS, connection or TLS handshake failure; false for a timeout,
 *   a reset or anything else, after which Companies House may hold the envelope
 */
export function gatewayRequestNotDelivered(error) {
  const code = error?.cause?.code ?? error?.code;
  if (typeof code !== "string") return false;
  return NOT_DELIVERED_CODES.has(code) || code.startsWith("ERR_SSL_") || code.startsWith("ERR_TLS_");
}

export async function postToGateway(xml, extraHeaders = {}) {
  const url = getXmlGatewayUri();

  const send = async (body) => {
    logger.info({ message: `POST ${url}`, url });
    const response = await sendXmlToCompaniesHouse(
      url,
      { method: "POST", headers: { "Content-Type": "text/xml", ...extraHeaders }, body },
      DEFAULT_TIMEOUTS.LONG,
    );
    logger.info({ message: `Response from POST ${url}`, url, status: response.status });
    return response;
  };

  const result = await send(xml);
  if (!hasAuthorisationFailure(result.data)) return result;
  // The presenter secrets may have been rolled. One forced read of both, and one more post, only
  // when an envelope built from our own secrets now needs different credentials.
  const rekeyed = await rekeyEnvelopeAfterAuthorisationFailure(xml);
  return rekeyed ? send(rekeyed) : result;
}

function hasAuthorisationFailure(responseXml) {
  try {
    return parseGatewayResponse(responseXml).errors.some((error) => error.number === GATEWAY_AUTHORISATION_FAILURE);
  } catch {
    return false;
  }
}

const SENDER_ID_ELEMENT = /(<SenderID>)([\s\S]*?)(<\/SenderID>)/;
const AUTHENTICATION_VALUE_ELEMENT = /(<Authentication>[\s\S]*?<Value>)([\s\S]*?)(<\/Value>)/;

async function rekeyEnvelopeAfterAuthorisationFailure(xml) {
  if (!lastResolvedPresenter || process.env.COMPANIES_HOUSE_PRESENTER_ID || process.env.COMPANIES_HOUSE_PRESENTER_CODE) return null;
  const sentId = SENDER_ID_ELEMENT.exec(xml)?.[2];
  const sentCode = AUTHENTICATION_VALUE_ELEMENT.exec(xml)?.[2];
  if (
    sentId !== hashPresenterCredential(lastResolvedPresenter.presenterId) ||
    sentCode !== hashPresenterCredential(lastResolvedPresenter.presenterCode)
  ) {
    return null;
  }
  const presenterId = await resolveSecret({ ...PRESENTER_SECRETS.presenterId, forceRefresh: true });
  const presenterCode = await resolveSecret({ ...PRESENTER_SECRETS.presenterCode, forceRefresh: true });
  if (presenterId === lastResolvedPresenter.presenterId && presenterCode === lastResolvedPresenter.presenterCode) return null;
  lastResolvedPresenter = { presenterId, presenterCode };
  return xml
    .replace(SENDER_ID_ELEMENT, (_, open, __, close) => `${open}${hashPresenterCredential(presenterId)}${close}`)
    .replace(AUTHENTICATION_VALUE_ELEMENT, (_, open, __, close) => `${open}${hashPresenterCredential(presenterCode)}${close}`);
}
