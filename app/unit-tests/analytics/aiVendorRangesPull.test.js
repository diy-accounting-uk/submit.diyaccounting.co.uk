// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "fs";
import { gunzipSync, gzipSync } from "zlib";

const mockS3Send = vi.fn();
vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class {
    send(...args) {
      return mockS3Send(...args);
    }
  },
  GetObjectCommand: class {
    constructor(input) {
      this.input = input;
      this.kind = "get";
    }
  },
  PutObjectCommand: class {
    constructor(input) {
      this.input = input;
      this.kind = "put";
    }
  },
}));

const { handler, normaliseCidrs, parseAnthropicOutboundMarkdown, parsePrefixesJson, refreshRows, RANGES_KEY, SOURCES } =
  await import("../../functions/analytics/aiVendorRangesPull.js");

const ANTHROPIC_URL = "https://platform.claude.com/docs/en/api/ip-addresses.md";
const ANTHROPIC_PAGE = ["## Outbound IP addresses", "### IPv4", "`203.0.113.0/24`"].join("\n");

function prefixesBody(...cidrs) {
  return JSON.stringify({ prefixes: cidrs.map((cidr) => (cidr.includes(":") ? { ipv6Prefix: cidr } : { ipv4Prefix: cidr })) });
}

function ndjsonGzip(rows) {
  return gzipSync(rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
}

function rowsOf(body) {
  return gunzipSync(body)
    .toString("utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

describe("the vendors' list parsers", () => {
  test("parses the prefixes list of IPv4 and IPv6 ranges", () => {
    expect(parsePrefixesJson(prefixesBody("192.0.2.0/24", "2001:db8::/32"))).toEqual(["192.0.2.0/24", "2001:db8::/32"]);
  });

  test("reads only the outbound addresses from the Anthropic page", () => {
    const text = [
      "## Inbound IP addresses",
      "`10.0.0.0/23`",
      "## Outbound IP addresses",
      "### IPv4",
      "`203.0.113.0/24`",
      "### Phased out IP addresses",
      "```text",
      "198.51.100.7/32",
      "```",
    ].join("\n");
    expect(parseAnthropicOutboundMarkdown(text)).toEqual(["203.0.113.0/24"]);
  });

  test("reads the outbound addresses from the fenced blocks of the Anthropic page as it reads now", () => {
    const page = readFileSync(new URL("./fixtures/anthropic-ip-addresses.md", import.meta.url), "utf-8");
    expect(normaliseCidrs(parseAnthropicOutboundMarkdown(page))).toEqual(["153.61.208.0/20", "160.79.104.0/21"]);
  });

  test("reads outbound IPv6 ranges in a fence and stops at the phased-out heading", () => {
    const text = [
      "## Outbound IP addresses",
      "### IPv4",
      "```text wrap",
      "203.0.113.0/24",
      "```",
      "### IPv6",
      "```text wrap",
      "2001:db8::/32",
      "```",
      "### Phased-out IP addresses",
      "```text wrap",
      "198.51.100.7/32",
      "```",
    ].join("\n");
    expect(parseAnthropicOutboundMarkdown(text)).toEqual(["203.0.113.0/24", "2001:db8::/32"]);
  });

  test("answers no ranges for an outbound section that lists none, which the run reports as a failure", async () => {
    const text = ["## Outbound IP addresses", "Nothing here yet.", "## Inbound IP addresses", "```text", "10.0.0.0/23", "```"].join("\n");
    expect(parseAnthropicOutboundMarkdown(text)).toEqual([]);
    const { failures } = await refreshRows(
      [{ agents: ["Claude"], url: ANTHROPIC_URL, format: "anthropic-outbound-markdown" }],
      async () => text,
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(failures).toEqual([{ source: ANTHROPIC_URL, error: "returned no ranges" }]);
  });

  test("rejects text that is not a range", () => {
    expect(() => normaliseCidrs(["not-a-range"])).toThrow(/not a CIDR/);
  });

  test("rejects a range whose address or prefix length Athena could not read", () => {
    for (const bad of ["999.0.2.0/24", "192.0.2/24", "192.0.2.0/33", "2001:db8:::1/32", ":::/32", "2001:db8::/129", "192.0.2.0"]) {
      expect(() => normaliseCidrs([bad]), bad).toThrow(/not a CIDR/);
    }
  });

  test("keeps valid IPv4 and IPv6 ranges, lower-cased, sorted and without repeats", () => {
    expect(normaliseCidrs(["2001:DB8::/32", "192.0.2.0/24", "2001:db8::/32"])).toEqual(["192.0.2.0/24", "2001:db8::/32"]);
  });
});

describe("refreshRows", () => {
  const sources = [
    { agents: ["A", "B"], url: "https://a.example/ranges.json", format: "prefixes-json" },
    { agents: ["C"], url: "https://c.example/ranges.json", format: "prefixes-json" },
  ];

  test("writes one row per agent and range of each source, stamped with the run's time", async () => {
    const { rows, failures } = await refreshRows(sources, async () => prefixesBody("192.0.2.0/24"), [], "2026-12-06T01:50:00.000Z");
    expect(failures).toEqual([]);
    expect(rows).toEqual([
      { agent: "A", cidr: "192.0.2.0/24", source: sources[0].url, fetched_at: "2026-12-06T01:50:00.000Z" },
      { agent: "B", cidr: "192.0.2.0/24", source: sources[0].url, fetched_at: "2026-12-06T01:50:00.000Z" },
      { agent: "C", cidr: "192.0.2.0/24", source: sources[1].url, fetched_at: "2026-12-06T01:50:00.000Z" },
    ]);
  });

  test("a source that fails keeps its last good rows and is named among the failures", async () => {
    const previous = [
      { agent: "A", cidr: "198.51.100.0/24", source: sources[0].url, fetched_at: "2026-12-05T01:50:00.000Z" },
      { agent: "C", cidr: "203.0.113.0/24", source: sources[1].url, fetched_at: "2026-12-05T01:50:00.000Z" },
    ];
    const fetchText = async (url) => {
      if (url === sources[1].url) throw new Error("returned 503");
      return prefixesBody("192.0.2.0/24");
    };
    const { rows, failures } = await refreshRows(sources, fetchText, previous, "2026-12-06T01:50:00.000Z");
    expect(failures).toEqual([{ source: sources[1].url, error: "returned 503" }]);
    expect(rows.filter((row) => row.source === sources[1].url)).toEqual([previous[1]]);
    expect(rows.filter((row) => row.source === sources[0].url).map((row) => row.cidr)).toEqual(["192.0.2.0/24", "192.0.2.0/24"]);
  });

  test("a list that returns no ranges counts as a failure", async () => {
    const { rows, failures } = await refreshRows([sources[1]], async () => prefixesBody(), [], "2026-12-06T01:50:00.000Z");
    expect(rows).toEqual([]);
    expect(failures).toEqual([{ source: sources[1].url, error: "returned no ranges" }]);
  });
});

describe("aiVendorRangesPull handler", () => {
  beforeEach(() => {
    mockS3Send.mockReset();
    process.env.ANALYTICS_LAKE_BUCKET_NAME = "lake";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(failing = new Set()) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (failing.has(url)) return new Response("unavailable", { status: 503 });
        return new Response(url === ANTHROPIC_URL ? ANTHROPIC_PAGE : prefixesBody("192.0.2.0/24"), { status: 200 });
      }),
    );
  }

  test("on a first run, with no object yet, writes every vendor's ranges as one object", async () => {
    stubFetch();
    mockS3Send.mockImplementation(async (command) => {
      if (command.kind === "get") throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
      return {};
    });

    const result = await handler();

    const put = mockS3Send.mock.calls.map(([command]) => command).find((command) => command.kind === "put");
    expect(put.input).toMatchObject({ Bucket: "lake", Key: RANGES_KEY, ContentEncoding: "gzip" });
    const rows = rowsOf(put.input.Body);
    expect(new Set(rows.map((row) => row.agent))).toEqual(new Set(SOURCES.flatMap((source) => source.agents)));
    expect(rows.find((row) => row.source === ANTHROPIC_URL).cidr).toBe("203.0.113.0/24");
    expect(result).toEqual({ rows: rows.length, failures: 0 });
  });

  test("writes the failed vendor's last good rows, then throws naming the vendor", async () => {
    const failedUrl = SOURCES[0].url;
    stubFetch(new Set([failedUrl]));
    const kept = { agent: "ChatGPT-User", cidr: "198.51.100.0/24", source: failedUrl, fetched_at: "2026-12-05T01:50:00.000Z" };
    mockS3Send.mockImplementation(async (command) => {
      if (command.kind === "get") return { Body: { transformToByteArray: async () => ndjsonGzip([kept]) } };
      return {};
    });

    await expect(handler()).rejects.toThrow(failedUrl);

    const put = mockS3Send.mock.calls.map(([command]) => command).find((command) => command.kind === "put");
    const rows = rowsOf(put.input.Body);
    expect(rows.filter((row) => row.source === failedUrl)).toEqual([kept]);
    expect(rows.some((row) => row.source === SOURCES[1].url)).toBe(true);
  });

  test("writes nothing when every vendor fails on a first run", async () => {
    stubFetch(new Set(SOURCES.map((source) => source.url)));
    mockS3Send.mockImplementation(async (command) => {
      if (command.kind === "get") throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
      return {};
    });

    await expect(handler()).rejects.toThrow(/AI vendor ranges/);
    expect(mockS3Send.mock.calls.some(([command]) => command.kind === "put")).toBe(false);
  });
});
