// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/auth/operatorTokenPost.js
// POST /api/v1/operator/token. A key holder named in operator-keys/ sends its handle, an ISO 8601
// timestamp and an `ssh-keygen -Y sign -n submit-operator` signature of `token|<handle>|<timestamp>`,
// and gets an operator token that reads the operator routes for one hour. Every refusal is the same
// 401, so a caller learns nothing about which check failed. The caller has no Cognito sub, so no
// bundle check applies.

import { createLogger } from "../../lib/logger.js";
import { extractRequest, http200OkResponse, http401UnauthorizedResponse } from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { verifySshSignature } from "../../lib/sshSignature.js";
import { OPERATOR_SIGNATURE_NAMESPACE, operatorSigningKey, signOperatorToken } from "../../lib/operatorToken.js";

const logger = createLogger({ source: "app/functions/auth/operatorTokenPost.js" });

export const OPERATOR_TOKEN_PATH = "/api/v1/operator/token";
export const TIMESTAMP_WINDOW_MS = 5 * 60 * 1000;

// Server hook for Express app, and construction of a Lambda-like event from HTTP request
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", OPERATOR_TOKEN_PATH, ingestHandler);
}
/* v8 ignore stop */

function bodyOf(event) {
  const text = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : event.body || "";
  try {
    const body = JSON.parse(text);
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

// The base64 body of an armoured SSHSIG, with the BEGIN and END lines and the line breaks taken out.
function signatureBody(signature) {
  if (typeof signature !== "string") return null;
  return signature
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("-----"))
    .join("")
    .trim();
}

function operatorPublicKeys() {
  try {
    const keys = JSON.parse(process.env.OPERATOR_PUBLIC_KEYS);
    return keys && typeof keys === "object" ? keys : {};
  } catch {
    return {};
  }
}

/**
 * Whether a token request is signed by the key listed for its handle, with a timestamp within five
 * minutes of now.
 * @param {{handle?: string, timestamp?: string, signature?: string}} body
 * @param {number} now - epoch milliseconds
 * @returns {boolean}
 */
export function isSignedTokenRequest({ handle, timestamp, signature }, now = Date.now()) {
  if (typeof handle !== "string" || typeof timestamp !== "string") return false;
  const keys = operatorPublicKeys();
  const publicKeyLine = Object.hasOwn(keys, handle) ? keys[handle] : null;
  if (typeof publicKeyLine !== "string") return false;
  const signedAt = Date.parse(timestamp);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(timestamp) || Number.isNaN(signedAt) || Math.abs(now - signedAt) > TIMESTAMP_WINDOW_MS) return false;
  return verifySshSignature({
    publicKeyLine,
    namespace: OPERATOR_SIGNATURE_NAMESPACE,
    message: `token|${handle}|${timestamp}`,
    signature: signatureBody(signature),
  });
}

// HTTP request/response, aware Lambda ingestHandler function
export async function ingestHandler(event) {
  validateEnv(["OPERATOR_PUBLIC_KEYS"]);
  const { request } = extractRequest(event);
  const body = bodyOf(event);
  if (!isSignedTokenRequest(body)) {
    logger.warn({ message: "Operator token refused" });
    return http401UnauthorizedResponse({ request, headers: {}, message: "Unauthorized" });
  }
  const { token, expiresAt } = signOperatorToken({ handle: body.handle, key: await operatorSigningKey() });
  logger.info({ message: "Operator token issued", operatorHandle: body.handle, expiresAt });
  return http200OkResponse({ request, headers: { "Cache-Control": "no-store" }, data: { token, expiresAt } });
}
