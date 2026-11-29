// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { receiptKindOf } from "@app/lib/receiptKind.js";
import { getDocumentContent, getFilingHistory } from "@app/http-simulator/scenarios/filing-history.js";

// The iXBRL the micro-entity and the small company builders write, as the simulator serves them.
function filedDocumentOf(companyNumber) {
  const [set] = getFilingHistory(companyNumber, { category: "accounts" }).items;
  return getDocumentContent(set.links.document_metadata.split("/document/")[1], "application/xhtml+xml").content;
}

describe("receiptKindOf", () => {
  test("reads the kind the receipt writer stored", () => {
    expect(receiptKindOf({ formBundleNumber: "123456789012", receiptKind: "vat-return" })).toBe("vat-return");
    expect(receiptKindOf({ model: "cumulative", receiptKind: "itsa-period-uk-property" })).toBe("itsa-period-uk-property");
    expect(receiptKindOf({ receiptKind: "ct-return" })).toBe("company-tax-return");
  });

  test("tells micro-entity from small company accounts by the size the filed iXBRL names", () => {
    expect(
      receiptKindOf({
        kind: "companies-house-accounts",
        receiptKind: "accounts",
        filedDocument: '<ix:nonNumeric name="bus:Micro-entities">',
      }),
    ).toBe("micro-entity-accounts");
    expect(receiptKindOf({ kind: "companies-house-accounts", filedDocument: "... bus:SmallEntities ..." })).toBe("small-company-accounts");
    expect(receiptKindOf({ kind: "companies-house-accounts" })).toBe("accounts");
  });

  test("reads the size from the documents the two accounts builders write", () => {
    expect(receiptKindOf({ kind: "companies-house-accounts", filedDocument: filedDocumentOf("00000001") })).toBe("micro-entity-accounts");
    expect(receiptKindOf({ kind: "companies-house-accounts", filedDocument: filedDocumentOf("SC000001") })).toBe("small-company-accounts");
  });

  test("names the Company Tax Return and a Companies House form by the kind they carry", () => {
    expect(receiptKindOf({ kind: "company-tax-return", correlationId: "C1" })).toBe("company-tax-return");
    expect(receiptKindOf({ kind: "confirmation-statement", submissionNumber: "000123" })).toBe("confirmation-statement");
  });

  test("knows an earlier receipt by its own fields", () => {
    expect(receiptKindOf({ processingDate: "2026-01-01T00:00:00Z", formBundleNumber: "123456789012", paymentIndicator: "BANK" })).toBe(
      "vat-return",
    );
    expect(receiptKindOf({ calculationId: "c", calculationType: "crystallisation", totalIncomeTaxAndNicsDue: 10 })).toBe(
      "itsa-final-declaration",
    );
    expect(receiptKindOf({ model: "period", periodId: "p" })).toBe("itsa-update");
    expect(receiptKindOf({ submissionNumber: "000123", statusCode: "ACCEPT" })).toBe("companies-house-filing");
    expect(receiptKindOf({})).toBeNull();
    expect(receiptKindOf(null)).toBeNull();
  });
});
