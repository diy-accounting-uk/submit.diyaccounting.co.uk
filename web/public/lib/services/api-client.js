// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// API client for making authorized requests

import { fetchWithId } from "../utils/correlation-utils.js";
import { ensureSession, isSignInRedirectStarted, isSignInRefused, sendToSignIn, setSignInRefused } from "./auth-service.js";
import { hmrcApiOfUrl, serviceOfUrl } from "../utils/dom-utils.js";
import { getJwtExpiryMs } from "../utils/jwt-utils.js";

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (typeof window !== "undefined" && window.siteText) return window.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/**
 * The JSON body of an API 403, or null when the 403 is not the API's: the site's firewall answers a
 * blocked request with an HTML page.
 * @param {Response} response - Fetch response
 * @returns {Promise<object|null>}
 */
async function apiErrorBody(response) {
  if (/text\/html/i.test(response.headers?.get?.("content-type") || "")) return null;
  try {
    const body = JSON.parse(await response.text());
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

/** The code of the answer a caller gets when the site's firewall refused the request. */
export const REQUEST_BLOCKED = "REQUEST_BLOCKED";

// The firewall's own log holds a request under CloudFront's identifier.
function firewallReference(response) {
  return response.headers?.get?.("x-request-id") || response.headers?.get?.("x-amz-cf-id") || "";
}

function firewallCause(reference) {
  return reference
    ? siteText(
        "widget.failure-firewall-reference",
        "The site refused this request because of its size or its content. Reference: {reference}.",
        { reference },
      )
    : siteText("widget.failure-firewall", "The site refused this request because of its size or its content.");
}

/**
 * Say that the site's firewall refused the request, with the reference the firewall's log holds
 * for it when the response carries one. The same request would be refused again, so the next step is support.
 * @param {Response} response - Fetch response
 */
function showFirewallBlock(response) {
  const reference = firewallReference(response);
  console.warn("403 Forbidden by the firewall:", reference);
  if (typeof window !== "undefined" && window.showFailure) {
    window.showFailure(
      {
        status: 403,
        failure: {
          cause: firewallCause(reference),
          next: { label: siteText("widget.write-to-support", "Write to support"), href: "/help.html" },
        },
      },
      siteText("widget.request-blocked", "Request blocked"),
    );
  }
}

// The firewall answers with an HTML page, which every caller would fail to read as JSON. This answer says the
// same in the shape of an API error, with the firewall's reference as the request's.
async function readableRefusal(response) {
  if (response.status !== 403 || (await apiErrorBody(response.clone()))) return response;
  const reference = firewallReference(response);
  const readable = new Response(JSON.stringify({ message: firewallCause(reference), code: REQUEST_BLOCKED }), {
    status: 403,
    headers: { "Content-Type": "application/json", ...(reference ? { "x-request-id": reference } : {}) },
  });
  // A made response has no address, and the failure message names HMRC by the address.
  Object.defineProperty(readable, "url", { value: response.url });
  return response.answersPoll ? asPollAnswer(readable) : readable;
}

/**
 * Handle 403 Forbidden errors with user guidance
 * @param {Response} response - Fetch response
 */
export async function handle403Error(response) {
  try {
    const errorBody = await apiErrorBody(response);
    if (!errorBody) {
      showFirewallBlock(response);
      return;
    }
    const message =
      errorBody.message || siteText("widget.access-forbidden", "Access forbidden. You may need to add a bundle to access this feature.");
    console.warn("403 Forbidden:", message);

    // One message: what failed, the cause, and a link to the bundles page
    if (typeof window !== "undefined" && window.showFailure) {
      window.showFailure(
        {
          status: 403,
          code: errorBody.code || errorBody.reason,
          message,
          service: serviceOfUrl(response.url),
          hmrcApi: hmrcApiOfUrl(response.url),
          vatNumber: errorBody.vatNumber,
        },
        siteText("widget.cannot-use-yet", "You cannot use this yet"),
      );
    }
  } catch (e) {
    console.warn("Failed to handle 403 error:", e);
  }
}

/** The code of the answer a caller gets when the wait for a request ends with no answer. */
export const ANSWER_NOT_RECEIVED = "ANSWER_NOT_RECEIVED";

// A 202 says that the request is still being worked on. It is ok to fetch, so a caller that got the last
// one would read it as the answer. This answer is an error that says the outcome is not known.
function answerNotReceived(requestId, urlPath) {
  const message = urlPath.startsWith("/api/v1/hmrc/")
    ? siteText("widget.hmrc-not-answered", "HMRC has not answered yet.")
    : siteText("widget.not-answered", "The answer has not come back yet.");
  const response = new Response(JSON.stringify({ message, code: ANSWER_NOT_RECEIVED }), {
    status: 504,
    headers: { "Content-Type": "application/json", ...(requestId ? { "x-request-id": requestId } : {}) },
  });
  // A made response has no address, and the failure message names HMRC by the address.
  Object.defineProperty(response, "url", { value: new URL(urlPath, window.location.origin).href });
  return response;
}

// Marks an answer to a poll: the request was taken before it, so a refusal of the poll says nothing about the request.
function asPollAnswer(response) {
  response.answersPoll = true;
  return response;
}

/**
 * Helper for polling asynchronous requests (HTTP 202 Accepted)
 * @param {Response} res - Initial response
 * @param {string|Request} input - Fetch input
 * @param {object} init - Fetch init options
 * @param {Headers} currentHeaders - Headers to use for polling
 * @returns {Promise<Response>} Final response, with answersPoll set: never a 202 but for a caller that stopped the request or
 *   did not wait. When the wait ends first, a 504 whose body has the code ANSWER_NOT_RECEIVED.
 */
export async function executeAsyncRequestPolling(res, input, init, currentHeaders) {
  if (init.fireAndForget) return res;

  // Remove the initial request signal for subsequent polls
  currentHeaders.delete("x-initial-request");

  const method = (init.method || (typeof input === "object" && input.method) || "GET").toUpperCase();
  let urlPath = typeof input === "string" ? input : input.url || input.toString();
  try {
    const parsedUrl = new URL(urlPath, window.location.origin);
    urlPath = parsedUrl.pathname + parsedUrl.search;
  } catch (error) {
    console.error(`Failed to parse URL for async request: ${urlPath}. Using original URL. Error: ${JSON.stringify(error)}`);
  }
  const requestDesc = `[${method} ${urlPath}]`;

  // 1. Set dynamic timeout based on request type
  let timeoutMs = 60000; // Default changed from 90s to 60s
  if (urlPath.includes("/hmrc/vat/return") && method === "POST") {
    timeoutMs = 1_630_000; // 90s + 3 x 300s (Submit VAT) + 2 x 320s (visibility), minutes: 27+
  } else if (urlPath.includes("/hmrc/vat/obligation") || (urlPath.includes("/hmrc/vat/return") && method === "GET")) {
    timeoutMs = 730_000; // 90s + 3 x 120s (Get VAT and Obligations) + 2 x 140s (visibility), minutes: 12+
  }
  console.log(`waiting async request ${requestDesc} (timeout: ${timeoutMs}ms)...`);
  const requestId = res.headers.get("x-request-id");
  if (requestId) {
    currentHeaders.set("x-request-id", requestId);
  }

  const statusRequestId = requestId || `async-${crypto.randomUUID()}`;
  let pollCount = 0;
  const startTime = Date.now();
  // The "Still processing" banner belongs to this request: it goes when the request ends, however it ends.
  // A poll that is a stage of a submission (init.pollStage) shows its message as that stage, which the
  // submission ends itself.
  const dismissPendingStatus = () => {
    if (init.pollStage) return;
    if (pollCount > 0 && typeof window !== "undefined" && window.dismissStatus) window.dismissStatus(statusRequestId);
  };

  // The API's gateway answers 429 to a poll that comes too soon, and the request goes on.
  while (res.status === 202 || res.status === 429) {
    const elapsed = Date.now() - startTime;
    if (init.signal?.aborted) {
      console.log(`aborted async request ${requestDesc} (poll #${pollCount}, elapsed: ${elapsed}ms)`);
      dismissPendingStatus();
      return res;
    }

    if (elapsed > timeoutMs) {
      console.error(`timed out async request ${requestDesc} (poll #${pollCount}, elapsed: ${elapsed}ms, timeout: ${timeoutMs}ms)`);
      dismissPendingStatus();
      return asPollAnswer(answerNotReceived(currentHeaders.get("x-request-id"), urlPath));
    }

    pollCount++;
    // 2. Set check frequency: 1s, 2s, 4s, 4s...
    // Only applied to HMRC calls as requested
    const delay = urlPath.includes("/hmrc/") ? Math.min(Math.pow(2, pollCount - 1) * 1000, 4000) : 1000;

    const pendingMessage = init.pollPendingMessage || siteText("widget.still-processing", "Still processing...");
    if (init.pollStage && typeof window !== "undefined" && window.narrateStage) {
      window.narrateStage(pendingMessage);
    } else if (typeof window !== "undefined" && window.showStatus) {
      window.showStatus(pendingMessage, "info", { requestId: statusRequestId });
    }

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(resolve, delay);
      if (init.signal) {
        init.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timeout);
            const abortElapsed = Date.now() - startTime;
            console.log(`aborted async request ${requestDesc} (poll #${pollCount}, elapsed: ${abortElapsed}ms)`);
            dismissPendingStatus();
            reject(new DOMException("Aborted", "AbortError"));
          },
          { once: true },
        );
      }
    });

    if (init.signal?.aborted) continue;

    console.log(
      `re-trying async request ${requestDesc} (poll #${pollCount}, elapsed: ${Date.now() - startTime}ms, timeout: ${timeoutMs}ms, last status: ${res.status})...`,
    );
    try {
      res = await fetch(input, { ...init, headers: currentHeaders });
    } catch (error) {
      dismissPendingStatus();
      throw error;
    }
  }

  console.log(`finished async request ${requestDesc} (poll #${pollCount}, elapsed: ${Date.now() - startTime}ms, status: ${res.status})`);
  if (typeof window !== "undefined" && window.showStatus && res.ok && init.pollSuccessMessage) {
    window.showStatus(init.pollSuccessMessage, "success", { requestId: statusRequestId });
  } else if (typeof window !== "undefined" && window.showStatus && !res.ok && init.pollErrorMessage && !init.pollStage) {
    window.showStatus(init.pollErrorMessage, "error", { requestId: statusRequestId });
  } else {
    dismissPendingStatus();
  }
  return asPollAnswer(res);
}

/**
 * Centralized fetch with Cognito header injection and 401/403 handling
 * @param {string|Request} input - Fetch input
 * @param {object} init - Fetch init options
 * @returns {Promise<Response>} Fetch response
 */
// Once the page is on its way to sign in, it sends nothing more: a request made with the refused
// sign-in would be refused too. The answer never comes, so nothing on the page reacts while it unloads.
function leavingForSignIn() {
  return new Promise(() => {});
}

export async function authorizedFetch(input, init = {}) {
  if (isSignInRedirectStarted()) return leavingForSignIn();
  const response = await authorizedFetchOnce(input, init);
  if (response.status === 401 && isHmrcApiPath(input) && typeof window !== "undefined" && window.hmrcScopeCheck) {
    window.hmrcScopeCheck.clearHmrcToken();
  }
  return response;
}

function isHmrcApiPath(input) {
  const urlPath = typeof input === "string" ? input : input?.url || String(input);
  try {
    return new URL(urlPath, "http://localhost").pathname.startsWith("/api/v1/hmrc/");
  } catch {
    return false;
  }
}

// Uses X-Authorization (not Authorization) to match API Gateway Lambda authorizer configuration
// (ApiStack.java identitySource("$request.header.X-Authorization")). The access token of this user
// pool carries no email, so the ID token goes beside it: the custom authorizer verifies it and takes
// the email from it, which the operator match and the actor class need. API Gateway caches the
// authorizer's answer by the access token, so every call that carries one carries the ID token too.
function setSessionTokenHeaders(headers) {
  const accessToken = localStorage.getItem("cognitoAccessToken");
  if (accessToken) headers.set("X-Authorization", `Bearer ${accessToken}`);
  const idToken = localStorage.getItem("cognitoIdToken");
  if (idToken && !headers.has("X-Id-Token")) headers.set("X-Id-Token", idToken);
}

// How close to its expiry a stored token is refreshed before a call sends it.
const SEND_EXPIRY_MARGIN_MS = 30_000;

function storedToken(name) {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}

function expiresWithin(jwt, ms) {
  const expMs = getJwtExpiryMs(jwt);
  return Boolean(expMs) && expMs - Date.now() < ms;
}

// A page loaded on an expired sign-in starts a refresh without waiting for it. A call waits for that
// refresh (or starts one) when the stored access or ID token is expired or about to be, so it never
// sends a dead token. A refresh that fails leaves the call to meet the 401 path.
async function refreshBeforeSending() {
  const accessToken = storedToken("cognitoAccessToken");
  const idToken = storedToken("cognitoIdToken");
  if (!expiresWithin(accessToken, SEND_EXPIRY_MARGIN_MS) && !expiresWithin(idToken, SEND_EXPIRY_MARGIN_MS)) return;
  await ensureSession({ force: true });
}

// API Gateway answers the custom authorizer's deny as a 403 whose body is only {"message":"Forbidden"},
// and carries no reason with it. The authorizer denies a session, not a bundle: a token that expired,
// or a session it revoked after a country change (which also signs the person out everywhere, so the
// refresh fails). A 403 from a handler carries a code or a reason.
async function isAuthorizerDeny(response) {
  const body = await apiErrorBody(response.clone());
  return Boolean(body) && Object.keys(body).length === 1 && body.message === "Forbidden";
}

async function authorizedFetchOnce(input, init) {
  // A sign-in this page already saw refused is refreshed before it is sent again. When it cannot be,
  // the page goes to sign in and sends nothing.
  if (isSignInRefused()) {
    if (!(await ensureSession({ force: true }))) {
      sendToSignIn();
      return leavingForSignIn();
    }
    setSignInRefused(false);
  }
  await refreshBeforeSending();
  const headers = new Headers(init.headers || {});
  setSessionTokenHeaders(headers);
  if (init.fireAndForget) headers.set("x-wait-time-ms", "0");
  headers.set("x-initial-request", "true");

  let first = await fetchWithId(input, { ...init, headers });

  // Handle async polling for 202 Accepted
  if (first.status === 202) {
    const rid = first.headers.get("x-request-id");
    if (rid) headers.set("x-request-id", rid);
    first = await executeAsyncRequestPolling(first, input, init, headers);
  }

  // A 403 is a missing entitlement, unless it is the authorizer refusing the session (expired in
  // flight, or revoked), which takes the 401 path below: one refresh and one retry, or sign in.
  const authorizerDeny = first.status === 403 && (await isAuthorizerDeny(first));
  if (first.status === 403 && !authorizerDeny) {
    await handle403Error(first.clone());
    return readableRefusal(first); // Return the 403 response with body still readable for caller
  }

  // Handle 401 Unauthorized - token expired or invalid
  if (first.status !== 401 && !authorizerDeny) return first;

  // One-time retry after forcing refresh
  console.log("Received 401, attempting token refresh...");
  try {
    const refreshed = await ensureSession({ force: true });
    if (!refreshed) {
      console.warn("Token refresh failed, user needs to re-authenticate");
      sendToSignIn();
      return first;
    }
  } catch (e) {
    console.warn("Token refresh error:", e);
    return first;
  }

  const headers2 = new Headers(init.headers || {});
  setSessionTokenHeaders(headers2);
  headers2.set("x-initial-request", "true");

  // Carry over requestId if we had one from a previous 202 poll
  const lastRequestId = headers.get("x-request-id");
  if (lastRequestId) {
    headers2.set("x-request-id", lastRequestId);
    headers2.delete("x-initial-request");
  }

  let second = await fetchWithId(input, { ...init, headers: headers2 });
  if (lastRequestId) asPollAnswer(second);

  if (second.status === 202) {
    const rid = second.headers.get("x-request-id");
    if (rid) headers2.set("x-request-id", rid);
    second = await executeAsyncRequestPolling(second, input, init, headers2);
  }

  // A 401 after a real refresh means the session cannot be repaired here
  if (second.status === 401) sendToSignIn();
  if (second.status === 403) await handle403Error(second.clone());

  return readableRefusal(second);
}

async function isUpstreamRejection(response) {
  try {
    const body = await response.clone().json();
    return Boolean(body && (body.error || body.responseCode));
  } catch {
    return false;
  }
}

/**
 * Fetch with ID token and automatic 401/403 handling
 * This is specifically for endpoints that use the Authorization header with idToken
 * @param {string|Request} input - Fetch input
 * @param {object} init - Fetch init options
 * @returns {Promise<Response>} Fetch response
 */
export async function fetchWithIdToken(input, init = {}) {
  if (isSignInRedirectStarted()) return leavingForSignIn();
  await refreshBeforeSending();
  // Helper to get the current idToken
  const getIdToken = () => {
    try {
      return localStorage.getItem("cognitoIdToken");
    } catch {
      return null;
    }
  };

  const headers = new Headers(init.headers || {});
  const idToken = getIdToken();
  if (idToken) headers.set("Authorization", `Bearer ${idToken}`);
  if (init.fireAndForget) headers.set("x-wait-time-ms", "0");
  headers.set("x-initial-request", "true");

  const executeFetch = async (currentHeaders) => {
    let res = await fetch(input, { ...init, headers: currentHeaders });
    if (currentHeaders.has("x-request-id") && !currentHeaders.has("x-initial-request")) asPollAnswer(res);

    if (res.status === 202) {
      res = await executeAsyncRequestPolling(res, input, init, currentHeaders);
    }
    return res;
  };

  const response = await executeFetch(headers);

  // Handle 403 Forbidden - likely missing bundle entitlement
  if (response.status === 403) {
    await handle403Error(response.clone());
    return readableRefusal(response); // Return the 403 response with body still readable for caller
  }

  // Handle 401 Unauthorized - token expired or invalid
  if (response.status !== 401) return response;

  // A 401 the upstream provider caused (its OAuth error rides in the body) is not a Cognito
  // expiry, and a refreshed session would meet the same answer.
  if (await isUpstreamRejection(response)) return response;

  // One-time retry after forcing refresh
  console.log("Received 401, attempting token refresh...");
  try {
    const refreshed = await ensureSession({ force: true });
    if (!refreshed) {
      console.warn("Token refresh failed, user needs to re-authenticate");
      sendToSignIn();
      return response;
    }
  } catch (e) {
    console.warn("Token refresh error:", e);
    return response;
  }

  const headers2 = new Headers(init.headers || {});
  const idToken2 = getIdToken();
  if (idToken2) headers2.set("Authorization", `Bearer ${idToken2}`);
  if (init.fireAndForget) headers2.set("x-wait-time-ms", "0");
  headers2.set("x-initial-request", "true");

  // Carry over requestId if we had one from a previous 202 poll
  const lastRequestId = headers.get("x-request-id");
  if (lastRequestId) {
    headers2.set("x-request-id", lastRequestId);
    headers2.delete("x-initial-request");
  }

  const retried = await executeFetch(headers2);
  // A 401 after a real refresh means the session cannot be repaired here
  if (retried.status === 401 && !(await isUpstreamRejection(retried))) sendToSignIn();
  return readableRefusal(retried);
}

// Export on window for backward compatibility
if (typeof window !== "undefined") {
  window.authorizedFetch = authorizedFetch;
  window.fetchWithIdToken = fetchWithIdToken;
  window.handle403Error = handle403Error;
  window.executeAsyncRequestPolling = executeAsyncRequestPolling;
}
