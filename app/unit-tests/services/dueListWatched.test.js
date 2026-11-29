// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { newFilingsSince, seenOf, watchedBusinessChanges, watchedBusinessId } from "@app/services/dueListWatched.js";
import { isValidBusinessId } from "../../../web/public/lib/due/due-business-id.js";

const filing = (transactionId, date) => ({ transactionId, date, category: "accounts", type: "AA" });

describe("services/dueListWatched", () => {
  test("a watched company's business id is the same each time, differs by company, and holds no identifier", () => {
    const id = watchedBusinessId("00000001");

    expect(id).toBe(watchedBusinessId("00000001"));
    expect(id).not.toBe(watchedBusinessId("00000002"));
    expect(id).toMatch(/^watched-[a-p]{16}$/);
    expect(isValidBusinessId(id)).toBe(true);
  });

  describe("watchedBusinessChanges", () => {
    const businesses = [
      { businessId: "own", kind: "company", companyNumber: "00000009" },
      { businessId: watchedBusinessId("00000001"), kind: "watched", companyNumber: "00000001" },
      { businessId: watchedBusinessId("00000002"), kind: "watched", companyNumber: "00000002" },
    ];

    test("adds a watched business for each company with none and removes each no longer watched", () => {
      expect(watchedBusinessChanges({ watchedCompanies: ["00000001", "00000003"], watchAlerts: true, businesses })).toEqual({
        add: ["00000003"],
        remove: [watchedBusinessId("00000002")],
      });
    });

    test("with watch alerts off removes every watched business and adds none, leaving the account's own", () => {
      expect(watchedBusinessChanges({ watchedCompanies: ["00000001", "00000003"], watchAlerts: false, businesses })).toEqual({
        add: [],
        remove: [watchedBusinessId("00000001"), watchedBusinessId("00000002")],
      });
    });
  });

  describe("newFilingsSince", () => {
    const page = [filing("t4", "2026-11-20"), filing("t3", "2026-11-20"), filing("t2", "2026-10-01"), filing("t1", "2026-09-01")];

    test("the filings above the one last seen are new", () => {
      expect(newFilingsSince(page, { lastTransactionId: "t3", lastTransactionDate: "2026-11-20" }).map((f) => f.transactionId)).toEqual([
        "t4",
      ]);
    });

    test("nothing is new when the last seen is still the newest", () => {
      expect(newFilingsSince(page, { lastTransactionId: "t4", lastTransactionDate: "2026-11-20" })).toEqual([]);
    });

    test("when the last seen has dropped off the page, the filings dated after it are new", () => {
      expect(newFilingsSince(page, { lastTransactionId: "t0", lastTransactionDate: "2026-09-15" }).map((f) => f.transactionId)).toEqual([
        "t4",
        "t3",
        "t2",
      ]);
    });

    test("a history first read empty makes every later filing new", () => {
      expect(newFilingsSince(page, { lastTransactionId: null, lastTransactionDate: null })).toHaveLength(4);
    });
  });

  test("what an account saw is the newest filing, or nothing for an empty history", () => {
    expect(seenOf([filing("t4", "2026-11-20"), filing("t3", "2026-11-01")])).toEqual({
      lastTransactionId: "t4",
      lastTransactionDate: "2026-11-20",
    });
    expect(seenOf([])).toEqual({ lastTransactionId: null, lastTransactionDate: null });
  });
});
