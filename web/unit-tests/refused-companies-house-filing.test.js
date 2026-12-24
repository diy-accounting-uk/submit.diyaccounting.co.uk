// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/refused-companies-house-filing.test.js

import { describe, test, expect } from "vitest";
import { otherFilingsOfTheKind, standsFor } from "../public/lib/refused-companies-house-filing.js";

const BEFORE = "2026-06-01T09:00:00.000Z";
const SENT = "2026-06-02T09:00:00.000Z";
const SINCE = "2026-06-03T09:00:00.000Z";
const accounts = (changes) => ({ kind: "accounts", companyNumber: "00000001", periodEnd: "2026-03-31", sentAt: SENT, ...changes });
const statement = (changes) => accounts({ kind: "confirmation-statement", ...changes });
const officer = (changes) => ({ kind: "officer-change", companyNumber: "00000001", sentAt: SENT, ...changes });

describe("standsFor", () => {
  test.each([
    ["accounts for the period, accepted since", accounts(), accounts({ sentAt: SINCE }), "same"],
    ["accounts for the period, accepted before", accounts(), accounts({ sentAt: BEFORE }), "same"],
    ["a company number without its zeros", accounts(), accounts({ companyNumber: "1", sentAt: SINCE }), "same"],
    ["accounts for another period", accounts(), accounts({ periodEnd: "2025-03-31", sentAt: SINCE }), null],
    ["accounts for a later period", accounts(), accounts({ periodEnd: "2027-03-31", sentAt: SINCE }), null],
    ["another company's accounts", accounts(), accounts({ companyNumber: "00000002", sentAt: SINCE }), null],
    ["the accounts that a revision revises", accounts({ amended: true }), accounts({ sentAt: BEFORE }), null],
    ["a revision accepted since a refused one", accounts({ amended: true }), accounts({ amended: true, sentAt: SINCE }), "same"],
    ["a statement made up to the same date", statement(), statement({ sentAt: BEFORE }), "same"],
    ["a statement made up to a later date, sent since", statement(), statement({ periodEnd: "2026-04-02", sentAt: SINCE }), "later"],
    ["last year's statement", statement(), statement({ periodEnd: "2025-03-31", sentAt: BEFORE }), null],
    ["a change of officer sent since", officer(), officer({ sentAt: SINCE }), "later"],
    ["a change of officer sent before", officer(), officer({ sentAt: BEFORE }), null],
    ["another form sent since", officer(), { ...officer({ sentAt: SINCE }), kind: "officer-appointment" }, null],
    ["a filing that names no company", accounts({ companyNumber: undefined }), accounts({ sentAt: SINCE }), null],
    ["accounts that name no period", accounts({ periodEnd: undefined }), accounts({ sentAt: SINCE }), null],
  ])("%s", (_, filing, accepted, expected) => {
    expect(standsFor(filing, accepted)).toBe(expected);
  });
});

describe("otherFilingsOfTheKind", () => {
  const refused = { submissionNumber: "00001A", kind: "accounts", companyNumber: "00000001", periodEnd: "2026-03-31", submittedAt: SENT };
  const pending = (changes) => ({ ...refused, submissionNumber: "00001B", status: "pending", submittedAt: SINCE, ...changes });

  // The kinds as the receipts route lists them: accounts by the size of the company.
  test.each(["micro-entity-accounts", "small-company-accounts", "accounts"])(
    "finds the receipt of %s and a filing that waits",
    (receiptKind) => {
      const receipt = {
        kind: "companies-house-accounts",
        receiptKind,
        companyNumber: "00000001",
        periodEnd: "2026-03-31",
        timestamp: SINCE,
      };
      const waiting = pending();
      expect(otherFilingsOfTheKind(refused, { receipts: [receipt], filingsInProgress: [waiting] })).toEqual({
        same: receipt,
        later: null,
        waiting,
      });
    },
  );

  test("a waiting filing is not the refused one itself, nor one of another period, nor another refused one", () => {
    const filingsInProgress = [
      pending({ submissionNumber: "00001A" }),
      pending({ periodEnd: "2025-03-31" }),
      { ...pending(), status: "rejected" },
    ];
    expect(otherFilingsOfTheKind(refused, { filingsInProgress }).waiting).toBeNull();
  });
});
