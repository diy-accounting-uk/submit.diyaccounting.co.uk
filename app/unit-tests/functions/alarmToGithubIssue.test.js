// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const mockSecretsSend = vi.fn();
vi.mock("@aws-sdk/client-secrets-manager", () => ({
  SecretsManagerClient: class {
    send(...args) {
      return mockSecretsSend(...args);
    }
  },
  GetSecretValueCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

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

// Backs claimAlarmStateChange (app/data/dynamoDbAlarmIssueLockRepository.js), which the
// handler calls to dedupe an alarm transition across deployments before any GitHub call.
// Mocked at the client boundary, not the repository, so the handler tests exercise the real
// conditional-write logic (ConditionalCheckFailedException -> no claim).
const mockAlarmLockSend = vi.fn();
const alarmLockDynamoModule = {
  PutCommand: class PutCommand {
    constructor(input) {
      this.input = input;
    }
  },
};
vi.mock("@app/lib/dynamoDbClient.js", () => ({
  executeDynamoDbCommand: (commandBuilder) => mockAlarmLockSend(commandBuilder(alarmLockDynamoModule)),
  getResourceName: (envVarName) => process.env[envVarName] || "test-alarm-issue-locks",
}));

const mockGetInstallationAccessToken = vi.fn();
vi.mock("@app/lib/githubAppToken.js", () => ({
  getInstallationAccessToken: (...args) => mockGetInstallationAccessToken(...args),
}));

import {
  resolveAlarmDetail,
  buildIssueTitle,
  buildIssueBody,
  buildCommentBody,
  findOpenIssueByAlarmFamily,
  resolveDeploymentSlug,
  handler,
} from "@app/functions/ops/alarmToGithubIssue.js";
import { alarmFamilyKey } from "@app/lib/alarmName.js";
import { resolveAlarmEvidence } from "@app/lib/alarmEvidence.js";
import { stackFunctionNames } from "@app/lib/alarmBreakdown.js";
import { readFileSync } from "node:fs";

const ALARM_EVENT = {
  "source": "aws.cloudwatch",
  "detail-type": "CloudWatch Alarm State Change",
  "region": "eu-west-2",
  "resources": ["arn:aws:cloudwatch:eu-west-2:367191799875:alarm:ci-app-health-failed"],
  "detail": {
    alarmName: "ci-app-health-failed",
    state: { value: "ALARM", reason: "Threshold crossed", timestamp: "2026-08-31T12:00:00.000+0000" },
    previousState: { value: "OK" },
  },
};

function deploymentAlarmEvent(alarmName, stateValue = "ALARM", previousStateValue = "OK") {
  return {
    "source": "aws.cloudwatch",
    "detail-type": "CloudWatch Alarm State Change",
    "region": "eu-west-2",
    "resources": [`arn:aws:cloudwatch:eu-west-2:367191799875:alarm:${alarmName}`],
    "detail": {
      alarmName,
      state: { value: stateValue, reason: "Threshold crossed", timestamp: "2026-08-31T12:00:00.000+0000" },
      previousState: { value: previousStateValue },
    },
  };
}

describe("alarmToGithubIssue", () => {
  describe("resolveAlarmDetail", () => {
    test("extracts alarm name, states, reason, and timestamp", () => {
      const detail = resolveAlarmDetail(ALARM_EVENT);
      expect(detail.alarmName).toBe("ci-app-health-failed");
      expect(detail.state).toBe("ALARM");
      expect(detail.previousState).toBe("OK");
      expect(detail.reason).toBe("Threshold crossed");
      expect(detail.timestamp).toBe("2026-08-31T12:00:00.000+0000");
      expect(detail.region).toBe("eu-west-2");
      expect(detail.alarmArn).toBe("arn:aws:cloudwatch:eu-west-2:367191799875:alarm:ci-app-health-failed");
    });

    test("handles missing detail gracefully", () => {
      const detail = resolveAlarmDetail({});
      expect(detail.alarmName).toBe("unknown");
      expect(detail.state).toBe("UNKNOWN");
      expect(detail.previousState).toBe("UNKNOWN");
      expect(detail.reason).toBe("");
    });

    test("falls back to event time when state timestamp is absent", () => {
      const detail = resolveAlarmDetail({ time: "2026-08-31T13:00:00Z", detail: { alarmName: "x", state: { value: "OK" } } });
      expect(detail.timestamp).toBe("2026-08-31T13:00:00Z");
    });

    test("reads namespace, metric name and dimensions out of configuration.metrics[0].metricStat.metric", () => {
      const detail = resolveAlarmDetail({
        detail: {
          alarmName: "prod-env-ga4-daily-pull-errors",
          state: { value: "ALARM" },
          previousState: { value: "OK" },
          configuration: {
            metrics: [
              {
                metricStat: {
                  period: 300,
                  metric: {
                    namespace: "AWS/Lambda",
                    name: "Errors",
                    dimensions: { FunctionName: "prod-env-ga4-daily-pull" },
                  },
                },
              },
            ],
          },
        },
      });

      expect(detail.namespace).toBe("AWS/Lambda");
      expect(detail.metricName).toBe("Errors");
      expect(detail.dimensions).toEqual({ FunctionName: "prod-env-ga4-daily-pull" });
      expect(detail.periodSeconds).toBe(300);
    });

    test("parses reasonData from its JSON string, and yields null for malformed JSON without throwing", () => {
      const withReasonData = resolveAlarmDetail({
        detail: { alarmName: "x", state: { value: "ALARM", reasonData: '{"period":900}' }, previousState: { value: "OK" } },
      });
      expect(withReasonData.reasonData).toEqual({ period: 900 });

      const withMalformedReasonData = resolveAlarmDetail({
        detail: { alarmName: "x", state: { value: "ALARM", reasonData: "{not json" }, previousState: { value: "OK" } },
      });
      expect(withMalformedReasonData.reasonData).toBeNull();
    });
  });

  describe("buildIssueTitle", () => {
    test("prefixes the alarm name with [ALARM]", () => {
      expect(buildIssueTitle("ci-app-health-failed")).toBe("[ALARM] ci-app-health-failed");
    });

    test("prefixes a family key the same way", () => {
      expect(buildIssueTitle(alarmFamilyKey("prod-a0f41c7-app-api-5xx"))).toBe("[ALARM] prod-app-api-5xx");
    });
  });

  describe("alarmFamilyKey via buildIssueTitle", () => {
    test("a deployment-scoped name maps to the family title", () => {
      expect(buildIssueTitle(alarmFamilyKey("ci-claudeboa-app-hmrc-stack-errors"))).toBe("[ALARM] ci-app-hmrc-stack-errors");
    });

    test("an env-scoped name is unchanged", () => {
      expect(buildIssueTitle(alarmFamilyKey("prod-env-salt-secret-unexpected-read"))).toBe("[ALARM] prod-env-salt-secret-unexpected-read");
    });
  });

  function evidenceFixture(overrides = {}) {
    return {
      ruleId: 1,
      logGroupNamePrefixes: ["/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-post"],
      tableNames: ["prod-env-hmrc-api-requests"],
      xrayFilterExpression: 'service("prod-0f68ed8-app-hmrc-vat-return-post-worker") { fault = true OR error = true }',
      insightsQuery: "SOURCE logGroups(namePrefix: ['/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-post'])",
      noEvidenceReason: null,
      extraLinks: [],
      ...overrides,
    };
  }

  function linksFixture(overrides = {}) {
    return {
      alarmConsole: "https://eu-west-2.console.aws.amazon.com/cloudwatch/home?region=eu-west-2#alarmsV2:alarm/x",
      logsInsights: "https://eu-west-2.console.aws.amazon.com/cloudwatch/home?region=eu-west-2#logsV2:logs-insights",
      xray: "https://eu-west-2.console.aws.amazon.com/xray/home?region=eu-west-2#/traces",
      ...overrides,
    };
  }

  const windowFixture = {
    startIso: "2026-09-03T21:25:00.000Z",
    endIso: "2026-09-03T21:50:23.618Z",
    periodSeconds: 900,
    evaluatedPeriods: 1,
    marginSeconds: 300,
  };

  describe("buildIssueBody / buildCommentBody", () => {
    test("a stack error alarm's issue body, rendered from the alarm and its breakdown record, equals the fixture", () => {
      const breakdown = JSON.parse(readFileSync("app/unit-tests/fixtures/alarm-breakdown/hmrc-stack-errors-breakdown.json", "utf8"));
      const alarmName = "prod-0f68ed8-app-hmrc-stack-errors";
      const evidence = resolveAlarmEvidence({
        alarmName,
        familyKey: alarmFamilyKey(alarmName),
        env: "prod",
        deployment: "prod-0f68ed8",
        namespace: "Submit/LambdaLogs",
        metricName: alarmName,
        dimensions: {},
        stackFunctionNames: stackFunctionNames(breakdown.logGroupNames),
        triggeringFunctionNames: breakdown.functions.map((entry) => entry.functionName),
      });
      const body = buildIssueBody({
        alarmName,
        familyKey: alarmFamilyKey(alarmName),
        state: "ALARM",
        previousState: "OK",
        reason: "Threshold Crossed: 1 datapoint [3.0 (03/09/26 21:40:00)] was greater than or equal to the threshold (1.0).",
        timestamp: "2026-09-03T21:45:23.618+0000",
        region: "eu-west-2",
        deployment: "prod-0f68ed8",
        deploymentLive: true,
        liveDeployment: "prod-0f68ed8",
        window: {
          startIso: "2026-09-03T21:40:00.000Z",
          endIso: "2026-09-03T21:50:23.618Z",
          periodSeconds: 300,
          evaluatedPeriods: 1,
          marginSeconds: 300,
        },
        evidence,
        breakdown,
        links: {
          alarmConsole: "https://console.example/alarm",
          logsInsights: "https://console.example/insights",
          xray: "https://console.example/xray",
        },
      });

      expect(body).toBe(readFileSync("app/unit-tests/fixtures/alarm-breakdown/hmrc-stack-errors-issue-body.txt", "utf8"));
    });

    test("issue body includes state transition, reason, timestamp, window, region, deployment, and evidence links", () => {
      const body = buildIssueBody({
        alarmName: "prod-env-hmrc-submission-failure",
        familyKey: "prod-env-hmrc-submission-failure",
        state: "ALARM",
        previousState: "OK",
        reason: "Threshold crossed",
        timestamp: "2026-09-03T21:45:23.618+0000",
        region: "eu-west-2",
        deployment: "prod-0f68ed8",
        window: windowFixture,
        evidence: evidenceFixture(),
        links: linksFixture(),
      });

      expect(body).toContain("prod-env-hmrc-submission-failure");
      expect(body).toContain("OK → ALARM");
      expect(body).toContain("Threshold crossed");
      expect(body).toContain("2026-09-03T21:45:23.618+0000");
      expect(body).toContain("2026-09-03T21:25:00.000Z to 2026-09-03T21:50:23.618Z");
      expect(body).toContain("**Region:** eu-west-2");
      expect(body).toContain("**Deployment:** prod-0f68ed8");
      expect(body).toContain(linksFixture().alarmConsole);
      expect(body).toContain(linksFixture().logsInsights);
      expect(body).toContain(linksFixture().xray);
      expect(body).not.toContain("**Family:**");
      expect(body).toContain("Raised automatically by an automated pipeline.");
    });

    test("issue body shows the Family line only when the family key differs from the alarm name", () => {
      const body = buildIssueBody({
        alarmName: "prod-9050bb5-app-api-5xx",
        familyKey: "prod-app-api-5xx",
        state: "ALARM",
        previousState: "OK",
        reason: "Threshold crossed",
        timestamp: "t",
        region: "eu-west-2",
        deployment: "prod-9050bb5",
        window: windowFixture,
        evidence: evidenceFixture(),
        links: linksFixture(),
      });
      expect(body).toContain("**Family:** prod-app-api-5xx");
    });

    test("issue body falls back when reason is missing", () => {
      const body = buildIssueBody({
        alarmName: "x",
        familyKey: "x",
        state: "ALARM",
        previousState: "OK",
        reason: "",
        timestamp: "t",
        region: "eu-west-2",
        deployment: null,
        window: windowFixture,
        evidence: evidenceFixture(),
        links: linksFixture(),
      });
      expect(body).toContain("not provided");
    });

    test("issue body replaces a missing Logs Insights link with the stated reason, and names the RUM monitor extra link", () => {
      const body = buildIssueBody({
        alarmName: "prod-env-rum-js-errors",
        familyKey: "prod-env-rum-js-errors",
        state: "ALARM",
        previousState: "OK",
        reason: "Threshold crossed",
        timestamp: "t",
        region: "eu-west-2",
        deployment: "prod-0f68ed8",
        window: windowFixture,
        evidence: evidenceFixture({
          logGroupNamePrefixes: [],
          tableNames: [],
          xrayFilterExpression: "fault = true OR error = true",
          insightsQuery: null,
          noEvidenceReason: "RUM events are not written to CloudWatch Logs.",
          extraLinks: [{ label: "RUM app monitor", url: "https://example.com/rum" }],
        }),
        links: linksFixture({ logsInsights: null }),
      });

      expect(body).toContain("No log group applies: RUM events are not written to CloudWatch Logs.");
      expect(body).toContain("[RUM app monitor](https://example.com/rum)");
      expect(body).not.toContain("Logs Insights for this window");
    });

    test("comment body reports the new transition, names the exact alarm, and carries the same evidence links", () => {
      const body = buildCommentBody({
        alarmName: "prod-9050bb5-app-cognito-token-post-health",
        state: "ALARM",
        previousState: "OK",
        reason: "Still failing",
        timestamp: "2026-08-31T12:05:00Z",
        window: windowFixture,
        evidence: evidenceFixture(),
        links: linksFixture(),
      });
      expect(body).toContain("OK → ALARM");
      expect(body).toContain("Still failing");
      expect(body).toContain(linksFixture().alarmConsole);
      expect(body).toContain("prod-9050bb5-app-cognito-token-post-health");
      expect(body).toContain("Raised automatically by an automated pipeline.");
    });
  });

  describe("resolveDeploymentSlug", () => {
    beforeEach(() => {
      mockSsmSend.mockReset();
    });

    test("returns the env-prefixed deployment name from a deployment-scoped alarm name and makes no SSM call", async () => {
      const slug = await resolveDeploymentSlug({ alarmName: "prod-9050bb5-app-api-5xx", env: "prod" });
      expect(slug).toBe("prod-9050bb5");
      expect(mockSsmSend).not.toHaveBeenCalled();
    });

    test("takes the deployment an environment-scoped alarm's state names in its reasonData, with no SSM call", async () => {
      const slug = await resolveDeploymentSlug({
        alarmName: "ci-env-live-image-missing",
        env: "ci",
        reasonData: { deployment: "ci-set2", deployments: ["ci-set2"], problems: [] },
      });
      expect(slug).toBe("ci-set2");
      expect(mockSsmSend).not.toHaveBeenCalled();
    });

    test("ignores a reasonData deployment that is not an environment's deployment name", async () => {
      mockSsmSend.mockResolvedValue({ Parameter: { Value: "prod-from-ssm" } });
      const slug = await resolveDeploymentSlug({
        alarmName: "prod-env-live-image-missing",
        env: "prod-test-reasondata",
        reasonData: { deployment: "../../etc" },
      });
      expect(slug).toBe("prod-from-ssm");
    });

    test("calls SSM once for an environment-scoped alarm and caches the answer across two invocations", async () => {
      mockSsmSend.mockResolvedValue({ Parameter: { Value: "prod-cached-slug" } });

      const first = await resolveDeploymentSlug({ alarmName: "prod-env-hmrc-submission-failure", env: "prod-test-cache" });
      const second = await resolveDeploymentSlug({ alarmName: "prod-env-bundle-cap-reached", env: "prod-test-cache" });

      expect(first).toBe("prod-cached-slug");
      expect(second).toBe("prod-cached-slug");
      expect(mockSsmSend).toHaveBeenCalledTimes(1);
    });

    test("returns null when the sweep has set the pointer to the sentinel None", async () => {
      mockSsmSend.mockResolvedValue({ Parameter: { Value: "None" } });

      const slug = await resolveDeploymentSlug({ alarmName: "prod-env-hmrc-submission-failure", env: "prod-test-none" });

      expect(slug).toBeNull();
    });

    test("returns null rather than throwing when the parameter does not exist", async () => {
      const error = new Error("not found");
      error.name = "ParameterNotFound";
      mockSsmSend.mockRejectedValue(error);

      const slug = await resolveDeploymentSlug({ alarmName: "prod-env-hmrc-submission-failure", env: "prod-test-missing" });

      expect(slug).toBeNull();
    });
  });

  describe("findOpenIssueByAlarmFamily", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    test("returns the matching open issue by exact family title", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve([
            { number: 42, title: "[ALARM] ci-app-health-failed" },
            { number: 7, title: "[ALARM] some-other-alarm" },
          ]),
      });

      const issue = await findOpenIssueByAlarmFamily("gh-token", "diy-accounting-uk/submit.diyaccounting.co.uk", "ci-app-health-failed");
      expect(issue.number).toBe(42);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const [url, options] = global.fetch.mock.calls[0];
      expect(url).toBe(
        "https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues?state=open&labels=alarm&per_page=100",
      );
      expect(options.headers.Authorization).toBe("Bearer gh-token");
    });

    test("returns null when no open issue matches", async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve([]) });
      const issue = await findOpenIssueByAlarmFamily("gh-token", "diy-accounting-uk/submit.diyaccounting.co.uk", "ci-app-health-failed");
      expect(issue).toBeNull();
    });

    test("throws on a non-ok list response", async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 403, text: () => Promise.resolve("rate limited") });
      await expect(
        findOpenIssueByAlarmFamily("gh-token", "diy-accounting-uk/submit.diyaccounting.co.uk", "ci-app-health-failed"),
      ).rejects.toThrow("GitHub issues list API error: 403");
    });

    test("a second invocation for the same alarm and timestamp creates no issue once the first has landed", async () => {
      // Reproduces #210/#212: two invocations of the same SNS notification, the second running
      // only after the first's create has completed (what the Lambda's reserved concurrency of
      // 1 guarantees in production). The list endpoint is consistent, so the second invocation's
      // list call sees the issue the first invocation just created and finds it by exact title.
      const created = { number: 300, title: "[ALARM] prod-env-github-probe-failed" };
      global.fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) });
      const first = await findOpenIssueByAlarmFamily(
        "gh-token",
        "diy-accounting-uk/submit.diyaccounting.co.uk",
        "prod-env-github-probe-failed",
      );
      expect(first).toBeNull();

      global.fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([created]) });
      const second = await findOpenIssueByAlarmFamily(
        "gh-token",
        "diy-accounting-uk/submit.diyaccounting.co.uk",
        "prod-env-github-probe-failed",
      );
      expect(second).toEqual(created);
    });
  });

  describe("handler", () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
      process.env.GITHUB_REPO = "diy-accounting-uk/submit.diyaccounting.co.uk";
      process.env.GITHUB_APP_ID = "12345";
      process.env.GITHUB_APP_INSTALLATION_ID = "67890";
      process.env.GITHUB_APP_PRIVATE_KEY_SECRET_ID = "ci/submit/github/ops_app_private_key";
      mockSecretsSend.mockReset();
      mockSecretsSend.mockResolvedValue({ SecretString: "test-private-key" });
      mockGetInstallationAccessToken.mockReset();
      mockGetInstallationAccessToken.mockResolvedValue("gh-token-abc");
      mockSsmSend.mockReset();
      // Every alarm the handler tests fire is either deployment-scoped (its slug comes
      // straight off the alarm name, no SSM call) or shares this fallback answer for the
      // environment-scoped ones; no test here asserts on the resolved slug's value.
      mockSsmSend.mockResolvedValue({ Parameter: { Value: "ci-mockdeploy" } });
      mockCloudWatchSend.mockReset();
      mockAlarmLockSend.mockReset();
      // Every test claims its alarm transition by default; tests exercising the dedupe path
      // itself override this.
      mockAlarmLockSend.mockResolvedValue({});
    });

    afterEach(() => {
      process.env = { ...originalEnv };
      vi.restoreAllMocks();
    });

    test("throws when GITHUB_APP_ID is not set", async () => {
      delete process.env.GITHUB_APP_ID;
      await expect(handler(ALARM_EVENT)).rejects.toThrow("GITHUB_APP_ID environment variable is required");
    });

    test("skips issue creation when the alarm state is not ALARM", async () => {
      global.fetch = vi.fn();
      await handler({
        source: "aws.cloudwatch",
        detail: { alarmName: "ci-app-health-failed", state: { value: "OK" }, previousState: { value: "ALARM" } },
      });
      expect(global.fetch).not.toHaveBeenCalled();
      expect(mockSecretsSend).not.toHaveBeenCalled();
    });

    test("throws when GITHUB_REPO is not set", async () => {
      delete process.env.GITHUB_REPO;
      await expect(handler(ALARM_EVENT)).rejects.toThrow("GITHUB_REPO environment variable is required");
    });

    test("creates a new issue when no open issue exists for the alarm", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({ number: 101, html_url: "https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk/issues/101" }),
        });

      await handler(ALARM_EVENT);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const [listUrl] = global.fetch.mock.calls[0];
      expect(listUrl).toBe(
        "https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues?state=open&labels=alarm&per_page=100",
      );
      const [createUrl, createOptions] = global.fetch.mock.calls[1];
      expect(createUrl).toBe("https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues");
      const createBody = JSON.parse(createOptions.body);
      expect(createBody.title).toBe("[ALARM] ci-app-health-failed");
      expect(createBody.body).toContain("OK → ALARM");
    });

    test("a second invocation of the same alarm state change creates no issue once the first has landed", async () => {
      // Second line of defence (see the ConditionalCheckFailedException tests below for the
      // primary one): two invocations that each won their own alarm-issue-lock claim - a
      // distinct alarm transition in the same family, or the lock table skipped - still land
      // on one issue, because the second invocation's list call sees the issue the first
      // invocation just created (the list endpoint is consistent, unlike search) and comments
      // on it instead of creating a duplicate. Reproduces #210/#212.
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      const created = {
        number: 101,
        html_url: "https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk/issues/101",
        title: "[ALARM] ci-app-health-failed",
      };
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(created) });
      await handler(ALARM_EVENT);
      expect(global.fetch).toHaveBeenCalledTimes(2);

      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([created]) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: 1 }) });
      await handler(ALARM_EVENT);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const [secondUrl, secondOptions] = global.fetch.mock.calls[1];
      expect(secondUrl).toBe("https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues/101/comments");
      expect(secondOptions.method).toBe("POST");
      expect(secondUrl).not.toBe("https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues");
    });

    test("a ConditionalCheckFailedException on the alarm-issue-lock claim ends the invocation without a GitHub create", async () => {
      const error = new Error("The conditional request failed");
      error.name = "ConditionalCheckFailedException";
      mockAlarmLockSend.mockRejectedValue(error);
      global.fetch = vi.fn();

      await handler(ALARM_EVENT);

      expect(global.fetch).not.toHaveBeenCalled();
      expect(mockSecretsSend).not.toHaveBeenCalled();
    });

    test("two concurrent invocations of the same alarm transition create exactly one GitHub issue", async () => {
      // Reproduces #273/#274: two deployments' own copies of this Lambda, each invoked for the
      // same environment-scoped alarm transition at the same moment. Only the caller whose
      // conditional put on the alarm-issue-lock table succeeds goes on to call GitHub at all.
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      let putAttempts = 0;
      mockAlarmLockSend.mockImplementation(() => {
        putAttempts += 1;
        if (putAttempts === 1) return Promise.resolve({});
        const error = new Error("The conditional request failed");
        error.name = "ConditionalCheckFailedException";
        return Promise.reject(error);
      });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({ number: 101, html_url: "https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk/issues/101" }),
        });

      await Promise.all([handler(ALARM_EVENT), handler(ALARM_EVENT)]);

      expect(putAttempts).toBe(2);
      const createCalls = global.fetch.mock.calls.filter(
        ([url, options]) =>
          url === "https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues" && options?.method === "POST",
      );
      expect(createCalls.length).toBe(1);
    });

    test("comments on the existing open issue instead of creating a duplicate", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve([{ number: 55, title: "[ALARM] ci-app-health-failed" }]),
        })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: 1 }) });

      await handler(ALARM_EVENT);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const [commentUrl, commentOptions] = global.fetch.mock.calls[1];
      expect(commentUrl).toBe("https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues/55/comments");
      expect(JSON.parse(commentOptions.body).body).toContain("OK → ALARM");
    });

    test("creates an issue titled with the family key for a deployment-scoped alarm", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ number: 101, html_url: "https://github.com/x/y/issues/101" }),
        });

      await handler(deploymentAlarmEvent("prod-a0f41c7-app-api-5xx"));

      const [listUrl] = global.fetch.mock.calls[0];
      expect(listUrl).toBe(
        "https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues?state=open&labels=alarm&per_page=100",
      );
      const [, createOptions] = global.fetch.mock.calls[1];
      const createBody = JSON.parse(createOptions.body);
      expect(createBody.title).toBe("[ALARM] prod-app-api-5xx");
      expect(createBody.body).toContain("prod-a0f41c7-app-api-5xx");
    });

    test("a second deployment's alarm in the same family comments on the first deployment's open issue", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve([{ number: 200, title: "[ALARM] prod-app-api-5xx" }]),
        })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: 1 }) });

      await handler(deploymentAlarmEvent("prod-9050bb5-app-api-5xx"));

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const [commentUrl, commentOptions] = global.fetch.mock.calls[1];
      expect(commentUrl).toBe("https://api.github.com/repos/diy-accounting-uk/submit.diyaccounting.co.uk/issues/200/comments");
      const commentBody = JSON.parse(commentOptions.body).body;
      expect(commentBody).toContain("prod-9050bb5-app-api-5xx");
    });

    test("an OK from one deployment never closes or comments on the family issue another deployment opened", async () => {
      global.fetch = vi.fn();

      await handler(deploymentAlarmEvent("prod-9050bb5-app-api-5xx", "OK", "ALARM"));

      expect(global.fetch).not.toHaveBeenCalled();
      expect(mockSecretsSend).not.toHaveBeenCalled();
    });

    test("a stack error alarm's issue names each function that logged the errors, with no request id or message", async () => {
      mockLogsSend.mockReset();
      mockLogsSend.mockImplementation((command) => {
        if (command.name === "DescribeMetricFilters") {
          return Promise.resolve({
            metricFilters: [
              { logGroupName: "/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-post" },
              { logGroupName: "/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-get" },
            ],
          });
        }
        if (command.name === "StartQuery") return Promise.resolve({ queryId: "q-1" });
        return Promise.resolve({
          status: "Complete",
          results: [
            [
              { field: "@timestamp", value: "2026-08-31 11:56:01.000" },
              { field: "@log", value: "367191799875:/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-post" },
              { field: "requestId", value: "req-secret-1" },
              { field: "errorMessage", value: "HMRC VAT return POST failed" },
            ],
            [
              { field: "@timestamp", value: "2026-08-31 11:58:30.000" },
              { field: "@log", value: "367191799875:/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-post" },
              { field: "requestId", value: "req-secret-2" },
              { field: "errorMessage", value: "HMRC VAT return POST failed" },
            ],
          ],
        });
      });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ number: 300, html_url: "https://example.test/300" }) });

      const event = deploymentAlarmEvent("prod-0f68ed8-app-hmrc-stack-errors");
      event.detail.configuration = {
        metrics: [{ metricStat: { period: 300, metric: { namespace: "Submit/LambdaLogs", name: "prod-0f68ed8-app-hmrc-stack-errors" } } }],
      };
      await handler(event);

      const createBody = JSON.parse(global.fetch.mock.calls[1][1].body);
      expect(createBody.title).toBe("[ALARM] prod-app-hmrc-stack-errors");
      expect(createBody.body).toContain(
        "### Functions\n\n- `prod-0f68ed8-app-hmrc-vat-return-post`: 2 error lines, 2026-08-31T11:56:01.000Z to 2026-08-31T11:58:30.000Z",
      );
      expect(createBody.body).toContain(
        "`/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-post` (triggering), `/aws/lambda/prod-0f68ed8-app-hmrc-vat-return-get`",
      );
      expect(createBody.body).not.toContain("req-secret");
      expect(createBody.body).not.toContain("HMRC VAT return POST failed");
      const metricFilterCall = mockLogsSend.mock.calls.find(([command]) => command.name === "DescribeMetricFilters")[0];
      expect(metricFilterCall.input).toMatchObject({
        metricName: "prod-0f68ed8-app-hmrc-stack-errors",
        metricNamespace: "Submit/LambdaLogs",
      });
    });

    test("posts an issue body containing both the Logs Insights and the X-Ray URL for a submission-failure alarm", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ number: 111, html_url: "https://github.com/x/y/issues/111" }),
        });

      await handler(deploymentAlarmEvent("prod-env-hmrc-submission-failure"));

      const [, createOptions] = global.fetch.mock.calls[1];
      const createBody = JSON.parse(createOptions.body);
      expect(createBody.body).toContain("logsV2:logs-insights");
      expect(createBody.body).toContain("/xray/home");
    });

    test("posts an issue body with no Logs Insights link and the stated reason for a RUM alarm", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ number: 112, html_url: "https://github.com/x/y/issues/112" }),
        });

      const event = {
        source: "aws.cloudwatch",
        region: "eu-west-2",
        resources: ["arn:aws:cloudwatch:eu-west-2:367191799875:alarm:prod-env-rum-js-errors"],
        detail: {
          alarmName: "prod-env-rum-js-errors",
          state: { value: "ALARM", reason: "Threshold crossed", timestamp: "2026-08-31T12:00:00.000+0000" },
          previousState: { value: "OK" },
          configuration: {
            metrics: [{ metricStat: { period: 300, metric: { namespace: "AWS/RUM", name: "JsErrorCount", dimensions: {} } } }],
          },
        },
      };

      await handler(event);

      const [, createOptions] = global.fetch.mock.calls[1];
      const createBody = JSON.parse(createOptions.body);
      expect(createBody.body).not.toContain("logsV2:logs-insights");
      expect(createBody.body).toContain("No log group applies:");
    });

    test("comments with both links on a repeat alarm, and the comment body carries no log text", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve([{ number: 55, title: "[ALARM] prod-env-hmrc-submission-failure" }]),
        })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: 1 }) });

      await handler(deploymentAlarmEvent("prod-env-hmrc-submission-failure"));

      const [, commentOptions] = global.fetch.mock.calls[1];
      const commentBody = JSON.parse(commentOptions.body).body;
      expect(commentBody).toContain("logsV2:logs-insights");
      expect(commentBody).toContain("/xray/home");
    });

    test("a silenced deployment's ALARM event opens no issue and makes no GitHub call", async () => {
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      mockSsmSend.mockImplementation((command) => {
        if (command.input?.Name === "/submit/prod/alarm-silence/a0f41c7") {
          return Promise.resolve({
            Parameter: { Value: JSON.stringify({ firstSilencedAt: new Date().toISOString(), expiresAt }) },
          });
        }
        return Promise.resolve({ Parameter: { Value: "ci-mockdeploy" } });
      });
      global.fetch = vi.fn();

      await handler(deploymentAlarmEvent("prod-a0f41c7-app-api-5xx"));

      expect(global.fetch).not.toHaveBeenCalled();
      expect(mockSecretsSend).not.toHaveBeenCalled();
    });

    test("an env alarm is never silenced: it carries no deployment slug, so no alarm-silence parameter is ever read", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ number: 200, html_url: "https://github.com/x/y/issues/200" }),
        });

      await handler(deploymentAlarmEvent("prod-env-hmrc-submission-failure"));

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const silenceParameterReads = mockSsmSend.mock.calls.filter(([command]) =>
        String(command.input?.Name).startsWith("/submit/prod/alarm-silence/"),
      );
      expect(silenceParameterReads).toEqual([]);
    });

    test("no issue or comment body ever contains the string reasonData", async () => {
      mockSecretsSend.mockResolvedValue({ SecretString: "gh-token-abc" });
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ number: 113, html_url: "https://github.com/x/y/issues/113" }),
        });

      const event = {
        ...deploymentAlarmEvent("prod-env-hmrc-submission-failure"),
      };
      event.detail.state.reasonData = JSON.stringify({
        version: "1.0",
        queryDate: "2026-09-05T22:04:50.762+0000",
        statistic: "Average",
        period: 7200,
        recentDatapoints: [],
        threshold: 90.0,
        evaluatedDatapoints: [{ timestamp: "2026-09-05T20:04:00.000Z" }],
      });

      await handler(event);

      const [, createOptions] = global.fetch.mock.calls[1];
      const createBody = JSON.parse(createOptions.body);
      expect(createBody.body).not.toContain("reasonData");
      expect(createBody.body).not.toContain("recentDatapoints");
    });
  });
});
