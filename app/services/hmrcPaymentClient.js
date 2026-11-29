// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/hmrcPaymentClient.js
// HMRC's Initiate payment API: start a payment journey on HMRC's own pages with the tax reference
// and the amount filled in, and read how the journey ended. Both calls are application-restricted,
// so they carry a client credentials token of the HMRC application the account uses: the sandbox
// application for a synthetic account, the production application otherwise. Submit never sees
// card or bank details; the customer pays on HMRC's pages.

import { getHmrcBaseUrl, sendToHmrc } from "./hmrcApi.js";
import { readSecret, refreshAfterAuthFailure } from "../lib/cachedSecret.js";
import { recordedFetch } from "../lib/integrationCalls.js";
import { hmrcCallTarget } from "../lib/hmrcHosts.js";

export const PAYMENT_FRIENDLY_NAME = "DIY Accounting Submit";

const PAYMENT_API_PATH = "/payments/make-payment";
const ACCEPT = "application/vnd.hmrc.1.0+json";
const REQUEST_LIMIT_MS = 20000;
const TOKEN_MARGIN_MS = 60000;

/** HMRC refused the payment request: its 400 answer, with each error HMRC gave. */
export class HmrcPaymentRequestError extends Error {
  constructor(errors) {
    const reasons = errors.map(({ code, message }) => message + " (" + code + ")").join("; ");
    super(`HMRC refused the payment request: ${reasons}`);
    this.name = "HmrcPaymentRequestError";
    this.status = 400;
    this.errors = errors;
  }
}

// The HMRC application an account's calls go out under, as getHmrcBaseUrl picks the base.
function applicationOf(hmrcAccount) {
  const synthetic = hmrcAccount === "synthetic";
  return {
    key: synthetic ? "sandbox" : "production",
    baseUrl: getHmrcBaseUrl(hmrcAccount),
    clientId: synthetic ? process.env.HMRC_SANDBOX_CLIENT_ID : process.env.HMRC_CLIENT_ID,
    secretOverride: synthetic ? process.env.HMRC_SANDBOX_CLIENT_SECRET : process.env.HMRC_CLIENT_SECRET,
    secretArn: synthetic ? process.env.HMRC_SANDBOX_CLIENT_SECRET_ARN : process.env.HMRC_CLIENT_SECRET_ARN,
  };
}

const cachedTokens = new Map();

async function requestToken(application, clientSecret) {
  const url = `${application.baseUrl}/oauth/token`;
  const response = await recordedFetch(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: application.clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
    },
    { org: "hmrc", target: hmrcCallTarget(url), api: "POST /oauth/token", actor: "system" },
  );
  const responseBody = await response.json().catch(() => ({}));
  return { response, responseBody };
}

// A client credentials token for the application, kept while it is valid. A rolled client secret
// is read again once.
async function applicationToken(application) {
  const nowMs = Date.now();
  const cached = cachedTokens.get(application.key);
  if (cached && cached.expiresAtMs - TOKEN_MARGIN_MS > nowMs) return cached.value;
  const { secretOverride, secretArn } = application;
  let clientSecret = secretOverride || (await readSecret(secretArn));
  let { response, responseBody } = await requestToken(application, clientSecret);
  if (!response.ok && responseBody?.error === "invalid_client" && !secretOverride) {
    const refreshed = await refreshAfterAuthFailure(secretArn, clientSecret);
    if (refreshed) {
      clientSecret = refreshed;
      ({ response, responseBody } = await requestToken(application, clientSecret));
    }
  }
  if (!response.ok || !responseBody?.access_token) {
    throw new Error(`HMRC ${application.key} token request failed with status ${response.status}`);
  }
  cachedTokens.set(application.key, {
    value: responseBody.access_token,
    expiresAtMs: nowMs + Number(responseBody.expires_in ?? 0) * 1000,
  });
  return responseBody.access_token;
}

/** Forget the cached tokens. For tests. */
export function resetPaymentTokensForTest() {
  cachedTokens.clear();
}

async function paymentHeaders(application, govClientHeaders) {
  return {
    ...govClientHeaders,
    Accept: ACCEPT,
    Authorization: `Bearer ${await applicationToken(application)}`,
  };
}

function requestErrorsOf(body) {
  const listed = Array.isArray(body?.errors) ? body.errors : [body];
  return listed.map((error) => ({ code: String(error?.code ?? "UNKNOWN"), message: String(error?.message ?? "No message") }));
}

async function failure(response, what) {
  const body = await response.json().catch(() => ({}));
  if (response.status === 400) return new HmrcPaymentRequestError(requestErrorsOf(body));
  const error = new Error(`HMRC ${what} failed with status ${response.status}`);
  error.status = response.status;
  return error;
}

/**
 * Start a payment journey on HMRC's pages.
 * @param {object} payment
 * @param {"Vat"|"SelfAssessment"} payment.taxRegime
 * @param {string} payment.reference - the VAT registration number, or the UTR
 * @param {number} payment.amountInPence - 0 lets the customer type the amount
 * @param {string} [payment.backURL] - where HMRC's pages send the customer back to
 * @param {string} [payment.hmrcAccount] - "synthetic" uses the sandbox application
 * @param {object} [payment.govClientHeaders] - the fraud prevention headers of the customer's request
 * @param {string} [payment.testScenario] - the sandbox outcome, sent only for a synthetic account
 * @returns {Promise<{redirectURL: string, clientJourneyId: string}>}
 * @throws {HmrcPaymentRequestError} when HMRC answers 400
 */
export async function startPayment({ taxRegime, reference, amountInPence, backURL, hmrcAccount, govClientHeaders = {}, testScenario }) {
  const application = applicationOf(hmrcAccount);
  const body = { taxRegime, reference, amountInPence, friendlyName: PAYMENT_FRIENDLY_NAME };
  if (backURL) body.backURL = backURL;
  const headers = { ...(await paymentHeaders(application, govClientHeaders)), "Content-Type": "application/json" };
  if (testScenario && hmrcAccount === "synthetic") headers["Gov-Test-Scenario"] = testScenario;
  const response = await sendToHmrc(`${application.baseUrl}${PAYMENT_API_PATH}/pay`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
  });
  if (response.status !== 201) throw await failure(response, "payment start");
  const { redirectURL, clientJourneyId } = await response.json();
  return { redirectURL, clientJourneyId };
}

/**
 * How a payment journey stands.
 * @param {string} clientJourneyId - the id startPayment returned
 * @param {object} [options]
 * @param {string} [options.hmrcAccount] - the account the journey was started under
 * @param {object} [options.govClientHeaders] - the fraud prevention headers of the customer's request
 * @param {string} [options.testScenario] - the sandbox outcome, sent only for a synthetic account; the
 *   sandbox keeps no journey, so its status answer comes from this header alone
 * @returns {Promise<{taxRegime: string, amountInPence: number, paymentStatus: string}|null>} null when HMRC has no record of the journey
 * @throws {HmrcPaymentRequestError} when HMRC answers 400
 */
export async function paymentStatus(clientJourneyId, { hmrcAccount, govClientHeaders = {}, testScenario } = {}) {
  const application = applicationOf(hmrcAccount);
  const url = `${application.baseUrl}${PAYMENT_API_PATH}/status?clientJourneyId=${encodeURIComponent(clientJourneyId)}`;
  const headers = await paymentHeaders(application, govClientHeaders);
  if (testScenario && hmrcAccount === "synthetic") headers["Gov-Test-Scenario"] = testScenario;
  const response = await sendToHmrc(url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw await failure(response, "payment status");
  const { taxRegime, amountInPence, paymentStatus: status } = await response.json();
  return { taxRegime, amountInPence, paymentStatus: status };
}
