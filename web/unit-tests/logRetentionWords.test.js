// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The privacy page names how long prod's logs stay, as the stacks give it to their log groups.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const java = (path) => read(`infra/main/java/co/uk/diyaccounting/submit/${path}`);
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
});
