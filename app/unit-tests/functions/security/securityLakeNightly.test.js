// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  toJsonLines,
  mapSecurityHubFinding,
  fetchSecurityHubFindings,
  mapGuardDutyFinding,
  fetchGuardDutyFindings,
  aggregateGithubAlertCounts,
  fetchGithubAlertRows,
  nextPageUrl,
  computeDaysRemaining,
  readLifecycleToml,
  buildLifecycleRows,
  acmCertificateEndDate,
  minDaysBeforeAlarm,
  fetchWafBlockRows,
  readRotationToml,
  buildRotationRows,
  rotationSchedule,
} from "@app/functions/security/securityLakeNightly.js";

function writeTempToml(contents) {
  const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "security-lake-")), "test.toml");
  fs.writeFileSync(filePath, contents);
  return filePath;
}

describe("toJsonLines", () => {
  test("writes one JSON object per line with a trailing newline", () => {
    const output = toJsonLines([{ a: 1 }, { b: 2 }]);
    expect(output).toBe('{"a":1}\n{"b":2}\n');
  });

  test("an empty list still produces a valid (empty) string", () => {
    expect(toJsonLines([])).toBe("");
  });
});

describe("Security Hub", () => {
  test("mapSecurityHubFinding flattens the fields the lake table expects", () => {
    const row = mapSecurityHubFinding(
      {
        Id: "finding-1",
        Title: "Example",
        Severity: { Label: "HIGH", Normalized: 70 },
        Types: ["Software and Configuration Checks"],
        Resources: [{ Id: "arn:aws:s3:::bucket", Type: "AwsS3Bucket" }],
        RecordState: "ACTIVE",
        Workflow: { Status: "NEW" },
        GeneratorId: "aws-foundational-security-best-practices/v/1.0.0/S3.1",
        FirstObservedAt: "2026-09-01T00:00:00.000Z",
        UpdatedAt: "2026-09-07T00:00:00.000Z",
      },
      "2026-09-08",
    );
    expect(row).toMatchObject({
      dt: "2026-09-08",
      finding_id: "finding-1",
      severity_label: "HIGH",
      severity_normalized: 70,
      resource_id: "arn:aws:s3:::bucket",
      resource_type: "AwsS3Bucket",
      record_state: "ACTIVE",
      workflow_status: "NEW",
    });
  });

  test("fetchSecurityHubFindings pages through NextToken and writes a heartbeat row when empty", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ Findings: [{ Id: "f1" }], NextToken: "page2" })
      .mockResolvedValueOnce({ Findings: [{ Id: "f2" }], NextToken: undefined });
    const rows = await fetchSecurityHubFindings({ send }, "2026-09-08");
    expect(rows).toHaveLength(2);
    expect(send).toHaveBeenCalledTimes(2);

    const emptySend = vi.fn().mockResolvedValueOnce({ Findings: [], NextToken: undefined });
    const emptyRows = await fetchSecurityHubFindings({ send: emptySend }, "2026-09-08");
    expect(emptyRows).toEqual([expect.objectContaining({ dt: "2026-09-08", zero_findings: true })]);
  });
});

describe("GuardDuty", () => {
  test("mapGuardDutyFinding flattens the fields the lake table expects", () => {
    const row = mapGuardDutyFinding(
      {
        Id: "guardduty-1",
        Type: "Recon:EC2/PortProbeUnprotectedPort",
        Severity: 2,
        Resource: { ResourceType: "Instance" },
        Region: "eu-west-2",
        AccountId: "111111111111",
        Title: "Example",
        CreatedAt: "2026-09-07T00:00:00.000Z",
        UpdatedAt: "2026-09-08T00:00:00.000Z",
      },
      "2026-09-08",
    );
    expect(row).toMatchObject({ finding_id: "guardduty-1", type: "Recon:EC2/PortProbeUnprotectedPort", severity: 2 });
  });

  test("fetchGuardDutyFindings walks every detector and writes a heartbeat row when empty", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ DetectorIds: ["detector-1"] })
      .mockResolvedValueOnce({ FindingIds: ["f1"], NextToken: undefined })
      .mockResolvedValueOnce({ Findings: [{ Id: "f1", Type: "T" }] });
    const rows = await fetchGuardDutyFindings({ send }, "2026-09-08");
    expect(rows).toEqual([expect.objectContaining({ finding_id: "f1" })]);

    const emptySend = vi.fn().mockResolvedValueOnce({ DetectorIds: [] });
    const emptyRows = await fetchGuardDutyFindings({ send: emptySend }, "2026-09-08");
    expect(emptyRows).toEqual([expect.objectContaining({ zero_findings: true })]);
  });
});

describe("GitHub alert counts", () => {
  test("nextPageUrl parses the Link header and returns the next URL when present", () => {
    const link = '<https://api.github.com/page2>; rel="next", <https://api.github.com/last>; rel="last"';
    expect(nextPageUrl(link)).toBe("https://api.github.com/page2");
  });

  test("nextPageUrl returns null when Link header is missing", () => {
    expect(nextPageUrl(null)).toBeNull();
    expect(nextPageUrl(undefined)).toBeNull();
  });

  test('nextPageUrl returns null when Link header has no rel="next"', () => {
    const link = '<https://api.github.com/prev>; rel="prev", <https://api.github.com/last>; rel="last"';
    expect(nextPageUrl(link)).toBeNull();
  });

  test("nextPageUrl extracts next URL from a header with multiple relations", () => {
    const link =
      '<https://api.github.com/first>; rel="first", <https://api.github.com/next>; rel="next", <https://api.github.com/last>; rel="last"';
    expect(nextPageUrl(link)).toBe("https://api.github.com/next");
  });

  test("aggregateGithubAlertCounts groups by severity and finds the oldest alert", () => {
    const alerts = [
      { created_at: "2026-09-01T00:00:00Z", rule: { severity: "high" } },
      { created_at: "2026-08-01T00:00:00Z", rule: { severity: "high" } },
      { created_at: "2026-09-05T00:00:00Z", rule: { severity: "low" } },
    ];
    const rows = aggregateGithubAlertCounts("code_scanning", alerts, (a) => a.rule.severity, "2026-09-08");
    expect(rows).toEqual(
      expect.arrayContaining([
        { dt: "2026-09-08", alert_type: "code_scanning", severity: "high", count: 2, oldest_created_at: "2026-08-01T00:00:00Z" },
        { dt: "2026-09-08", alert_type: "code_scanning", severity: "low", count: 1, oldest_created_at: "2026-09-05T00:00:00Z" },
      ]),
    );
  });

  test("aggregateGithubAlertCounts writes a zero row when there are no open alerts", () => {
    const rows = aggregateGithubAlertCounts("secret_scanning", [], () => "n/a", "2026-09-08");
    expect(rows).toEqual([{ dt: "2026-09-08", alert_type: "secret_scanning", severity: null, count: 0, oldest_created_at: null }]);
  });

  test("fetchGithubAlertRows calls all three GitHub alert endpoints", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: async () => [],
    });
    const rows = await fetchGithubAlertRows(fetchImpl, "test-token", "diy-accounting-uk/submit.diyaccounting.co.uk", "2026-09-08");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(rows).toHaveLength(3);
    expect(fetchImpl.mock.calls[0][0]).toContain("code-scanning/alerts");
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe("Bearer test-token");
  });

  test("fetchGithubAlertRows follows Link header cursors across multiple pages", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        headers: { get: () => '<https://api.github.com/repos/r/code-scanning/alerts?state=open&per_page=100&after=abc>; rel="next"' },
        json: async () => [{ id: "alert1", created_at: "2026-09-01", rule: { severity: "high" } }],
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: { get: () => null },
        json: async () => [{ id: "alert2", created_at: "2026-09-02", rule: { severity: "low" } }],
      })
      .mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: async () => [],
      });
    const rows = await fetchGithubAlertRows(fetchImpl, "test-token", "r", "2026-09-08");
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(fetchImpl.mock.calls[0][0]).toContain("state=open&per_page=100");
    expect(fetchImpl.mock.calls[0][0]).not.toMatch(/[?&]page=/);
    expect(fetchImpl.mock.calls[1][0]).toBe("https://api.github.com/repos/r/code-scanning/alerts?state=open&per_page=100&after=abc");
  });

  test("fetchGithubAlertRows publishes a null row for a 400 error with body, including status and message in the error log", async () => {
    const errorBody = JSON.stringify({ message: "Pagination using the `page` parameter is not supported." });
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 400, text: async () => errorBody })
      .mockResolvedValue({ ok: true, headers: { get: () => null }, json: async () => [] });
    const rows = await fetchGithubAlertRows(fetchImpl, "t", "r", "2026-09-08");
    expect(rows).toEqual(
      expect.arrayContaining([{ dt: "2026-09-08", alert_type: "code_scanning", severity: null, count: null, oldest_created_at: null }]),
    );
    expect(rows).toHaveLength(3);
  });

  test("fetchGithubAlertRows publishes a null row for an endpoint that fails, instead of aborting the run", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 403, text: async () => "forbidden" })
      .mockResolvedValue({ ok: true, headers: { get: () => null }, json: async () => [] });
    const rows = await fetchGithubAlertRows(fetchImpl, "t", "r", "2026-09-08");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(rows).toEqual(
      expect.arrayContaining([{ dt: "2026-09-08", alert_type: "code_scanning", severity: null, count: null, oldest_created_at: null }]),
    );
    expect(rows).toHaveLength(3);
  });
});

describe("lifecycle calendar", () => {
  test("computeDaysRemaining rounds to the nearest day", () => {
    const now = new Date("2026-09-08T00:00:00Z");
    expect(computeDaysRemaining("2026-09-18", now)).toBe(10);
    expect(computeDaysRemaining("2026-09-01", now)).toBe(-7);
    expect(computeDaysRemaining("", now)).toBeNull();
    expect(computeDaysRemaining(null, now)).toBeNull();
  });

  test("readLifecycleToml parses the [[lifecycle]] array", () => {
    const tomlPath = writeTempToml(`
[[lifecycle]]
name = "Widget"
kind = "dependency"
current = "1.0"
end_date = "2026-12-01"
source = "https://example.test"
`);
    const entries = readLifecycleToml(tomlPath);
    expect(entries).toEqual([
      { name: "Widget", kind: "dependency", current: "1.0", end_date: "2026-12-01", source: "https://example.test" },
    ]);
  });

  test("buildLifecycleRows uses the toml's own end_date when no live product slug matches", async () => {
    const tomlPath = writeTempToml(`
[[lifecycle]]
name = "ACM Certificate"
kind = "certificate"
current = "arn:aws:acm:..."
end_date = "2027-02-06"
source = "aws acm describe-certificate"
`);
    const fetchImpl = vi.fn();
    const rows = await buildLifecycleRows(fetchImpl, tomlPath, "2026-09-08", { now: new Date("2026-09-08T00:00:00Z") });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(rows).toEqual([expect.objectContaining({ name: "ACM Certificate", end_date: "2027-02-06", days_remaining: 151 })]);
  });

  test("buildLifecycleRows fetches a live end date for a known product slug and derives the Lambda deprecation date", async () => {
    const tomlPath = writeTempToml(`
[[lifecycle]]
name = "Lambda Node.js Runtime"
kind = "runtime"
current = "24.0"
end_date = ""
source = "https://nodejs.org/about/releases/"
`);
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ cycle: "24", eol: "2028-04-30" }],
    });
    const rows = await buildLifecycleRows(fetchImpl, tomlPath, "2026-09-08", { now: new Date("2026-09-08T00:00:00Z") });
    expect(fetchImpl).toHaveBeenCalledWith("https://endoflife.date/api/nodejs.json");
    // 30-day grace period applied on top of the upstream EOL date.
    expect(rows[0].end_date).toBe("2028-05-30");
  });

  test("buildLifecycleRows leaves end_date unfilled when endoflife.date 404s", async () => {
    const tomlPath = writeTempToml(`
[[lifecycle]]
name = "AWS CDK"
kind = "dependency"
current = "2.266.0"
end_date = ""
source = "pom.xml"
`);
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const rows = await buildLifecycleRows(fetchImpl, tomlPath, "2026-09-08");
    expect(rows[0].end_date).toBeNull();
    expect(rows[0].days_remaining).toBeNull();
  });

  test("minDaysBeforeAlarm ignores rows with no known end date", () => {
    expect(minDaysBeforeAlarm([{ days_remaining: 90 }, { days_remaining: null }, { days_remaining: 100 }])).toBe(30);
    expect(minDaysBeforeAlarm([{ days_remaining: null }])).toBeNull();
    expect(minDaysBeforeAlarm([])).toBeNull();
  });

  test("minDaysBeforeAlarm subtracts each row's alarm_days and defaults to 60", () => {
    expect(minDaysBeforeAlarm([{ days_remaining: 45, alarm_days: 21 }])).toBe(24);
    expect(minDaysBeforeAlarm([{ days_remaining: 20, alarm_days: 21 }])).toBe(-1);
    expect(minDaysBeforeAlarm([{ days_remaining: 45 }])).toBe(-15);
    expect(minDaysBeforeAlarm([{ days_remaining: 45, alarm_days: 21 }, { days_remaining: 80 }])).toBe(20);
  });

  test("buildLifecycleRows carries alarm_days from the toml and defaults it to 60", async () => {
    const tomlPath = writeTempToml(`
[[lifecycle]]
name = "Short window"
kind = "certificate"
current = "a"
end_date = "2026-11-29"
alarm_days = 21
source = "s"

[[lifecycle]]
name = "Default window"
kind = "certificate"
current = "b"
end_date = "2027-02-06"
source = "s"
`);
    const rows = await buildLifecycleRows(vi.fn(), tomlPath, "2026-09-30", { now: new Date("2026-09-30T00:00:00Z") });
    expect(rows.map((row) => row.alarm_days)).toEqual([21, 60]);
  });
});

describe("ACM certificate end dates", () => {
  const PROD_ACCOUNT = "972912397388";
  const CI_ACCOUNT = "367191799875";
  const ARN = `arn:aws:acm:eu-west-2:${PROD_ACCOUNT}:certificate/eea7a266-4b80-42d9-9d10-39af2455ce5b`;
  const tomlWith = (current) =>
    writeTempToml(`
[[lifecycle]]
name = "ACM Certificate (*.submit.diyaccounting.co.uk, prod)"
kind = "certificate"
current = "${current}"
end_date = "2027-02-06"
alarm_days = 30
source = "aws acm describe-certificate"
`);

  test("acmCertificateEndDate describes the certificate in the Region its ARN names and answers NotAfter as a date", async () => {
    const send = vi.fn().mockResolvedValue({ Certificate: { NotAfter: new Date("2027-08-05T23:59:59Z") } });
    const clientFor = vi.fn().mockReturnValue({ send });

    expect(await acmCertificateEndDate(ARN, clientFor)).toBe("2027-08-05");
    expect(clientFor).toHaveBeenCalledWith("eu-west-2");
    expect(send.mock.calls[0][0].input).toEqual({ CertificateArn: ARN });
  });

  test("acmCertificateEndDate answers null for a value that is not an ACM certificate ARN, and asks ACM nothing", async () => {
    const clientFor = vi.fn();

    expect(await acmCertificateEndDate("local.submit.diyaccounting.co.uk", clientFor)).toBeNull();
    expect(clientFor).not.toHaveBeenCalled();
  });

  test("buildLifecycleRows takes an ACM entry's end date from ACM, so a renewal moves it, and keeps the entry's alarm_days", async () => {
    const certificateEndDate = vi.fn().mockResolvedValue("2027-08-05");

    const rows = await buildLifecycleRows(vi.fn(), tomlWith(ARN), "2026-12-08", {
      accountId: PROD_ACCOUNT,
      now: new Date("2026-12-08T00:00:00Z"),
      certificateEndDate,
    });

    expect(certificateEndDate).toHaveBeenCalledWith(ARN);
    expect(rows).toEqual([expect.objectContaining({ end_date: "2027-08-05", days_remaining: 240, alarm_days: 30 })]);
    expect(minDaysBeforeAlarm(rows)).toBe(210);
  });

  test("buildLifecycleRows keeps the toml's end date when ACM cannot describe the certificate", async () => {
    const certificateEndDate = vi.fn().mockRejectedValue(new Error("AccessDeniedException"));

    const rows = await buildLifecycleRows(vi.fn(), tomlWith(ARN), "2026-12-08", {
      accountId: PROD_ACCOUNT,
      now: new Date("2026-12-08T00:00:00Z"),
      certificateEndDate,
    });

    expect(rows[0].end_date).toBe("2027-02-06");
    expect(rows[0].days_remaining).toBe(60);
  });

  test("buildLifecycleRows asks ACM nothing for an entry whose current is not an ACM certificate ARN", async () => {
    const certificateEndDate = vi.fn();

    await buildLifecycleRows(vi.fn(), tomlWith("local.submit.diyaccounting.co.uk"), "2026-12-08", {
      now: new Date("2026-12-08T00:00:00Z"),
      certificateEndDate,
    });

    expect(certificateEndDate).not.toHaveBeenCalled();
  });

  test("buildLifecycleRows gives no row for an ACM certificate in another account, and asks ACM nothing", async () => {
    const certificateEndDate = vi.fn().mockRejectedValue(new Error("AccessDeniedException"));

    const rows = await buildLifecycleRows(vi.fn(), tomlWith(ARN), "2027-01-07", {
      accountId: CI_ACCOUNT,
      now: new Date("2027-01-07T00:00:00Z"),
      certificateEndDate,
    });

    expect(rows).toEqual([]);
    expect(minDaysBeforeAlarm(rows)).toBeNull();
    expect(certificateEndDate).not.toHaveBeenCalled();
  });

  test("buildLifecycleRows refuses an ACM entry when it is not told which account it runs in", async () => {
    await expect(
      buildLifecycleRows(vi.fn(), tomlWith(ARN), "2026-12-08", { now: new Date("2026-12-08T00:00:00Z"), certificateEndDate: vi.fn() }),
    ).rejects.toThrow("buildLifecycleRows needs the running account");
  });
});

describe("WAF blocks", () => {
  test("fetchWafBlockRows writes a heartbeat row when no WAF log group exists for this environment", async () => {
    const send = vi.fn().mockResolvedValueOnce({ logGroups: [] });
    const rows = await fetchWafBlockRows({ send }, "ci", "2026-09-08");
    expect(rows).toEqual([expect.objectContaining({ zero_findings: true, blocks: 0 })]);
  });

  test("fetchWafBlockRows aggregates Logs Insights results per rule", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ logGroups: [{ logGroupName: "aws-waf-logs-ci-abc123-app" }] })
      .mockResolvedValueOnce({ queryId: "query-1" })
      .mockResolvedValueOnce({
        status: "Complete",
        results: [
          [
            { field: "terminatingRuleId", value: "AWS-AWSManagedRulesCommonRuleSet" },
            { field: "blocks", value: "12" },
          ],
        ],
      });
    const rows = await fetchWafBlockRows({ send }, "ci", "2026-09-08");
    expect(rows).toEqual([
      expect.objectContaining({ rule: "AWS-AWSManagedRulesCommonRuleSet", blocks: 12, log_group: "aws-waf-logs-ci-abc123-app" }),
    ]);
  });
});

describe("rotation record", () => {
  test("readRotationToml parses the [[secret]] array", () => {
    const tomlPath = writeTempToml(`
[[secret]]
name = "stripe/secret_key"
console = "Stripe"
last_rotated = ""
`);
    expect(readRotationToml(tomlPath)).toEqual([{ name: "stripe/secret_key", console: "Stripe", last_rotated: "" }]);
  });

  test("buildRotationRows reads the rotated-at tag off each secret", async () => {
    const tomlPath = writeTempToml(`
[[secret]]
name = "stripe/secret_key"
console = "Stripe"
last_rotated = ""

[[secret]]
name = "missing/secret"
console = "Nowhere"
last_rotated = ""
`);
    const send = vi
      .fn()
      .mockResolvedValueOnce({ Tags: [{ Key: "rotated-at", Value: "2026-08-01" }] })
      .mockRejectedValueOnce(Object.assign(new Error("not found"), { name: "ResourceNotFoundException" }));
    const rows = await buildRotationRows({ send }, tomlPath, "ci", "2026-09-08", new Date("2026-09-08T00:00:00Z"));
    expect(rows).toEqual([
      expect.objectContaining({ secret_name: "stripe/secret_key", found: true, rotated_at: "2026-08-01", age_days: 38 }),
      expect.objectContaining({ secret_name: "missing/secret", found: false }),
    ]);
  });

  test("buildRotationRows reads a github-store entry from last_rotated and calls no AWS", async () => {
    const tomlPath = writeTempToml(`
[[secret]]
name = "RELEASE_PAT"
console = "GitHub"
last_rotated = "2026-09-16"
expires_at = "2026-12-30"
store = "github"
location = "repo"
`);
    const send = vi.fn();
    const rows = await buildRotationRows({ send }, tomlPath, "ci", "2026-09-08", new Date("2026-09-08T00:00:00Z"));
    expect(send).not.toHaveBeenCalled();
    expect(rows).toEqual([
      expect.objectContaining({
        secret_name: "RELEASE_PAT",
        store: "github",
        rotated_at: "2026-09-16",
        expires_at: "2026-12-30",
        days_to_due: 113,
        status: "ok",
      }),
    ]);
  });

  test("buildRotationRows falls back to last_rotated when the secret has no rotated-at tag", async () => {
    const tomlPath = writeTempToml(`
[[secret]]
name = "user-sub-hash-salt"
console = "Generated"
last_rotated = "2026-02-21"
max_age_days = 365
`);
    const send = vi.fn().mockResolvedValueOnce({ Tags: [] });
    const rows = await buildRotationRows({ send }, tomlPath, "prod", "2026-09-08", new Date("2026-09-08T00:00:00Z"));
    expect(rows).toEqual([expect.objectContaining({ rotated_at: "2026-02-21", age_days: 199, days_to_due: 166, status: "ok" })]);
  });

  test("buildRotationRows reports a missing secret with status missing", async () => {
    const tomlPath = writeTempToml(`
[[secret]]
name = "missing/secret"
console = "Nowhere"
last_rotated = ""
`);
    const send = vi.fn().mockRejectedValueOnce(Object.assign(new Error("not found"), { name: "ResourceNotFoundException" }));
    const rows = await buildRotationRows({ send }, tomlPath, "ci", "2026-09-08", new Date("2026-09-08T00:00:00Z"));
    expect(rows).toEqual([expect.objectContaining({ found: false, status: "missing" })]);
  });

  test("buildRotationRows skips a ci-only entry in prod and includes it in ci", async () => {
    const tomlPath = writeTempToml(`
[[secret]]
name = "companies-house/presenter_code"
console = "Companies House"
last_rotated = "2026-09-12"
environments = ["ci"]
`);

    const sendForProd = vi.fn();
    const prodRows = await buildRotationRows({ send: sendForProd }, tomlPath, "prod", "2026-09-08", new Date("2026-09-08T00:00:00Z"));
    expect(sendForProd).not.toHaveBeenCalled();
    expect(prodRows).toEqual([expect.objectContaining({ zero_findings: true })]);

    const sendForCi = vi.fn().mockResolvedValueOnce({ Tags: [{ Key: "rotated-at", Value: "2026-09-12" }] });
    const ciRows = await buildRotationRows({ send: sendForCi }, tomlPath, "ci", "2026-09-08", new Date("2026-09-08T00:00:00Z"));
    expect(sendForCi).toHaveBeenCalledTimes(1);
    expect(ciRows).toEqual([expect.objectContaining({ secret_name: "companies-house/presenter_code", found: true })]);
  });
});

describe("rotation schedule", () => {
  const now = new Date("2026-11-04T00:00:00Z");

  test("a key inside its age limit is ok", () => {
    expect(rotationSchedule({ max_age_days: 365 }, "2026-09-01", now)).toEqual(
      expect.objectContaining({ age_days: 64, days_to_due: 301, status: "ok" }),
    );
  });

  test("a key within 30 days of its age limit is due-soon", () => {
    expect(rotationSchedule({ max_age_days: 90 }, "2026-08-20", now)).toEqual(
      expect.objectContaining({ days_to_due: 14, status: "due-soon" }),
    );
  });

  test("a key past its age limit is overdue", () => {
    expect(rotationSchedule({ max_age_days: 90 }, "2026-01-01", now)).toEqual(expect.objectContaining({ status: "overdue" }));
  });

  test("the issuer's end date can make a key due before its age limit", () => {
    expect(rotationSchedule({ max_age_days: 365, expires_at: "2026-11-20" }, "2026-10-01", now)).toEqual(
      expect.objectContaining({ days_to_due: 16, status: "due-soon" }),
    );
  });

  test("an end date needs no roll date", () => {
    expect(rotationSchedule({ expires_at: "2027-09-13" }, null, now)).toEqual(expect.objectContaining({ days_to_due: 313, status: "ok" }));
  });

  test("an age limit with no roll date is unrecorded", () => {
    expect(rotationSchedule({ max_age_days: 365 }, null, now)).toEqual(
      expect.objectContaining({ days_to_due: null, status: "unrecorded" }),
    );
  });

  test("a key with no limit is unscheduled", () => {
    expect(rotationSchedule({}, "2026-01-01", now)).toEqual(expect.objectContaining({ status: "unscheduled" }));
  });

  test("the same record is red on a later date", () => {
    const entry = { max_age_days: 365, expires_at: "2027-09-13" };
    expect(rotationSchedule(entry, "2026-09-12", new Date("2026-11-04T00:00:00Z")).status).toBe("ok");
    expect(rotationSchedule(entry, "2026-09-12", new Date("2027-08-20T00:00:00Z")).status).toBe("due-soon");
    expect(rotationSchedule(entry, "2026-09-12", new Date("2027-09-20T00:00:00Z")).status).toBe("overdue");
  });
});
