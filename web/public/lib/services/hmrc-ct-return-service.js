// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// HMRC Company Tax Return service - the preview, submit and poll calls the
// fileCompanyTaxReturn.html journey makes through the HMRC Transaction Engine.

import { fetchWithIdToken } from "./api-client.js";

const CT_RETURN_JSON_HEADERS = { "Content-Type": "application/json" };

// Shown when the server refuses a filing because the account has no token left. The refusal comes
// before anything is sent, so the message says so.
const NOTHING_SENT_TO_HMRC_MESSAGE =
  "No tokens remaining. Your token allowance has been used, so nothing was sent to HMRC. Tokens refresh at the start of the next period. Visit the Bundles page for more options.";

function ctReturnErrorFromResponse(response, body) {
  const tokensExhausted = body?.reason === "tokens_exhausted";
  const message = tokensExhausted ? NOTHING_SENT_TO_HMRC_MESSAGE : body?.message || `Request failed with status ${response.status}`;
  const error = new Error(message);
  error.status = response.status;
  error.body = body;
  error.reason = body?.reason;
  error.requestId = response.headers?.get?.("x-request-id") ?? undefined;
  error.service = "hmrc";
  return error;
}

async function readJsonOrThrow(response) {
  const body = await response.json();
  if (!response.ok) {
    throw ctReturnErrorFromResponse(response, body);
  }
  return body;
}

/**
 * Build the CT600, the computations and the accounts documents without sending anything to HMRC.
 * @param {object} returnRequest - the book export plus the typed facts, without Gateway credentials
 * @returns {Promise<{ct600Xml: string, computationsIxbrl: string, accountsIxbrl: string, boxes: object}>}
 */
export async function previewCtReturn(returnRequest) {
  const response = await fetchWithIdToken("/api/v1/hmrc/ct/return/preview", {
    method: "POST",
    headers: CT_RETURN_JSON_HEADERS,
    body: JSON.stringify(returnRequest),
  });
  return readJsonOrThrow(response);
}

// The reader's language choice goes with a return, so the emails about it are in it.
function siteLanguageHeader() {
  return globalThis.window?.siteLanguage?.current?.() === "cy" ? { "X-Site-Language": "cy" } : {};
}

/**
 * Sign the CT600 and send it to the Transaction Engine.
 * @param {object} returnRequest - the preview request plus gatewayUserId and gatewayPassword
 * @param {object} [extraHeaders] - e.g. a developer-mode Gov-Test-Scenario override
 * @returns {Promise<{correlationId: string, transactionId: string, irmark: string, pollIntervalSeconds: number}>}
 */
export async function submitCtReturn(returnRequest, extraHeaders = {}) {
  const response = await fetchWithIdToken("/api/v1/hmrc/ct/return", {
    method: "POST",
    headers: { ...CT_RETURN_JSON_HEADERS, ...siteLanguageHeader(), ...extraHeaders },
    body: JSON.stringify(returnRequest),
  });
  return readJsonOrThrow(response);
}

/**
 * Poll the outcome of a submitted Company Tax Return.
 * @param {string} correlationId
 * @param {object} [extraHeaders] - e.g. the Gov-Test-Scenario sent with the submission
 * @param {string} [clientId] - the practice's client, when the return was filed for one
 * @returns {Promise<object>} statusCode is PENDING, ACCEPT or REJECT; an error says afterAccepted, because HMRC has
 *   the return, and names its correlationId
 */
export async function pollCtReturn(correlationId, extraHeaders = {}, clientId) {
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  try {
    const response = await fetchWithIdToken(`/api/v1/hmrc/ct/return/${correlationId}${query}`, { method: "GET", headers: extraHeaders });
    return await readJsonOrThrow(response);
  } catch (error) {
    throw Object.assign(error, { afterAccepted: true, correlationId });
  }
}
