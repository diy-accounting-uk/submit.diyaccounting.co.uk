// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/alarmBreakdown.test.js

import { describe, test, expect, vi } from "vitest";

// A breakdown with no CloudWatch client of its own reads no count, so it queries once.
vi.mock("@aws-sdk/client-cloudwatch", () => ({
  CloudWatchClient: class {
    async send() {
      return {};
    }
  },
  GetMetricDataCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

import {
  BREAKDOWN_QUERY,
  breakdownForAlarmEvent,
  isStackErrorsAlarm,
  queryStackErrorBreakdown,
  readWindowErrorCount,
  renderBreakdownForIssue,
  renderBreakdownForTelegram,
  resolveStackLogGroupNames,
  stackFunctionNames,
  summariseErrorRows,
} from "@app/lib/alarmBreakdown.js";

function row({ at, functionName, requestId, message }) {
  return [
    { field: "@timestamp", value: at },
    { field: "@log", value: `367191799875:/aws/lambda/${functionName}` },
    ...(requestId ? [{ field: "requestId", value: requestId }] : []),
    ...(message ? [{ field: "errorMessage", value: message }] : []),
  ];
}

function fakeLogsClient({ filterPages, queryResponses = [], onStart }) {
  const sent = [];
  let page = 0;
  let query = 0;
  return {
    sent,
    send: vi.fn(async (command) => {
      const name = command.constructor.name;
      sent.push({ name, input: command.input });
      if (name === "DescribeMetricFiltersCommand") return filterPages[page++];
      if (name === "StartQueryCommand") {
        onStart?.(command.input);
        return { queryId: `q-${sent.filter((entry) => entry.name === "StartQueryCommand").length}` };
      }
      if (name === "GetQueryResultsCommand") return queryResponses[Math.min(query++, queryResponses.length - 1)];
      return {};
    }),
  };
}

describe("isStackErrorsAlarm", () => {
  test("matches a stack error alarm and nothing else", () => {
    expect(isStackErrorsAlarm("prod-0f68ed8-app-hmrc-stack-errors")).toBe(true);
    expect(isStackErrorsAlarm("prod-env-activity-stack-errors")).toBe(true);
    expect(isStackErrorsAlarm("prod-0f68ed8-app-lambda-errors")).toBe(false);
    expect(isStackErrorsAlarm("prod-env-hmrc-submission-failure")).toBe(false);
    expect(isStackErrorsAlarm(undefined)).toBe(false);
  });
});

describe("resolveStackLogGroupNames", () => {
  test("follows every page of metric filters for the metric and returns each log group once, sorted", async () => {
    const logsClient = fakeLogsClient({
      filterPages: [
        { metricFilters: [{ logGroupName: "/aws/lambda/prod-env-b" }, { logGroupName: "/aws/lambda/prod-env-a" }], nextToken: "t" },
        { metricFilters: [{ logGroupName: "/aws/lambda/prod-env-a" }] },
      ],
    });

    const names = await resolveStackLogGroupNames({ logsClient, metricName: "prod-env-activity-stack-errors" });

    expect(names).toEqual(["/aws/lambda/prod-env-a", "/aws/lambda/prod-env-b"]);
    expect(logsClient.sent[0].input).toEqual({
      metricName: "prod-env-activity-stack-errors",
      metricNamespace: "Submit/LambdaLogs",
      nextToken: undefined,
    });
    expect(logsClient.sent[1].input.nextToken).toBe("t");
    expect(stackFunctionNames(names)).toEqual(["prod-env-a", "prod-env-b"]);
  });
});

describe("summariseErrorRows", () => {
  test("groups rows by function: count, first and last time, up to five distinct request ids, the first message", () => {
    const rows = [
      row({ at: "2026-09-03 21:42:11.000", functionName: "fn-a", requestId: "r1", message: "first" }),
      row({ at: "2026-09-03 21:42:12.000", functionName: "fn-b", requestId: "r9", message: "b" }),
      row({ at: "2026-09-03 21:43:00.000", functionName: "fn-a", requestId: "r1", message: "second" }),
      ...["r2", "r3", "r4", "r5", "r6"].map((requestId, index) =>
        row({ at: `2026-09-03 21:44:0${index}.000`, functionName: "fn-a", requestId }),
      ),
    ];

    expect(summariseErrorRows(rows)).toEqual([
      {
        functionName: "fn-a",
        errorCount: 7,
        firstErrorAt: "2026-09-03T21:42:11.000Z",
        lastErrorAt: "2026-09-03T21:44:04.000Z",
        requestIds: ["r1", "r2", "r3", "r4", "r5"],
        firstErrorMessage: "first",
      },
      {
        functionName: "fn-b",
        errorCount: 1,
        firstErrorAt: "2026-09-03T21:42:12.000Z",
        lastErrorAt: "2026-09-03T21:42:12.000Z",
        requestIds: ["r9"],
        firstErrorMessage: "b",
      },
    ]);
  });

  test("cuts a long first message to 300 characters", () => {
    const [entry] = summariseErrorRows([row({ at: "2026-09-03 21:42:11.000", functionName: "fn-a", message: "x".repeat(400) })]);
    expect(entry.firstErrorMessage).toHaveLength(300);
  });
});

describe("queryStackErrorBreakdown", () => {
  test("queries the stack's log groups for the window with the error-line query and returns the record", async () => {
    let startInput;
    const logsClient = fakeLogsClient({
      filterPages: [{ metricFilters: [{ logGroupName: "/aws/lambda/fn-a" }, { logGroupName: "/aws/lambda/fn-b" }] }],
      queryResponses: [
        { status: "Running", results: [] },
        { status: "Complete", results: [row({ at: "2026-09-03 21:42:11.000", functionName: "fn-a", requestId: "r1", message: "m" })] },
      ],
      onStart: (input) => (startInput = input),
    });

    const record = await queryStackErrorBreakdown({
      region: "eu-west-2",
      metricName: "prod-env-x-stack-errors",
      startIso: "2026-09-03T21:40:00.000Z",
      endIso: "2026-09-03T21:50:00.000Z",
      logsClient,
      maxWaitMs: 5000,
    });

    expect(startInput).toEqual({
      logGroupNames: ["/aws/lambda/fn-a", "/aws/lambda/fn-b"],
      startTime: Date.parse("2026-09-03T21:40:00.000Z") / 1000,
      endTime: Date.parse("2026-09-03T21:50:00.000Z") / 1000,
      queryString: BREAKDOWN_QUERY,
      limit: 1000,
    });
    expect(BREAKDOWN_QUERY).toContain("filter level >= 50");
    expect(record.complete).toBe(true);
    expect(record.functions.map((entry) => [entry.functionName, entry.errorCount])).toEqual([["fn-a", 1]]);
  });

  test("splits more than 50 log groups across queries", async () => {
    const groups = Array.from({ length: 51 }, (_, index) => ({ logGroupName: `/aws/lambda/fn-${String(index).padStart(2, "0")}` }));
    const starts = [];
    const logsClient = fakeLogsClient({
      filterPages: [{ metricFilters: groups }],
      queryResponses: [{ status: "Complete", results: [] }],
      onStart: (input) => starts.push(input.logGroupNames.length),
    });

    const record = await queryStackErrorBreakdown({
      metricName: "m",
      startIso: "2026-09-03T21:40:00.000Z",
      endIso: "2026-09-03T21:50:00.000Z",
      logsClient,
    });

    expect(starts).toEqual([50, 1]);
    expect(record.complete).toBe(true);
  });

  test("says the counts may be short when a query returns its row limit, in the issue and in Telegram", async () => {
    const rows = Array.from({ length: 1000 }, (_, index) =>
      row({ at: `2026-09-03 21:42:${String(index % 60).padStart(2, "0")}.000`, functionName: "fn-a", requestId: `r${index}` }),
    );
    const logsClient = fakeLogsClient({
      filterPages: [{ metricFilters: [{ logGroupName: "/aws/lambda/fn-a" }] }],
      queryResponses: [{ status: "Complete", results: rows }],
    });

    const record = await queryStackErrorBreakdown({
      metricName: "m",
      startIso: "2026-09-03T21:40:00.000Z",
      endIso: "2026-09-03T21:50:00.000Z",
      logsClient,
    });

    expect(record).toMatchObject({ complete: true, truncated: true });
    expect(renderBreakdownForIssue(record)).toContain("The query stopped at its limit of 1000 error lines; the counts may be short.");
    expect(renderBreakdownForTelegram(record).at(-1)).toBe("The query stopped at its limit of 1000 error lines; the counts may be short.");
  });

  test("stops the query at the deadline and marks the record incomplete", async () => {
    const logsClient = fakeLogsClient({
      filterPages: [{ metricFilters: [{ logGroupName: "/aws/lambda/fn-a" }] }],
      queryResponses: [{ status: "Running", results: [] }],
    });

    const record = await queryStackErrorBreakdown({
      metricName: "m",
      startIso: "2026-09-03T21:40:00.000Z",
      endIso: "2026-09-03T21:50:00.000Z",
      logsClient,
      maxWaitMs: 1,
    });

    expect(record.complete).toBe(false);
    expect(logsClient.sent.some((entry) => entry.name === "StopQueryCommand")).toBe(true);
  });

  test("never throws: a failed call comes back as an incomplete record with the error", async () => {
    const logsClient = { send: vi.fn().mockRejectedValue(new Error("AccessDenied")) };

    const record = await queryStackErrorBreakdown({
      metricName: "m",
      startIso: "2026-09-03T21:40:00.000Z",
      endIso: "2026-09-03T21:50:00.000Z",
      logsClient,
    });

    expect(record).toMatchObject({ complete: false, error: "AccessDenied", functions: [] });
  });

  test("says so when no metric filter feeds the metric", async () => {
    const logsClient = fakeLogsClient({ filterPages: [{ metricFilters: [] }] });

    const record = await queryStackErrorBreakdown({
      metricName: "m",
      startIso: "2026-09-03T21:40:00.000Z",
      endIso: "2026-09-03T21:50:00.000Z",
      logsClient,
    });

    expect(record.complete).toBe(false);
    expect(record.error).toBe("No metric filter feeds Submit/LambdaLogs m");
  });
});

describe("waiting for the error lines to reach the logs", () => {
  const window = { startIso: "2026-12-06T21:40:00.000Z", endIso: "2026-12-06T21:45:00.000Z" };
  const fakeCloudWatch = (values) => ({ send: vi.fn(async () => ({ MetricDataResults: [{ Id: "errors", Values: values }] })) });

  test("queries again until the logs hold as many error lines as the alarm's metric counted", async () => {
    const line = row({
      at: "2026-12-06 21:41:30.000",
      functionName: "ci-env-dynamo-stream-to-firehose",
      requestId: "req-1",
      message: "put failed",
    });
    const logsClient = fakeLogsClient({
      filterPages: [{ metricFilters: [{ logGroupName: "/aws/lambda/ci-env-dynamo-stream-to-firehose" }] }],
      queryResponses: [
        { status: "Complete", results: [] },
        { status: "Complete", results: [line] },
      ],
    });
    const waits = [];

    const record = await queryStackErrorBreakdown({
      metricName: "ci-env-analytics-stack-errors",
      ...window,
      logsClient,
      cloudWatchClient: fakeCloudWatch([1]),
      settleDeadlineMs: Date.now() + 60000,
      sleepFor: async (ms) => waits.push(ms),
    });

    expect(logsClient.sent.filter((entry) => entry.name === "StartQueryCommand")).toHaveLength(2);
    expect(waits).toEqual([2000]);
    expect(record).toMatchObject({ settled: true, expectedErrorCount: 1, foundErrorCount: 1, complete: true });
    expect(record.functions).toEqual([
      expect.objectContaining({ functionName: "ci-env-dynamo-stream-to-firehose", errorCount: 1, requestIds: ["req-1"] }),
    ]);
  });

  test("gives up at the deadline with settled false and both counts, and says so in the issue and in Telegram", async () => {
    const logsClient = fakeLogsClient({
      filterPages: [{ metricFilters: [{ logGroupName: "/aws/lambda/fn-a" }] }],
      queryResponses: [{ status: "Complete", results: [] }],
    });
    const waits = [];

    const record = await queryStackErrorBreakdown({
      metricName: "m",
      ...window,
      logsClient,
      cloudWatchClient: fakeCloudWatch([1, 1]),
      settleDeadlineMs: Date.now() + 7000,
      sleepFor: async (ms) => waits.push(ms),
    });

    expect(waits).toEqual([2000, 4000]);
    expect(record).toMatchObject({ settled: false, expectedErrorCount: 2, foundErrorCount: 0 });
    const note = "The logs held 0 of the 2 error lines the alarm counted when the query stopped.";
    expect(renderBreakdownForIssue(record)).toContain(note);
    expect(renderBreakdownForTelegram(record)).toEqual([note]);
  });

  test("reads the window's count as the Sum of the alarm's metric, and null when it cannot", async () => {
    const cloudWatchClient = fakeCloudWatch([2, 3]);
    expect(await readWindowErrorCount({ cloudWatchClient, metricName: "m", namespace: "Submit/LambdaLogs", ...window })).toBe(5);
    const query = cloudWatchClient.send.mock.calls[0][0].input.MetricDataQueries[0];
    expect(query.MetricStat).toEqual({ Metric: { Namespace: "Submit/LambdaLogs", MetricName: "m" }, Period: 300, Stat: "Sum" });

    const failing = { send: vi.fn().mockRejectedValue(new Error("AccessDenied")) };
    expect(await readWindowErrorCount({ cloudWatchClient: failing, metricName: "m", namespace: "n", ...window })).toBeNull();
  });
});

describe("breakdownForAlarmEvent", () => {
  test("is null for an alarm that is not a stack error alarm, or a stack error alarm that is not entering ALARM", async () => {
    const logsClient = { send: vi.fn() };
    expect(await breakdownForAlarmEvent({ detail: { alarmName: "prod-env-x", state: { value: "ALARM" } } }, { logsClient })).toBeNull();
    expect(
      await breakdownForAlarmEvent({ detail: { alarmName: "prod-env-x-stack-errors", state: { value: "OK" } } }, { logsClient }),
    ).toBeNull();
    expect(logsClient.send).not.toHaveBeenCalled();
  });
});

describe("renderers", () => {
  const breakdown = {
    complete: true,
    functions: [
      {
        functionName: "fn-a",
        errorCount: 2,
        firstErrorAt: "2026-09-03T21:42:11.000Z",
        lastErrorAt: "2026-09-03T21:44:40.000Z",
        requestIds: ["r1", "r2"],
        firstErrorMessage: "first",
      },
      {
        functionName: "fn-b",
        errorCount: 1,
        firstErrorAt: "2026-09-03T21:43:00.000Z",
        lastErrorAt: "2026-09-03T21:43:00.000Z",
        requestIds: [],
        firstErrorMessage: null,
      },
    ],
  };

  test("the issue section names each function, count and times, and no request id or message", () => {
    const text = renderBreakdownForIssue(breakdown);
    expect(text).toBe(
      [
        "### Functions",
        "",
        "- `fn-a`: 2 error lines, 2026-09-03T21:42:11.000Z to 2026-09-03T21:44:40.000Z",
        "- `fn-b`: 1 error line, at 2026-09-03T21:43:00.000Z",
      ].join("\n"),
    );
  });

  test("the issue section says when no error line was found, and when the query did not finish", () => {
    expect(renderBreakdownForIssue({ complete: false, error: "AccessDenied", functions: [] })).toBe(
      "### Functions\n\n- No error line found in the window (AccessDenied).",
    );
    expect(renderBreakdownForIssue({ ...breakdown, complete: false })).toContain("The query did not finish in time");
    expect(renderBreakdownForIssue(null)).toBeNull();
  });

  test("the Telegram lines name each function, count, first request id and first message", () => {
    expect(renderBreakdownForTelegram(breakdown)).toEqual(['fn-a: 2 errors, request r1, "first"', "fn-b: 1 error"]);
    expect(renderBreakdownForTelegram(null)).toEqual([]);
  });
});
