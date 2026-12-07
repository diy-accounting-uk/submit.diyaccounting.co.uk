// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";

// The breakdown reads the alarm window's error count from CloudWatch; with no count it queries once.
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

const mockLogsSend = vi.fn();
vi.mock("@aws-sdk/client-cloudwatch-logs", () => {
  const command = (name) =>
    class {
      constructor(input) {
        this.input = input;
        this.name = name;
      }
    };
  return {
    CloudWatchLogsClient: class {
      send(...args) {
        return mockLogsSend(...args);
      }
    },
    DescribeMetricFiltersCommand: command("DescribeMetricFilters"),
    StartQueryCommand: command("StartQuery"),
    GetQueryResultsCommand: command("GetQueryResults"),
    StopQueryCommand: command("StopQuery"),
  };
});

import { handler, flattenEnvelope } from "../../functions/analytics/alarmStateChangeTransform.js";

function encode(value) {
  return Buffer.from(typeof value === "string" ? value : JSON.stringify(value), "utf8").toString("base64");
}

function decode(data) {
  return Buffer.from(data, "base64").toString("utf8");
}

function alarmStateChangeEnvelope(overrides = {}) {
  return {
    "version": "0",
    "id": "11111111-2222-3333-4444-555555555555",
    "detail-type": "CloudWatch Alarm State Change",
    "source": "aws.cloudwatch",
    "account": "367191799875",
    "time": "2026-09-08T09:15:00Z",
    "region": "eu-west-2",
    "resources": ["arn:aws:cloudwatch:eu-west-2:367191799875:alarm:prod-a0f41c7-app-api-5xx"],
    "detail": {
      alarmName: "prod-a0f41c7-app-api-5xx",
      state: {
        value: "ALARM",
        reason: "Threshold Crossed",
        reasonData: JSON.stringify({ version: "1.0", threshold: 5, statistic: "Sum", period: 300 }),
        timestamp: "2026-09-08T09:14:58.123Z",
      },
      previousState: { value: "OK", reason: "", timestamp: "2026-09-08T08:00:00.000Z" },
      configuration: {
        metrics: [{ metricStat: { metric: { namespace: "AWS/ApiGateway", name: "5XXError" }, period: 300 } }],
      },
    },
    ...overrides,
  };
}

describe("alarmStateChangeTransform", () => {
  let originalEnvironmentName;

  beforeEach(() => {
    originalEnvironmentName = process.env.ENVIRONMENT_NAME;
    process.env.ENVIRONMENT_NAME = "prod";
  });

  afterEach(() => {
    if (originalEnvironmentName === undefined) {
      delete process.env.ENVIRONMENT_NAME;
    } else {
      process.env.ENVIRONMENT_NAME = originalEnvironmentName;
    }
  });

  test("flattens a real alarm state change envelope to the declared columns", async () => {
    const result = await handler({ records: [{ recordId: "r1", data: encode(alarmStateChangeEnvelope()) }] });

    expect(result.records[0].result).toBe("Ok");
    const text = decode(result.records[0].data);
    expect(text.endsWith("\n")).toBe(true);

    const row = JSON.parse(text);
    expect(row.event_id).toBe("11111111-2222-3333-4444-555555555555");
    expect(row.event_ts).toBe("2026-09-08 09:14:58.123");
    expect(row.ingest_ts).toBe("2026-09-08 09:15:00.000");
    expect(row.alarm_name).toBe("prod-a0f41c7-app-api-5xx");
    expect(row.alarm_arn).toBe("arn:aws:cloudwatch:eu-west-2:367191799875:alarm:prod-a0f41c7-app-api-5xx");
    expect(row.deployment_slug).toBe("a0f41c7");
    expect(row.state).toBe("ALARM");
    expect(row.previous_state).toBe("OK");
    expect(row.reason).toBe("Threshold Crossed");
    expect(row.region).toBe("eu-west-2");
    expect(row.namespace).toBe("AWS/ApiGateway");
    expect(row.metric_name).toBe("5XXError");
    expect(row.period_seconds).toBe(300);
    expect(row.threshold).toBe(5);
    expect(row.env).toBe("prod");
  });

  test("family drops the deployment slug", () => {
    const row = flattenEnvelope(alarmStateChangeEnvelope());
    expect(row.family).toBe("prod-app-api-5xx");
  });

  test("an environment-scoped alarm carries no deployment slug", () => {
    const envelope = alarmStateChangeEnvelope();
    envelope.detail.alarmName = "prod-env-salt-secret-unexpected-read";
    envelope.resources = ["arn:aws:cloudwatch:eu-west-2:367191799875:alarm:prod-env-salt-secret-unexpected-read"];

    const row = flattenEnvelope(envelope);
    expect(row.family).toBe("prod-env-salt-secret-unexpected-read");
    expect(row.deployment_slug).toBeNull();
  });

  test("a record that will not parse comes back ProcessingFailed", async () => {
    const result = await handler({ records: [{ recordId: "r1", data: encode("this is not json") }] });

    expect(result.records[0].result).toBe("ProcessingFailed");
    expect(result.records[0].data).toBeUndefined();
  });

  test("keeps good records when one record in the batch fails", async () => {
    const result = await handler({
      records: [
        { recordId: "r1", data: encode(alarmStateChangeEnvelope()) },
        { recordId: "r2", data: encode("{ broken") },
      ],
    });

    expect(result.records.map((r) => r.result)).toEqual(["Ok", "ProcessingFailed"]);
  });

  test("round-trips the original detail into detail_json", async () => {
    const envelope = alarmStateChangeEnvelope();
    const result = await handler({ records: [{ recordId: "r1", data: encode(envelope) }] });
    const row = JSON.parse(decode(result.records[0].data));

    expect(JSON.parse(row.detail_json)).toEqual(envelope.detail);
  });

  test("a row carries no breakdown for an alarm that is not a stack error alarm", async () => {
    mockLogsSend.mockReset();
    const result = await handler({ records: [{ recordId: "r1", data: encode(alarmStateChangeEnvelope()) }] });
    const row = JSON.parse(decode(result.records[0].data));

    expect(row.breakdown_json).toBeNull();
    expect(mockLogsSend).not.toHaveBeenCalled();
  });

  test("a stack error alarm's row carries each function's count, request ids and first message", async () => {
    mockLogsSend.mockReset();
    mockLogsSend.mockImplementation((command) => {
      if (command.name === "DescribeMetricFilters") {
        return Promise.resolve({ metricFilters: [{ logGroupName: "/aws/lambda/prod-a0f41c7-app-hmrc-vat-return-post" }] });
      }
      if (command.name === "StartQuery") return Promise.resolve({ queryId: "q-1" });
      return Promise.resolve({
        status: "Complete",
        results: [
          [
            { field: "@timestamp", value: "2026-09-08 09:12:01.000" },
            { field: "@log", value: "367191799875:/aws/lambda/prod-a0f41c7-app-hmrc-vat-return-post" },
            { field: "requestId", value: "req-1" },
            { field: "errorMessage", value: "HMRC VAT return POST failed" },
          ],
        ],
      });
    });
    const envelope = alarmStateChangeEnvelope();
    envelope.detail.alarmName = "prod-a0f41c7-app-hmrc-stack-errors";
    envelope.detail.configuration.metrics[0].metricStat.metric = {
      namespace: "Submit/LambdaLogs",
      name: "prod-a0f41c7-app-hmrc-stack-errors",
    };

    const result = await handler({ records: [{ recordId: "r1", data: encode(envelope) }] });
    const row = JSON.parse(decode(result.records[0].data));
    const breakdown = JSON.parse(row.breakdown_json);

    expect(row.family).toBe("prod-app-hmrc-stack-errors");
    expect(breakdown.complete).toBe(true);
    expect(breakdown.functions).toEqual([
      {
        functionName: "prod-a0f41c7-app-hmrc-vat-return-post",
        errorCount: 1,
        firstErrorAt: "2026-09-08T09:12:01.000Z",
        lastErrorAt: "2026-09-08T09:12:01.000Z",
        requestIds: ["req-1"],
        firstErrorMessage: "HMRC VAT return POST failed",
      },
    ]);
  });
});
