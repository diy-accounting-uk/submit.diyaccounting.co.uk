// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, expect, test } from "vitest";
import { secondReturnHref, secondReturnOf } from "../public/lib/second-return-standing.js";

const FILING = "0b8f3a52-6f1e-4c8e-9a47-5d2f7c1e4b10";
const longPeriod = (part, filingId = FILING) => ({ filingId, part, parts: 2 });
const receipt = (name, part, filingId) => ({ name, kind: "company-tax-return", longPeriod: longPeriod(part, filingId) });
const sent = (correlationId, status, submittedAt, part = 2) => ({ correlationId, status, submittedAt, longPeriod: longPeriod(part) });

const REFUSED = sent("R", "rejected", "2026-11-14T10:00:00.000Z");
const UNANSWERED = sent("N", "no-answer", "2026-11-12T10:00:00.000Z");
const WAITING = sent("W", "pending", "2026-11-13T10:00:00.000Z");
const FIRST = receipt("first.json", 1);

const standing = (receipts, companyTaxReturnsInProgress = []) => {
  const { first, state, second } = secondReturnOf(FILING, { receipts, companyTaxReturnsInProgress });
  return [first?.name, state, second?.name ?? second?.correlationId];
};

describe("how return 2 of a long period stands", () => {
  test("a return that HMRC can hold goes before a refused one, however the two were sent", () => {
    expect(standing([FIRST], [REFUSED])).toEqual(["first.json", "refused", "R"]);
    expect(standing([FIRST], [REFUSED, UNANSWERED])).toEqual(["first.json", "no-answer", "N"]);
    expect(standing([FIRST], [REFUSED, UNANSWERED, WAITING])).toEqual(["first.json", "waiting", "W"]);
    expect(standing([receipt("second.json", 2), FIRST], [REFUSED, WAITING])).toEqual(["first.json", "accepted", "second.json"]);
  });

  test("the newest of two refusals and the newest receipt of return 1 count", () => {
    const later = sent("R2", "rejected", "2026-11-15T10:00:00.000Z");
    expect(standing([receipt("amended.json", 1), FIRST], [REFUSED, later])).toEqual(["amended.json", "refused", "R2"]);
  });

  test("another filing and return 1's own refusals say nothing of return 2", () => {
    const other = { ...WAITING, longPeriod: longPeriod(2, "another") };
    expect(standing([receipt("x.json", 2, "another"), FIRST], [other, sent("A", "rejected", "2026-11-10T10:00:00.000Z", 1)])).toEqual([
      "first.json",
      "not-sent",
      undefined,
    ]);
    expect(standing([])).toEqual([undefined, "not-sent", undefined]);
  });

  test("the form's address names the receipt, and the client when there is one", () => {
    expect(secondReturnHref("2026-11-12T10:01:00.000Z-A.json")).toBe(
      "fileCompanyTaxReturn.html?second=2026-11-12T10%3A01%3A00.000Z-A.json",
    );
    expect(secondReturnHref("a.json", "client-1")).toBe("fileCompanyTaxReturn.html?second=a.json&clientId=client-1");
  });
});
