// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorToken.js
// The operator token: a JWT signed with HMAC-SHA256 by the deployment's operator signing key, for
// one key holder named in operator-keys/, that expires in one hour and carries the scope
// operator:read. The token Lambda signs it; the custom authorizer checks it.

import { createHmac, timingSafeEqual } from "node:crypto";
import { readSecret } from "./cachedSecret.js";
import { validateEnv } from "./env.js";

export const OPERATOR_SCOPE = "operator:read";
export const OPERATOR_TOKEN_LIFETIME_SECONDS = 60 * 60;
export const OPERATOR_SIGNATURE_NAMESPACE = "submit-operator";
const SUBJECT_PREFIX = "operator:";
const HEADER = { alg: "HS256", typ: "JWT" };

const base64url = (value) => Buffer.from(value).toString("base64url");
const signatureOf = (signingInput, key) => createHmac("sha256", key).update(signingInput).digest();

/**
 * The deployment's operator signing key: `OPERATOR_TOKEN_SIGNING_KEY` on local lanes, otherwise the
 * Secrets Manager secret named by `OPERATOR_TOKEN_SIGNING_KEY_SECRET_ARN`, cached for five minutes.
 * @returns {Promise<string>}
 */
export async function operatorSigningKey() {
  if (process.env.OPERATOR_TOKEN_SIGNING_KEY) return process.env.OPERATOR_TOKEN_SIGNING_KEY;
  validateEnv(["OPERATOR_TOKEN_SIGNING_KEY_SECRET_ARN"]);
  return readSecret(process.env.OPERATOR_TOKEN_SIGNING_KEY_SECRET_ARN);
}

/**
 * An operator token for one key holder.
 * @param {{handle: string, key: string, now?: number}} args - `now` in epoch milliseconds
 * @returns {{token: string, expiresAt: string}}
 */
export function signOperatorToken({ handle, key, now = Date.now() }) {
  const issuedAt = Math.floor(now / 1000);
  const expiresAt = issuedAt + OPERATOR_TOKEN_LIFETIME_SECONDS;
  const payload = { sub: `${SUBJECT_PREFIX}${handle}`, scope: OPERATOR_SCOPE, iat: issuedAt, exp: expiresAt };
  const signingInput = `${base64url(JSON.stringify(HEADER))}.${base64url(JSON.stringify(payload))}`;
  return {
    token: `${signingInput}.${signatureOf(signingInput, key).toString("base64url")}`,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  };
}

/**
 * The claims of an operator token signed with this key, unexpired and with the operator scope, or
 * null for any other token.
 * @param {{token: string, key: string, now?: number}} args - `now` in epoch milliseconds
 * @returns {{handle: string, scope: string, exp: number}|null}
 */
export function verifyOperatorToken({ token, key, now = Date.now() }) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
    if (header.alg !== HEADER.alg) return null;
    const expected = signatureOf(`${headerPart}.${payloadPart}`, key);
    const given = Buffer.from(signaturePart, "base64url");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
    if (payload.scope !== OPERATOR_SCOPE || typeof payload.sub !== "string" || !payload.sub.startsWith(SUBJECT_PREFIX)) return null;
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= now) return null;
    return { handle: payload.sub.slice(SUBJECT_PREFIX.length), scope: payload.scope, exp: payload.exp };
  } catch {
    return null;
  }
}
