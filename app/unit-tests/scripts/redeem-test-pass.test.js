// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/redeem-test-pass.test.js

import { describe, test, expect, vi, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import { parse as parseTOML } from "@iarna/toml";
import { PutItemCommand } from "@aws-sdk/client-dynamodb";
import { unmarshall } from "@aws-sdk/util-dynamodb";

import { buildPassRecord } from "../../services/passService.js";
import {
  TEST_PASS_TYPES,
  apiBaseUrl,
  buildTestPassRecord,
  main,
  passesTableName,
  putTestPass,
  redeemPassCode,
} from "../../../scripts/redeem-test-pass.js";

const projectRoot = path.resolve(import.meta.dirname, "../../..");

function jsonResponse(status, body) {
  return { status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body) };
}

describe("TEST_PASS_TYPES", () => {
  test("copies every test pass type of submit.passes.toml", () => {
    const config = parseTOML(fs.readFileSync(path.join(projectRoot, "submit.passes.toml"), "utf-8"));
    const fromToml = Object.fromEntries(
      config.passTypes
        .filter((passType) => passType.test === true)
        .map((passType) => [
          passType.id,
          { bundleId: passType.bundleId, validityPeriod: passType.defaultValidityPeriod, maxUses: passType.defaultMaxUses },
        ]),
    );
    expect(TEST_PASS_TYPES).toEqual(fromToml);
  });
});

describe("buildTestPassRecord", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each(Object.keys(TEST_PASS_TYPES))("writes the record passService.buildPassRecord writes for %s", (passTypeId) => {
    vi.useFakeTimers();
    const now = new Date("2026-12-14T15:30:00.000Z");
    vi.setSystemTime(now);
    const passType = TEST_PASS_TYPES[passTypeId];

    const expected = buildPassRecord({
      passTypeId,
      bundleId: passType.bundleId,
      validityPeriod: passType.validityPeriod,
      maxUses: passType.maxUses,
      testPass: true,
      actor: "test-user",
      createdBy: "redeem-test-pass#lane",
    });
    const record = buildTestPassRecord({ passTypeId, createdBy: "redeem-test-pass#lane" }, now, expected.code);

    expect(record).toEqual(expected);
  });

  test("draws a four-word code and keys the record by it", () => {
    const record = buildTestPassRecord({ passTypeId: "resident-pro-test-pass", createdBy: "x" });
    expect(record.code.split("-")).toHaveLength(4);
    expect(record.pk).toBe(`pass#${record.code}`);
  });

  test("refuses a pass type that is not a test pass", () => {
    expect(() => buildTestPassRecord({ passTypeId: "resident-pro-pass", createdBy: "x" })).toThrow(/Not a test pass type/);
  });
});

describe("putTestPass", () => {
  test("puts the record on the environment's passes table only when its key is new", async () => {
    const client = { send: vi.fn().mockResolvedValue({}) };
    const record = buildTestPassRecord({ passTypeId: "resident-pro-test-pass", createdBy: "x" });

    await putTestPass(client, passesTableName("prod"), record);

    const command = client.send.mock.calls[0][0];
    expect(command).toBeInstanceOf(PutItemCommand);
    expect(command.input.TableName).toBe("prod-env-passes");
    expect(command.input.ConditionExpression).toBe("attribute_not_exists(pk)");
    expect(unmarshall(command.input.Item)).toEqual(record);
  });
});

describe("apiBaseUrl", () => {
  test("names prod's apex and another environment's own host", () => {
    expect(apiBaseUrl("prod")).toBe("https://submit.diyaccounting.co.uk/api/v1");
    expect(apiBaseUrl("ci")).toBe("https://ci-submit.diyaccounting.co.uk/api/v1");
  });
});

describe("redeemPassCode", () => {
  test("posts the code with the ID token and returns the grant", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { redeemed: true, bundleId: "resident-pro", expiry: null }));

    const result = await redeemPassCode("https://api.example/api/v1", "id-token", "a-b-c-d", "resident-pro", fetchImpl);

    expect(result.redeemed).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.example/api/v1/pass");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer id-token");
    expect(JSON.parse(init.body)).toEqual({ code: "a-b-c-d" });
  });

  test("throws with Submit's reason when the redemption is refused", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(409, { message: "already holds", error: { reason: "already_held" } }));

    await expect(redeemPassCode("https://api.example/api/v1", "t", "c", "resident-pro", fetchImpl)).rejects.toThrow(
      /answered 409: already holds .*already_held/,
    );
  });

  test("throws when Submit answers 200 but grants nothing", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { redeemed: false, reason: "expired" }));

    await expect(redeemPassCode("https://api.example/api/v1", "t", "c", "resident-pro", fetchImpl)).rejects.toThrow(
      /did not grant resident-pro/,
    );
  });

  test("throws when the answer is not JSON", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ status: 502, ok: false, text: async () => "<html>Bad gateway</html>" });

    await expect(redeemPassCode("https://api.example/api/v1", "t", "c", "resident-pro", fetchImpl)).rejects.toThrow(/not JSON/);
  });
});

describe("main", () => {
  test("refuses to run without the environment, lane, pass type and password", async () => {
    await expect(main(["prod", "spreadsheetsBehaviour", "resident-pro-test-pass"], {})).rejects.toThrow(/Usage/);
    await expect(main(["prod", "spreadsheetsBehaviour"], { TEST_AUTH_PASSWORD: "p" })).rejects.toThrow(/Usage/);
  });

  test("refuses a pass type that is not a test pass before it writes anything", async () => {
    await expect(main(["prod", "spreadsheetsBehaviour", "resident-pro-pass"], { TEST_AUTH_PASSWORD: "p" })).rejects.toThrow(
      /Not a test pass type/,
    );
  });
});
