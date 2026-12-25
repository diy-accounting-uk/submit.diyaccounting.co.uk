// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, expect, test } from "vitest";

import { receiptWithAnswer, validatedNotRefunds } from "@app/services/recordsAnswer.js";

describe("the person's answer about their records", () => {
  test("is a whole number above 0, or absent", () => {
    const errors = [];
    expect(validatedNotRefunds(undefined, errors)).toBeUndefined();
    expect(validatedNotRefunds(2, errors)).toBe(2);
    expect(errors).toEqual([]);
    for (const wrong of [0, -1, 1.5, "2", null]) {
      const faults = [];
      expect(validatedNotRefunds(wrong, faults)).toBeUndefined();
      expect(faults).toEqual(["Invalid notRefunds - must be a whole number above 0"]);
    }
  });

  test("goes in the receipt only when there is one", () => {
    const receipt = { model: "cumulative" };
    expect(receiptWithAnswer(receipt, undefined)).toBe(receipt);
    expect(receiptWithAnswer(receipt, 2)).toEqual({ model: "cumulative", notRefunds: 2 });
  });
});
