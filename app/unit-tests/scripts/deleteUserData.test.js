// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/deleteUserData.test.js

import { readFileSync } from "node:fs";
import { describe, test, expect, vi } from "vitest";
import { DeleteCommand, GetCommand, PutCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

vi.mock("../../../app/services/subHasher.js", () => ({
  initializeSalt: vi.fn(async () => {
    saltReads.push(process.env.AWS_SDK_UA_APP_ID);
  }),
  hashSub: (sub) => `current-${sub}`,
  hashSubWithVersion: (sub, version) => `${version}-${sub}`,
  getPreviousVersions: () => ["v1"],
  subHashCandidates: (sub) => [{ hashedSub: `current-${sub}` }, { hashedSub: `v1-${sub}` }],
}));

const saltReads = [];

import {
  anonymizeReceipts,
  computeAllHashedSubs,
  deleteByPk,
  deleteUserData,
  familyEmailKeys,
  feedLookupsOf,
  isLiveCustomerTable,
  isScannableCopy,
  lookupRedemptionCodesInLake,
  lookupSubscriptionIdsInLake,
  parseRestoredTable,
  passRowsToErase,
  scanRestoredPasses,
  scanRestoredSubscriptions,
  TABLE_DEFS,
  TEST_USER_PURGE_APP_ID,
} from "../../../scripts/delete-user-data.js";
import { erasuresAfter } from "../../../scripts/erasures-since.js";

const RECEIPT = {
  hashedSub: "hash-of-user",
  receiptId: "2026-01-01T00:00:00.000Z-123456789",
  receipt: { formBundleNumber: "123456789" },
  actor: "customer",
  email: "person@example.com",
  userName: "A Person",
  address: "1 High Street",
  ttl: 1900000000,
};

function recordingClient(failOn) {
  const sent = [];
  return {
    sent,
    send: vi.fn(async (command) => {
      sent.push(command);
      if (failOn && failOn(command)) throw new Error("write refused");
      return {};
    }),
  };
}

describe("anonymizeReceipts", () => {
  test("writes the DELETED copy before it deletes the receipt", async () => {
    const client = recordingClient();

    const count = await anonymizeReceipts(client, "ci-env-receipts", [RECEIPT]);

    expect(count).toBe(1);
    expect(client.sent).toHaveLength(2);
    expect(client.sent[0]).toBeInstanceOf(PutCommand);
    expect(client.sent[1]).toBeInstanceOf(DeleteCommand);
    expect(client.sent[1].input.Key).toEqual({ hashedSub: "hash-of-user", receiptId: RECEIPT.receiptId });
  });

  test("the copy keeps the filing and drops the personal fields and the link to the user", async () => {
    const client = recordingClient();

    await anonymizeReceipts(client, "ci-env-receipts", [RECEIPT]);

    const copy = client.sent[0].input.Item;
    expect(copy.hashedSub).toBe("DELETED");
    expect(copy.receiptId).toBe(RECEIPT.receiptId);
    expect(copy.receipt).toEqual(RECEIPT.receipt);
    expect(copy.ttl).toBe(RECEIPT.ttl);
    expect(copy.anonymizedAt).toEqual(expect.any(String));
    expect(copy).not.toHaveProperty("email");
    expect(copy).not.toHaveProperty("userName");
    expect(copy).not.toHaveProperty("address");
    expect(JSON.stringify(copy)).not.toContain("hash-of-user");
  });

  test("a failed write stops the delete of that receipt", async () => {
    const client = recordingClient((command) => command instanceof PutCommand);

    await expect(anonymizeReceipts(client, "ci-env-receipts", [RECEIPT])).rejects.toThrow("write refused");

    expect(client.sent.some((command) => command instanceof DeleteCommand)).toBe(false);
  });
});

describe("deleteByPk", () => {
  test("deletes each row by its partition key", async () => {
    const client = recordingClient();

    const count = await deleteByPk(client, "ci-env-subscriptions", ["stripe#sub_1", "stripe#sub_2"]);

    expect(count).toBe(2);
    expect(client.sent.map((command) => command.input.Key)).toEqual([{ pk: "stripe#sub_1" }, { pk: "stripe#sub_2" }]);
    expect(client.sent[0].input.TableName).toBe("ci-env-subscriptions");
  });
});

// A restored subscriptions table of two pages. It answers a scan as DynamoDB does: the filter
// picks the rows, and the projection returns their partition keys alone.
function restoredSubscriptionsClient() {
  const pages = [
    [
      { pk: "stripe#sub_other", hashedSub: "hash-of-another" },
      { pk: "stripe#sub_1", hashedSub: "hash-of-user" },
    ],
    [{ pk: "stripe#sub_2", hashedSub: "older-hash-of-user" }],
  ];
  const sent = [];
  return {
    sent,
    send: vi.fn(async (command) => {
      sent.push(command);
      if (!(command instanceof ScanCommand)) return {};
      const page = command.input.ExclusiveStartKey ? 1 : 0;
      const wanted = Object.values(command.input.ExpressionAttributeValues);
      return {
        Items: pages[page].filter((row) => wanted.includes(row.hashedSub)).map(({ pk }) => ({ pk })),
        LastEvaluatedKey: page === 0 ? { pk: "stripe#sub_1" } : undefined,
      };
    }),
  };
}

describe("scanRestoredSubscriptions", () => {
  test("reads every page of the restored copy, filtered to the hashed subs", async () => {
    const docClient = restoredSubscriptionsClient();

    const pks = await scanRestoredSubscriptions({
      docClient,
      tableName: "ci-restore-subscriptions",
      hashedSubs: ["hash-of-user", "older-hash-of-user"],
    });

    expect(pks).toEqual(["stripe#sub_1", "stripe#sub_2"]);
    expect(docClient.sent).toHaveLength(2);
    expect(docClient.sent[0].input).toMatchObject({
      TableName: "ci-restore-subscriptions",
      FilterExpression: "hashedSub IN (:h0, :h1)",
      ExpressionAttributeValues: { ":h0": "hash-of-user", ":h1": "older-hash-of-user" },
      ProjectionExpression: "pk",
    });
  });

  test("refuses to scan a live customer table, in any environment", async () => {
    for (const tableName of ["prod-env-subscriptions", "ci-env-subscriptions", "prod-env-bundles", "prod-env-passes"]) {
      const docClient = restoredSubscriptionsClient();
      await expect(scanRestoredSubscriptions({ docClient, tableName, hashedSubs: ["hash-of-user"] })).rejects.toThrow(
        `${tableName} is a live customer table`,
      );
      expect(docClient.sent).toEqual([]);
    }
  });

  test("a restored copy's name is not a live customer table's", () => {
    expect(isLiveCustomerTable("ci-restore-subscriptions")).toBe(false);
    expect(isLiveCustomerTable("prod-env-subscriptions-restored")).toBe(false);
  });
});

describe("the lake lookups", () => {
  test("refuse a hashed sub that could change the query", async () => {
    for (const lookup of [lookupSubscriptionIdsInLake, lookupRedemptionCodesInLake]) {
      await expect(lookup({ environmentName: "ci", hashedSubs: ["x' OR '1'='1"] })).rejects.toThrow("does not accept");
    }
  });
});

describe("passRowsToErase", () => {
  const NOTHING = { deletePks: [], issuedPks: [], retainedPks: [] };
  const erase = (...rows) => passRowsToErase(rows, ["hash-of-user", "older-hash-of-user"]);

  test("deletes the person's referral claim", () => {
    expect(erase({ pk: "referral#hash-of-user", code: "a-code" })).toEqual({ ...NOTHING, deletePks: ["referral#hash-of-user"] });
  });

  test("deletes the person's redemption of a pass, under any of their hashes", () => {
    const pk = "redemption#a-code#older-hash-of-user";
    expect(erase({ pk, redeemedBy: "older-hash-of-user", issuedBy: "hash-of-another" })).toEqual({ ...NOTHING, deletePks: [pk] });
  });

  test("deletes the family marker after its familyemail twin", () => {
    expect(erase({ pk: "family#hash-of-user" }, { pk: "familyemail#an-email-key", hashedSub: "hash-of-user" })).toEqual({
      ...NOTHING,
      deletePks: ["familyemail#an-email-key", "family#hash-of-user"],
    });
  });

  test("takes the issuer from a pass the person issued, and deletes no pass", () => {
    expect(erase({ pk: "pass#a-code", issuedBy: "hash-of-user" })).toEqual({ ...NOTHING, issuedPks: ["pass#a-code"] });
  });

  test("retains the affiliate item", () => {
    expect(erase({ pk: "affiliate#hash-of-user" })).toEqual({ ...NOTHING, retainedPks: ["affiliate#hash-of-user"] });
  });

  test("leaves every item of another person, one whose hash begins with this one's among them", () => {
    expect(
      erase(
        { pk: "referral#hash-of-user-2" },
        { pk: "redemption#a-code#hash-of-another", redeemedBy: "hash-of-another", issuedBy: "hash-of-user" },
        { pk: "family#hash-of-another" },
        { pk: "familyemail#an-email-key", hashedSub: "hash-of-another" },
        { pk: "pass#a-code", issuedBy: "hash-of-another" },
        { pk: "affiliate#hash-of-another" },
      ),
    ).toEqual(NOTHING);
  });
});

describe("familyEmailKeys", () => {
  test("hashes each email on the family list under every salt version", async () => {
    process.env.FAMILY_AFFILIATE_EMAILS = "One@example.com, two@example.com";
    try {
      expect(await familyEmailKeys()).toEqual([
        "current-one@example.com",
        "v1-one@example.com",
        "current-two@example.com",
        "v1-two@example.com",
      ]);
    } finally {
      delete process.env.FAMILY_AFFILIATE_EMAILS;
    }
  });
});

describe("isScannableCopy", () => {
  const copy = { source: "prod-env-passes", target: "ci-restore-passes" };
  const sameName = { source: "prod-env-passes", target: "prod-env-passes" };
  const never = vi.fn(async () => {
    throw new Error("not asked");
  });

  test("a copy under its own name may be scanned", async () => {
    expect(await isScannableCopy({ environmentName: "prod", restoredTable: copy, lakeExists: never, callerAccount: never })).toBe(true);
  });

  test("a live table's name may not be scanned when no account is named", async () => {
    expect(await isScannableCopy({ environmentName: "prod", restoredTable: sameName, lakeExists: never, callerAccount: never })).toBe(
      false,
    );
  });

  test("a live table's name may be scanned in the named account, and only while that account has no lake", async () => {
    const options = { environmentName: "prod", restoredTable: sameName, restoredCopyAccount: "111111111111" };
    const callerAccount = async () => "111111111111";
    expect(await isScannableCopy({ ...options, callerAccount, lakeExists: async () => false })).toBe(true);
    expect(await isScannableCopy({ ...options, callerAccount, lakeExists: async () => true })).toBe(false);
  });

  test("stops when the credentials reach another account than the one named", async () => {
    await expect(
      isScannableCopy({
        environmentName: "prod",
        restoredTable: sameName,
        restoredCopyAccount: "111111111111",
        callerAccount: async () => "222222222222",
        lakeExists: never,
      }),
    ).rejects.toThrow("reach account 222222222222, not 111111111111");
  });
});

describe("scanRestoredPasses", () => {
  test("refuses to scan a live customer table", async () => {
    const docClient = recordingClient();
    await expect(scanRestoredPasses({ docClient, tableName: "prod-env-passes", hashedSubs: ["hash-of-user"] })).rejects.toThrow(
      "prod-env-passes is a live customer table",
    );
    expect(docClient.sent).toEqual([]);
  });
});

describe("TABLE_DEFS", () => {
  test("covers the activity charges, practice clients and due list tables", () => {
    expect(TABLE_DEFS).toContainEqual({ suffix: "activity-charges", sortKey: "chargeKey", action: "delete" });
    expect(TABLE_DEFS).toContainEqual({ suffix: "practice-clients", sortKey: "clientId", action: "delete" });
    expect(TABLE_DEFS).toContainEqual({ suffix: "due-list", sortKey: "sk", action: "delete" });
  });

  test("deletes a customer's VAT payment journeys", () => {
    expect(TABLE_DEFS).toContainEqual({ suffix: "vat-payment-journeys", sortKey: "clientJourneyId", action: "delete" });
  });

  test("an erasure deletes the customer's account activity history", () => {
    expect(TABLE_DEFS).toContainEqual({ suffix: "account-activity", sortKey: "activityKey", action: "delete" });
  });

  test("a subject access export reads the customer's account activity history", () => {
    const source = readFileSync("scripts/export-user-data.js", "utf8");
    const list = source.slice(source.indexOf("const TABLE_SUFFIXES = ["), source.indexOf("];", source.indexOf("const TABLE_SUFFIXES = [")));
    expect(list).toContain('"account-activity"');
  });

  test("a subject access export reads every table an erasure deletes or anonymises", () => {
    const source = readFileSync("scripts/export-user-data.js", "utf8");
    const start = source.indexOf("const TABLE_SUFFIXES = [");
    const exported = [...source.slice(start, source.indexOf("];", start)).matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]);
    for (const { suffix } of TABLE_DEFS) expect(exported).toContain(suffix);
  });
});

describe("deleteUserData", () => {
  function clientWithItems() {
    const sent = [];
    return {
      sent,
      send: vi.fn(async (command) => {
        sent.push(command);
        if (command.input.KeyConditionExpression && command.input.TableName === "ci-env-receipts") return { Items: [RECEIPT] };
        return { Items: [] };
      }),
    };
  }

  test("deletes the subscription rows named by the lake and anonymizes the receipt", async () => {
    const docClient = clientWithItems();
    const lookupSubscriptionIds = vi.fn(async () => ["sub_9"]);

    const summary = await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds,
      lookupRedemptionCodes: async () => ["a-code"],
    });

    expect(lookupSubscriptionIds).toHaveBeenCalledWith({ environmentName: "ci", hashedSubs: ["hash-of-user"] });
    expect(summary.tables.subscriptions).toEqual({ found: 1, action: "delete", processed: 1 });
    expect(summary.totals.anonymized).toBe(1);
    const deletes = docClient.sent.filter((c) => c instanceof DeleteCommand && c.input.TableName === "ci-env-subscriptions");
    expect(deletes.map((c) => c.input.Key)).toEqual([{ pk: "stripe#sub_9" }]);
    expect(docClient.sent.some((c) => c instanceof ScanCommand)).toBe(false);
    const passReads = docClient.sent.filter((c) => c instanceof GetCommand && c.input.TableName === "ci-env-passes");
    expect(passReads.map((c) => c.input.Key.pk)).toContain("redemption#a-code#hash-of-user");
  });

  test("a dry run reads and deletes nothing", async () => {
    const docClient = clientWithItems();

    const summary = await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["hash-of-user"],
      confirm: false,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds: async () => ["sub_9"],
      lookupRedemptionCodes: async () => ["a-code"],
    });

    expect(summary.tables.subscriptions).toEqual({ found: 1, action: "delete" });
    expect(docClient.sent.some((c) => [DeleteCommand, PutCommand, UpdateCommand].some((kind) => c instanceof kind))).toBe(false);
  });

  test("a failed lake lookup stops the run before any subscription delete", async () => {
    const docClient = clientWithItems();

    await expect(
      deleteUserData({
        environmentName: "ci",
        hashedSubs: ["hash-of-user"],
        confirm: true,
        jsonOutput: true,
        docClient,
        lookupSubscriptionIds: async () => {
          throw new Error("The lake query FAILED");
        },
      }),
    ).rejects.toThrow("The lake query FAILED");
    expect(docClient.sent.some((c) => c instanceof DeleteCommand && c.input.TableName === "ci-env-subscriptions")).toBe(false);
  });
  test("an account's deletion removes its calendar feed lookup, which sits outside the account's partition", async () => {
    const docClient = recordingClient();
    docClient.send.mockImplementation(async (command) => {
      docClient.sent.push(command);
      if (command.input.KeyConditionExpression && command.input.TableName === "ci-env-due-list") {
        return { Items: [{ hashedSub: "hash-of-user", sk: "feed", tokenHash: "abc" }] };
      }
      return { Items: [] };
    });

    const summary = await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds: async () => [],
      lookupRedemptionCodes: async () => [],
    });

    const deleted = docClient.sent
      .filter((command) => command instanceof DeleteCommand && command.input.TableName === "ci-env-due-list")
      .map((command) => command.input.Key);
    expect(deleted).toEqual([
      { hashedSub: "hash-of-user", sk: "feed" },
      { hashedSub: "feed#abc", sk: "feed" },
    ]);
    expect(summary.tables["due-list"]).toEqual({ found: 2, action: "delete", processed: 2 });
  });

  test("finds a feed lookup only from a feed pointer that holds a token hash", () => {
    expect(
      feedLookupsOf([
        { hashedSub: "h", sk: "feed", tokenHash: "abc" },
        { hashedSub: "h", sk: "feed" },
        { hashedSub: "h", sk: "row#b1#accounts#2026-03-31", tokenHash: "not-a-feed" },
      ]),
    ).toEqual([{ hashedSub: "feed#abc", sk: "feed" }]);
  });

  test("a test-user purge reads nothing from the lake and leaves the passes table alone", async () => {
    let lookups = 0;
    const docClient = recordingClient();
    const lookup = async () => {
      lookups += 1;
      return [];
    };
    await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["a".repeat(64)],
      confirm: true,
      jsonOutput: true,
      docClient,
      testUserPurge: true,
      lookupSubscriptionIds: lookup,
      lookupRedemptionCodes: lookup,
    });
    expect(lookups).toBe(0);
    expect(docClient.sent.map((command) => command.input.TableName)).not.toContain("ci-env-passes");
  });
});

describe("the erasure record", () => {
  function clientWithItems() {
    const sent = [];
    return {
      sent,
      send: vi.fn(async (command) => {
        sent.push(command);
        if (command.input.KeyConditionExpression && command.input.TableName.endsWith("receipts")) return { Items: [RECEIPT] };
        return { Items: [] };
      }),
    };
  }
  const erasureWrites = (docClient) =>
    docClient.sent.filter((command) => command instanceof PutCommand && command.input.TableName === "ci-env-erasures");

  test("a confirmed erasure writes the hashed sub, the time and its expiry, and nothing else, after the deletions", async () => {
    const docClient = clientWithItems();

    const summary = await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds: async () => [],
      lookupRedemptionCodes: async () => [],
    });

    const [write] = erasureWrites(docClient);
    expect(Object.keys(write.input.Item).sort()).toEqual(["erasedAt", "hashedSub", "ttl"]);
    expect(write.input.Item).toMatchObject({ hashedSub: "hash-of-user", erasedAt: summary.tables.erasures.erasedAt });
    expect(write.input.Item.ttl).toBe(Math.floor(Date.parse(write.input.Item.erasedAt) / 1000) + 2600 * 86400);
    expect(docClient.sent.indexOf(write)).toBe(docClient.sent.length - 1);
  });

  test("the erasure's time is when its last deletion finished, so a recovery point taken mid-run counts it as after", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-01T02:59:00.000Z"));
      const docClient = clientWithItems();
      const send = docClient.send.getMockImplementation();
      docClient.send.mockImplementation(async (command) => {
        if (command instanceof DeleteCommand) vi.setSystemTime(new Date("2026-11-01T03:01:00.000Z"));
        return send(command);
      });

      const summary = await deleteUserData({
        environmentName: "ci",
        hashedSubs: ["hash-of-user"],
        confirm: true,
        jsonOutput: true,
        docClient,
        lookupSubscriptionIds: async () => [],
        lookupRedemptionCodes: async () => [],
      });

      const [write] = erasureWrites(docClient);
      expect(summary.timestamp).toBe("2026-11-01T02:59:00.000Z");
      expect(write.input.Item.erasedAt).toBe("2026-11-01T03:01:00.000Z");
      expect(erasuresAfter([write.input.Item], "2026-11-01T03:00:00.000Z")).toEqual(["hash-of-user"]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a dry run, a test-user purge and a restore's second deletion write no erasure record", async () => {
    for (const options of [
      { confirm: false },
      { confirm: true, testUserPurge: true },
      { confirm: true, restoredTable: { source: "ci-env-receipts", target: "ci-env-receipts-restored" } },
    ]) {
      const docClient = clientWithItems();
      await deleteUserData({
        environmentName: "ci",
        hashedSubs: ["hash-of-user"],
        jsonOutput: true,
        docClient,
        lookupSubscriptionIds: async () => [],
        lookupRedemptionCodes: async () => [],
        ...options,
      });
      expect(erasureWrites(docClient)).toEqual([]);
    }
  });

  test("a restore's second deletion works on the restored table alone", async () => {
    const docClient = clientWithItems();
    const lookupSubscriptionIds = vi.fn(async () => []);

    await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds,
      restoredTable: { source: "ci-env-receipts", target: "ci-env-receipts-restored" },
    });

    expect([...new Set(docClient.sent.map((command) => command.input.TableName))]).toEqual(["ci-env-receipts-restored"]);
    expect(lookupSubscriptionIds).not.toHaveBeenCalled();
  });

  test("a restored table the erasure does not cover is left alone and named as not searched", async () => {
    const docClient = clientWithItems();
    const summary = await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds: async () => [],
      restoredTable: { source: "ci-env-commissions", target: "ci-env-commissions-restored" },
    });
    expect(docClient.sent).toEqual([]);
    expect(summary.notSearched).toBe("the erasure does not cover ci-env-commissions");
  });

  test("a restore under the live table's name in an account with no lake skips the subscriptions lookup and says so", async () => {
    const docClient = clientWithItems();
    const lookupSubscriptionIds = vi.fn(async () => ["sub_9"]);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    const summary = await deleteUserData({
      environmentName: "prod",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds,
      lakeExists: async () => false,
      restoredTable: { source: "prod-env-subscriptions", target: "prod-env-subscriptions" },
    });

    expect(lookupSubscriptionIds).not.toHaveBeenCalled();
    expect(summary.tables.subscriptions).toEqual({ found: 0, action: "delete", skipped: "no lake in this account" });
    expect(summary.notSearched).toBe("no lake in this account");
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("subscriptions: skipped, no prod-env-analytics lake"));
    expect(docClient.sent).toEqual([]);
    errors.mockRestore();
  });

  test("a restore under the live table's name scans the copy in the account the caller names, which has no lake", async () => {
    const docClient = restoredSubscriptionsClient();
    const summary = await deleteUserData({
      environmentName: "prod",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lakeExists: async () => false,
      callerAccount: async () => "111111111111",
      restoredTable: { source: "prod-env-subscriptions", target: "prod-env-subscriptions" },
      restoredCopyAccount: "111111111111",
    });
    const deletes = docClient.sent.filter((command) => command instanceof DeleteCommand);
    expect(deletes.map((command) => command.input)).toEqual([{ TableName: "prod-env-subscriptions", Key: { pk: "stripe#sub_1" } }]);
    expect(summary).not.toHaveProperty("notSearched");
  });

  test("a restore under the live passes table's name in an account with no lake, which the caller does not name, is not searched", async () => {
    const docClient = clientWithItems();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const summary = await deleteUserData({
      environmentName: "prod",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lakeExists: async () => false,
      restoredTable: { source: "prod-env-passes", target: "prod-env-passes" },
    });
    expect(docClient.sent).toEqual([]);
    expect(summary.notSearched).toBe("no lake in this account");
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("passes: skipped, no prod-env-analytics lake"));
    errors.mockRestore();
  });

  test("a restore under the live table's name with a lake finds the subscriptions there and never by a scan", async () => {
    const docClient = clientWithItems();
    const summary = await deleteUserData({
      environmentName: "prod",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds: async () => ["sub_9"],
      lakeExists: async () => true,
      restoredTable: { source: "prod-env-subscriptions", target: "prod-env-subscriptions" },
    });
    expect(docClient.sent.map((command) => command.input)).toEqual([{ TableName: "prod-env-subscriptions", Key: { pk: "stripe#sub_9" } }]);
    expect(summary).not.toHaveProperty("notSearched");
  });

  test("a restore's second deletion finds the person's subscription row in the restored copy without the lake and deletes it", async () => {
    const docClient = restoredSubscriptionsClient();
    const lookupSubscriptionIds = vi.fn(async () => []);
    const lakeExists = vi.fn(async () => false);

    const summary = await deleteUserData({
      environmentName: "prod",
      hashedSubs: ["hash-of-user"],
      confirm: true,
      jsonOutput: true,
      docClient,
      lookupSubscriptionIds,
      lakeExists,
      restoredTable: { source: "prod-env-subscriptions", target: "ci-restore-subscriptions" },
    });

    const deletes = docClient.sent.filter((command) => command instanceof DeleteCommand);
    expect(deletes.map((command) => command.input)).toEqual([{ TableName: "ci-restore-subscriptions", Key: { pk: "stripe#sub_1" } }]);
    expect(summary.tables.subscriptions).toEqual({ found: 1, action: "delete", processed: 1 });
    expect(summary).not.toHaveProperty("notSearched");
    expect(lookupSubscriptionIds).not.toHaveBeenCalled();
    expect(lakeExists).not.toHaveBeenCalled();
  });

  test("an erasure, not a restore, never asks whether the lake exists, so a missing lake still stops it", async () => {
    const lakeExists = vi.fn(async () => false);
    await deleteUserData({
      environmentName: "ci",
      hashedSubs: ["hash-of-user"],
      confirm: false,
      jsonOutput: true,
      docClient: clientWithItems(),
      lookupSubscriptionIds: async () => [],
      lookupRedemptionCodes: async () => [],
      lakeExists,
    });
    expect(lakeExists).not.toHaveBeenCalled();
  });

  test("--restored-table takes the source and the restored name", () => {
    expect(parseRestoredTable("prod-env-bundles=prod-env-bundles-restored")).toEqual({
      source: "prod-env-bundles",
      target: "prod-env-bundles-restored",
    });
    expect(() => parseRestoredTable("prod-env-bundles")).toThrow("--restored-table");
  });

  test("the erasure's table list and the subject access export both name the erasure record", () => {
    expect(TABLE_DEFS.find((tableDef) => tableDef.suffix === "erasures")).toEqual({
      suffix: "erasures",
      sortKey: "erasedAt",
      action: "record",
    });
  });
});

describe("computeAllHashedSubs", () => {
  test("a test-user purge reads the salt with its app id in the user agent", async () => {
    saltReads.length = 0;
    delete process.env.AWS_SDK_UA_APP_ID;

    const hashes = await computeAllHashedSubs("sub-1", { testUserPurge: true });

    expect(hashes).toEqual(["current-sub-1", "v1-sub-1"]);
    expect(saltReads).toEqual([TEST_USER_PURGE_APP_ID]);
    delete process.env.AWS_SDK_UA_APP_ID;
  });

  test("a full purge reads the salt with no app id of its own", async () => {
    saltReads.length = 0;
    delete process.env.AWS_SDK_UA_APP_ID;

    await computeAllHashedSubs("sub-1");

    expect(saltReads).toEqual([undefined]);
  });
});
