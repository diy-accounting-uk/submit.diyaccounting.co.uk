// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-07 File VAT returns and accounts via API
// - **Use when:** confirmed VAT or accounts figures must be filed, fetched or polled against the deployed API.
// - **Does:** callSubmitApi in mcp/lib/submit-tools.js is the shared HTTP layer behind list_vat_obligations, submit_vat_return, get_vat_receipt, render_micro_entity_accounts_sandbox, submit_micro_entity_accounts, render_small_company_accounts_sandbox, submit_small_company_accounts_sandbox and poll_submission. The small-company tools post to the same companies-house/accounts routes with a smallCompany section, so poll_submission kind accounts polls both. The four accounts tools take an optional revision, which files revised accounts that replace accounts already filed, and list_accounts_receipts answers the receipt name a revision names. They also send documentLanguage (Welsh accounts) and directorsAdvances, and the micro-entity tools the dormant fields. It carries the session bearer token, the HMRC and custom-authoriser headers, and polls a 202 response to a terminal status. list_vat_obligations and submit_vat_return take no HMRC token argument: hmrcGrantFor names the session's HMRC grant (MCP-21) to Submit in the x-mcp-hmrc-grant header on each call, so the token stays inside Submit, and fails with a message naming request_hmrc_authorisation when the session holds none.
// - **Run:** no command; see Does and Entry
// - **Entry:** `mcp/lib/submit-tools.js:callSubmitApi`; `mcp/lib/submit-tools.js:hmrcGrantFor`; `mcp/lib/submit-tools.js:submitVatReturn`; `mcp/lib/submit-tools.js:submitMicroEntityAccounts`
// - **Files:** mcp/lib/submit-tools.js, mcp/test/submit-tools.test.js
// - **Keywords:** submit_vat_return, list_vat_obligations, get_vat_receipt, list_accounts_receipts, companies house accounts, callSubmitApi, 202 poll, hmrc access token, hmrc grant, dormant accounts, welsh accounts, directors advances
// - **Related:** MCP-05, MCP-04, MCP-08, MCP-21
// @end-capability

// submit-tools.js -- the Submit-facing tools over the deployed REST API: the figures
// derive_vat_return and derive_micro_entity_accounts answered, filed or fetched through this
// service's own HMRC and Companies House routes. Like practice-tools.js, these reach DIY
// Accounting Submit's deployed API rather than the local filesystem or the engine.
//
// Configuration comes from the environment: DIYA_SUBMIT_BASE_URL (the deployed site's base URL).
// The session bearer is the Cognito access token the session's credentials answer (the stdio
// server's is auth.js's own sign-in; the hosted Lambda's is the request's bearer), whose client_id
// claim names the MCP client -- ApiStack.java's main and custom authorisers
// both accept it, the same way they accept the Submit web client's). Two routes here
// (list_vat_obligations, submit_vat_return) sit behind the API's custom Lambda authoriser, whose
// identity source is the X-Authorization header (ApiStack.java). The HMRC handlers open the
// session's HMRC grant from the x-mcp-hmrc-grant header, so no HMRC token travels with a call. Those two routes also carry X-Id-Token (the session credentials' idToken(), when it answers one), so the
// custom authoriser can build Gov-Client-Multi-Factor from a verified claim rather than finding
// none (see app/functions/auth/customAuthorizer.js's extractMfaContext). Every other route here
// sits behind the standard Cognito JWT authoriser, so the session bearer goes in the plain
// Authorization header, as practice-tools.js sends it.
//
// The HMRC access token comes from the session's HMRC grant, which request_hmrc_authorisation
// starts: the user grants access in the browser, Submit's callback stores HMRC's tokens server
// side, and the tools that call HMRC read the access token back by the grant id for each call.
// No tool takes the token as an argument, and none answers the grant id or a token to the chat.

import { basename } from "node:path";
import { mapIxbrlAccounts } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-accounts.js";
import { SAMPLE_FIELD } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";
import { businessOf } from "./book-tools.js";
import { refuseUnanswered } from "./vat-questions.js";
import { deriveVatReturn } from "./vat-tools.js";

function baseUrl() {
  const value = process.env.DIYA_SUBMIT_BASE_URL;
  if (!value) throw new Error("DIYA_SUBMIT_BASE_URL is not set");
  return value.replace(/\/$/, "");
}

export function requireField(toolName, params, key) {
  const value = params?.[key];
  if (value === undefined || value === null || value === "") {
    throw new Error(`${toolName} requires ${key}`);
  }
  return value;
}

// hmrcVatObligationGet.js and hmrcVatReturnPost.js run behind an AsyncApiLambda: a first request
// with no x-request-id header is the initial request, and it answers 202 with a Location header
// and an x-request-id to poll with. A poll re-sends the same request (same method, same body)
// carrying that x-request-id and without x-initial-request, until the status leaves 202 — the
// same contract web/public/lib/services/api-client.js's executeAsyncRequestPolling implements for
// the browser. Every route is polled the same way here, since only these two currently answer 202
// and a route that starts answering synchronously never takes the branch below.
const POLL_MAX_ATTEMPTS = 10;
const POLL_INTERVAL_MS = 1000;
const POLL_BACKOFF_MAX_MS = 4000;

async function pollUntilSettled(session, url, requestInit, firstResponse) {
  let response = firstResponse;
  const pollHeaders = { ...requestInit.headers };
  delete pollHeaders["x-initial-request"];
  const requestId = response.headers.get("x-request-id");
  if (requestId) pollHeaders["x-request-id"] = requestId;
  const pollUrl = response.headers.get("Location") || url;
  const deadline = session.pollBudgetMs === null ? Infinity : Date.now() + session.pollBudgetMs;

  for (let attempt = 1; attempt <= POLL_MAX_ATTEMPTS && response.status === 202; attempt += 1) {
    const delayMs = Math.min(POLL_INTERVAL_MS * 2 ** (attempt - 1), POLL_BACKOFF_MAX_MS);
    if (Date.now() + delayMs > deadline) {
      throw new Error(`Timed out after ${session.pollBudgetMs} ms waiting for ${pollUrl} to complete`);
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    response = await fetch(url, { ...requestInit, headers: pollHeaders });
  }

  if (response.status === 202) {
    throw new Error(`Timed out after ${POLL_MAX_ATTEMPTS} polls waiting for ${pollUrl} to complete`);
  }
  return response;
}

/**
 * Calls one of this service's own API routes with the session's own bearer (its
 * credentials' accessToken()), over the custom authoriser's X-Authorization header when customAuthorizer is
 * set, or the standard Authorization header otherwise; extra headers (an HMRC access token,
 * Gov-Test-Scenario, hmrcAccount) merge in on top and are never overwritten by the session
 * header. A customAuthorizer call also carries X-Id-Token when the session's credentials answer an
 * id token, which customAuthorizer.js reads to build Gov-Client-Multi-Factor server-side, and the
 * session's clientHeaders, which buildFraudHeaders.js reads for HMRC's fraud prevention data. A 202 response is
 * polled to a terminal status before this returns (see pollUntilSettled); a poll that never
 * settles, or outlasts the session's pollBudgetMs, throws with the poll URL in the message rather than returning a partial result.
 * Exported so practice-tools.js's client tools (list_clients, add_client, invite_client,
 * client_authorisation_status) call the same routes over the same HTTP layer rather than a
 * second one of their own.
 * @param {{credentials: {accessToken: () => Promise<string>, idToken: () => Promise<string|null>}, pollBudgetMs: number|null, clientHeaders: () => Promise<Object>}} session
 * @param {string} path - the route, e.g. "/api/v1/hmrc/vat/obligation?vrn=..."
 * @param {{method?: string, body?: Object, headers?: Object, customAuthorizer?: boolean}} [options]
 */
export async function callSubmitApi(session, path, { method = "GET", body, headers = {}, customAuthorizer = false } = {}) {
  const sessionHeaderName = customAuthorizer ? "X-Authorization" : "Authorization";
  const idToken = customAuthorizer ? await session.credentials.idToken() : null;
  const clientHeaders = customAuthorizer ? await session.clientHeaders() : {};
  const finalHeaders = {
    [sessionHeaderName]: `Bearer ${await session.credentials.accessToken()}`,
    ...(idToken ? { "X-Id-Token": idToken } : {}),
    ...clientHeaders,
    "x-initial-request": "true",
    // The Submit API records the calls this request makes as made for Submit's MCP server.
    "x-diya-source": "submit",
    ...headers,
  };
  if (body !== undefined) finalHeaders["Content-Type"] = "application/json";
  const url = `${baseUrl()}${path}`;
  const requestInit = { method, headers: finalHeaders, body: body !== undefined ? JSON.stringify(body) : undefined };
  let response = await fetch(url, requestInit);
  if (response.status === 202) {
    response = await pollUntilSettled(session, url, requestInit, response);
  }
  const responseBody = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw submitApiError(path, response.status, responseBody);
  }
  return responseBody;
}

// The API's own message, and the submission it names (a refused filing names the earlier one still
// with Companies House), so an assistant can tell the user which filing it is.
function submitApiError(path, status, responseBody) {
  const message = responseBody?.message || `${path} failed with HTTP ${status}`;
  const submissionNumber = typeof responseBody?.submissionNumber === "string" ? responseBody.submissionNumber : undefined;
  const error = new Error(submissionNumber ? `${message} Submission number: ${submissionNumber}.` : message);
  if (submissionNumber) error.submissionNumber = submissionNumber;
  return error;
}

export const HMRC_SERVICES = ["vat", "itsa", "agent"];
export const HMRC_ACCOUNTS = ["synthetic", "live"];

const NO_GRANT_MESSAGE =
  "No HMRC authorisation is held for this session. Call request_hmrc_authorisation, show the user its link, " +
  "and call this tool again once they have granted access.";

/**
 * request_hmrc_authorisation: a new HMRC grant for this session, replacing any earlier one.
 * @param {Object} session
 * @param {{services?: string[], hmrcAccount?: string}} params
 * @returns {Promise<{url: string, expiresAt: string, scope: string, hmrcAccount: string}>}
 */
export async function requestHmrcAuthorisation(session, params = {}) {
  const services = params.services ?? ["vat"];
  const hmrcAccount = params.hmrcAccount ?? "live";
  if (!Array.isArray(services) || services.length === 0 || !services.every((service) => HMRC_SERVICES.includes(service))) {
    throw new Error(`request_hmrc_authorisation services must list one or more of ${HMRC_SERVICES.join(", ")}`);
  }
  if (!HMRC_ACCOUNTS.includes(hmrcAccount)) {
    throw new Error(`request_hmrc_authorisation hmrcAccount must be one of ${HMRC_ACCOUNTS.join(", ")}`);
  }
  const granted = await callSubmitApi(session, "/api/v1/mcp/hmrc-grants", { method: "POST", body: { services, hmrcAccount } });
  session.hmrcGrant = { grantId: granted.grantId, hmrcAccount: granted.hmrcAccount };
  return { url: granted.url, expiresAt: granted.expiresAt, scope: granted.scope, hmrcAccount: granted.hmrcAccount };
}

const HMRC_GRANT_HEADER = "x-mcp-hmrc-grant";

/**
 * The session's HMRC grant for one tool call: the headers that name it to Submit's API, and the
 * HMRC account it belongs to. Submit opens the grant's tokens itself; the token never reaches this
 * process. Throws a message naming request_hmrc_authorisation when the session holds no grant, when
 * the user has not finished the HMRC page, and when the call names the other HMRC account.
 * @param {Object} session
 * @param {string} toolName - named in the error messages
 * @param {string} [hmrcAccount] - the account the call asks for; the grant's own when omitted
 * @returns {Promise<{grantHeaders: Object, hmrcAccount: string}>}
 */
export async function hmrcGrantFor(session, toolName, hmrcAccount) {
  const grantId = session?.hmrcGrant?.grantId;
  if (!grantId) throw new Error(`${toolName}: ${NO_GRANT_MESSAGE}`);
  const grant = await callSubmitApi(session, `/api/v1/mcp/hmrc-grants/${encodeURIComponent(grantId)}`);
  if (grant.status !== "granted") {
    throw new Error(
      `${toolName}: the user has not finished granting HMRC access yet. Ask them to complete the page at the ` +
        "request_hmrc_authorisation link, then call this tool again.",
    );
  }
  if (hmrcAccount && hmrcAccount !== grant.hmrcAccount) {
    throw new Error(
      `${toolName}: the session's HMRC authorisation is for the ${grant.hmrcAccount} account, not ${hmrcAccount}. ` +
        `Call request_hmrc_authorisation with hmrcAccount ${hmrcAccount} first.`,
    );
  }
  return { grantHeaders: { [HMRC_GRANT_HEADER]: grantId, hmrcAccount: grant.hmrcAccount }, hmrcAccount: grant.hmrcAccount };
}

/**
 * A sample DIYA-GL book's marker, with its day as YYYY-MM-DD however the book was read (a book.toml
 * read back gives the day as a date); null for any other book.
 * @param {Object|null} book
 * @returns {{scenario: string, asOf: string}|null}
 */
export function sampleMarkerOf(book) {
  const marker = book?.[SAMPLE_FIELD];
  if (!marker) return null;
  const asOf = marker.asOf instanceof Date ? marker.asOf.toISOString().slice(0, 10) : String(marker.asOf);
  return { scenario: marker.scenario, asOf };
}

/**
 * Throws when the DIYA-GL book open in the conversation is a sample and a filing would reach HMRC's
 * live service: a sample book files only to HMRC's sandbox, the synthetic account.
 * @param {Object} session
 * @param {string} toolName
 * @param {string} hmrcAccount - the account the session's HMRC authorisation is for
 */
export function refuseLiveFilingFromSample(session, toolName, hmrcAccount) {
  const marker = sampleMarkerOf(session.book);
  if (!marker || hmrcAccount === "synthetic") return;
  throw new Error(
    `${toolName}: the open DIYA-GL book is a sample book (${marker.scenario} as on ${marker.asOf}), so it files only to ` +
      "HMRC's sandbox. Call request_hmrc_authorisation with hmrcAccount synthetic to file it there, or open the person's " +
      "own DIYA-GL book. Nothing was filed.",
  );
}

/**
 * list_vat_obligations: the open and fulfilled obligations for one VRN, or for one practice
 * client's VRN when clientId is given instead (hmrcVatObligationGet.js resolves it from the
 * client row; a client that is not this practice's own answers 403 client-not-found). The HMRC
 * access token is the session's HMRC grant's.
 * @param {Object} session
 * @param {{vrn?: string, clientId?: string, from?: string, to?: string, status?: string,
 *   hmrcAccount?: string, govTestScenario?: string}} params
 */
export async function listVatObligations(session, params = {}) {
  const { vrn, clientId, from, to, status, govTestScenario } = params;
  if (!vrn && !clientId) {
    throw new Error("list_vat_obligations requires vrn, or clientId to resolve it from the client row");
  }
  const { grantHeaders } = await hmrcGrantFor(session, "list_vat_obligations", params.hmrcAccount);

  const query = new URLSearchParams();
  if (vrn) query.set("vrn", vrn);
  if (clientId) query.set("clientId", clientId);
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  if (status) query.set("status", status);
  if (govTestScenario) query.set("Gov-Test-Scenario", govTestScenario);

  return callSubmitApi(session, `/api/v1/hmrc/vat/obligation?${query.toString()}`, { customAuthorizer: true, headers: grantHeaders });
}

// The VAT enquiry reads other than obligations: HMRC's liabilities, payments and penalties for one
// VRN over a date range, and one past return by its period key. They use the session's HMRC grant
// and the custom authoriser exactly as list_vat_obligations does.
async function vatEnquiry(session, toolName, route, params, extraQuery = {}) {
  const { vrn, from, to, govTestScenario } = params;
  if (!vrn) throw new Error(`${toolName} requires vrn`);
  const { grantHeaders } = await hmrcGrantFor(session, toolName, params.hmrcAccount);
  const query = new URLSearchParams({ vrn });
  for (const [key, value] of Object.entries({ from, to, ...extraQuery })) {
    if (value) query.set(key, value);
  }
  if (govTestScenario) query.set("Gov-Test-Scenario", govTestScenario);
  return callSubmitApi(session, `${route}?${query.toString()}`, {
    customAuthorizer: true,
    headers: grantHeaders,
  });
}

/**
 * list_vat_liabilities: what HMRC says the business owes for VAT, by period.
 * @param {Object} session
 * @param {{vrn: string, from?: string, to?: string, hmrcAccount?: string, govTestScenario?: string}} params
 */
export function listVatLiabilities(session, params = {}) {
  return vatEnquiry(session, "list_vat_liabilities", "/api/v1/hmrc/vat/liability", params);
}

/**
 * list_vat_payments: the VAT payments HMRC has received, by date.
 * @param {Object} session
 * @param {{vrn: string, from?: string, to?: string, hmrcAccount?: string, govTestScenario?: string}} params
 */
export function listVatPayments(session, params = {}) {
  return vatEnquiry(session, "list_vat_payments", "/api/v1/hmrc/vat/payment", params);
}

/**
 * list_vat_penalties: the VAT penalties and late-submission points HMRC holds.
 * @param {Object} session
 * @param {{vrn: string, from?: string, to?: string, hmrcAccount?: string, govTestScenario?: string}} params
 */
export function listVatPenalties(session, params = {}) {
  return vatEnquiry(session, "list_vat_penalties", "/api/v1/hmrc/vat/penalty", params);
}

/**
 * get_vat_return: one past return as HMRC holds it, by its period key.
 * @param {Object} session
 * @param {{vrn: string, periodKey: string, hmrcAccount?: string, govTestScenario?: string}} params
 */
export async function getVatReturn(session, params = {}) {
  const periodKey = requireField("get_vat_return", params, "periodKey");
  return vatEnquiry(session, "get_vat_return", "/api/v1/hmrc/vat/return", params, { periodKey });
}

const VAT_RETURN_BOX_FIELDS = [
  "vatDueSales",
  "vatDueAcquisitions",
  "vatReclaimedCurrPeriod",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

// A form refuses a hand-off whose source name is longer (MAX_HANDOFF_TEXT in handoff-arrival.js), and the API
// a filing's (app/services/vatFillSource.js).
export const SOURCE_NAME_LIMIT = 200;

/**
 * The name a filing gives the open DIYA-GL book: its file's name, or the business's name for a book
 * read from the person's account. A name over SOURCE_NAME_LIMIT characters is cut, with "…" at its end.
 * @param {Object} session
 * @returns {string}
 */
export function bookSourceName(session) {
  const name = session.sourcePath ? basename(session.sourcePath) : businessOf(session.book) || "book";
  if (name.length <= SOURCE_NAME_LIMIT) return name;
  // A cut inside a character of two halves would leave the first half.
  return `${name.slice(0, SOURCE_NAME_LIMIT - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

export const NO_OPEN_BOOK_SENTENCE =
  "submit_vat_return files the nine boxes from the open DIYA-GL book, and no book is open. Call list_books, then " +
  "open_book with the bookId of the business's book (or open_book with the book's file), and ask again. Nothing was filed.";

/**
 * submit_vat_return: derives the nine boxes for the quarter ending on periodEnd from the session's
 * open DIYA-GL book, the way derive_vat_return does, and files the seven filed fields (boxes 3 and
 * 5 are HMRC's own totals and the route derives them) with a fillSource of route diya-gl-book and
 * the book's id. HMRC does not permit typed figures, so the tool takes no box from the assistant.
 * It files for vatNumber or, when clientId is given instead, for that practice client's own VRN
 * (hmrcVatReturnPost.js resolves it from the client row and ignores vatNumber; a client that is
 * not this practice's own answers 403 client-not-authorised). Returns {receipt, hmrcResponse,
 * hmrcResponseBody, periodKey, receiptId}; get_vat_receipt takes `${receiptId}.json`. The HMRC
 * access token is the session's HMRC grant's.
 * @param {Object} session
 * @param {{vatNumber?: string, clientId?: string, periodEnd: string, periodStart?: string,
 *   hmrcAccount?: string, govTestScenario?: string, runFraudPreventionHeaderValidation?: boolean,
 *   allowSyntheticObligations?: boolean}} params
 */
// What the person said of the days that the book does not hold: nothing happened, or its own lines for them are all.
function saidOfDays(notCovered) {
  const nothingOn = notCovered.filter(({ lines }) => lines === 0).map(({ from, to }) => ({ from, to }));
  const allHeldOn = notCovered.filter(({ lines }) => lines > 0).map(({ from, to, lines }) => ({ from, to, lines }));
  return { ...(nothingOn.length > 0 ? { nothingOn } : {}), ...(allHeldOn.length > 0 ? { allHeldOn } : {}) };
}

export async function submitVatReturn(session, params = {}) {
  const { vatNumber, clientId } = params;
  if (!vatNumber && !clientId) {
    throw new Error("submit_vat_return requires vatNumber, or clientId to resolve it from the client row");
  }
  const periodEnd = requireField("submit_vat_return", params, "periodEnd");
  if (!session.book || !session.lines) throw new Error(NO_OPEN_BOOK_SENTENCE);
  const bookClientId = session.cloud?.clientId ?? null;
  if (clientId && bookClientId && bookClientId !== clientId) {
    throw new Error(
      `submit_vat_return: the open DIYA-GL book is client ${bookClientId}'s, not client ${clientId}'s. Open that client's ` +
        "book with open_book and ask again. Nothing was filed.",
    );
  }
  let derived;
  try {
    derived = await deriveVatReturn(session, { periodEnd, ...(params.periodStart ? { periodStart: params.periodStart } : {}) });
  } catch (error) {
    throw new Error(`submit_vat_return: ${error.message.replace(/\.$/, "")}. Nothing was filed.`, { cause: error });
  }
  try {
    refuseUnanswered(derived, params);
  } catch (error) {
    throw new Error(`submit_vat_return: ${error.message} Nothing was filed.`, { cause: error });
  }
  const boxes = {};
  for (const field of VAT_RETURN_BOX_FIELDS) {
    const value = derived.hmrc?.[field];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`submit_vat_return: the open DIYA-GL book gives no number for ${field}. Nothing was filed.`);
    }
    boxes[field] = value;
  }
  const { govTestScenario, runFraudPreventionHeaderValidation, allowSyntheticObligations } = params;
  const { grantHeaders, hmrcAccount } = await hmrcGrantFor(session, "submit_vat_return", params.hmrcAccount);
  refuseLiveFilingFromSample(session, "submit_vat_return", hmrcAccount);

  const headers = { ...grantHeaders };
  if (govTestScenario) headers["Gov-Test-Scenario"] = govTestScenario;
  const fillSource = {
    route: "diya-gl-book",
    fileName: bookSourceName(session),
    periodStart: derived.periodStart,
    periodEnd: derived.periodEnd,
    ...(session.cloud?.bookId ? { bookId: session.cloud.bookId } : {}),
    ...saidOfDays(derived.notCovered),
    ...(derived.sideUnclear.length > 0 ? { notRefunds: derived.sideUnclear.length } : {}),
  };

  return callSubmitApi(session, "/api/v1/hmrc/vat/return", {
    method: "POST",
    customAuthorizer: true,
    headers,
    body: {
      ...(vatNumber ? { vatNumber } : {}),
      ...(clientId ? { clientId } : {}),
      periodStart: derived.periodStart,
      periodEnd: derived.periodEnd,
      ...boxes,
      fillSource,
      ...(runFraudPreventionHeaderValidation !== undefined ? { runFraudPreventionHeaderValidation } : {}),
      ...(allowSyntheticObligations !== undefined ? { allowSyntheticObligations } : {}),
    },
  });
}

// The four fields HMRC answers when it accepts a VAT return, which Submit stores as the receipt.
const VAT_RECEIPT_FIELDS = ["processingDate", "formBundleNumber", "paymentIndicator", "chargeRefNumber"];

// A VAT return receipt's stored name: the time Submit stored it, then HMRC's form bundle number.
const VAT_RECEIPT_NAME = /^(\d{4}-\d{2}-\d{2})T[^/]*Z-(\d+)\.json$/;

/**
 * get_vat_receipt: a stored VAT return receipt by its file name, as the four fields HMRC answered
 * when it accepted the return. clientId narrows the fetch to one of the practice's clients
 * (hmrcReceiptGet.js checks the client belongs to this practice before reading; a client that is
 * not this practice's own answers 403 client-not-found) — it does not change which receipt is
 * read, since a receipt's key is the signed-in user's own regardless.
 * @param {Object} session
 * @param {{name: string, clientId?: string}} params
 * @returns {Promise<{processingDate: string, formBundleNumber: string, paymentIndicator?: string, chargeRefNumber?: string}>}
 */
export async function getVatReceipt(session, params = {}) {
  const name = requireField("get_vat_receipt", params, "name");
  const { clientId } = params;
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  const stored = await callSubmitApi(session, `/api/v1/hmrc/receipt/${encodeURIComponent(name)}${query}`);
  if (!stored?.formBundleNumber || !stored?.processingDate) throw new Error(`${name} is not the receipt of a VAT return`);
  return Object.fromEntries(VAT_RECEIPT_FIELDS.filter((field) => stored[field] !== undefined).map((field) => [field, stored[field]]));
}

/**
 * list_vat_receipts: the stored VAT return receipts, newest first as the route answers them, each
 * as the name get_vat_receipt takes, HMRC's form bundle number and the day Submit stored it. The
 * route's other receipts (accounts, confirmation statements, Income Tax updates) and its other
 * fields are left out. clientId narrows the list to one of the practice's clients
 * (hmrcReceiptGet.js answers 403 client-not-found for a client that is not this practice's own).
 * @param {Object} session
 * @param {{clientId?: string}} params
 * @returns {Promise<{receipts: Array<{name: string, formBundleNumber: string, filedOn: string}>}>}
 */
export async function listVatReceipts(session, params = {}) {
  const { clientId } = params;
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  const { receipts = [] } = await callSubmitApi(session, `/api/v1/hmrc/receipt${query}`);
  return {
    receipts: receipts
      .filter((row) => !row.kind)
      .map((row) => ({ name: row.name, match: VAT_RECEIPT_NAME.exec(row.name ?? "") }))
      .filter(({ match }) => match)
      .map(({ name, match }) => ({ name, formBundleNumber: match[2], filedOn: match[1] })),
  };
}

// The fields of the public deadlines lookup (companiesHousePublicDeadlines.js) the tool answers.
const COMPANY_DEADLINE_FIELDS = [
  "companyNumber",
  "companyName",
  "companyStatus",
  "companyType",
  "accountsNextDue",
  "accountsNextPeriodStart",
  "accountsNextPeriodEnd",
  "accountsOverdue",
  "accountsLastPeriodEnd",
  "confirmationStatementNextDue",
  "lastAccountsType",
];

// What an account adds, for a caller who has not signed in.
const DEADLINES_NEXT_STEP = {
  text: "To prepare and file these accounts from your records, sign in to DIY Accounting Submit.",
  url: "https://submit.diyaccounting.co.uk/mcp.html#what-you-need",
};

/**
 * company_filing_deadlines: one company's accounts and confirmation statement due dates from the
 * Companies House public register, through the lookup company-filing-deadlines.html uses. The hosted
 * server makes that lookup itself, as session.companyDeadlines. The stdio server runs on the
 * person's own machine, which has no Companies House key, so it calls the public route.
 * @param {Object} session
 * @param {{companyNumber: string}} params
 * @returns {Promise<Object>}
 */
export async function companyFilingDeadlines(session, params = {}) {
  const companyNumber = String(requireField("company_filing_deadlines", params, "companyNumber"))
    .trim()
    .toUpperCase();
  const found = session.companyDeadlines
    ? await session.companyDeadlines(companyNumber)
    : await callSubmitApi(session, `/api/v1/public/company-deadlines?number=${encodeURIComponent(companyNumber)}`);
  const deadlines = Object.fromEntries(
    COMPANY_DEADLINE_FIELDS.filter((field) => found[field] !== undefined).map((field) => [field, found[field]]),
  );
  return session.anonymous ? { ...deadlines, next: DEADLINES_NEXT_STEP } : deadlines;
}

// The kind Submit stores on the receipt of accepted accounts, and on a rejected accounts filing.
const ACCOUNTS_RECEIPT_KIND = "companies-house-accounts";
const ACCOUNTS_FILING_KIND = "accounts";
// Each receipt read carries the whole filed document, so the list reads the newest receipts only,
// a few at a time.
const ACCOUNTS_RECEIPTS_LISTED = 25;
const ACCOUNTS_RECEIPT_READS_AT_ONCE = 4;

// fn, with at most limit of its calls running at once; the others wait their turn.
function atMostAtOnce(limit, fn) {
  let running = 0;
  const waiting = [];
  return async (...args) => {
    if (running >= limit) await new Promise((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await fn(...args);
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

// The accounts a filed document holds, in the words the accounts forms use.
function accountsTypeOf(mapped) {
  if (mapped.regime === "micro") return mapped.dormant ? "dormant micro-entity" : "micro-entity";
  return mapped.filleted ? "small company, filleted" : "small company";
}

/**
 * list_accounts_receipts: the signed-in account's accounts filings, newest first. Each accepted
 * filing answers the receipt name a revision's revisesReceipt takes, the company number, the period
 * and the type of accounts read from the document filed, whether it is itself revised accounts,
 * whether it went with a Company Tax Return, and whether it can be revised here: accepted, filed
 * alone, not already revised, and with its document kept. Rejected filings have no receipt; each
 * answers its submission number and Companies House's reasons. The route answers only the caller's
 * own receipts (or, with clientId, one of the practice's clients').
 * @param {Object} session
 * @param {{clientId?: string}} params
 */
export async function listAccountsReceipts(session, params = {}) {
  const { clientId } = params;
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  const { receipts = [], filingsInProgress = [] } = await callSubmitApi(session, `/api/v1/hmrc/receipt${query}`);
  const accountsRows = receipts.filter((row) => row.kind === ACCOUNTS_RECEIPT_KIND);
  const more = accountsRows.length > ACCOUNTS_RECEIPTS_LISTED;
  const accepted = await Promise.all(
    accountsRows.slice(0, ACCOUNTS_RECEIPTS_LISTED).map(
      atMostAtOnce(ACCOUNTS_RECEIPT_READS_AT_ONCE, async (row) => {
        const revisedAccounts = row.amended === true;
        const filedWithCompanyTaxReturn = Boolean(row.jointFilingId);
        const filedOn = String(row.timestamp ?? "").slice(0, 10);
        let stored;
        try {
          stored = await callSubmitApi(session, `/api/v1/hmrc/receipt/${encodeURIComponent(row.name)}${query}`);
        } catch (error) {
          // A receipt that cannot be read is named with the reason, and the rest of the list still answers.
          return {
            name: row.name,
            companyNumber: null,
            periodStart: null,
            periodEnd: null,
            accountsType: null,
            status: null,
            revisedAccounts,
            filedWithCompanyTaxReturn,
            revisable: false,
            filedOn,
            problem: error.message,
          };
        }
        let mapped = null;
        let problem;
        if (stored.filedDocument) {
          try {
            mapped = mapIxbrlAccounts(stored.filedDocument, { regime: "any" });
          } catch (error) {
            problem = `The document filed with this receipt does not read as accounts: ${error.message}`;
          }
        } else {
          problem = "The document filed with this receipt was not kept.";
        }
        const status = stored.statusCode === "ACCEPT" ? "accepted" : "rejected";
        return {
          name: row.name,
          companyNumber: stored.companyNumber,
          periodStart: mapped?.period?.start ?? null,
          periodEnd: mapped?.period?.end ?? null,
          accountsType: mapped ? accountsTypeOf(mapped) : null,
          status,
          revisedAccounts,
          filedWithCompanyTaxReturn,
          revisable: status === "accepted" && !filedWithCompanyTaxReturn && !revisedAccounts && Boolean(mapped),
          filedOn,
          ...(problem ? { problem } : {}),
        };
      }),
    ),
  );
  const rejected = filingsInProgress
    .filter((filing) => filing.kind === ACCOUNTS_FILING_KIND && filing.status === "rejected")
    .map((filing) => ({
      submissionNumber: filing.submissionNumber,
      status: "rejected",
      rejectedOn: String(filing.submittedAt ?? "").slice(0, 10),
      rejections: filing.rejections ?? [],
    }));
  return {
    receipts: accepted,
    rejectedFilings: rejected,
    more,
    ...(more ? { moreNote: `Only the newest ${ACCOUNTS_RECEIPTS_LISTED} accounts filings are listed; older filings are not.` } : {}),
  };
}

// The fields of dormant micro-entity accounts; the route refuses them with a small company section.
const DORMANT_FIELDS = ["dormant", "dormantTradingStatus", "shareClass", "nominalValue"];

// The language of the document and the micro-entity note on advances to directors, which the
// accounts routes read at the top level; a small company's advances travel inside smallCompany.
function languageAndAdvancesFields(params) {
  return {
    ...(params.documentLanguage ? { documentLanguage: params.documentLanguage } : {}),
    ...(params.directorsAdvances ? { directorsAdvances: params.directorsAdvances } : {}),
    ...(params.directorsGuarantees ? { directorsGuarantees: params.directorsGuarantees } : {}),
  };
}

const ACCOUNTS_STATEMENT_FIELDS = ["section477Exemption", "membersNotRequiredAudit", "directorsResponsibilities", "microEntityProvisions"];

/**
 * The body both companies-house/accounts routes take, common to the render and the submit
 * calls; the submit call adds companyAuthCode on top. Only the submit route resolves companyNumber
 * from a practice client's row (companiesHouseAccountsPost.js); the render route never reads
 * clientId at all, so allowClientId stays false there and companyNumber stays required.
 */
function accountsFilingBody(toolName, params, { allowClientId = false } = {}) {
  const clientId = allowClientId ? params?.clientId : undefined;
  if (!params?.companyNumber && !clientId) {
    requireField(toolName, params, "companyNumber");
  }
  const companyName = requireField(toolName, params, "companyName");
  const periodStart = requireField(toolName, params, "periodStart");
  const periodEnd = requireField(toolName, params, "periodEnd");
  const balanceSheet = requireField(toolName, params, "balanceSheet");
  const averageEmployees = requireField(toolName, params, "averageEmployees");
  const director = requireField(toolName, params, "director");
  const statementsAccepted = requireField(toolName, params, "statementsAccepted");
  for (const yearLabel of ["currentYear", "priorYear"]) {
    if (!balanceSheet?.[yearLabel]) throw new Error(`${toolName} requires balanceSheet.${yearLabel}`);
  }
  for (const field of ACCOUNTS_STATEMENT_FIELDS) {
    if (statementsAccepted?.[field] !== true) throw new Error(`${toolName} requires statementsAccepted.${field} to be accepted`);
  }
  return {
    ...(params.companyNumber ? { companyNumber: params.companyNumber } : {}),
    ...(clientId ? { clientId } : {}),
    companyName,
    periodStart,
    periodEnd,
    balanceSheet,
    averageEmployees: Number(averageEmployees),
    ...(params.priorAverageEmployees !== undefined ? { priorAverageEmployees: Number(params.priorAverageEmployees) } : {}),
    director,
    statementsAccepted,
    goingConcernBasis: requireField(toolName, params, "goingConcernBasis"),
    ...(params.goingConcernStatement ? { goingConcernStatement: params.goingConcernStatement } : {}),
    ...(params.goingConcernPreparationBasis ? { goingConcernPreparationBasis: params.goingConcernPreparationBasis } : {}),
    ...(params.commitments ? { commitments: params.commitments } : {}),
    ...(params.registeredOffice ? { registeredOffice: params.registeredOffice } : {}),
    ...(params.accountantsReport ? { accountantsReport: params.accountantsReport } : {}),
    ...(params.revision ? { revision: params.revision } : {}),
    ...languageAndAdvancesFields(params),
    ...Object.fromEntries(DORMANT_FIELDS.filter((field) => params[field] !== undefined).map((field) => [field, params[field]])),
  };
}

/**
 * render_micro_entity_accounts_sandbox: the rendered iXBRL for confirmed figures, without reaching the
 * Companies House XML Gateway. The render route never resolves a company from a practice
 * client's row, so this tool takes companyNumber only, not clientId.
 * @param {Object} session
 * @param {{companyNumber: string, companyName: string, periodStart: string, periodEnd: string,
 *   balanceSheet: {currentYear: Object, priorYear: Object}, averageEmployees: number,
 *   director: {name: string, dateApproved: string}, statementsAccepted: Object}} params
 */
export async function renderMicroEntityAccounts(session, params = {}) {
  const body = accountsFilingBody("render_micro_entity_accounts_sandbox", params);
  return callSubmitApi(session, "/api/v1/companies-house/accounts/render", { method: "POST", body });
}

/**
 * submit_micro_entity_accounts_sandbox: files confirmed figures with the company authentication code
 * the user typed on the page request_companies_house_codes linked to (the call carries the entry's
 * id, never the code; the route takes the entry once), for
 * companyNumber or, when clientId is given instead, for that practice client's own company number
 * (companiesHouseAccountsPost.js resolves it from the client row; a client that is not this
 * practice's own, or not yet authorised for Companies House filing, answers 403). Returns
 * {submissionNumber, gatewayTimestamp, pollInterval}; poll_submission with kind accounts takes the
 * submissionNumber to reach the filing's outcome. This route answers synchronously (200/201),
 * unlike list_vat_obligations and submit_vat_return.
 * @param {Object} session
 * @param {Object} params - as renderMicroEntityAccounts, but companyNumber is optional when
 *   clientId is given, plus codesEntryId
 */
export async function submitMicroEntityAccounts(session, params = {}) {
  const codesEntryId = requireField("submit_micro_entity_accounts_sandbox", params, "codesEntryId");
  const body = accountsFilingBody("submit_micro_entity_accounts_sandbox", params, { allowClientId: true });
  return callSubmitApi(session, "/api/v1/companies-house/accounts", { method: "POST", body: { ...body, codesEntryId } });
}

const SMALL_COMPANY_STATEMENT_FIELDS = [
  "section477Exemption",
  "membersNotRequiredAudit",
  "directorsResponsibilities",
  "smallCompaniesRegime",
];

/**
 * The body both small-company accounts calls take. The routes are the micro-entity ones
 * (companies-house/accounts and companies-house/accounts/render); a smallCompany section in the
 * body selects the FRS 102 section 1A regime, so the figures live there and not in a top-level
 * balanceSheet.
 */
function smallCompanyFilingBody(toolName, params, { allowClientId = false } = {}) {
  const clientId = allowClientId ? params?.clientId : undefined;
  if (!params?.companyNumber && !clientId) {
    requireField(toolName, params, "companyNumber");
  }
  const companyName = requireField(toolName, params, "companyName");
  const periodStart = requireField(toolName, params, "periodStart");
  const periodEnd = requireField(toolName, params, "periodEnd");
  const averageEmployees = requireField(toolName, params, "averageEmployees");
  const director = requireField(toolName, params, "director");
  const statementsAccepted = requireField(toolName, params, "statementsAccepted");
  const smallCompany = requireField(toolName, params, "smallCompany");
  if (!smallCompany.balanceSheet?.currentYear) throw new Error(`${toolName} requires smallCompany.balanceSheet.currentYear`);
  if (!smallCompany.profitAndLoss?.currentYear) throw new Error(`${toolName} requires smallCompany.profitAndLoss.currentYear`);
  if (!smallCompany.goingConcernBasis) throw new Error(`${toolName} requires smallCompany.goingConcernBasis`);
  for (const field of SMALL_COMPANY_STATEMENT_FIELDS) {
    if (statementsAccepted?.[field] !== true) throw new Error(`${toolName} requires statementsAccepted.${field} to be accepted`);
  }
  return {
    ...(params.companyNumber ? { companyNumber: params.companyNumber } : {}),
    ...(clientId ? { clientId } : {}),
    companyName,
    periodStart,
    periodEnd,
    averageEmployees: Number(averageEmployees),
    ...(params.priorAverageEmployees !== undefined ? { priorAverageEmployees: Number(params.priorAverageEmployees) } : {}),
    director,
    statementsAccepted,
    smallCompany,
    ...(params.registeredOffice ? { registeredOffice: params.registeredOffice } : {}),
    ...(params.accountantsReport ? { accountantsReport: params.accountantsReport } : {}),
    ...(params.revision ? { revision: params.revision } : {}),
    ...(params.documentLanguage ? { documentLanguage: params.documentLanguage } : {}),
  };
}

/**
 * render_small_company_accounts_sandbox: the rendered FRS 102 section 1A iXBRL for confirmed
 * figures (derive_small_company_accounts' answer), without reaching the Companies House XML
 * Gateway. Like the micro-entity render, it takes companyNumber only, not clientId.
 * @param {Object} session
 * @param {Object} params - companyNumber, companyName, periodStart, periodEnd, averageEmployees,
 *   director, statementsAccepted and the smallCompany section
 */
export async function renderSmallCompanyAccounts(session, params = {}) {
  const body = smallCompanyFilingBody("render_small_company_accounts_sandbox", params);
  return callSubmitApi(session, "/api/v1/companies-house/accounts/render", { method: "POST", body });
}

/**
 * submit_small_company_accounts_sandbox: files confirmed small-company figures with the company
 * authentication code the user typed on the page request_companies_house_codes linked to (the
 * call carries the entry's id, never the code), for companyNumber or, when clientId is given
 * instead, for that practice client's own company number. Returns
 * {submissionNumber, gatewayTimestamp, pollInterval}; poll_submission with kind accounts takes
 * the submissionNumber to reach the filing's outcome.
 * @param {Object} session
 * @param {Object} params - as renderSmallCompanyAccounts, but companyNumber is optional when
 *   clientId is given, plus codesEntryId
 */
export async function submitSmallCompanyAccounts(session, params = {}) {
  const codesEntryId = requireField("submit_small_company_accounts_sandbox", params, "codesEntryId");
  const body = smallCompanyFilingBody("submit_small_company_accounts_sandbox", params, { allowClientId: true });
  return callSubmitApi(session, "/api/v1/companies-house/accounts", { method: "POST", body: { ...body, codesEntryId } });
}

/**
 * get_confirmation_statement_data_sandbox: the register data a confirmation statement form is built
 * from — MadeUpDate, NextDueDate, SIC codes, RegisteredEmailAddress, officers, PSCs,
 * StatementOfCapital, Shareholdings, TradingOnMarket, DTR5Applies, the PSC exemption flags, and
 * paymentPeriods/paymentPeriodPaid — over the deployed API. Confirmation statement routes never
 * resolve a company from a practice client's row, so this tool takes companyNumber only, not
 * clientId. Takes the company authentication code on this one call only; it is not stored.
 * @param {Object} session
 * @param {{companyNumber: string, codesEntryId: string, madeUpDate: string, companyType?: string}} params
 */
export async function getConfirmationStatementData(session, params = {}) {
  const companyNumber = requireField("get_confirmation_statement_data_sandbox", params, "companyNumber");
  const codesEntryId = requireField("get_confirmation_statement_data_sandbox", params, "codesEntryId");
  const madeUpDate = requireField("get_confirmation_statement_data_sandbox", params, "madeUpDate");
  const { companyType } = params;

  return callSubmitApi(session, `/api/v1/companies-house/company/${encodeURIComponent(companyNumber)}/filing-data`, {
    method: "POST",
    body: { codesEntryId, madeUpDate, ...(companyType !== undefined ? { companyType } : {}) },
  });
}

/**
 * The body both companies-house/confirmation-statement routes take, common to the render and the
 * submit calls; the submit call adds companyAuthCode on top. Confirmation statement routes never
 * resolve a company from a practice client's row, unlike the accounts routes, so companyNumber is
 * always required.
 */
function confirmationStatementFilingBody(toolName, params) {
  const companyNumber = requireField(toolName, params, "companyNumber");
  const companyName = requireField(toolName, params, "companyName");
  const dateSigned = requireField(toolName, params, "dateSigned");
  const reviewDate = requireField(toolName, params, "reviewDate");
  const directors = requireField(toolName, params, "directors");
  if (!Array.isArray(directors) || directors.length === 0) {
    throw new Error(`${toolName} requires at least one director`);
  }
  if (params.lawfulPurposeStatementAccepted !== true) {
    throw new Error(`${toolName} requires lawfulPurposeStatementAccepted to be accepted`);
  }
  if (params.stateConfirmationAccepted !== true) {
    throw new Error(`${toolName} requires stateConfirmationAccepted to be accepted`);
  }
  const { sicCodes, statementOfCapital, shareholdings, registeredEmailAddress } = params;
  return {
    companyNumber,
    companyName,
    dateSigned,
    reviewDate,
    directors,
    lawfulPurposeStatementAccepted: true,
    stateConfirmationAccepted: true,
    ...(sicCodes !== undefined ? { sicCodes } : {}),
    ...(statementOfCapital !== undefined ? { statementOfCapital } : {}),
    ...(shareholdings !== undefined ? { shareholdings } : {}),
    ...(registeredEmailAddress !== undefined ? { registeredEmailAddress } : {}),
  };
}

const RENDER_PLACEHOLDER_PERSONAL_CODE = "AAAAAA00000";

/**
 * render_confirmation_statement_sandbox: the rendered ConfirmationAndVerificationStatement body for
 * confirmed answers, without reaching the Companies House XML Gateway. Every director's personal
 * code is masked in the rendered body before it leaves the route.
 * @param {Object} session
 * @param {{companyNumber: string, companyName: string, dateSigned: string, reviewDate: string,
 *   sicCodes?: string[], statementOfCapital?: Object, shareholdings?: Object[],
 *   registeredEmailAddress?: string, lawfulPurposeStatementAccepted: true, stateConfirmationAccepted: true,
 *   directors: {forename: string, surname: string, dob: string}[]}} params
 */
export async function renderConfirmationStatement(session, params = {}) {
  const body = confirmationStatementFilingBody("render_confirmation_statement_sandbox", params);
  // The route validates a personal code on every director and masks it in the rendered body, so a
  // preview sends a code-shaped placeholder and the user never types a real one into the chat.
  body.directors = body.directors.map((director) => ({ ...director, personalCode: RENDER_PLACEHOLDER_PERSONAL_CODE }));
  return callSubmitApi(session, "/api/v1/companies-house/confirmation-statement/render", { method: "POST", body });
}

/**
 * submit_confirmation_statement_sandbox: files confirmed answers with the company authentication code
 * and every director's personal code, which the user typed on the page request_companies_house_codes
 * linked to; the directors array must list the directors that link was minted for, in the same
 * order, and the route puts each personal code on its director. Returns
 * {submissionNumber, gatewayTimestamp, pollInterval}; poll_submission with kind confirmation-statement takes the
 * submissionNumber to reach the filing's outcome. This route answers synchronously (200/201),
 * unlike list_vat_obligations and submit_vat_return.
 * @param {Object} session
 * @param {Object} params - as renderConfirmationStatement without the personal codes, plus codesEntryId
 */
export async function submitConfirmationStatement(session, params = {}) {
  const codesEntryId = requireField("submit_confirmation_statement_sandbox", params, "codesEntryId");
  const body = confirmationStatementFilingBody("submit_confirmation_statement_sandbox", params);
  return callSubmitApi(session, "/api/v1/companies-house/confirmation-statement", { method: "POST", body: { ...body, codesEntryId } });
}

const SUBMISSION_ROUTES = {
  "accounts": "/api/v1/companies-house/accounts",
  "confirmation-statement": "/api/v1/companies-house/confirmation-statement",
};

export const SUBMISSION_KINDS = Object.keys(SUBMISSION_ROUTES);

/**
 * poll_submission: the outcome of a Companies House filing of one kind (micro-entity or small-company
 * accounts, or a confirmation statement) — {submissionNumber, statusCode, companyNumber, rejections}, where
 * statusCode is "PENDING" while Companies House has not answered yet, "ACCEPT" once filed (with a
 * receiptId added), or "REJECT" with rejections carrying the reasons.
 * @param {Object} session
 * @param {{kind: "accounts"|"confirmation-statement", submissionNumber: string}} params
 */
export async function pollSubmission(session, params = {}) {
  const kind = requireField("poll_submission", params, "kind");
  const route = SUBMISSION_ROUTES[kind];
  if (!route) throw new Error(`poll_submission kind must be one of ${SUBMISSION_KINDS.join(", ")}`);
  const submissionNumber = requireField("poll_submission", params, "submissionNumber");
  return callSubmitApi(session, `${route}/${encodeURIComponent(submissionNumber)}`);
}

const CODES_KINDS = ["accounts", "confirmation-statement", "confirmation-statement-data"];

/**
 * request_companies_house_codes: mints a codes entry and answers the link where the user types the
 * Companies House codes. The entry expires in ten minutes. A single entry is used up by the first
 * filing call that names it. With clientIds the entry is a batch entry: the page asks for one
 * company authentication code per practice client, and each filing call takes its own client's
 * codes, so run_for_clients can pass the one entryId. Answers {entryId, url, expiresAt}; the
 * filing tool takes entryId as codesEntryId.
 * @param {Object} session
 * @param {{kind: "accounts"|"confirmation-statement"|"confirmation-statement-data", companyNumber?: string,
 *   directors?: {forename: string, surname: string}[], clientIds?: string[]}} params - directors are the
 *   confirmation statement's directors, in the order the filing lists them; companyNumber is required
 *   unless clientIds is given
 */
export async function requestCompaniesHouseCodes(session, params = {}) {
  const kind = requireField("request_companies_house_codes", params, "kind");
  if (!CODES_KINDS.includes(kind)) throw new Error(`request_companies_house_codes kind must be one of ${CODES_KINDS.join(", ")}`);
  if (params.clientIds !== undefined) {
    if (!Array.isArray(params.clientIds) || params.clientIds.length === 0) {
      throw new Error("request_companies_house_codes clientIds must list at least one client id");
    }
    const { clients: practiceClients } = await callSubmitApi(session, "/api/v1/practice/clients");
    const clients = params.clientIds.map((clientId) => {
      const found = practiceClients.find((client) => client.clientId === clientId);
      if (!found) throw new Error(`request_companies_house_codes clientIds names ${clientId}, which is not in the practice's client list`);
      return { clientId };
    });
    return callSubmitApi(session, "/api/v1/mcp/codes-entries", { method: "POST", body: { kind, clients } });
  }
  const companyNumber = requireField("request_companies_house_codes", params, "companyNumber");
  const directors = kind === "confirmation-statement" ? requireField("request_companies_house_codes", params, "directors") : undefined;
  return callSubmitApi(session, "/api/v1/mcp/codes-entries", {
    method: "POST",
    body: { kind, companyNumber, ...(directors ? { directors } : {}) },
  });
}
