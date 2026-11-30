// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/customAuthorizer.test.js
import { describe, it, expect, vi, beforeEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { JwtExpiredError, JwtInvalidSignatureError, JwtNotBeforeError } from "aws-jwt-verify/error";

dotenvConfigIfNotBlank({ path: ".env.test" });

// Mock aws-jwt-verify CognitoJwtVerifier
const mockVerify = vi.fn();
vi.mock("aws-jwt-verify", () => {
  return {
    CognitoJwtVerifier: {
      create: vi.fn().mockReturnValue({ verify: mockVerify }),
    },
  };
});

// Mock the security-state repository (issue #10 mid-session country check)
const mockGetSessionGeo = vi.fn();
const mockPutSessionGeo = vi.fn();
vi.mock("@app/data/dynamoDbSecurityStateRepository.js", () => ({
  getSessionGeo: (...args) => mockGetSessionGeo(...args),
  putSessionGeo: (...args) => mockPutSessionGeo(...args),
}));

// Mock the Cognito admin client used to force a global sign-out on a country change
const mockCognitoSend = vi.fn();
vi.mock("@aws-sdk/client-cognito-identity-provider", () => {
  class CognitoIdentityProviderClient {
    send(cmd) {
      return mockCognitoSend(cmd);
    }
  }
  class AdminUserGlobalSignOutCommand {
    constructor(input) {
      this.input = input;
    }
  }
  return { CognitoIdentityProviderClient, AdminUserGlobalSignOutCommand };
});

// The authorizer's own log lines, to read the level each failure logs at.
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
vi.mock("@app/lib/logger.js", async (importOriginal) => ({ ...(await importOriginal()), createLogger: () => mockLogger }));

// Spy on publishActivityEvent directly -- it's what customAuthorizer.js calls both for the
// generic "auth-denied" event and the country-change-specific one.
const mockPublishActivityEvent = vi.fn();
vi.mock("@app/lib/activityAlert.js", () => ({
  publishActivityEvent: (...args) => mockPublishActivityEvent(...args),
}));

function makeEvent(headers = {}, arn = "arn:aws:execute-api:eu-west-2:123456789012:abc123/prod/GET/resource") {
  return {
    routeArn: arn,
    headers,
    requestContext: {},
  };
}

describe("functions/auth/customAuthorizer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(process.env, {
      COGNITO_USER_POOL_ID: "pool-123",
      COGNITO_USER_POOL_CLIENT_ID: "client-123",
    });
    delete process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME;
    mockGetSessionGeo.mockResolvedValue(null);
    mockPutSessionGeo.mockResolvedValue(undefined);
    mockCognitoSend.mockResolvedValue({});
  });

  it("denies when X-Authorization header is missing", async () => {
    const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
    const res = await ingestHandler(makeEvent({}));
    expect(res.policyDocument.Statement[0].Effect).toBe("Deny");
  });

  it("denies when X-Authorization is not 'Bearer <token>'", async () => {
    const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
    const res = await ingestHandler(makeEvent({ "X-Authorization": "token" }));
    expect(res.policyDocument.Statement[0].Effect).toBe("Deny");
  });

  it("allows when verifier succeeds and returns payload", async () => {
    const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
    mockVerify.mockResolvedValueOnce({ sub: "user-sub", username: "user", scope: "read" });
    const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc" }));
    expect(res.policyDocument.Statement[0].Effect).toBe("Allow");
    expect(res.principalId).toBe("user-sub");
    expect(res.context.sub).toBe("user-sub");
  });

  it("denies when verifier throws (invalid token)", async () => {
    const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
    mockVerify.mockRejectedValueOnce(new Error("invalid"));
    const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer bad" }));
    expect(res.policyDocument.Statement[0].Effect).toBe("Deny");
  });

  const authorizationFailures = (level) => mockLogger[level].mock.calls.filter(([entry]) => entry?.message === "Authorization failed");

  it.each([
    ["an expired token", () => new JwtExpiredError("Token expired at 2026-01-01T00:00:00.000Z", 1767225600, 1767229200)],
    ["a token not valid yet", () => new JwtNotBeforeError("Token can't be used before 2030-01-01T00:00:00.000Z", 1893456000, 1767229200)],
  ])("denies %s and logs it at warn, not error", async (_, failure) => {
    const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
    mockVerify.mockRejectedValueOnce(failure());

    const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer stale" }));

    expect(res.policyDocument.Statement[0].Effect).toBe("Deny");
    expect(authorizationFailures("warn")).toHaveLength(1);
    expect(authorizationFailures("error")).toHaveLength(0);
  });

  it("denies a token with a bad signature and logs it at error", async () => {
    const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
    mockVerify.mockRejectedValueOnce(new JwtInvalidSignatureError("Invalid signature"));

    const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer forged" }));

    expect(res.policyDocument.Statement[0].Effect).toBe("Deny");
    expect(authorizationFailures("error")).toHaveLength(1);
    expect(authorizationFailures("warn")).toHaveLength(0);
  });

  // ==========================================================================
  // O28: Gov-Client-Multi-Factor context, built from the ID token in X-Id-Token
  // ==========================================================================

  describe("extractMfaContext", () => {
    it("returns nothing when there is no X-Id-Token header", async () => {
      const { extractMfaContext } = await import("@app/functions/auth/customAuthorizer.js");
      const result = await extractMfaContext({}, "user-sub");
      expect(result).toEqual({});
      expect(mockVerify).not.toHaveBeenCalled();
    });

    it("carries mfa_method, federated and auth_time from a verified ID token", async () => {
      const { extractMfaContext } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({
        "sub": "user-sub",
        "custom:mfa_method": "TOTP",
        "auth_time": 1700000000,
      });

      const result = await extractMfaContext({ "x-id-token": "id-token-value" }, "user-sub");

      expect(result).toEqual({ mfaMethod: "TOTP", federated: false, authTime: "1700000000", email: undefined });
    });

    it("reports a federated sign-in from a JSON-string identities claim", async () => {
      const { extractMfaContext } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({
        sub: "user-sub",
        identities: '[{"providerName":"Google"}]',
        auth_time: 1700000000,
      });

      const result = await extractMfaContext({ "x-id-token": "id-token-value" }, "user-sub");

      expect(result.federated).toBe(true);
      expect(result.mfaMethod).toBeUndefined();
    });

    it("returns nothing when the ID token fails verification", async () => {
      const { extractMfaContext } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockRejectedValueOnce(new Error("expired"));

      const result = await extractMfaContext({ "x-id-token": "id-token-value" }, "user-sub");

      expect(result).toEqual({});
    });

    it("returns nothing when the ID token's sub doesn't match the access token's", async () => {
      const { extractMfaContext } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({ "sub": "someone-else", "custom:mfa_method": "TOTP" });

      const result = await extractMfaContext({ "x-id-token": "id-token-value" }, "user-sub");

      expect(result).toEqual({});
    });
  });

  describe("ingestHandler carries the account email from the ID token", () => {
    it("fills the context email from a verified ID token when the access token has none", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify
        .mockResolvedValueOnce({ sub: "user-sub", username: "0b1f2c3d-uuid" }) // access token
        .mockResolvedValueOnce({ sub: "user-sub", email: "synthetic-lane@test.diyaccounting.co.uk" }); // ID token

      const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc", "x-id-token": "id-token" }));

      expect(res.context.email).toBe("synthetic-lane@test.diyaccounting.co.uk");
    });

    it("leaves the context email empty when neither token carries one", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({ sub: "user-sub" });

      const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc" }));

      expect(res.context.email).toBe("");
    });
  });

  describe("ingestHandler carries MFA context into the allow policy", () => {
    it("sets mfa_method and mfa_federated from a verified ID token", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify
        .mockResolvedValueOnce({ sub: "user-sub", auth_time: 1600000000 }) // access token
        .mockResolvedValueOnce({ "sub": "user-sub", "custom:mfa_method": "TOTP", "auth_time": 1700000000 }); // ID token

      const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc", "x-id-token": "id-token" }));

      expect(res.context.mfa_method).toBe("TOTP");
      expect(res.context.mfa_federated).toBe("false");
      // Prefers the ID token's auth_time over the access token's.
      expect(res.context.auth_time).toBe("1700000000");
    });

    it("defaults mfa_method to empty and falls back to the access token's auth_time when there is no ID token", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({ sub: "user-sub", auth_time: 1600000000 });

      const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc" }));

      expect(res.context.mfa_method).toBe("");
      expect(res.context.mfa_federated).toBe("false");
      expect(res.context.auth_time).toBe("1600000000");
    });
  });

  // ==========================================================================
  // Mid-session country change (issue #10 acceptance criterion 4)
  // ==========================================================================

  describe("evaluateCountryChange (pure decision)", () => {
    it("allows and writes nothing when there is no country header", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({ countryHeader: null, storedItem: null, tokenIat: 1000 });
      expect(result).toEqual({ decision: "allow" });
    });

    it("stores the country and allows on a first request", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({ countryHeader: "GB", storedItem: null, tokenIat: 1000 });
      expect(result.decision).toBe("allow");
      expect(result.write).toEqual({ country: "GB" });
    });

    it("allows and issues no write when the country matches", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({ countryHeader: "GB", storedItem: { country: "GB" }, tokenIat: 1000 });
      expect(result).toEqual({ decision: "allow" });
    });

    it("denies, sets revokedAt and the new country, and signals a sign-out and event on a country change", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({
        countryHeader: "FR",
        storedItem: { country: "GB" },
        tokenIat: 1000,
        nowEpochSeconds: 5000,
      });
      expect(result).toEqual({
        decision: "deny",
        reason: "country-changed",
        write: { country: "FR", revokedAt: 5000 },
        globalSignOut: true,
        activityEvent: true,
      });
    });

    it("denies with session-revoked when the token iat predates the revocation", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({
        countryHeader: "FR",
        storedItem: { country: "FR", revokedAt: 5000 },
        tokenIat: 4000,
      });
      expect(result).toEqual({ decision: "deny", reason: "session-revoked" });
    });

    it("allows and reflects the recorded country when the token iat is after the revocation", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      // A country-change deny already wrote the new country alongside revokedAt (see the test
      // above), so a fresh login's token -- iat after that revocation -- lands here and matches.
      const result = evaluateCountryChange({
        countryHeader: "FR",
        storedItem: { country: "FR", revokedAt: 5000 },
        tokenIat: 6000,
      });
      expect(result).toEqual({ decision: "allow" });
    });
  });

  describe("evaluateCountryChange across sign-ins", () => {
    it("takes a newer sign-in's country as the new baseline and keeps the revocation", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({
        countryHeader: "US",
        storedItem: { country: "DE", authTime: 1000, revokedAt: 900 },
        tokenIat: 2000,
        tokenAuthTime: 2000,
      });
      expect(result).toEqual({ decision: "allow", write: { country: "US", authTime: 2000, revokedAt: 900 } });
    });

    it("takes a sign-in after a revocation as the new baseline when the item has no sign-in time", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({
        countryHeader: "US",
        storedItem: { country: "DE", revokedAt: 5000 },
        tokenIat: 6000,
        tokenAuthTime: 6000,
      });
      expect(result).toEqual({ decision: "allow", write: { country: "US", authTime: 6000, revokedAt: 5000 } });
    });

    it("denies a token from an older sign-in used from another country", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({
        countryHeader: "FR",
        storedItem: { country: "GB", authTime: 2000 },
        tokenIat: 2500,
        tokenAuthTime: 1000,
        nowEpochSeconds: 3000,
      });
      expect(result.decision).toBe("deny");
      expect(result.reason).toBe("country-changed");
    });

    it("denies a token from the same sign-in used from another country", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({
        countryHeader: "FR",
        storedItem: { country: "GB", authTime: 2000 },
        tokenIat: 2500,
        tokenAuthTime: 2000,
        nowEpochSeconds: 3000,
      });
      expect(result.decision).toBe("deny");
    });

    it("records the sign-in time on a same-country request when the item lacks it", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({ countryHeader: "GB", storedItem: { country: "GB" }, tokenIat: 1000, tokenAuthTime: 1000 });
      expect(result).toEqual({ decision: "allow", write: { country: "GB", authTime: 1000 } });
    });

    it("treats an item past its TTL as absent", async () => {
      const { evaluateCountryChange } = await import("@app/functions/auth/customAuthorizer.js");
      const result = evaluateCountryChange({
        countryHeader: "US",
        storedItem: { country: "DE", ttl: 4000 },
        tokenIat: 5000,
        nowEpochSeconds: 5000,
      });
      expect(result).toEqual({ decision: "allow", write: { country: "US" } });
    });
  });

  describe("mid-session country change (ingestHandler integration)", () => {
    beforeEach(() => {
      process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME = "test-security-state";
    });

    it("skips the check entirely and allows when there is no country header", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({ sub: "user-sub", iat: 1000 });

      const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc" }));

      expect(res.policyDocument.Statement[0].Effect).toBe("Allow");
      expect(mockGetSessionGeo).not.toHaveBeenCalled();
    });

    it("denies, revokes via AdminUserGlobalSignOut once, and publishes one auth-country-change event on a country change", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({ sub: "user-sub-raw", username: "user", iat: 1000 });
      mockGetSessionGeo.mockResolvedValueOnce({ country: "GB" });

      const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc", "cloudfront-viewer-country": "FR" }));

      expect(res.policyDocument.Statement[0].Effect).toBe("Deny");
      expect(mockPutSessionGeo).toHaveBeenCalledTimes(1);
      expect(mockPutSessionGeo).toHaveBeenCalledWith(expect.any(String), {
        country: "FR",
        revokedAt: expect.any(Number),
      });

      expect(mockCognitoSend).toHaveBeenCalledTimes(1);
      const signOutCommand = mockCognitoSend.mock.calls[0][0];
      expect(signOutCommand.input).toEqual({ UserPoolId: "pool-123", Username: "user" });

      const countryChangeCalls = mockPublishActivityEvent.mock.calls.filter((call) => call[0].event === "auth-country-change");
      expect(countryChangeCalls.length).toBe(1);
    });

    it("denies with no write, no sign-out and no new event when the token predates the revocation", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      mockVerify.mockResolvedValueOnce({ sub: "user-sub", username: "user", iat: 1000 });
      mockGetSessionGeo.mockResolvedValueOnce({ country: "FR", revokedAt: 5000 });

      const res = await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc", "cloudfront-viewer-country": "FR" }));

      expect(res.policyDocument.Statement[0].Effect).toBe("Deny");
      expect(mockPutSessionGeo).not.toHaveBeenCalled();
      expect(mockCognitoSend).not.toHaveBeenCalled();
      const countryChangeCalls = mockPublishActivityEvent.mock.calls.filter((call) => call[0].event === "auth-country-change");
      expect(countryChangeCalls.length).toBe(0);
    });

    it("the raw sub never reaches the stored item or the published event's detail", async () => {
      const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
      const rawSub = "raw-user-sub-value";
      mockVerify.mockResolvedValueOnce({ sub: rawSub, username: "user", iat: 1000 });
      mockGetSessionGeo.mockResolvedValueOnce({ country: "GB" });

      await ingestHandler(makeEvent({ "x-authorization": "Bearer token-abc", "cloudfront-viewer-country": "FR" }));

      const hashedSubArg = mockGetSessionGeo.mock.calls[0][0];
      expect(hashedSubArg).not.toBe(rawSub);

      const putArgs = mockPutSessionGeo.mock.calls[0];
      expect(putArgs[0]).not.toBe(rawSub);
      expect(JSON.stringify(putArgs[1])).not.toContain(rawSub);

      const countryChangeEvent = mockPublishActivityEvent.mock.calls.find((call) => call[0].event === "auth-country-change")[0];
      expect(JSON.stringify(countryChangeEvent.detail)).not.toContain(rawSub);
      // userSub carries the raw sub through to activityAlert.js's own hashing, same as every
      // other publishActivityEvent caller -- it must not also be duplicated into detail.
      expect(countryChangeEvent.userSub).toBe(rawSub);
    });
  });
});

describe("functions/auth/customAuthorizer with an operator token", () => {
  const API = "arn:aws:execute-api:eu-west-2:123456789012:abc123/$default";
  const SNAPSHOT_ARN = `${API}/GET/api/v1/operator/snapshot`;
  const CONSOLE_IMAGE_ARN = `${API}/GET/api/v1/operator/console-image`;
  const RECORD_ARN = `${API}/GET/api/v1/operator/record`;
  const KEY = "operator-token-signing-key-for-authorizer-tests-0123456789";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OPERATOR_TOKEN_SIGNING_KEY = KEY;
  });

  async function authorize(token, arn) {
    const { ingestHandler } = await import("@app/functions/auth/customAuthorizer.js");
    return ingestHandler(makeEvent({ "x-authorization": `Bearer ${token}` }, arn));
  }

  async function tokenFor({ key = KEY, now = Date.now() } = {}) {
    const { signOperatorToken } = await import("@app/lib/operatorToken.js");
    return signOperatorToken({ handle: "antony", key, now }).token;
  }

  it("allows a valid operator token on a GET operator route and lists only the GET operator route ARNs", async () => {
    const res = await authorize(await tokenFor(), SNAPSHOT_ARN);
    expect(res.policyDocument.Statement.map((statement) => [statement.Effect, statement.Resource])).toEqual([
      ["Allow", SNAPSHOT_ARN],
      ["Allow", CONSOLE_IMAGE_ARN],
      ["Allow", RECORD_ARN],
    ]);
    expect(res.principalId).toBe("operator:antony");
    expect(res.context).toEqual(expect.objectContaining({ scope: "operator:read", operatorHandle: "antony" }));
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it("allows the same token on the other GET operator route with the same policy", async () => {
    const res = await authorize(await tokenFor(), CONSOLE_IMAGE_ARN);
    expect(res.policyDocument.Statement.map((statement) => statement.Resource)).toEqual([SNAPSHOT_ARN, CONSOLE_IMAGE_ARN, RECORD_ARN]);
  });

  it("allows the token on the operator record route with the same policy", async () => {
    const res = await authorize(await tokenFor(), RECORD_ARN);
    expect(res.principalId).toBe("operator:antony");
    expect(res.policyDocument.Statement.map((statement) => statement.Resource)).toEqual([SNAPSHOT_ARN, CONSOLE_IMAGE_ARN, RECORD_ARN]);
  });

  const denials = [
    ["an expired token", async () => tokenFor({ now: Date.now() - 2 * 60 * 60 * 1000 }), SNAPSHOT_ARN],
    ["a token signed with another secret", async () => tokenFor({ key: "another-signing-key-0123456789abcdefghijkl" }), SNAPSHOT_ARN],
    ["a POST operator route", async () => tokenFor(), `${API}/POST/api/v1/operator/snapshot`],
    ["a POST to the operator record route", async () => tokenFor(), `${API}/POST/api/v1/operator/record`],
    ["a route outside the operator routes", async () => tokenFor(), `${API}/GET/api/v1/bundle`],
    ["the operator token route itself", async () => tokenFor(), `${API}/POST/api/v1/operator/token`],
  ];

  for (const [name, token, arn] of denials) {
    it(`denies ${name}`, async () => {
      const res = await authorize(await token(), arn);
      expect(res.policyDocument.Statement).toEqual([{ Action: "execute-api:Invoke", Effect: "Deny", Resource: arn }]);
      expect(mockVerify).not.toHaveBeenCalled();
    });
  }

  it("keeps the Cognito path for a Cognito token on an operator route", async () => {
    mockVerify.mockResolvedValueOnce({ sub: "user-sub", username: "user", scope: "aws.cognito.signin.user.admin" });
    const cognitoShaped = `${Buffer.from(JSON.stringify({ alg: "RS256", kid: "k" })).toString("base64url")}.e30.c2ln`;
    const res = await authorize(cognitoShaped, SNAPSHOT_ARN);
    expect(mockVerify).toHaveBeenCalledTimes(1);
    expect(res.principalId).toBe("user-sub");
    expect(res.policyDocument.Statement[0].Resource).toBe("arn:aws:execute-api:eu-west-2:123456789012:abc123/*/*/*");
  });

  it("passes no operator handle or operator:read scope from a Cognito token, so its caller still takes the bundle check", async () => {
    mockVerify.mockResolvedValueOnce({
      sub: "user-sub",
      username: "user",
      scope: "aws.cognito.signin.user.admin operator:read",
      operatorHandle: "antony",
    });
    const cognitoShaped = `${Buffer.from(JSON.stringify({ alg: "RS256", kid: "k" })).toString("base64url")}.e30.c2ln`;
    const res = await authorize(cognitoShaped, RECORD_ARN);
    expect(res.principalId).toBe("user-sub");
    expect(res.context).not.toHaveProperty("operatorHandle");
    expect(res.context.scope).toBe("aws.cognito.signin.user.admin");
    const { isOperatorReadCaller } = await import("@app/lib/operatorScope.js");
    expect(isOperatorReadCaller({ requestContext: { authorizer: { lambda: res.context } } })).toBe(false);
  });
});
