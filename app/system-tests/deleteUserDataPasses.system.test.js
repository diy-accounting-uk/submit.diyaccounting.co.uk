// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/system-tests/deleteUserDataPasses.system.test.js
//
// The erasure of a person from the passes table and the export of their items there, on dynalite: the
// app's own functions write the items, on a table with issuedBy-index and on a restored copy without it.

import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient, waitUntilTableExists } from "@aws-sdk/client-dynamodb";
import { DeleteCommand, DynamoDBDocumentClient, PutCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { deleteUserData } from "../../scripts/delete-user-data.js";
import { countUserData, exportUserData } from "../../scripts/export-user-data.js";

const LIVE_TABLE = "ci-env-passes";
const RESTORED_COPY = "ci-restore-passes";
const PERSON = "hash-of-person";
const OLDER_PERSON = "older-hash-of-person";
const OTHER = "hash-of-another";
const NOW = "2026-01-02T03:04:05.000Z";

let server;
let client;
let docClient;
let passes;

const waitUntilTableReady = (tableName) =>
  waitUntilTableExists({ client, minDelay: 1, maxDelay: 1, maxWaitTime: 30 }, { TableName: tableName });

async function createCopyWithoutIndex(tableName) {
  await client.send(
    new CreateTableCommand({
      TableName: tableName,
      KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
      AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }],
      BillingMode: "PAY_PER_REQUEST",
    }),
  );
  await waitUntilTableReady(tableName);
}

async function rowsOf(tableName) {
  const { Items } = await docClient.send(new ScanCommand({ TableName: tableName }));
  return new Map(Items.map((item) => [item.pk, item]));
}

/** What the person and another person leave in the passes table. */
async function writeItems(tableName) {
  process.env.PASSES_DYNAMODB_TABLE_NAME = tableName;
  const pass = (code, issuedBy) => ({ pk: `pass#${code}`, code, passTypeId: "day", issuedBy, createdAt: NOW, useCount: 3, maxUses: 3 });
  const redemption = (code, hashedSub, issuedBy) => ({ code, hashedSub, issuedBy, passTypeId: "day", redeemedAt: NOW, limit: 1 });
  await passes.putPass({
    ...pass("by-person", PERSON),
    notes: "For Ann <ann@example.com>, from the club",
    restrictedToEmailHash: "hash-of-anns-email",
    emailHashSecretVersion: "v1",
  });
  await passes.putPass(pass("by-older-person", OLDER_PERSON));
  await passes.putPass(pass("by-other", OTHER));
  await passes.putReferralClaim(PERSON, "by-other", NOW);
  await passes.addRedemption(redemption("by-other", PERSON, OTHER));
  await passes.addRedemption(redemption("by-operator", OLDER_PERSON));
  await passes.putFamilyAffiliate({ hashedSub: PERSON, emailKey: "key-of-person", now: NOW });
  await passes.putAffiliate({ referrerHash: PERSON, tier: "standard", state: "approved", now: NOW });

  await passes.putReferralClaim(OTHER, "by-person", NOW);
  await passes.addRedemption(redemption("by-person", OTHER, PERSON));
  await passes.putFamilyAffiliate({ hashedSub: OTHER, emailKey: "key-of-other", now: NOW });
}

const ITEMS_LEFT = [
  "affiliate#hash-of-person",
  "family#hash-of-another",
  "familyemail#key-of-other",
  "pass#by-older-person",
  "pass#by-other",
  "pass#by-person",
  "redemption#by-person#hash-of-another",
  "referral#hash-of-another",
];

const erase = (tableName, options = {}) =>
  deleteUserData({
    environmentName: "ci",
    hashedSubs: [PERSON, OLDER_PERSON],
    confirm: true,
    jsonOutput: true,
    docClient,
    // The claim's own code is not here: the lake can be behind the table.
    lookupRedemptionCodes: async () => ["by-operator"],
    lookupFamilyEmailKeys: async () => ["key-of-other", "key-of-person", "key-with-no-item"],
    lakeExists: async () => true,
    restoredTable: { source: LIVE_TABLE, target: tableName },
    ...options,
  });

beforeAll(async () => {
  const { default: dynalite } = await import("dynalite");
  server = dynalite({ createTableMs: 0, deleteTableMs: 0 });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", (error) => (error ? reject(error) : resolve())));
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  process.env.AWS_REGION = "eu-west-2";
  process.env.AWS_ACCESS_KEY_ID = "dummy";
  process.env.AWS_SECRET_ACCESS_KEY = "dummy";
  process.env.AWS_ENDPOINT_URL = endpoint;
  process.env.AWS_ENDPOINT_URL_DYNAMODB = endpoint;
  client = new DynamoDBClient({ region: "eu-west-2", endpoint });
  docClient = DynamoDBDocumentClient.from(client);
  const { ensurePassesTableExists } = await import("../bin/dynamodb.js");
  await ensurePassesTableExists(LIVE_TABLE, endpoint);
  await waitUntilTableReady(LIVE_TABLE);
  passes = await import("../data/dynamoDbPassRepository.js");
}, 60_000);

afterAll(() => new Promise((resolve) => server.close(resolve)));

describe("the export of a person's items in the passes table", () => {
  let outputDir;

  beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    outputDir = mkdtempSync(join(tmpdir(), "export-"));
    process.env.OUTPUT_DIR = outputDir;
    for (const pk of (await rowsOf(LIVE_TABLE)).keys()) await docClient.send(new DeleteCommand({ TableName: LIVE_TABLE, Key: { pk } }));
    await writeItems(LIVE_TABLE);
  });

  afterEach(async () => {
    delete process.env.OUTPUT_DIR;
    rmSync(outputDir, { recursive: true, force: true });
    for (const pk of (await rowsOf(LIVE_TABLE)).keys()) await docClient.send(new DeleteCommand({ TableName: LIVE_TABLE, Key: { pk } }));
  });

  // Every table but passes is queried by hashed sub; this account has rows in none of them.
  const passesOnly = () => {
    const sent = [];
    return {
      sent,
      send: async (command) => {
        sent.push(command);
        return command.input.TableName === LIVE_TABLE ? docClient.send(command) : { Items: [], Count: 0 };
      },
    };
  };
  const lookups = {
    lookupRedemptionCodes: async () => ["by-operator"],
    lookupFamilyEmailKeys: async () => ["key-of-other", "key-of-person"],
  };

  it("holds the person's items of every kind, found with no scan, and nothing of another person's", async () => {
    const client = passesOnly();

    const file = await exportUserData("ci", [PERSON, OLDER_PERSON], { docClient: client, ...lookups });

    const text = readFileSync(file, "utf8");
    const items = new Map(JSON.parse(text).data.passes.map((item) => [item.pk, item]));
    expect([...items.keys()].sort()).toEqual([
      "affiliate#hash-of-person",
      "family#hash-of-person",
      "familyemail#key-of-person",
      "pass#by-older-person",
      "pass#by-person",
      "redemption#by-operator#older-hash-of-person",
      "redemption#by-other#hash-of-person",
      "referral#hash-of-person",
    ]);
    expect(items.get("pass#by-person")).toMatchObject({
      issuedBy: PERSON,
      useCount: 3,
      notes: "For Ann <[email address removed]>, from the club",
    });
    expect(items.get("redemption#by-other#hash-of-person")).toMatchObject({ redeemedBy: PERSON, redeemedAt: NOW });
    expect(items.get("familyemail#key-of-person").hashedSub).toBe(PERSON);
    for (const anothers of [OTHER, "ann@example.com", "hash-of-anns-email", "key-of-other"]) expect(text).not.toContain(anothers);
    expect(client.sent.some((command) => command instanceof ScanCommand)).toBe(false);
  });

  it("counts the same items in a dry run and writes no file", async () => {
    expect(await countUserData("ci", [PERSON, OLDER_PERSON], { docClient: passesOnly(), ...lookups })).toBe(8);
    expect(readdirSync(outputDir)).toEqual([]);
  });

  it("holds none for a person with nothing in the passes table", async () => {
    const file = await exportUserData("ci", ["hash-of-nobody"], {
      docClient: passesOnly(),
      ...lookups,
      lookupRedemptionCodes: async () => [],
    });
    expect(JSON.parse(readFileSync(file, "utf8")).data.passes).toEqual([]);
  });
});

describe("the erasure of a person from the passes table", () => {
  beforeEach(() => vi.spyOn(console, "log").mockImplementation(() => {}));

  it("erases from a live table by the lake, the index and the keys, with no scan", async () => {
    await writeItems(LIVE_TABLE);
    const send = vi.spyOn(docClient, "send");

    const summary = await erase(LIVE_TABLE);

    expect(send.mock.calls.some(([command]) => command instanceof ScanCommand)).toBe(false);
    send.mockRestore();
    const left = await rowsOf(LIVE_TABLE);
    expect([...left.keys()].sort()).toEqual(ITEMS_LEFT);
    expect(left.get("pass#by-person")).toMatchObject({ useCount: 3, maxUses: 3 });
    expect(left.get("pass#by-person")).not.toHaveProperty("issuedBy");
    expect(left.get("pass#by-older-person")).not.toHaveProperty("issuedBy");
    expect(left.get("pass#by-other").issuedBy).toBe(OTHER);
    expect(summary.tables.passes).toEqual({ found: 8, action: "delete", toDelete: 5, toUnlink: 2, retained: 1, processed: 7 });
    expect(summary.totals).toEqual({ deleted: 5, anonymized: 0, unlinked: 2, retained: 1 });
  });

  it("erases the same items from a restored copy by a scan, with no index, lake or email list", async () => {
    await createCopyWithoutIndex(RESTORED_COPY);
    await writeItems(RESTORED_COPY);
    const notAsked = async () => {
      throw new Error("not asked");
    };

    const summary = await erase(RESTORED_COPY, {
      lookupRedemptionCodes: notAsked,
      lookupFamilyEmailKeys: notAsked,
      lakeExists: notAsked,
    });

    const left = await rowsOf(RESTORED_COPY);
    expect([...left.keys()].sort()).toEqual(ITEMS_LEFT);
    expect(left.get("pass#by-person")).not.toHaveProperty("issuedBy");
    expect(summary.totals).toEqual({ deleted: 5, anonymized: 0, unlinked: 2, retained: 1 });
    expect(summary).not.toHaveProperty("notSearched");
    await client.send(new DeleteTableCommand({ TableName: RESTORED_COPY }));
  });

  it("finds nothing more on a second run, except the affiliate item it retains", async () => {
    const summary = await erase(LIVE_TABLE);
    expect(summary.tables.passes).toEqual({ found: 1, action: "delete", toDelete: 0, toUnlink: 0, retained: 1, processed: 0 });
  });

  it("changes nothing in a dry run, and says when a family marker's email is not on the family list", async () => {
    await docClient.send(new PutCommand({ TableName: LIVE_TABLE, Item: { pk: `family#${PERSON}`, markedAt: NOW } }));
    const before = await rowsOf(LIVE_TABLE);

    const summary = await erase(LIVE_TABLE, { confirm: false });

    expect(summary.tables.passes).toMatchObject({ toDelete: 1, familyEmailNotFound: true });
    expect(await rowsOf(LIVE_TABLE)).toEqual(before);
  });
});
