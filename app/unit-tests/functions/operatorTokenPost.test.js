// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { makeSshTestKey } from "@app/test-helpers/sshSignatureTestKeys.js";
import { ingestHandler } from "@app/functions/auth/operatorTokenPost.js";
import { OPERATOR_TOKEN_LIFETIME_SECONDS, verifyOperatorToken } from "@app/lib/operatorToken.js";

const SIGNING_KEY = "operator-token-signing-key-for-unit-tests-0123456789";
const listed = makeSshTestKey("listed");
const other = makeSshTestKey("other");

function event(body) {
  return {
    requestContext: { http: { method: "POST", path: "/api/v1/operator/token" }, requestId: "test-request" },
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function signed({ handle = "antony", timestamp = new Date().toISOString(), key = listed } = {}) {
  const armoured = `-----BEGIN SSH SIGNATURE-----\n${key
    .signMessage(`token|${handle}|${timestamp}`, "submit-operator")
    .match(/.{1,70}/g)
    .join("\n")}\n-----END SSH SIGNATURE-----\n`;
  return { handle, timestamp, signature: armoured };
}

const minutes = (count) => new Date(Date.now() + count * 60 * 1000).toISOString();

describe("operatorTokenPost", () => {
  const saved = { ...process.env };

  beforeEach(() => {
    process.env.OPERATOR_PUBLIC_KEYS = JSON.stringify({ antony: listed.publicKeyLine });
    process.env.OPERATOR_TOKEN_SIGNING_KEY = SIGNING_KEY;
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it("gives a listed key a token with the operator:read scope that expires in one hour", async () => {
    const response = await ingestHandler(event(signed()));
    expect(response.statusCode).toBe(200);
    const { token, expiresAt } = JSON.parse(response.body);
    const claims = verifyOperatorToken({ token, key: SIGNING_KEY });
    expect(claims).toEqual({ handle: "antony", scope: "operator:read", exp: expect.any(Number) });
    const [, payload] = token.split(".");
    const { iat, exp, sub } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    expect(sub).toBe("operator:antony");
    expect(exp - iat).toBe(OPERATOR_TOKEN_LIFETIME_SECONDS);
    expect(Date.parse(expiresAt)).toBe(exp * 1000);
  });

  it("issues a token that another signing key does not verify", async () => {
    const { token } = JSON.parse((await ingestHandler(event(signed()))).body);
    expect(verifyOperatorToken({ token, key: "another-signing-key-0123456789abcdefghijkl" })).toBeNull();
  });

  const refusals = [
    ["a handle that operator-keys does not list", () => signed({ handle: "mallory" })],
    ["a timestamp 6 minutes old", () => signed({ timestamp: minutes(-6) })],
    ["a timestamp 6 minutes ahead", () => signed({ timestamp: minutes(6) })],
    ["a signature by a key other than the one listed for the handle", () => signed({ key: other })],
    ["a signature of another handle's text", () => ({ ...signed(), handle: "antony", signature: signed({ handle: "eve" }).signature })],
    ["a body with no signature", () => ({ handle: "antony", timestamp: new Date().toISOString() })],
  ];

  for (const [name, body] of refusals) {
    it(`answers the same 401, naming no check, for ${name}`, async () => {
      const response = await ingestHandler(event(body()));
      expect(response.statusCode).toBe(401);
      expect(response.headers["Content-Type"]).toBe("application/json");
      expect(JSON.parse(response.body)).toEqual({ message: "Unauthorized" });
    });
  }

  it("answers 401 for a body that is not JSON", async () => {
    const response = await ingestHandler({ ...event({}), body: "not json" });
    expect(response.statusCode).toBe(401);
  });
});
