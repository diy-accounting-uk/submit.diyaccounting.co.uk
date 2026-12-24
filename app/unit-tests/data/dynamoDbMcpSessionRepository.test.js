// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/data/dynamoDbMcpSessionRepository.test.js

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const sent = vi.hoisted(() => []);
vi.mock("@app/lib/dynamoDbClient.js", () => {
  class Command {
    constructor(input) {
      this.input = input;
    }
  }
  const module = { UpdateCommand: class UpdateCommand extends Command {}, GetCommand: class GetCommand extends Command {} };
  return {
    getResourceName: () => "test-mcp-sessions",
    executeDynamoDbCommand: async (build) => {
      sent.push(build(module));
      return {};
    },
  };
});

const { countAnonymousMcpCall, getMcpSession } = await import("@app/data/dynamoDbMcpSessionRepository.js");

describe("the counter of MCP tool calls with no sign-in", () => {
  beforeEach(() => {
    sent.length = 0;
    vi.useFakeTimers({ now: new Date("2026-12-24T23:59:59.000Z"), toFake: ["Date"] });
  });
  afterEach(() => vi.useRealTimers());

  test("adds one to the item of the UTC day, tool, client and outcome, which expires after 35 days", async () => {
    await countAnonymousMcpCall({ tool: "mtd_start_date", client: "claude", outcome: "answered" });

    const [{ input }] = sent;
    expect(input.Key).toEqual({ sessionId: "anon#2026-12-24#mtd_start_date#claude#answered" });
    expect(input.UpdateExpression).toMatch(/ ADD calls :one$/);
    expect(input.ExpressionAttributeValues).toEqual({
      ":day": "2026-12-24",
      ":tool": "mtd_start_date",
      ":client": "claude",
      ":outcome": "answered",
      ":ttl": Math.floor(Date.parse("2026-12-24T23:59:59.000Z") / 1000) + 35 * 86400,
      ":one": 1,
    });
  });

  test("is never read as a session", async () => {
    expect(await getMcpSession("anon#2026-12-24#mtd_start_date#claude#answered")).toBeNull();
    expect(await getMcpSession("book:hashed-sub")).toBeNull();
    expect(sent).toEqual([]);
  });
});
