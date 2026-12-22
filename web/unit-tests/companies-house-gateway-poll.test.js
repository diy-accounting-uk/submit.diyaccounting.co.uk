// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/companies-house-gateway-poll.test.js

// @vitest-environment happy-dom

import { describe, test, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";

describe("companies-house-gateway-poll", () => {
  let gatewayPoll;

  beforeAll(async () => {
    await import("../public/lib/hmrc-display-format.js");
    await import("../public/lib/companies-house-gateway-poll.js");
    gatewayPoll = window.companiesHouseGatewayPoll;
  });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function run(options) {
    const done = gatewayPoll.pollGatewayUntilSettled(options);
    await vi.runAllTimersAsync();
    return done;
  }

  test("polls once, after the gateway's PollInterval, and hands back the outcome", async () => {
    const start = Date.now();
    const times = [];
    const result = await run({
      submissionNumber: "000001",
      pollIntervalSeconds: 10,
      poll: () => {
        times.push(Date.now());
        return Promise.resolve({ submissionNumber: "000001", statusCode: "ACCEPT" });
      },
    });
    expect(result.statusCode).toBe("ACCEPT");
    expect(times).toEqual([start + 10_000]);
  });

  test("hands a pending filing back after one poll, with no progress line, for the scheduled poll to settle", async () => {
    const poll = vi.fn(() => Promise.resolve({ submissionNumber: "000001", statusCode: "PENDING" }));
    const onPending = vi.fn();
    const result = await run({ submissionNumber: "000001", pollIntervalSeconds: 1, poll, onPending });
    expect(result.statusCode).toBe("PENDING");
    expect(gatewayPoll.MAX_GATEWAY_POLLS).toBe(1);
    expect(poll).toHaveBeenCalledTimes(1);
    expect(onPending).not.toHaveBeenCalled();
  });

  test("the acknowledgement gives the time the gateway took the submission as a date and a clock time", () => {
    const submission = { submissionNumber: "000001", gatewayTimestamp: "2026-12-21T23:46:52.082" };
    expect(gatewayPoll.acknowledgedText(submission)).toBe(
      "Submission 000001 accepted by the gateway on 21 December 2026 at 23:46. Waiting for Companies House...",
    );
    const [template, values] = gatewayPoll.acknowledgedSentence(submission);
    expect(template).toBe("Submission {number} accepted by the gateway on {time}. Waiting for Companies House...");
    expect(values).toEqual({ number: "000001", time: "21 December 2026 at 23:46" });
  });

  test("the acknowledgement's time reads in Welsh when the site does", () => {
    window.siteLanguage = { chrome: () => "cy" };
    try {
      const [, values] = gatewayPoll.acknowledgedSentence({ submissionNumber: "000001", gatewayTimestamp: "2026-12-21T23:46:52.082" });
      expect(values.time).toBe("21 Rhagfyr 2026 am 23:46");
    } finally {
      delete window.siteLanguage;
    }
  });

  test("the pending note says Companies House is checking the filing and the receipt comes by email", () => {
    for (const pollInterval of [5, 0]) {
      const note = gatewayPoll.pendingNote({ submissionNumber: "000001", pollInterval });
      expect(note).toContain("Companies House is checking submission 000001.");
      expect(note).toContain("We email you a copy of the receipt when it accepts the filing");
    }
  });

  test("polls no more when the PollInterval is 0", async () => {
    const poll = vi.fn();
    const result = await run({ submissionNumber: "000001", pollIntervalSeconds: 0, poll });
    expect(poll).not.toHaveBeenCalled();
    expect(result).toEqual({ submissionNumber: "000001", statusCode: "PENDING" });
  });

  test("an acknowledgement with no PollInterval waits one second", async () => {
    const times = [Date.now()];
    await run({
      submissionNumber: "000001",
      pollIntervalSeconds: undefined,
      poll: () => {
        times.push(Date.now());
        return Promise.resolve({ statusCode: "REJECT" });
      },
    });
    expect(times[1] - times[0]).toBe(1_000);
  });

  test("the pending note offers Check again unless the gateway asked for no more polls", () => {
    expect(gatewayPoll.pendingNote({ submissionNumber: "000001", pollInterval: 5 })).toContain("Check again");
    expect(gatewayPoll.pendingNote({ submissionNumber: "000001", pollInterval: 0 })).not.toContain("Check again");
    expect(gatewayPoll.pendingNote({ submissionNumber: "000001", pollInterval: 0 })).toContain("000001");
  });

  test("a code with a word reads in the page's sentence", () => {
    expect(gatewayPoll.statusText("Submission {number} was {status}.", "000001", "ACCEPT")).toBe("Submission 000001 was accepted.");
    expect(gatewayPoll.statusText("Submission {number} is {status}.", "000001", "PARKED")).toBe(
      "Submission 000001 is held for a check by hand.",
    );
  });

  test("a code with no word is its own sentence with the code, never waiting to be checked", () => {
    const text = gatewayPoll.statusText("Submission {number} is {status}. Checking again...", "000001", "INTERNAL_FAILURE");
    expect(text).toBe("Companies House answered INTERNAL_FAILURE for submission 000001.");
    expect(gatewayPoll.statusWord("INTERNAL_FAILURE")).toBeNull();
    expect(gatewayPoll.unknownStatusText("000001", "INTERNAL_FAILURE")).toBe(text);
    expect(gatewayPoll.statusSentence("Submission {number} was {status}.", "000001", "INTERNAL_FAILURE")).toEqual([
      "Companies House answered {code} for submission {number}.",
      { number: "000001", code: "INTERNAL_FAILURE" },
    ]);
  });
});
