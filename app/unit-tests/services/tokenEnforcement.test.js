// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, vi, beforeEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { loadCatalogFromRoot } from "@app/services/productCatalog.js";
import { _setTestSalt, hashSub } from "@app/services/subHasher.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const mockLogger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock("@app/lib/logger.js", async (importOriginal) => ({ ...(await importOriginal()), createLogger: () => mockLogger }));

// Mock the bundle repository
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getUserBundles: vi.fn().mockResolvedValue([]),
  consumeToken: vi.fn().mockResolvedValue({ consumed: true, tokensRemaining: 2 }),
  recordTokenEvent: vi.fn().mockResolvedValue(),
  BUNDLE_MISSING: "bundle-missing",
  putBundle: vi.fn(),
  deleteBundle: vi.fn(),
  deleteAllBundles: vi.fn(),
  resetTokens: vi.fn(),
}));

const { getUserBundles, consumeToken, recordTokenEvent } = await import("@app/data/dynamoDbBundleRepository.js");
const { consumeTokenForActivity, hasTokensForActivity, chargeTokenOnSuccess } = await import("../../services/tokenEnforcement.js");

const baseCatalog = {
  bundles: [{ id: "day-guest", tokensGranted: 3 }],
  activities: [
    {
      id: "submit-vat",
      tokenCost: 1,
      bundles: ["day-guest", "invited-guest", "resident-guest", "resident-pro-comp", "resident-pro"],
      paths: ["^/api/v1/hmrc/vat.*"],
    },
    {
      id: "vat-obligations",
      tokenCost: 0,
      bundles: ["day-guest"],
      paths: ["^/api/v1/hmrc/vat.*"],
    },
    {
      id: "free-activity",
      bundles: ["day-guest"],
      paths: ["/free"],
    },
  ],
};

describe("tokenEnforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("consumeTokenForActivity", () => {
    it("should consume a token for a costed activity", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 0 }]);
      consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 2 });

      const result = await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(result.consumed).toBe(true);
      expect(result.tokensRemaining).toBe(2);
      expect(result.cost).toBe(1);
      expect(consumeToken).toHaveBeenCalledWith("user-1", "day-guest", 1);
    });

    it("writes the token event before it resolves, so a Lambda that returns at once does not lose it", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 0 }]);
      consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 2 });
      let written = false;
      recordTokenEvent.mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        written = true;
        return { updated: true };
      });

      await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(written).toBe(true);
      expect(recordTokenEvent).toHaveBeenCalledWith("user-1", "day-guest", { activity: "submit-vat", tokensUsed: 1 });
    });

    it("keeps the charge when the token event write fails, and logs the failure", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 0 }]);
      consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 2 });
      recordTokenEvent.mockRejectedValueOnce(new Error("throttled"));

      const result = await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(result).toEqual(expect.objectContaining({ consumed: true, tokensRemaining: 2, cost: 1 }));
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Failed to record token event", error: "throttled" }),
      );
    });

    it("spends no token from a lapsed bundle, and takes it from one still running", async () => {
      getUserBundles.mockResolvedValueOnce([
        { bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 0, expiry: "2020-01-01T00:00:00.000Z" },
        { bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 12 },
      ]);
      consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 87 });

      await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(consumeToken).toHaveBeenCalledWith("user-1", "resident-pro", 1);
    });

    it("should return tokens_exhausted when no qualifying bundle has tokens", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 3 }]);

      const result = await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(result.consumed).toBe(false);
      expect(result.reason).toBe("tokens_exhausted");
      expect(result.tokensRemaining).toBe(0);
      expect(consumeToken).not.toHaveBeenCalled();
    });

    it("should return tokens_exhausted when user has no matching bundles", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "unrelated-bundle", tokensGranted: 10, tokensConsumed: 0 }]);

      const result = await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(result.consumed).toBe(false);
      expect(result.reason).toBe("tokens_exhausted");
    });

    it("should treat unknown activity as free", async () => {
      const result = await consumeTokenForActivity("user-1", "nonexistent-activity", baseCatalog);

      expect(result.consumed).toBe(true);
      expect(result.cost).toBe(0);
      expect(getUserBundles).not.toHaveBeenCalled();
      expect(consumeToken).not.toHaveBeenCalled();
    });

    it("should treat activity with tokenCost=0 as free", async () => {
      const result = await consumeTokenForActivity("user-1", "vat-obligations", baseCatalog);

      expect(result.consumed).toBe(true);
      expect(result.cost).toBe(0);
      expect(getUserBundles).not.toHaveBeenCalled();
    });

    it("should treat activity without tokenCost field as free", async () => {
      const result = await consumeTokenForActivity("user-1", "free-activity", baseCatalog);

      expect(result.consumed).toBe(true);
      expect(result.cost).toBe(0);
    });

    it("should skip bundles without tokensGranted field", async () => {
      getUserBundles.mockResolvedValueOnce([
        { bundleId: "day-guest" }, // no tokensGranted — e.g. legacy bundle record
      ]);

      const result = await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(result.consumed).toBe(false);
      expect(result.reason).toBe("tokens_exhausted");
    });

    it("should propagate atomic failure from consumeToken", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 2 }]);
      // The pre-check sees 1 remaining, but atomic update fails (race condition)
      consumeToken.mockResolvedValueOnce({ consumed: false, reason: "tokens_exhausted", tokensRemaining: 0 });

      const result = await consumeTokenForActivity("user-1", "submit-vat", baseCatalog);

      expect(result.consumed).toBe(false);
      expect(result.reason).toBe("tokens_exhausted");
    });

    it("charges a token for self-employed against the real catalogue - the quarterly update and final declaration handlers hardcode this activity id", async () => {
      const catalog = loadCatalogFromRoot();
      getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 10 }]);
      consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 89 });

      const result = await consumeTokenForActivity("user-1", "self-employed", catalog);

      expect(result.consumed).toBe(true);
      expect(result.cost).toBe(1);
      expect(consumeToken).toHaveBeenCalledWith("user-1", "resident-pro", 1);
    });

    it("charges a token for self-employed-year-end against the real catalogue - the annual submission, adjustments, losses and claims, and tax liability adjustments all submit to HMRC", async () => {
      const catalog = loadCatalogFromRoot();
      getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 10 }]);
      consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 89 });

      const result = await consumeTokenForActivity("user-1", "self-employed-year-end", catalog);

      expect(result.consumed).toBe(true);
      expect(result.cost).toBe(1);
      expect(consumeToken).toHaveBeenCalledWith("user-1", "resident-pro", 1);
    });

    it("charges nothing for self-employed-read against the real catalogue - business details and obligations only read", async () => {
      const catalog = loadCatalogFromRoot();

      const result = await consumeTokenForActivity("user-1", "self-employed-read", catalog);

      expect(result.consumed).toBe(true);
      expect(result.cost).toBe(0);
      expect(getUserBundles).not.toHaveBeenCalled();
      expect(consumeToken).not.toHaveBeenCalled();
    });

    it("does not refuse a resident-tax-agent holder past today's flat grant of 100, and never touches the token count", async () => {
      const catalog = loadCatalogFromRoot();
      getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-tax-agent", tokensGranted: "unlimited", tokensConsumed: 150 }]);

      const result = await consumeTokenForActivity("user-1", "submit-vat", catalog);

      expect(result.consumed).toBe(true);
      expect(result.cost).toBe(1);
      expect(consumeToken).not.toHaveBeenCalled();
    });

    it("still refuses a resident-pro holder past its 100-token grant", async () => {
      const catalog = loadCatalogFromRoot();
      getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 100 }]);

      const result = await consumeTokenForActivity("user-1", "submit-vat", catalog);

      expect(result.consumed).toBe(false);
      expect(result.reason).toBe("tokens_exhausted");
      expect(consumeToken).not.toHaveBeenCalled();
    });
  });

  describe("hasTokensForActivity", () => {
    it("reports available without consuming a token", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 0 }]);

      const result = await hasTokensForActivity("user-1", "submit-vat", baseCatalog);

      expect(result.available).toBe(true);
      expect(result.cost).toBe(1);
      expect(consumeToken).not.toHaveBeenCalled();
    });

    it("reports a resident-tax-agent holder as available however far past 100 its recorded count sits", async () => {
      const catalog = loadCatalogFromRoot();
      getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-tax-agent", tokensGranted: "unlimited", tokensConsumed: 150 }]);

      const result = await hasTokensForActivity("user-1", "submit-vat", catalog);

      expect(result.available).toBe(true);
      expect(result.cost).toBe(1);
    });

    it("reports tokens_exhausted when no qualifying bundle has tokens", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 3 }]);

      const result = await hasTokensForActivity("user-1", "submit-vat", baseCatalog);

      expect(result.available).toBe(false);
      expect(result.reason).toBe("tokens_exhausted");
      expect(consumeToken).not.toHaveBeenCalled();
    });

    it("treats a free activity as available without reading bundles", async () => {
      const result = await hasTokensForActivity("user-1", "vat-obligations", baseCatalog);

      expect(result.available).toBe(true);
      expect(result.cost).toBe(0);
      expect(getUserBundles).not.toHaveBeenCalled();
    });
  });

  describe("chargeTokenOnSuccess", () => {
    it("charges a token against the real catalogue for a successful submission", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 10 }]);
      consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 89 });

      const result = await chargeTokenOnSuccess("user-1", "self-employed");

      expect(result.consumed).toBe(true);
      expect(consumeToken).toHaveBeenCalledWith("user-1", "resident-pro", 1);
    });

    it("logs and swallows the failure when consumeToken throws, instead of raising", async () => {
      getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 10 }]);
      consumeToken.mockRejectedValueOnce(new Error("write failed"));

      const result = await chargeTokenOnSuccess("user-1", "self-employed");

      expect(result.consumed).toBe(false);
      expect(result.reason).toBe("charge_error");
    });

    describe("the log line names the account by its hashed sub only", () => {
      const SUB = "raw-cognito-sub-0001";

      beforeEach(() => {
        _setTestSalt("test-salt-for-unit-tests");
      });

      const loggedLine = (level, message) =>
        mockLogger[level].mock.calls.map(([fields]) => fields).find((fields) => fields.message === message);

      it("when the charge fails after HMRC success", async () => {
        getUserBundles.mockResolvedValueOnce([{ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 10 }]);
        consumeToken.mockRejectedValueOnce(new Error("write failed"));

        await chargeTokenOnSuccess(SUB, "self-employed");

        const line = loggedLine("error", "Token charge failed after HMRC success");
        expect(line).toMatchObject({ hashedSub: hashSub(SUB), activityId: "self-employed" });
        expect(line).not.toHaveProperty("userId");
        expect(JSON.stringify(line)).not.toContain(SUB);
      });

      it("when the charge is skipped after HMRC success", async () => {
        getUserBundles.mockResolvedValueOnce([]);

        await chargeTokenOnSuccess(SUB, "self-employed");

        const line = loggedLine("warn", "Token charge skipped after HMRC success - no qualifying bundle at charge time");
        expect(line).toMatchObject({ hashedSub: hashSub(SUB) });
        expect(JSON.stringify(mockLogger.info.mock.calls.concat(mockLogger.warn.mock.calls))).not.toContain(SUB);
      });

      it("when a token is consumed", async () => {
        getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 0 }]);
        consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 2 });
        recordTokenEvent.mockResolvedValueOnce({ updated: true });

        const result = await consumeTokenForActivity(SUB, "submit-vat", baseCatalog);

        expect(result.consumed).toBe(true);
        expect(loggedLine("info", "Token consumption result")).toMatchObject({ hashedSub: hashSub(SUB), activityId: "submit-vat" });
        await vi.waitFor(() => expect(recordTokenEvent).toHaveBeenCalled());
        const everyLine = [mockLogger.info, mockLogger.warn, mockLogger.error, mockLogger.debug].flatMap((level) => level.mock.calls);
        expect(JSON.stringify(everyLine)).not.toContain(SUB);
      });

      it("when the consumed token's event finds no bundle item", async () => {
        getUserBundles.mockResolvedValueOnce([{ bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 0 }]);
        consumeToken.mockResolvedValueOnce({ consumed: true, tokensRemaining: 2 });
        recordTokenEvent.mockResolvedValueOnce({ updated: false, reason: "bundle-missing" });

        await consumeTokenForActivity(SUB, "submit-vat", baseCatalog);

        await vi.waitFor(() => expect(loggedLine("warn", "Token event not recorded: bundle item missing")).toBeDefined());
        const line = loggedLine("warn", "Token event not recorded: bundle item missing");
        expect(line).toMatchObject({ hashedSub: hashSub(SUB), activityId: "submit-vat" });
        expect(JSON.stringify(line)).not.toContain(SUB);
      });
    });
  });
});
