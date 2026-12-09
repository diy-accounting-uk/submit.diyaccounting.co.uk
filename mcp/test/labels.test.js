// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, expect, it } from "vitest";

import { matchLabel, ruleSign } from "../lib/finance/labels.js";

describe("ruleSign", () => {
  it("takes a rule's own sign over what its journal implies", () => {
    expect(ruleSign({ pattern: "X", sign: "out", sourceJournalID: "sales" })).toBe("out");
  });

  it("reads money in from a sales rule and money out from a sales credit note", () => {
    expect(ruleSign({ pattern: "X", sourceJournalID: "sales" })).toBe("in");
    expect(ruleSign({ pattern: "X", sourceJournalID: "sales", documentType: "credit-note" })).toBe("out");
  });

  it("reads money out from a purchases rule and money in from a purchases credit note", () => {
    expect(ruleSign({ pattern: "X", sourceJournalID: "purchases" })).toBe("out");
    expect(ruleSign({ pattern: "X", sourceJournalID: "purchases", documentType: "credit-note" })).toBe("in");
  });

  it("reads money in from a rule that names only a wallet bank code", () => {
    expect(ruleSign({ pattern: "X", skipJournalLine: true, walletBankCode: "DL" })).toBe("in");
  });

  it("leaves a rule with no journal, sign or wallet bank code to either direction", () => {
    expect(ruleSign({ "pattern": "X", "diya-gl:bankCode": "K" })).toBeUndefined();
  });

  it("rejects a sign other than in or out", () => {
    expect(() => ruleSign({ pattern: "X", sign: "debit" })).toThrow('Label rule "X" has sign "debit"; a sign is "in" or "out"');
  });
});

describe("matchLabel", () => {
  const labels = {
    rule: [
      { pattern: "Acme", sourceJournalID: "sales", accountMainID: "4002" },
      { pattern: "Acme", sourceJournalID: "purchases", accountMainID: "5302" },
      { "pattern": "Bank Interest", "diya-gl:bankCode": "K" },
    ],
  };

  it("returns the first rule whose pattern matches when no sign is given", () => {
    expect(matchLabel("Payment: ACME LTD", labels)).toMatchObject({ accountMainID: "4002" });
  });

  it("skips a rule written for the other direction", () => {
    expect(matchLabel("Payment: ACME LTD", labels, { sign: "out" })).toMatchObject({ accountMainID: "5302" });
  });

  it("matches a rule written for either direction whatever the sign", () => {
    expect(matchLabel("Bank Interest", labels, { sign: "in" })).toMatchObject({ "diya-gl:bankCode": "K" });
    expect(matchLabel("Bank Interest", labels, { sign: "out" })).toMatchObject({ "diya-gl:bankCode": "K" });
  });

  it("returns undefined when no rule is written for the record's direction", () => {
    expect(matchLabel("Payment: ACME LTD", { rule: [labels.rule[0]] }, { sign: "out" })).toBeUndefined();
  });
});
