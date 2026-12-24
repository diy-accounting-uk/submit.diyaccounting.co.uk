// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/filingEmails.test.js
// What a refusal's words may carry into an email.

import { describe, test, expect } from "vitest";
import { emailReasons, withoutFigures } from "@app/services/filingEmails.js";

describe("services/filingEmails withoutFigures", () => {
  test.each([
    ["Box 145 is £12,345.67 and must equal 9876", "Box 145 is […] and must equal […]"],
    ["The value '45000' of element Turnover is not valid", "The value '[…]' of element Turnover is not valid"],
    ["The value -1500.00 is invalid", "The value -[…] is invalid"],
    ["The UTR 8596148860 does not match", "The UTR […] does not match"],
    ["Total 12, 13 and 1,234,567.", "Total […], […] and […]."],
  ])("takes the figures out of: %s", (text, expected) => {
    expect(withoutFigures(text)).toBe(expected);
  });

  test.each([
    "The return period covered in Boxes 30 and 35 must not be longer than 12 months",
    "For V3 submissions - Check that Box 435 agrees with the result of the computation of marginal relief.",
    "The supplied IRmark is incorrect.",
    "Boxes 145, 150 and 155 must be complete",
    "The accounts must state section 477 of the Companies Act 2006",
    "The period must start on 1 April 2026",
    "CT600A is required",
  ])("keeps the numbers that name a place, a date or a limit: %s", (text) => {
    expect(withoutFigures(text)).toBe(text);
  });

  test("an email carries at most five reasons, each cut at 300 characters", () => {
    const reasons = emailReasons(Array.from({ length: 8 }, () => ({ code: 9101, text: "word ".repeat(200) })));
    expect(reasons).toHaveLength(5);
    expect(reasons[0].code).toBe("9101");
    expect(reasons[0].text).toHaveLength(300);
  });
});
