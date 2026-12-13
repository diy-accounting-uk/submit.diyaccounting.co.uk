// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/bundleEnforcement.test.js

import { beforeEach, describe, expect, test, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
// Import real functions from bundleManagement
import { BundleAuthorizationError, BundleEntitlementError, enforceBundles } from "@app/services/bundleManagement.js";
import { getUserBundles } from "@app/data/dynamoDbBundleRepository.js";
import { getClient } from "@app/data/dynamoDbPracticeClientRepository.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// Mock the DynamoDB bundle store at the module boundary used by bundleManagement
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getUserBundles: vi.fn(),
  putBundle: vi.fn(),
  deleteBundle: vi.fn(),
  deleteAllBundles: vi.fn(),
  isDynamoDbEnabled: vi.fn(() => true),
}));

// Mock the practice-clients repository at the module boundary used by bundleManagement's
// client-scoped practice check.
vi.mock("@app/data/dynamoDbPracticeClientRepository.js", () => ({
  getClient: vi.fn(),
}));

// Import the mocked functions for assertions in tests that go via Dynamo
//import * as dynamoDbBundleStore from "@app/data/dynamoDbBundleRepository.js";
//import { getUserBundles } from "@app/data/dynamoDbBundleRepository.js";

function base64UrlEncode(obj) {
  const json = JSON.stringify(obj);
  return Buffer.from(json).toString("base64").replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function makeJWT(sub = "user-123", extra = {}) {
  const header = { alg: "none", typ: "JWT" };
  const payload = {
    sub,
    email: `${sub}@example.com`,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...extra,
  };
  return `${base64UrlEncode(header)}.${base64UrlEncode(payload)}.`;
}

function buildEvent(token, authorizerContext = null, urlPath = null) {
  const event = {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  };

  if (authorizerContext) {
    event.requestContext = {
      authorizer: {
        lambda: authorizerContext,
      },
    };
  }

  if (urlPath) {
    event.requestContext = event.requestContext || {};
    event.requestContext.http = event.requestContext.http || {};
    event.requestContext.http.path = urlPath;
  }

  return event;
}

describe("bundleEnforcement.js", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      DIY_SUBMIT_ENFORCE_BUNDLES: "true",
      HMRC_BASE_URI: "https://test-api.service.hmrc.gov.uk",
      // Ensure we do NOT use mock bundle store for enforceBundles tests by default
      TEST_BUNDLE_MOCK: "false",
    };
    getClient.mockReset();
  });

  describe("enforceBundles", () => {
    describe("the day pass and the Income Tax routes", () => {
      const expiry = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      function itsaEvent(urlPath) {
        process.env.ENVIRONMENT_NAME = "ci";
        const authorizerContext = {
          "sub": "itsa-user",
          "cognito:username": "test",
          "email": "itsa@test.diyaccounting.co.uk",
          "scope": "read write",
        };
        return buildEvent(makeJWT("itsa-user"), authorizerContext, urlPath);
      }
      const quarterlyRoutes = [
        "/api/v1/hmrc/itsa/self-employment/period",
        "/api/v1/hmrc/itsa/uk-property/period",
        "/api/v1/hmrc/itsa/foreign-property/period",
        "/api/v1/hmrc/itsa/foreign-property/details",
      ];
      const otherRoutes = [
        "/api/v1/hmrc/itsa/final-declaration",
        "/api/v1/hmrc/itsa/losses-and-claims",
        "/api/v1/hmrc/itsa/tax-liability-adjustments",
        "/api/v1/hmrc/itsa/self-employment/annual",
        "/api/v1/hmrc/itsa/uk-property/annual",
        "/api/v1/hmrc/itsa/foreign-property/annual",
        "/api/v1/hmrc/itsa/self-employment/periods",
        "/api/v1/hmrc/itsa/business/details",
        "/api/v1/hmrc/itsa/obligations",
        "/api/v1/hmrc/itsa/calculation",
        "/api/v1/hmrc/itsa/calculation/trigger",
        "/api/v1/hmrc/itsa/bsas/self-employment",
        "/api/v1/hmrc/itsa/bsas/trigger",
        "/api/v1/hmrc/itsa/status",
        "/api/v1/hmrc/itsa/assist/report",
      ];

      test.each(quarterlyRoutes)("lets a day pass holder reach the quarterly update route %s", async (urlPath) => {
        getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: expiry() }]);
        await expect(enforceBundles(itsaEvent(urlPath))).resolves.toBeDefined();
      });

      test.each(otherRoutes)("refuses a day pass holder on %s", async (urlPath) => {
        getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: expiry() }]);
        await expect(enforceBundles(itsaEvent(urlPath))).rejects.toMatchObject({
          name: "BundleEntitlementError",
          details: { code: "BUNDLE_FORBIDDEN" },
        });
      });

      test.each([...quarterlyRoutes, ...otherRoutes])("lets a Resident SE holder reach %s", async (urlPath) => {
        getUserBundles.mockResolvedValue([{ bundleId: "resident-se", expiry: expiry() }]);
        await expect(enforceBundles(itsaEvent(urlPath))).resolves.toBeDefined();
      });

      test.each([
        ["/api/v1/hmrc/itsa/final-declaration", "self-employed-final-declaration"],
        ["/api/v1/hmrc/itsa/foreign-property/details", "self-employed-property-details"],
        ["/api/v1/hmrc/itsa/losses-and-claims", "self-employed-year-end-delete"],
      ])(
        "refuses a day pass holder on %s under its handler's activity %s, and lets a Resident SE holder through",
        async (urlPath, activityId) => {
          getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: expiry() }]);
          await expect(enforceBundles(itsaEvent(urlPath), { activityId })).rejects.toMatchObject({ details: { code: "BUNDLE_FORBIDDEN" } });
          getUserBundles.mockResolvedValue([{ bundleId: "resident-se", expiry: expiry() }]);
          await expect(enforceBundles(itsaEvent(urlPath), { activityId })).resolves.toBeDefined();
        },
      );
    });

    describe("the operator routes behind the custom authorizer", () => {
      const expiry = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const cognitoCaller = { sub: "operator-sub", email: "operator@test.diyaccounting.co.uk", scope: "aws.cognito.signin.user.admin" };

      for (const path of ["/api/v1/operator/snapshot", "/api/v1/operator/console-image", "/api/v1/operator/record"]) {
        test(`lets a Cognito caller holding the operator bundle read ${path} from the custom authorizer's context`, async () => {
          getUserBundles.mockResolvedValue([{ bundleId: "operator", expiry: expiry() }]);
          await enforceBundles(buildEvent(null, cognitoCaller, path));
          expect(getUserBundles).toHaveBeenCalledTimes(1);
        });

        test(`refuses ${path} to a Cognito caller without the operator bundle, from the custom authorizer's context`, async () => {
          getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: expiry() }]);
          await expect(enforceBundles(buildEvent(null, cognitoCaller, path))).rejects.toBeInstanceOf(BundleEntitlementError);
        });
      }
    });

    test("refuses a named activity that the catalogue does not hold", async () => {
      const authorizerContext = { sub: "user-named-activity", email: "named@example.com" };
      const event = buildEvent(makeJWT("user-named-activity"), authorizerContext, "/api/v1/account/settings");
      getUserBundles.mockResolvedValue([]);

      await expect(enforceBundles(event, { activityId: "no-such-activity" })).rejects.toMatchObject({
        name: "BundleEntitlementError",
        details: { code: "ACTIVITY_NOT_IN_CATALOGUE", activityId: "no-such-activity" },
      });
    });

    test("should throw BundleAuthorizationError when no authorization token", async () => {
      const event = buildEvent(null);

      await expect(enforceBundles(event)).rejects.toThrow(BundleAuthorizationError);
      await expect(enforceBundles(event)).rejects.toThrow("Missing Authorization Bearer token");
    });

    test("should throw BundleEntitlementError when JWT is invalid", async () => {
      const event = buildEvent("invalid-token");

      await expect(enforceBundles(event)).rejects.toThrow(BundleAuthorizationError);
    });

    test("should allow synthetic access with test bundle", async () => {
      process.env.HMRC_BASE_URI = "https://test-api.service.hmrc.gov.uk";
      const token = makeJWT("user-with-test-bundle");
      const authorizerContext = {
        "sub": "user-with-test-bundle",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext);

      // Dynamo returns objects; enforceBundles maps to bundleId
      getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: new Date().toISOString() }]);

      // Should not throw
      await enforceBundles(event);

      expect(getUserBundles).toHaveBeenCalledWith("user-with-test-bundle");
    });

    test("should allow synthetic access with test bundle with expiry", async () => {
      process.env.HMRC_BASE_URI = "https://test-api.service.hmrc.gov.uk";
      const token = makeJWT("user-with-test-bundle-expiry");
      const authorizerContext = {
        "sub": "user-with-test-bundle-expiry",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext);

      getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: new Date().toISOString() }]);

      // Should not throw
      await enforceBundles(event);

      expect(getUserBundles).toHaveBeenCalledWith("user-with-test-bundle-expiry");
    });

    test("should deny vat return access without test or guest bundle", async () => {
      process.env.HMRC_BASE_URI = "https://test-api.service.hmrc.gov.uk";
      const token = makeJWT("user-without-bundle");
      const authorizerContext = {
        "sub": "user-without-bundle",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const hmrcVatReturnGetUrlPath = "/api/v1/hmrc/vat/return";
      const event = buildEvent(token, authorizerContext, hmrcVatReturnGetUrlPath);

      getUserBundles.mockResolvedValue([]);

      await expect(enforceBundles(event)).rejects.toThrow(BundleEntitlementError);
    });

    test("should allow production access with guest bundle", async () => {
      process.env.HMRC_BASE_URI = "https://api.service.hmrc.gov.uk";
      const token = makeJWT("user-with-prod-bundle");
      const authorizerContext = {
        "sub": "user-with-prod-bundle",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext);

      getUserBundles.mockResolvedValue([{ bundleId: "guest", expiry: new Date().toISOString() }]);

      // Should not throw
      await enforceBundles(event);

      expect(getUserBundles).toHaveBeenCalledWith("user-with-prod-bundle");
    });

    test("should allow production access with business bundle", async () => {
      process.env.HMRC_BASE_URI = "https://api.service.hmrc.gov.uk";
      const token = makeJWT("user-with-legacy-bundle");
      const authorizerContext = {
        "sub": "user-with-legacy-bundle",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext);

      getUserBundles.mockResolvedValue([{ bundleId: "business", expiry: new Date().toISOString() }]);

      // Should not throw
      await enforceBundles(event);

      expect(getUserBundles).toHaveBeenCalledWith("user-with-legacy-bundle");
    });

    test("should allow production access with guest bundle with expiry", async () => {
      process.env.HMRC_BASE_URI = "https://api.service.hmrc.gov.uk";
      const token = makeJWT("user-with-prod-bundle-expiry");
      const authorizerContext = {
        "sub": "user-with-prod-bundle-expiry",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext);

      getUserBundles.mockResolvedValue([{ bundleId: "guest", expiry: new Date().toISOString() }]);

      // Should not throw
      await enforceBundles(event);

      expect(getUserBundles).toHaveBeenCalledWith("user-with-prod-bundle-expiry");
    });

    test("should throw BundleEntitlementError for a gated activity's path when the environment is not listed", async () => {
      process.env.ENVIRONMENT_NAME = "prod";
      const token = makeJWT("user-env-restricted");
      const authorizerContext = {
        "sub": "user-env-restricted",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext, "/api/v1/hmrc/itsa/business-details");

      getUserBundles.mockResolvedValue([{ bundleId: "resident-pro", expiry: new Date().toISOString() }]);

      await expect(enforceBundles(event)).rejects.toMatchObject({
        name: "BundleEntitlementError",
        details: { code: "ACTIVITY_ENVIRONMENT_RESTRICTED", activityId: "self-employed-read" },
      });
    });

    test("should pass a gated activity's path when the environment is listed", async () => {
      process.env.ENVIRONMENT_NAME = "ci";
      const token = makeJWT("user-env-allowed");
      const authorizerContext = {
        "sub": "user-env-allowed",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext, "/api/v1/hmrc/vat/liability");

      getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: new Date().toISOString() }]);

      // Should not throw
      await enforceBundles(event);
    });

    test("should not restrict a path whose matching activities carry no environments field", async () => {
      process.env.ENVIRONMENT_NAME = "prod";
      const token = makeJWT("user-unrestricted-activity");
      const authorizerContext = {
        "sub": "user-unrestricted-activity",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext, "/api/v1/hmrc/vat/return");

      getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: new Date().toISOString() }]);

      // Should not throw for environment reasons (submit-vat and view-vat-return carry no environments field)
      await enforceBundles(event);
    });

    test("grants /api/v1/operator/* to an email on the operator list", async () => {
      const token = makeJWT("operator-user");
      const authorizerContext = {
        "sub": "operator-user",
        "cognito:username": "operator",
        "email": "antonyccartwright@gmail.com",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext, "/api/v1/operator/snapshot");

      getUserBundles.mockResolvedValue([]);

      // Should not throw - the operator list grants the "operator" bundle even though
      // no bundle is stored for this user in DynamoDB
      await enforceBundles(event);
    });

    test("denies /api/v1/operator/* to an email not on the operator list", async () => {
      const token = makeJWT("non-operator-user");
      const authorizerContext = {
        "sub": "non-operator-user",
        "cognito:username": "test",
        "email": "test@test.submit.diyaccunting.co.uk",
        "scope": "read write",
      };
      const event = buildEvent(token, authorizerContext, "/api/v1/operator/snapshot");

      getUserBundles.mockResolvedValue([]);

      await expect(enforceBundles(event)).rejects.toThrow(BundleEntitlementError);
    });

    // B117: the catalogue has no entry-per-endpoint check anywhere else, so this is the only
    // place that proves enforceBundles() actually refuses a caller with no ITSA bundle for
    // every submitting ITSA activity (quarterly updates, annual submissions, losses and claims,
    // tax liability adjustments, final declaration) - not just that the catalogue parses.
    describe("ITSA submitting activities refuse an ungated caller", () => {
      const submittingItsaPaths = [
        "/api/v1/hmrc/itsa/self-employment/period",
        "/api/v1/hmrc/itsa/uk-property/period",
        "/api/v1/hmrc/itsa/self-employment/annual",
        "/api/v1/hmrc/itsa/uk-property/annual",
        "/api/v1/hmrc/itsa/losses-and-claims",
        "/api/v1/hmrc/itsa/tax-liability-adjustments",
        "/api/v1/hmrc/itsa/bsas/self-employment/adjust",
        "/api/v1/hmrc/itsa/bsas/uk-property/adjust",
        "/api/v1/hmrc/itsa/bsas/foreign-property/adjust",
        "/api/v1/hmrc/itsa/final-declaration",
      ];

      test.each(submittingItsaPaths)("refuses %s for a caller with no resident-pro bundle", async (urlPath) => {
        process.env.ENVIRONMENT_NAME = "ci";
        const token = makeJWT("user-without-itsa-bundle");
        const authorizerContext = {
          "sub": "user-without-itsa-bundle",
          "cognito:username": "test",
          "email": "test@test.submit.diyaccunting.co.uk",
          "scope": "read write",
        };
        const event = buildEvent(token, authorizerContext, urlPath);

        // A bundle that grants nothing ITSA-related must not open the ITSA surface.
        getUserBundles.mockResolvedValue([{ bundleId: "resident-vat", expiry: new Date().toISOString() }]);

        await expect(enforceBundles(event)).rejects.toMatchObject({
          name: "BundleEntitlementError",
          details: { code: "BUNDLE_FORBIDDEN" },
        });
      });

      test.each(submittingItsaPaths)("allows %s for a caller with the resident-pro bundle", async (urlPath) => {
        process.env.ENVIRONMENT_NAME = "ci";
        const token = makeJWT("user-with-itsa-bundle");
        const authorizerContext = {
          "sub": "user-with-itsa-bundle",
          "cognito:username": "test",
          "email": "test@test.submit.diyaccunting.co.uk",
          "scope": "read write",
        };
        const event = buildEvent(token, authorizerContext, urlPath);

        getUserBundles.mockResolvedValue([{ bundleId: "resident-pro", expiry: new Date().toISOString() }]);

        // Should not throw
        await enforceBundles(event);
      });

      test("refuses an ITSA read path for a caller with no resident-pro bundle too - free means no token, not no bundle", async () => {
        process.env.ENVIRONMENT_NAME = "ci";
        const token = makeJWT("user-without-itsa-bundle-read");
        const authorizerContext = {
          "sub": "user-without-itsa-bundle-read",
          "cognito:username": "test",
          "email": "test@test.submit.diyaccunting.co.uk",
          "scope": "read write",
        };
        const event = buildEvent(token, authorizerContext, "/api/v1/hmrc/itsa/business/details");

        getUserBundles.mockResolvedValue([]);

        await expect(enforceBundles(event)).rejects.toMatchObject({
          name: "BundleEntitlementError",
          details: { code: "BUNDLE_FORBIDDEN" },
        });
      });
    });

    describe("activities that share an accounts API route", () => {
      const accountsPaths = [
        "/api/v1/companies-house/accounts",
        "/api/v1/companies-house/accounts/render",
        "/api/v1/companies-house/accounts/00001A",
      ];

      test.each(accountsPaths)(
        "%s matches the micro-entity and small company activities, so any one of their bundles opens it",
        async (urlPath) => {
          process.env.ENVIRONMENT_NAME = "ci";
          const token = makeJWT("accounts-filer");
          const authorizerContext = {
            "sub": "accounts-filer",
            "cognito:username": "test",
            "email": "test@test.submit.diyaccunting.co.uk",
            "scope": "read write",
          };
          getUserBundles.mockResolvedValue([{ bundleId: "resident-pro", expiry: new Date().toISOString() }]);

          const { bundleIds } = await enforceBundles(buildEvent(token, authorizerContext, urlPath));

          expect(bundleIds).toContain("resident-pro");
        },
      );

      test("a company lookup path shared with activities the environment does not list stays available", async () => {
        process.env.ENVIRONMENT_NAME = "prod";
        const token = makeJWT("lookup-prod");
        const authorizerContext = {
          "sub": "lookup-prod",
          "cognito:username": "test",
          "email": "test@test.submit.diyaccunting.co.uk",
          "scope": "read write",
        };
        getUserBundles.mockResolvedValue([]);

        await expect(enforceBundles(buildEvent(token, authorizerContext, "/api/v1/companies-house/company/00001A"))).resolves.toBeDefined();
      });

      test("an environment the small company activity does not list refuses the shared route", async () => {
        process.env.ENVIRONMENT_NAME = "preview";
        const token = makeJWT("accounts-filer-prod");
        const authorizerContext = {
          "sub": "accounts-filer-prod",
          "cognito:username": "test",
          "email": "test@test.submit.diyaccunting.co.uk",
          "scope": "read write",
        };
        getUserBundles.mockResolvedValue([{ bundleId: "resident-pro", expiry: new Date().toISOString() }]);

        await expect(enforceBundles(buildEvent(token, authorizerContext, "/api/v1/companies-house/accounts"))).rejects.toMatchObject({
          name: "BundleEntitlementError",
          details: { code: "ACTIVITY_ENVIRONMENT_RESTRICTED" },
        });
      });
    });

    describe("an activity reached through a bundle's includes", () => {
      const expiry = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      function downloadsEvent() {
        process.env.ENVIRONMENT_NAME = "ci";
        const authorizerContext = {
          "sub": "downloads-user",
          "cognito:username": "test",
          "email": "downloads@test.diyaccounting.co.uk",
          "scope": "read write",
        };
        return buildEvent(makeJWT("downloads-user"), authorizerContext, "/api/v1/spreadsheets/downloads");
      }

      test.each(["resident-tax-agent", "resident-pro-comp"])(
        "lets a caller holding %s, which includes resident-pro, reach an activity that names resident-pro",
        async (bundleId) => {
          getUserBundles.mockResolvedValue([{ bundleId, expiry: expiry() }]);

          await expect(enforceBundles(downloadsEvent())).resolves.not.toThrow();
        },
      );

      test("refuses a caller holding a bundle that includes nothing and is not named by the activity", async () => {
        getUserBundles.mockResolvedValue([{ bundleId: "resident-vat", expiry: expiry() }]);

        await expect(enforceBundles(downloadsEvent())).rejects.toMatchObject({
          name: "BundleEntitlementError",
          details: { code: "BUNDLE_FORBIDDEN", requiredBundleIds: expect.arrayContaining(["resident-pro"]) },
        });
      });
    });

    describe("Companies House routes for a caller holding only the automatic default bundle", () => {
      const filingRoutes = [
        "/api/v1/companies-house/accounts",
        "/api/v1/companies-house/accounts/render",
        "/api/v1/companies-house/accounts/00001A",
        "/api/v1/companies-house/confirmation-statement",
        "/api/v1/companies-house/confirmation-statement/render",
        "/api/v1/companies-house/confirmation-statement/00001A",
        "/api/v1/companies-house/psc-verification-statement",
        "/api/v1/companies-house/psc-verification-statement/00001A",
      ];
      // The company books read the last filed accounts and, for the authentication code, the
      // shareholders and capital, for every signed-in account where the activity is listed.
      const companyBooksRoutes = [
        "/api/v1/companies-house/company/00000008/filing-data",
        "/api/v1/companies-house/company/00000008/filed-accounts",
        "/api/v1/companies-house/company/00000008/filed-accounts/MzAwMDAwMDAwMA/document",
      ];
      const lookupRoutes = [
        "/api/v1/companies-house/search",
        "/api/v1/companies-house/company/00000008",
        "/api/v1/companies-house/company/00000008/officers",
        "/api/v1/companies-house/company/00000008/persons-with-significant-control",
        "/api/v1/companies-house/company/00000008/filing-history",
        "/companies-house/companySearch.html",
      ];
      const defaultBundleRoutes = [
        "/api/v1/companies-house/transaction",
        "/api/v1/companies-house/transaction/abc123",
        "/api/v1/companies-house/transaction/abc123/registered-office-address",
        "/api/v1/companies-house/transaction/abc123/registered-email-address",
        "/api/v1/companies-house/company/00000008/registered-office-address",
        "/api/v1/companies-house/company/00000008/registered-email-address/eligibility",
        "/api/v1/companies-house/token",
      ];

      function defaultOnlyEvent(urlPath) {
        process.env.ENVIRONMENT_NAME = "ci";
        const token = makeJWT("default-only");
        const authorizerContext = {
          "sub": "default-only",
          "cognito:username": "test",
          "email": "default-only@test.submit.diyaccunting.co.uk",
          "scope": "read write",
        };
        getUserBundles.mockResolvedValue([]);
        return buildEvent(token, authorizerContext, urlPath);
      }

      test.each(filingRoutes)("%s is refused", async (urlPath) => {
        await expect(enforceBundles(defaultOnlyEvent(urlPath))).rejects.toMatchObject({
          name: "BundleEntitlementError",
          details: { code: "BUNDLE_FORBIDDEN" },
        });
      });

      test.each([...lookupRoutes, ...defaultBundleRoutes, ...companyBooksRoutes])("%s is allowed", async (urlPath) => {
        await expect(enforceBundles(defaultOnlyEvent(urlPath))).resolves.toBeDefined();
      });

      test.each(companyBooksRoutes)("%s is allowed on prod, where the company books are listed", async (urlPath) => {
        const event = defaultOnlyEvent(urlPath);
        process.env.ENVIRONMENT_NAME = "prod";
        await expect(enforceBundles(event)).resolves.toBeDefined();
      });

      test.each([
        "/api/v1/companies-house/company/00000008",
        "/api/v1/companies-house/company/00000008/officers",
        "/api/v1/companies-house/company/00000008/persons-with-significant-control",
        "/api/v1/companies-house/company/00000008/filed-accounts",
        "/api/v1/companies-house/company/00000008/filed-accounts/MzAwMDAwMDAwMA/document",
      ])("%s is allowed for a resident filer", async (urlPath) => {
        const event = defaultOnlyEvent(urlPath);
        getUserBundles.mockResolvedValue([{ bundleId: "resident-pro", expiry: new Date().toISOString() }]);
        await expect(enforceBundles(event)).resolves.toBeDefined();
      });
    });

    test("should extract user info from authorizer context", async () => {
      process.env.HMRC_BASE_URI = "https://test-api.service.hmrc.gov.uk";
      const authorizerContext = {
        sub: "user-from-authorizer",
        username: "testuser",
      };
      const event = buildEvent(null, authorizerContext);

      getUserBundles.mockResolvedValue([{ bundleId: "day-guest", expiry: new Date().toISOString() }]);

      // Should not throw
      await enforceBundles(event);

      expect(getUserBundles).toHaveBeenCalledWith("user-from-authorizer");
    });
  });

  describe("enforceBundles client-scoped requests", () => {
    function buildClientScopedEvent(sub = "practice-sub") {
      const token = makeJWT(sub);
      const authorizerContext = { sub, "cognito:username": "test", "email": "practice@test.diyaccounting.co.uk", "scope": "read write" };
      return buildEvent(token, authorizerContext, "/api/v1/hmrc/vat/return");
    }

    test("allows a client-scoped request when the practice holds an active resident-tax-agent subscription and the client is found", async () => {
      getUserBundles.mockResolvedValue([{ bundleId: "resident-tax-agent", subscriptionStatus: "active" }]);
      getClient.mockResolvedValue({ clientId: "c1", identifiers: { vrn: "111222333" }, archivedAt: null });

      const result = await enforceBundles(buildClientScopedEvent(), { clientId: "c1" });

      expect(result.client).toEqual({ clientId: "c1", identifiers: { vrn: "111222333" }, archivedAt: null });
      expect(getClient).toHaveBeenCalledWith("practice-sub", "c1");
    });

    test("allows a client-scoped request when the practice holds a resident-pro-comp pass", async () => {
      getUserBundles.mockResolvedValue([{ bundleId: "resident-pro-comp" }]);
      getClient.mockResolvedValue({ clientId: "c1", identifiers: { vrn: "111222333" }, archivedAt: null });

      const result = await enforceBundles(buildClientScopedEvent(), { clientId: "c1" });

      expect(result.client.clientId).toBe("c1");
    });

    test("logs the refusal with the route pattern in place of the client id in the path", async () => {
      getUserBundles.mockResolvedValue([{ bundleId: "day-guest" }]);
      const event = {
        ...buildClientScopedEvent(),
        routeKey: "GET /api/v1/practice/clients/{clientId}",
        rawPath: "/api/v1/practice/clients/client-7q2m",
        pathParameters: { clientId: "client-7q2m" },
      };
      event.requestContext = {
        ...event.requestContext,
        http: { ...event.requestContext.http, path: "/api/v1/practice/clients/client-7q2m" },
      };
      const lines = [];
      const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => lines.push(String(chunk)) > 0);

      try {
        await expect(enforceBundles(event, { clientId: "c1" })).rejects.toMatchObject({
          details: { code: "CLIENT_SCOPE_FORBIDDEN", path: "/api/v1/practice/clients/{clientId}" },
        });
      } finally {
        write.mockRestore();
      }
      expect(lines.join("")).toContain("/api/v1/practice/clients/{clientId}");
      expect(lines.join("")).not.toContain("client-7q2m");
    });

    test("refuses a client-scoped request when the practice holds no resident-tax-agent subscription", async () => {
      getUserBundles.mockResolvedValue([{ bundleId: "day-guest" }]);

      await expect(enforceBundles(buildClientScopedEvent(), { clientId: "c1" })).rejects.toMatchObject({
        name: "BundleEntitlementError",
        details: { code: "CLIENT_SCOPE_FORBIDDEN", clientId: "c1" },
      });
      expect(getClient).not.toHaveBeenCalled();
    });

    test("refuses a client-scoped request when resident-tax-agent has expired", async () => {
      getUserBundles.mockResolvedValue([
        { bundleId: "resident-tax-agent", subscriptionStatus: "active", expiry: new Date(Date.now() - 1000).toISOString() },
      ]);

      await expect(enforceBundles(buildClientScopedEvent(), { clientId: "c1" })).rejects.toMatchObject({
        name: "BundleEntitlementError",
        details: { code: "CLIENT_SCOPE_FORBIDDEN", clientId: "c1" },
      });
    });

    test("refuses a client-scoped request when the client belongs to another practice", async () => {
      getUserBundles.mockResolvedValue([{ bundleId: "resident-tax-agent", subscriptionStatus: "active" }]);
      getClient.mockResolvedValue(null);

      await expect(enforceBundles(buildClientScopedEvent(), { clientId: "not-mine" })).rejects.toMatchObject({
        name: "BundleEntitlementError",
        details: { code: "CLIENT_NOT_FOUND", clientId: "not-mine" },
      });
    });

    test("refuses a client-scoped request when the client is archived", async () => {
      getUserBundles.mockResolvedValue([{ bundleId: "resident-tax-agent", subscriptionStatus: "active" }]);
      getClient.mockResolvedValue({ clientId: "c1", archivedAt: "2026-01-01T00:00:00.000Z" });

      await expect(enforceBundles(buildClientScopedEvent(), { clientId: "c1" })).rejects.toMatchObject({
        name: "BundleEntitlementError",
        details: { code: "CLIENT_NOT_FOUND", clientId: "c1" },
      });
    });

    test("leaves client null and never reads the practice-clients table when no clientId is given", async () => {
      getUserBundles.mockResolvedValue([{ bundleId: "day-guest" }]);

      const result = await enforceBundles(buildEvent(makeJWT("plain-sub"), { sub: "plain-sub" }));

      expect(result.client).toBeNull();
      expect(getClient).not.toHaveBeenCalled();
    });
  });
});
