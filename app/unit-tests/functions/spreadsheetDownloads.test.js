// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The spreadsheet downloads routes: GET, POST and DELETE under /api/v1/spreadsheets/downloads read and
// change a list on the settings item in the caller's partition of the bundles table, for a caller whose
// bundles reach the download-spreadsheets activity.

import { describe, test, beforeEach, expect, vi } from "vitest";
import { buildLambdaEvent, buildJwtAuthorizerContext } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody } from "@app/test-helpers/mockHelpers.js";
import {
  mockSend,
  mockLibDynamoDb,
  mockClientDynamoDb,
  MockQueryCommand,
  MockPutCommand,
  MockGetCommand,
  MockUpdateCommand,
} from "@app/test-helpers/dynamoDbMock.js";

vi.mock("@aws-sdk/lib-dynamodb", () => mockLibDynamoDb);
vi.mock("@aws-sdk/client-dynamodb", () => mockClientDynamoDb);

import { ingestHandler } from "@app/functions/account/spreadsheetDownloads.js";
import { ACCOUNT_SETTINGS_ITEM_ID } from "@app/data/dynamoDbBundleRepository.js";
import { downloadIdOf, SPREADSHEET_DOWNLOADS_CAP } from "@app/lib/spreadsheetDownloads.js";
import { initializeSalt } from "@app/services/subHasher.js";

const PACKAGE = {
  kind: "package",
  url: "https://ci-spreadsheets.diyaccounting.co.uk/zips/company-accounts-2025-2026.zip",
  name: "Company Accounts 2025-26",
};
const GENERATED = { kind: "generated", companyNumber: "SC123456", yearEnd: "2026-03-31" };

const conditionFailure = () => Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" });

function event(method, { body, downloadId } = {}) {
  const path = downloadId ? `/api/v1/spreadsheets/downloads/${downloadId}` : "/api/v1/spreadsheets/downloads";
  return buildLambdaEvent({
    method,
    path,
    body,
    pathParameters: downloadId ? { downloadId } : undefined,
    authorizer: buildJwtAuthorizerContext("downloads-user"),
  });
}

// The settings item, with the list's update expressions applied as DynamoDB applies them: the
// empty map when there is none, one download set under its id, or one download removed.
function applyUpdate(item, input) {
  if (!item?.settings) throw conditionFailure();
  const names = input.ExpressionAttributeNames;
  const values = input.ExpressionAttributeValues;
  const expression = input.UpdateExpression;
  if (expression.startsWith("SET #settings.#downloads = if_not_exists")) {
    item.settings.spreadsheetDownloads ??= {};
  } else if (expression.startsWith("SET #settings.#downloads.#id")) {
    const byId = item.settings.spreadsheetDownloads;
    if (!byId || names["#id"] in byId || Object.keys(byId).length >= values[":cap"]) throw conditionFailure();
    byId[names["#id"]] = values[":download"];
  } else if (expression.startsWith("REMOVE #settings.#downloads.#id")) {
    const byId = item.settings.spreadsheetDownloads;
    if (!byId || !(names["#id"] in byId)) throw conditionFailure();
    delete byId[names["#id"]];
  } else {
    throw new Error(`Unexpected update: ${expression}`);
  }
  return { Attributes: item };
}

describe("spreadsheet downloads routes", () => {
  let storedItem;
  let heldBundles;

  beforeEach(async () => {
    Object.assign(process.env, setupTestEnv());
    await initializeSalt();
    storedItem = undefined;
    heldBundles = [{ bundleId: "resident-pro", expiry: "2099-01-01T00:00:00.000Z" }];
    vi.resetAllMocks();
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockGetCommand) {
        return cmd.input.Key.bundleId === ACCOUNT_SETTINGS_ITEM_ID && storedItem ? { Item: structuredClone(storedItem) } : {};
      }
      if (cmd instanceof MockPutCommand) {
        if (cmd.input.ConditionExpression && storedItem) throw conditionFailure();
        storedItem = structuredClone(cmd.input.Item);
        return {};
      }
      if (cmd instanceof MockUpdateCommand) return structuredClone(applyUpdate(storedItem, cmd.input));
      if (cmd instanceof MockQueryCommand) {
        const items = [...heldBundles, ...(storedItem ? [storedItem] : [])].map((item) => structuredClone(item));
        return { Items: items, Count: items.length };
      }
      return {};
    });
  });

  test("POST adds a site package with its zip's address, and GET answers it", async () => {
    const posted = await ingestHandler(event("POST", { body: PACKAGE }));

    expect(posted.statusCode).toBe(200);
    const { status, download } = parseResponseBody(posted);
    expect(status).toBe("added");
    expect(download).toMatchObject({ ...PACKAGE, id: downloadIdOf(PACKAGE) });
    expect(download.downloadedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Object.values(storedItem.settings.spreadsheetDownloads)).toEqual([download]);

    const read = await ingestHandler(event("GET"));
    expect(read.statusCode).toBe(200);
    expect(parseResponseBody(read).downloads).toEqual([download]);
  });

  test("POST of a generated package keeps only its company number and year end, and GET answers the newest first", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T09:00:00.000Z"));
    await ingestHandler(event("POST", { body: PACKAGE }));
    vi.setSystemTime(new Date("2026-12-01T09:05:00.000Z"));
    const posted = await ingestHandler(event("POST", { body: { ...GENERATED, name: "dropped" } }));
    vi.useRealTimers();

    const { download, downloads } = parseResponseBody(posted);
    expect(Object.keys(download).sort()).toEqual(["companyNumber", "downloadedAt", "id", "kind", "yearEnd"]);
    expect(downloads.map((entry) => entry.kind)).toEqual(["generated", "package"]);
    const read = await ingestHandler(event("GET"));
    expect(parseResponseBody(read).downloads.map((entry) => entry.kind)).toEqual(["generated", "package"]);
  });

  test("POST of a package the list holds already leaves the list as it is", async () => {
    await ingestHandler(event("POST", { body: GENERATED }));
    const again = await ingestHandler(event("POST", { body: GENERATED }));

    expect(again.statusCode).toBe(200);
    expect(parseResponseBody(again).status).toBe("unchanged");
    expect(Object.keys(storedItem.settings.spreadsheetDownloads)).toHaveLength(1);
  });

  test("POST answers 409 when the list is full", async () => {
    const full = Array.from({ length: SPREADSHEET_DOWNLOADS_CAP }, (_, index) => {
      const entry = { kind: "generated", companyNumber: `SC${String(index).padStart(6, "0")}`, yearEnd: "2026-03-31" };
      return { id: downloadIdOf(entry), ...entry, downloadedAt: "2026-12-01T00:00:00.000Z" };
    });
    storedItem = {
      bundleId: ACCOUNT_SETTINGS_ITEM_ID,
      settings: { spreadsheetDownloads: Object.fromEntries(full.map((entry) => [entry.id, entry])) },
    };

    const posted = await ingestHandler(event("POST", { body: PACKAGE }));

    expect(posted.statusCode).toBe(409);
    expect(parseResponseBody(posted).reason).toBe("downloads_list_full");
    expect(Object.keys(storedItem.settings.spreadsheetDownloads)).toHaveLength(SPREADSHEET_DOWNLOADS_CAP);
  });

  test.each([
    ["a zip on another host", { ...PACKAGE, url: "https://example.com/zips/company-accounts.zip" }],
    ["an address that is not a zip", { ...PACKAGE, url: "https://ci-spreadsheets.diyaccounting.co.uk/index.html" }],
    [
      "a zip address with a user name and password",
      { ...PACKAGE, url: "https://user:secret@ci-spreadsheets.diyaccounting.co.uk/zips/company-accounts.zip" },
    ],
    ["a zip address on another port", { ...PACKAGE, url: "https://ci-spreadsheets.diyaccounting.co.uk:8443/zips/company-accounts.zip" }],
    ["a package with no name", { kind: "package", url: PACKAGE.url }],
    ["a company number of 6 characters", { ...GENERATED, companyNumber: "123456" }],
    ["a year end that is not a day", { ...GENERATED, yearEnd: "2026-02-30" }],
    ["no kind", { url: PACKAGE.url }],
  ])("POST refuses %s with 400 and writes nothing", async (_, body) => {
    const posted = await ingestHandler(event("POST", { body }));

    expect(posted.statusCode).toBe(400);
    expect(storedItem).toBeUndefined();
  });

  test("DELETE removes the download with that id and answers the rest", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T09:00:00.000Z"));
    await ingestHandler(event("POST", { body: PACKAGE }));
    vi.setSystemTime(new Date("2026-12-01T09:05:00.000Z"));
    await ingestHandler(event("POST", { body: GENERATED }));
    vi.useRealTimers();

    const deleted = await ingestHandler(event("DELETE", { downloadId: downloadIdOf(PACKAGE) }));

    expect(deleted.statusCode).toBe(200);
    expect(parseResponseBody(deleted).downloads.map((entry) => entry.kind)).toEqual(["generated"]);
    expect(Object.values(storedItem.settings.spreadsheetDownloads).map((entry) => entry.kind)).toEqual(["generated"]);
  });

  test("DELETE of an id the list does not hold answers 404, and a malformed id 400", async () => {
    await ingestHandler(event("POST", { body: GENERATED }));

    expect((await ingestHandler(event("DELETE", { downloadId: "0123456789abcdef" }))).statusCode).toBe(404);
    expect((await ingestHandler(event("DELETE", { downloadId: "not-an-id" }))).statusCode).toBe(400);
    expect(Object.keys(storedItem.settings.spreadsheetDownloads)).toHaveLength(1);
  });

  test("each route refuses with 403 a caller whose bundles do not reach the activity, and reads or writes nothing", async () => {
    heldBundles = [{ bundleId: "resident-vat", expiry: "2099-01-01T00:00:00.000Z" }];

    expect((await ingestHandler(event("GET"))).statusCode).toBe(403);
    expect((await ingestHandler(event("POST", { body: PACKAGE }))).statusCode).toBe(403);
    expect((await ingestHandler(event("DELETE", { downloadId: downloadIdOf(PACKAGE) }))).statusCode).toBe(403);
    expect(storedItem).toBeUndefined();
  });

  test.each(["resident-tax-agent", "resident-pro-comp"])("a caller holding %s reaches the list through resident-pro", async (bundleId) => {
    heldBundles = [{ bundleId, expiry: "2099-01-01T00:00:00.000Z" }];

    expect((await ingestHandler(event("POST", { body: PACKAGE }))).statusCode).toBe(200);
  });

  test("each route answers 401 with no signed-in caller", async () => {
    const unsigned = buildLambdaEvent({ method: "GET", path: "/api/v1/spreadsheets/downloads", authorizer: {} });

    expect((await ingestHandler(unsigned)).statusCode).toBe(401);
  });
});
