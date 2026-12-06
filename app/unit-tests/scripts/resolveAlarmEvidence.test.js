// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/resolveAlarmEvidence.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const mockCloudWatchSend = vi.fn();
vi.mock("@aws-sdk/client-cloudwatch", () => ({
  CloudWatchClient: class {
    send(...args) {
      return mockCloudWatchSend(...args);
    }
  },
  DescribeAlarmsCommand: class {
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

// Backs resolveDeploymentSlug's SSM lookup, which --from-alarm mode now always makes once to
// learn the environment's live deployment. "prod-d9ef3c9" is the default so every existing
// "prod-…" test below resolves the same cached value regardless of call order (resolveDeploymentSlug
// caches per environment for the life of the module).
const mockSsmSend = vi.fn();
vi.mock("@aws-sdk/client-ssm", () => ({
  SSMClient: class {
    send(...args) {
      return mockSsmSend(...args);
    }
  },
  GetParameterCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

import { main } from "../../../scripts/resolve-alarm-evidence.mjs";

describe("resolve-alarm-evidence.mjs main --from-alarm", () => {
  let logSpy;
  const originalAlarmWindow = process.env.ALARM_WINDOW;

  beforeEach(() => {
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    mockCloudWatchSend.mockReset();
    mockSsmSend.mockReset();
    mockSsmSend.mockResolvedValue({ Parameter: { Value: "prod-d9ef3c9" } });
    delete process.env.ALARM_WINDOW;
  });

  afterEach(() => {
    logSpy.mockRestore();
    if (originalAlarmWindow === undefined) {
      delete process.env.ALARM_WINDOW;
    } else {
      process.env.ALARM_WINDOW = originalAlarmWindow;
    }
  });

  test("alarm found: resolves evidence from the live metric alarm unchanged", async () => {
    mockCloudWatchSend.mockResolvedValue({
      MetricAlarms: [
        {
          Namespace: "AWS/Lambda",
          MetricName: "Errors",
          Dimensions: [{ Name: "FunctionName", Value: "prod-cfb43ee-app-hmrc-vat-return-post" }],
          StateUpdatedTimestamp: new Date("2026-09-06T10:00:00.000Z"),
          Period: 300,
          StateReasonData: JSON.stringify({
            period: 300,
            evaluatedDatapoints: [{ timestamp: "2026-09-06T09:55:00+0000" }],
          }),
        },
      ],
      CompositeAlarms: [],
    });

    const output = await main([
      "--alarm-name",
      "prod-cfb43ee-app-hmrc-vat-return-post-errors",
      "--deployment",
      "cfb43ee",
      "--region",
      "eu-west-2",
      "--from-alarm",
    ]);

    expect(output.alarmFound).toBe(true);
    expect(output.note).toBeUndefined();
    expect(output.logGroupNamePrefixes).toEqual(["/aws/lambda/prod-cfb43ee-app-hmrc-vat-return-post"]);
    expect(output.logsInsightsUrl).toBeTruthy();
    expect(output.xrayUrl).toBeTruthy();
    expect(logSpy).toHaveBeenCalledTimes(1);

    const [describeAlarmsCommand] = mockCloudWatchSend.mock.calls[0];
    expect(describeAlarmsCommand.input.AlarmTypes).toEqual(["MetricAlarm"]);
    expect(output.breakdown).toBeNull();
  });

  test("stack error alarm: names the logging function's log group first, keeps its count, and leaves out request ids and messages", async () => {
    mockCloudWatchSend.mockResolvedValue({
      MetricAlarms: [
        {
          Namespace: "Submit/LambdaLogs",
          MetricName: "prod-env-activity-stack-errors",
          Dimensions: [],
          StateUpdatedTimestamp: new Date("2026-09-25T07:50:04.058Z"),
          Period: 300,
        },
      ],
    });
    mockLogsSend.mockReset();
    mockLogsSend.mockImplementation((command) => {
      if (command.name === "DescribeMetricFilters") {
        return Promise.resolve({
          metricFilters: [
            { logGroupName: "/aws/lambda/prod-env-activity-telegram-forwarder" },
            { logGroupName: "/aws/lambda/prod-env-sign-in-activity-publish" },
          ],
        });
      }
      if (command.name === "StartQuery") return Promise.resolve({ queryId: "q-1" });
      return Promise.resolve({
        status: "Complete",
        results: [
          [
            { field: "@timestamp", value: "2026-09-25 07:46:12.000" },
            { field: "@log", value: "972912397388:/aws/lambda/prod-env-sign-in-activity-publish" },
            { field: "requestId", value: "req-1" },
            { field: "errorMessage", value: "Failed to publish sign-in activity" },
          ],
        ],
      });
    });

    const output = await main([
      "--alarm-name",
      "prod-env-activity-stack-errors",
      "--deployment",
      "prod-d9ef3c9",
      "--region",
      "eu-west-2",
      "--from-alarm",
    ]);

    expect(output.alarmFound).toBe(true);
    expect(output.logGroupNamePrefixes).toEqual([
      "/aws/lambda/prod-env-sign-in-activity-publish",
      "/aws/lambda/prod-env-activity-telegram-forwarder",
    ]);
    expect(output.triggeringLogGroupNamePrefixes).toEqual(["/aws/lambda/prod-env-sign-in-activity-publish"]);
    expect(output.breakdown).toEqual({
      complete: true,
      functions: [
        {
          functionName: "prod-env-sign-in-activity-publish",
          errorCount: 1,
          firstErrorAt: "2026-09-25T07:46:12.000Z",
          lastErrorAt: "2026-09-25T07:46:12.000Z",
        },
      ],
    });
    expect(output.deploymentLive).toBe(true);
    expect(output.liveDeployment).toBe("prod-d9ef3c9");
  });

  test("the named deployment is reported not live when it differs from SSM's last-known-good deployment", async () => {
    mockSsmSend.mockResolvedValueOnce({ Parameter: { Value: "ci-newer5678" } });
    mockCloudWatchSend.mockResolvedValue({
      MetricAlarms: [
        {
          Namespace: "AWS/Lambda",
          MetricName: "Errors",
          Dimensions: [{ Name: "FunctionName", Value: "ci-abc1234-app-hmrc-vat-return-post" }],
          StateUpdatedTimestamp: new Date("2026-09-06T10:00:00.000Z"),
          Period: 300,
        },
      ],
      CompositeAlarms: [],
    });

    const output = await main([
      "--alarm-name",
      "ci-abc1234-app-hmrc-vat-return-post-errors",
      "--deployment",
      "ci-abc1234",
      "--region",
      "eu-west-2",
      "--from-alarm",
    ]);

    expect(output.deploymentLive).toBe(false);
    expect(output.liveDeployment).toBe("ci-newer5678");
  });

  test("alarm not found: writes fallback evidence with alarmFound false and exits without throwing", async () => {
    mockCloudWatchSend.mockResolvedValue({ MetricAlarms: [], CompositeAlarms: [] });
    process.env.ALARM_WINDOW = "2026-09-06T09:00:00.000Z to 2026-09-06T09:30:00.000Z (period 300s × 6, margin 300s)";

    const output = await main([
      "--alarm-name",
      "prod-0967fab-app-account-stack-errors",
      "--deployment",
      "0967fab",
      "--region",
      "eu-west-2",
      "--from-alarm",
    ]);

    expect(output.alarmFound).toBe(false);
    expect(output.alarmName).toBe("prod-0967fab-app-account-stack-errors");
    expect(output.deployment).toBe("0967fab");
    expect(output.region).toBe("eu-west-2");
    expect(output.logGroupNamePrefixes).toEqual(["/aws/lambda/0967fab-app-"]);
    expect(output.window).toContain("2026-09-06T09:00:00.000Z to 2026-09-06T09:30:00.000Z");
    expect(output.window).toContain("ALARM_WINDOW");
    expect(output.note).toMatch(/deployment set has been retired/);
    expect(output.logsInsightsUrl).toBeNull();
    expect(output.xrayUrl).toBeNull();
    expect(logSpy).toHaveBeenCalledTimes(1);
  });

  test("alarm not found and no ALARM_WINDOW set: says the window is unknown", async () => {
    mockCloudWatchSend.mockResolvedValue({});

    const output = await main([
      "--alarm-name",
      "prod-0967fab-app-account-stack-errors",
      "--deployment",
      "0967fab",
      "--region",
      "eu-west-2",
      "--from-alarm",
    ]);

    expect(output.alarmFound).toBe(false);
    expect(output.window).toMatch(/unknown/);
  });

  test("an AWS error other than not-found propagates so the workflow step fails", async () => {
    mockCloudWatchSend.mockRejectedValue(new Error("AccessDenied: user is not authorized to perform this action"));

    await expect(
      main(["--alarm-name", "prod-cfb43ee-app-account-stack-errors", "--deployment", "cfb43ee", "--region", "eu-west-2", "--from-alarm"]),
    ).rejects.toThrow("AccessDenied");
  });
});
