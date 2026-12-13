// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { gunzipSync } from "zlib";

const mockS3Send = vi.fn();
vi.mock("@aws-sdk/client-s3", () => {
  const command = (name) =>
    class {
      constructor(input) {
        this.input = input;
        this.name = name;
      }
    };
  return {
    S3Client: class {
      send(...args) {
        return mockS3Send(...args);
      }
    },
    PutObjectCommand: command("PutObject"),
    HeadObjectCommand: command("HeadObject"),
  };
});

const {
  handler,
  callerClassOf,
  referrerClassOf,
  fileNameOf,
  downloadRows,
  readWindow,
  objectKey,
  HISTORY_MARKER_KEY,
  HISTORY_START_DAY,
  DOWNLOADS_QUERY,
  QUERY_ROW_LIMIT,
} = await import("../../functions/analytics/spreadsheetsDownloadsPull.js");

const COMPANY_ZIP = "/zips/GB%20Accounts%20Company%202026-03-31%20(Mar26)%20Excel%202007.zip";
const CHROME =
  "Mozilla/5.0%20(Windows%20NT%2010.0;%20Win64;%20x64)%20AppleWebKit/537.36%20(KHTML,%20like%20Gecko)%20Chrome/131.0%20Safari/537.36";

// A fake Logs client: StartQuery answers an id, GetQueryResults answers the given rows as fields.
function fakeLogs(rows, { status = "Complete" } = {}) {
  const sent = [];
  return {
    sent,
    send: async (command) => {
      sent.push(command);
      if (command.constructor.name === "StartQueryCommand") return { queryId: "q-1" };
      return {
        status,
        results: rows.map((row) => Object.entries(row).map(([field, value]) => ({ field, value: String(value) }))),
      };
    },
  };
}

const putsOf = () => mockS3Send.mock.calls.map(([command]) => command).filter((command) => command.name === "PutObject");

describe("spreadsheetsDownloadsPull", () => {
  beforeEach(() => {
    mockS3Send.mockReset();
    process.env.ANALYTICS_LAKE_BUCKET_NAME = "lake";
    process.env.SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN = "arn:aws:iam::064390746177:role/spreadsheets-downloads-log-read";
    process.env.SPREADSHEETS_DOWNLOADS_LOG_GROUP = "distribution-prod-spreadsheets-logs";
    process.env.SPREADSHEETS_DOWNLOADS_LOG_REGION = "us-east-1";
  });

  afterEach(() => {
    delete process.env.SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN;
    delete process.env.SPREADSHEETS_DOWNLOADS_LOG_GROUP;
    delete process.env.SPREADSHEETS_DOWNLOADS_LOG_REGION;
  });

  test("a browser's agent is browser; a crawler, a script, a test run and a blank agent are automated", () => {
    expect(callerClassOf(CHROME)).toBe("browser");
    expect(callerClassOf("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe("automated");
    expect(callerClassOf("curl/8.4.0")).toBe("automated");
    expect(callerClassOf("python-requests/2.31")).toBe("automated");
    expect(callerClassOf("Mozilla/5.0 HeadlessChrome/131.0 DIYAccountingProbe")).toBe("automated");
    expect(callerClassOf("-")).toBe("automated");
    expect(callerClassOf(undefined)).toBe("automated");
  });

  test("a download a Submit page linked to is referrer class submit; any other referer is other", () => {
    expect(referrerClassOf("https://submit.diyaccounting.co.uk/bundles.html")).toBe("submit");
    expect(referrerClassOf("https%3A%2F%2Fsubmit.diyaccounting.co.uk%2Fbundles.html")).toBe("submit");
    expect(referrerClassOf("https://spreadsheets.diyaccounting.co.uk/download.html")).toBe("other");
    expect(referrerClassOf("-")).toBe("other");
  });

  test("the file name is the decoded path after /zips/", () => {
    expect(fileNameOf(COMPANY_ZIP)).toBe("GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip");
  });

  test("the query asks for successful GET requests under /zips/ by day, path, agent and referer", () => {
    expect(DOWNLOADS_QUERY).toContain('method = "GET"');
    expect(DOWNLOADS_QUERY).toContain("uri like /^\\/zips\\//");
    expect(DOWNLOADS_QUERY).toContain("stats count(*) as downloads by bin(1d) as day, uri, agent, referer");
    expect(DOWNLOADS_QUERY).toContain(`limit ${QUERY_ROW_LIMIT}`);
  });

  test("downloadRows sums by day, file name, caller class and referrer class, and keeps no agent or referer", () => {
    const rows = downloadRows([
      {
        day: "2026-12-10 00:00:00.000",
        uri: COMPANY_ZIP,
        agent: CHROME,
        referer: "https://spreadsheets.diyaccounting.co.uk/",
        downloads: "2",
      },
      { day: "2026-12-10 00:00:00.000", uri: COMPANY_ZIP, agent: "Mozilla/5.0 Firefox/133.0", referer: "-", downloads: "1" },
      { day: "2026-12-10 00:00:00.000", uri: COMPANY_ZIP, agent: "curl/8", referer: "-", downloads: "4" },
      {
        day: "2026-12-11 00:00:00.000",
        uri: COMPANY_ZIP,
        agent: CHROME,
        referer: "https://submit.diyaccounting.co.uk/bundles.html",
        downloads: "1",
      },
      { day: "not a day", uri: COMPANY_ZIP, downloads: "9" },
    ]);

    const name = "GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip";
    expect(rows).toEqual([
      { day: "2026-12-10", file_name: name, caller_class: "automated", referrer_class: "other", downloads: 4 },
      { day: "2026-12-10", file_name: name, caller_class: "browser", referrer_class: "other", downloads: 3 },
      { day: "2026-12-11", file_name: name, caller_class: "browser", referrer_class: "submit", downloads: 1 },
    ]);
  });

  test("the first run reads from the history start; a later run reads the three days before yesterday and yesterday", () => {
    const now = new Date("2026-12-13T02:00:00Z");
    expect(readWindow({ now, historyRead: false })).toEqual({ from: HISTORY_START_DAY, to: "2026-12-12" });
    expect(readWindow({ now, historyRead: true })).toEqual({ from: "2026-12-09", to: "2026-12-12" });
  });

  test("records nothing where no read role is configured", async () => {
    delete process.env.SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN;

    await expect(handler()).resolves.toEqual({ recorded: false, days: 0, rows: 0 });
    expect(mockS3Send).not.toHaveBeenCalled();
  });

  test("a first run writes one object a day with downloads and the history marker", async () => {
    mockS3Send.mockImplementation(async (command) => {
      if (command.name === "HeadObject") throw Object.assign(new Error("not found"), { name: "NotFound" });
      return {};
    });
    const logs = fakeLogs([
      { day: "2026-12-10 00:00:00.000", uri: COMPANY_ZIP, agent: CHROME, referer: "-", downloads: 2 },
      { day: "2026-12-11 00:00:00.000", uri: COMPANY_ZIP, agent: CHROME, referer: "-", downloads: 1 },
    ]);

    const result = await handler({}, {}, { now: new Date("2026-12-13T02:00:00Z"), logs, sleep: async () => {} });

    expect(result).toEqual({ recorded: true, days: 2, rows: 2, from: HISTORY_START_DAY, to: "2026-12-12" });
    const started = logs.sent[0].input;
    expect(started.logGroupName).toBe("distribution-prod-spreadsheets-logs");
    expect(started.startTime).toBe(Date.parse(`${HISTORY_START_DAY}T00:00:00Z`) / 1000);
    expect(started.endTime).toBe(Date.parse("2026-12-13T00:00:00Z") / 1000 - 1);
    const puts = putsOf();
    expect(puts.map((put) => put.input.Key)).toEqual([objectKey("2026-12-10"), objectKey("2026-12-11"), HISTORY_MARKER_KEY]);
    const firstDay = gunzipSync(puts[0].input.Body)
      .toString("utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(firstDay).toEqual([
      {
        day: "2026-12-10",
        file_name: "GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip",
        caller_class: "browser",
        referrer_class: "other",
        downloads: 2,
      },
    ]);
  });

  test("a later run writes no history marker", async () => {
    mockS3Send.mockResolvedValue({});
    const logs = fakeLogs([{ day: "2026-12-12 00:00:00.000", uri: COMPANY_ZIP, agent: CHROME, referer: "-", downloads: 1 }]);

    const result = await handler({}, {}, { now: new Date("2026-12-13T02:00:00Z"), logs, sleep: async () => {} });

    expect(result.from).toBe("2026-12-09");
    expect(putsOf().map((put) => put.input.Key)).toEqual([objectKey("2026-12-12")]);
  });

  test("an answer at the row limit throws, because rows may be missing", async () => {
    mockS3Send.mockResolvedValue({});
    const rows = Array.from({ length: QUERY_ROW_LIMIT }, () => ({ day: "2026-12-12 00:00:00.000", uri: COMPANY_ZIP, downloads: 1 }));

    await expect(handler({}, {}, { now: new Date("2026-12-13T02:00:00Z"), logs: fakeLogs(rows), sleep: async () => {} })).rejects.toThrow(
      /its limit/,
    );
    expect(putsOf()).toHaveLength(0);
  });

  test("a failed query throws and writes nothing", async () => {
    mockS3Send.mockResolvedValue({});

    await expect(
      handler({}, {}, { now: new Date("2026-12-13T02:00:00Z"), logs: fakeLogs([], { status: "Failed" }), sleep: async () => {} }),
    ).rejects.toThrow(/ended Failed/);
    expect(putsOf()).toHaveLength(0);
  });
});
