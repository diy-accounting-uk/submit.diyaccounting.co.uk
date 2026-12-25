// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The privacy page and the terms name how long prod's logs stay, as the stacks and the code give it.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { TTL_PRESETS } from "@app/lib/dateUtils.js";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const java = (path) => read(`infra/main/java/co/uk/diyaccounting/submit/${path}`);
const pageText = (path) =>
  read(path)
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ");
const privacyRow = (name) => {
  const cells = new RegExp(`<td>${name}</td>\\s*<td>([^<]+)</td>`).exec(read("web/public/privacy.html"));
  return cells[1].replace(/\s+/g, " ").trim();
};

describe("how long the logs stay", () => {
  test("a Lambda's log stays a week, and a month where its stack says so", () => {
    const defaultRetention = /default RetentionDays logGroupRetention\(\) \{\s*return RetentionDays\.(\w+);/;
    expect(defaultRetention.exec(java("constructs/AbstractLambdaProps.java"))[1]).toBe("ONE_WEEK");
    expect(java("constructs/QueueWorkerLambda.java")).toContain(".retention(RetentionDays.ONE_WEEK)");
    const billing = java("stacks/BillingWebhookStack.java").matchAll(/logGroupRetention\(RetentionDays\.(\w+)\)/g);
    expect([...billing].map(([, period]) => period)).toEqual(["ONE_MONTH", "ONE_MONTH"]);
    expect(privacyRow("Lambda execution logs")).toBe("7 days, or 30 days for the functions that follow payments and subscriptions");
  });

  test("the API's access log stays as long as prod's environment file says", () => {
    const [, days] = /^ACCESS_LOG_GROUP_RETENTION_PERIOD_DAYS=(\d+)$/m.exec(read(".env.prod"));
    expect(privacyRow("API Gateway access logs")).toBe(`${days} days`);
  });

  // The rules of the lake's bucket on prod: the raw prefix has one there and another elsewhere.
  const requestLogDays = () => {
    const prodRules = java("stacks/AnalyticsStack.java")
      .split("static List<LifecycleRule> buildLakeLifecycleRules")[1]
      .split("} else {")[0];
    return /\.prefix\("raw\/cloudfront\/"\)[\s\S]*?\.expiration\(Duration\.days\((\d+)\)\)/.exec(prodRules)[1];
  };

  test("CloudFront's request logs stay as long as the lake keeps them, and the WAF's log of blocked requests a month", () => {
    expect(privacyRow("CloudFront request logs")).toBe(`${requestLogDays()} days`);
    expect(java("stacks/EdgeStack.java")).toMatch(/\.logGroupName\("aws-waf-logs-"[^;]*\.retention\(RetentionDays\.ONE_MONTH\)/);
    expect(privacyRow("WAF logs of blocked requests")).toBe("30 days");
  });

  test("CloudTrail's bucket has no rule that ends its records, and the security checks' copies stay as cdk.json says", () => {
    const [bucket] = /Bucket trailBucket = [^;]*;/.exec(java("stacks/ObservabilityStack.java"));
    expect(bucket).not.toMatch(/lifecycle|expiration/i);
    const { cloudTrailLogGroupRetentionPeriodDays: days } = JSON.parse(read("cdk-environment/cdk.json")).context;
    expect(privacyRow("CloudTrail audit logs")).toBe(
      `Until we delete them, with no set end date. The copies that our security checks read stay ${days} days`,
    );
  });

  test("the HMRC API audit logs stay as long on both pages as the code keeps them", () => {
    const { days } = TTL_PRESETS.TWENTY_EIGHT_DAYS;
    expect(read("app/lib/recordRetention.js")).toContain("isTestActor(actor) ? TTL_PRESETS.TWO_DAYS : TTL_PRESETS.TWENTY_EIGHT_DAYS");
    expect(privacyRow("HMRC API audit logs \\(masked\\)")).toBe(`${days} days`);
    expect(pageText("web/public/privacy.html")).toContain(`HMRC API audit logs: ${days} days`);
    expect(pageText("web/public/terms.html")).toContain(`HMRC API audit logs: Retained for ${days} days`);
  });

  test("the terms give the shortest and the longest of these periods, and CloudTrail apart", () => {
    expect(pageText("web/public/terms.html")).toContain(
      `Infrastructure logs: Retained for 7 to ${requestLogDays()} days for security and operational purposes; CloudTrail audit logs until we delete them`,
    );
  });

  test("the Welsh pages give the same periods", () => {
    const privacy = pageText("web/public/cy/privacy.html");
    for (const words of [
      "Logiau ceisiadau CloudFront 400 diwrnod",
      "Logiau WAF o geisiadau a rwystrwyd 30 diwrnod",
      "Logiau archwilio API CThEF: 28 diwrnod",
    ])
      expect(privacy).toContain(words);
    const terms = pageText("web/public/cy/terms.html");
    expect(terms).toContain("Yn cael eu cadw am 28 diwrnod at ddibenion cydymffurfio");
    expect(terms).toContain("Yn cael eu cadw am 7 i 400 diwrnod");
  });
});
