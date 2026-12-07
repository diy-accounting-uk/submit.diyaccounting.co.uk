// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runWeeklyCheck, weekWindow } from "@app/functions/ops/dmarcWeeklyCheck.js";
import { REPORT_EMAIL_MAX_BYTES } from "@app/lib/dmarcReport.js";

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "dmarc-aggregate");
const fixture = (name) => readFileSync(path.join(fixturesDir, name), "utf8");

const NOW = new Date("2026-12-07T07:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

// The Authentication-Results header SES adds on receipt for a reporter whose DKIM signature passes.
const SES_AUTHENTICATED = "Authentication-Results: amazonses.com; dkim=pass header.i=@google.com; dmarc=pass header.from=google.com;";

function emailOf(name, { verdict = "PASS", authentication = SES_AUTHENTICATED } = {}) {
  return [
    authentication,
    `X-SES-Virus-Verdict: ${verdict}`,
    "From: noreply-dmarc-support@google.com",
    "Subject: Report domain: diyaccounting.co.uk",
    'Content-Type: multipart/mixed; boundary="b1"',
    "",
    "--b1",
    `Content-Type: text/xml; name="${name}"`,
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(fixture(name)).toString("base64"),
    "--b1--",
    "",
  ].join("\r\n");
}

// An S3 client double: objects by key with their LastModified, served over two list pages.
function s3Double(objects) {
  const puts = [];
  const gets = [];
  const entries = Object.entries(objects);
  return {
    puts,
    gets,
    async send(command) {
      const name = command.constructor.name;
      if (name === "ListObjectsV2Command") {
        const contents = entries.map(([Key, { modified }]) => ({ Key, LastModified: modified }));
        if (!command.input.ContinuationToken) {
          return { Contents: contents.slice(0, 1), IsTruncated: contents.length > 1, NextContinuationToken: "page-2" };
        }
        return { Contents: contents.slice(1), IsTruncated: false };
      }
      if (name === "GetObjectCommand") {
        gets.push(command.input.Key);
        const body = Buffer.from(objects[command.input.Key].body, "latin1");
        return { Body: { transformToByteArray: async () => new Uint8Array(body) } };
      }
      if (name === "PutObjectCommand") {
        puts.push(command.input);
        return {};
      }
      throw new Error(`unexpected command ${name}`);
    },
  };
}

describe("dmarcWeeklyCheck", () => {
  let logSpy;

  beforeEach(() => {
    vi.stubEnv("DMARC_REPORTS_BUCKET_NAME", "ci-env-dmarc-reports-367191799875");
    vi.stubEnv("DMARC_DOMAIN", "diyaccounting.co.uk");
    vi.stubEnv(
      "DMARC_SES_DKIM_SELECTORS",
      "ghgpz2igzwcjaaz3jb2x6gbwoxw46wsj,vscv63exiqplxjk7dwfj4vfgivs3ly6w,xtljigdv6euzbquludjntmw5zj2347kx",
    );
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    logSpy.mockRestore();
  });

  const emfLines = () =>
    logSpy.mock.calls
      .map(([line]) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter((line) => line?._aws?.CloudWatchMetrics?.[0]?.Namespace === "Submit/Dmarc");

  it("reads only the objects modified in the 7 days before the run", async () => {
    const s3 = s3Double({
      "inbound/old": { modified: new Date(NOW.getTime() - 8 * DAY), body: emailOf("google-2026-11-10-spoof-spf-softfail.xml") },
      "inbound/a": { modified: new Date(NOW.getTime() - 2 * DAY), body: emailOf("google-2026-12-03-all-pass.xml") },
      "inbound/b": { modified: new Date(NOW.getTime() - 6 * DAY), body: emailOf("google-2026-11-17-spoof-forged-selector.xml") },
    });
    const result = await runWeeklyCheck({ s3Client: s3, now: NOW });
    expect(s3.gets).toEqual(["inbound/a", "inbound/b"]);
    expect(result.reportsRead).toBe(2);
    expect(result.messages).toEqual({ google: 3, ses: 20, other: 2 });
    expect(result.spoofs).toBe(2);
  });

  it("reads the 7 UTC days before the run's day, from the first millisecond to the last", async () => {
    const s3 = s3Double({
      "inbound/first": { modified: new Date("2026-11-30T00:00:00.000Z"), body: emailOf("google-2026-12-03-all-pass.xml") },
      "inbound/last": { modified: new Date("2026-12-06T23:59:59.999Z"), body: emailOf("google-2026-11-17-spoof-forged-selector.xml") },
      "inbound/run-day": { modified: new Date("2026-12-07T03:00:00.000Z"), body: emailOf("google-2026-11-10-spoof-spf-softfail.xml") },
      "inbound/before": { modified: new Date("2026-11-29T23:59:59.999Z"), body: emailOf("google-2026-11-10-spoof-spf-softfail.xml") },
    });
    await runWeeklyCheck({ s3Client: s3, now: NOW });
    expect(s3.gets).toEqual(["inbound/first", "inbound/last"]);
  });

  it("reads the same week when the run starts late or is retried later that day", () => {
    const onTime = weekWindow(new Date("2026-12-07T07:00:00.000Z"));
    expect(weekWindow(new Date("2026-12-07T07:00:42.000Z"))).toEqual(onTime);
    expect(weekWindow(new Date("2026-12-07T13:15:00.000Z"))).toEqual(onTime);
  });

  it("starts each week where the last one ended", () => {
    const last = weekWindow(new Date("2026-11-30T07:00:59.000Z"));
    const next = weekWindow(new Date("2026-12-07T07:00:01.000Z"));
    expect(next.from).toEqual(last.to);
  });

  it("emits the three metrics, zeros included", async () => {
    const s3 = s3Double({
      "inbound/a": { modified: new Date(NOW.getTime() - DAY), body: emailOf("google-2026-12-03-all-pass.xml") },
    });
    await runWeeklyCheck({ s3Client: s3, now: NOW });
    const metrics = Object.fromEntries(
      emfLines().map((line) => {
        const metricName = line._aws.CloudWatchMetrics[0].Metrics[0].Name;
        return [metricName, line[metricName]];
      }),
    );
    expect(metrics).toEqual({ OurMailFailing: 0, NewPassingSource: 0, ReportsRead: 1 });
  });

  it("writes the weekly file under weekly/ with the run date", async () => {
    const s3 = s3Double({
      "inbound/a": { modified: new Date(NOW.getTime() - DAY), body: emailOf("google-2026-11-17-spoof-forged-selector.xml") },
    });
    await runWeeklyCheck({ s3Client: s3, now: NOW });
    expect(s3.puts).toHaveLength(1);
    expect(s3.puts[0].Bucket).toBe("ci-env-dmarc-reports-367191799875");
    expect(s3.puts[0].Key).toBe("weekly/2026-12-07.json");
    const body = JSON.parse(s3.puts[0].Body);
    expect(body.window).toEqual({ from: "2026-11-30T00:00:00.000Z", to: "2026-12-07T00:00:00.000Z" });
    expect(body.spoofSources).toEqual(["192.0.2.10", "198.51.100.20"]);
    expect(body.alarmRows).toEqual([]);
  });

  it("lists an email too large to be a report as unreadable", async () => {
    const s3 = s3Double({
      "inbound/huge": { modified: new Date(NOW.getTime() - DAY), body: "x".repeat(REPORT_EMAIL_MAX_BYTES + 1) },
    });
    const result = await runWeeklyCheck({ s3Client: s3, now: NOW });
    expect(result.unreadable).toEqual([{ key: "inbound/huge", error: expect.stringMatching(/larger than/) }]);
  });

  it("skips an email whose virus verdict is not PASS, and lists an unreadable one", async () => {
    const s3 = s3Double({
      "inbound/virus": { modified: new Date(NOW.getTime() - DAY), body: emailOf("google-2026-12-03-all-pass.xml", { verdict: "FAIL" }) },
      "inbound/junk": {
        modified: new Date(NOW.getTime() - DAY),
        body: `${SES_AUTHENTICATED}\r\nFrom: noreply-dmarc-support@google.com\r\nSubject: hi\r\n\r\nno attachment`,
      },
    });
    const result = await runWeeklyCheck({ s3Client: s3, now: NOW });
    expect(result.reportsRead).toBe(0);
    expect(result.unreadable).toEqual([{ key: "inbound/junk", error: expect.stringMatching(/no DMARC report attachment/) }]);
  });

  it("lists a report email whose sender SES did not authenticate as unreadable, and reads none of it", async () => {
    const forged =
      "Authentication-Results: amazonses.com; spf=fail smtp.mailfrom=google.com; dkim=fail header.i=@google.com; dmarc=fail header.from=google.com;";
    const s3 = s3Double({
      "inbound/forged": {
        modified: new Date(NOW.getTime() - DAY),
        body: emailOf("google-2026-11-17-spoof-forged-selector.xml", { authentication: forged }),
      },
      "inbound/a": { modified: new Date(NOW.getTime() - DAY), body: emailOf("google-2026-12-03-all-pass.xml") },
    });
    const result = await runWeeklyCheck({ s3Client: s3, now: NOW });
    expect(result.reportsRead).toBe(1);
    expect(result.spoofs).toBe(0);
    expect(result.unreadable).toEqual([{ key: "inbound/forged", error: expect.stringMatching(/did not authenticate/) }]);
  });
});
