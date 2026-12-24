// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vat-return-record.test.js

import { describe, it, expect, beforeAll } from "vitest";

describe("vat-return-record", () => {
  let record;

  beforeAll(async () => {
    globalThis.window = globalThis;
    await import("../public/lib/money-format.js");
    record = await import("../public/lib/vat-return-record.js");
  });

  const returnData = {
    vatDueSales: 1234.56,
    vatDueAcquisitions: 0,
    totalVatDue: 1234.56,
    vatReclaimedCurrPeriod: 234.5,
    netVatDue: 1000.06,
    totalValueSalesExVAT: 6173,
    totalValuePurchasesExVAT: 1172,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
  };

  const sections = (data) =>
    record.vatReturnRecordSections({
      data,
      vatNumber: "123456789",
      periodHtml: "<strong>1 Jul 2026 to 30 Sep 2026</strong>",
      declarationHtml: "Finalised: Yes",
    });

  it("prints boxes 1 to 5 with pence and boxes 6 to 9 in whole pounds", () => {
    const { moneyHtml, turnoverHtml } = sections(returnData);
    expect(moneyHtml).toContain(">1,234.56<");
    expect(moneyHtml).toContain(">234.50<");
    expect(moneyHtml).toContain(">0.00<");
    expect(turnoverHtml).toContain(">6,173<");
    expect(turnoverHtml).not.toContain("6,173.00");
  });

  it("starts each label with its box number and gives each row a stable id and field name", () => {
    const { moneyHtml, turnoverHtml } = sections(returnData);
    for (let box = 1; box <= 9; box += 1) {
      const html = box <= 5 ? moneyHtml : turnoverHtml;
      expect(html).toMatch(new RegExp(`<tr id="vatReturnBox${box}" data-hmrc-field="[A-Za-z]+"[^>]*><td class="label">Box ${box}: `));
    }
  });

  it("shows a dash for a box HMRC left out, never a nought, undefined or NaN", () => {
    const { moneyHtml, turnoverHtml } = sections({ vatDueSales: 10, netVatDue: "abc", totalValueSalesExVAT: null });
    for (const html of [moneyHtml, turnoverHtml]) {
      expect(html).not.toContain("undefined");
      expect(html).not.toContain("NaN");
      expect(html).not.toContain("null");
    }
    expect(moneyHtml.match(/>—</g)).toHaveLength(4);
    expect(turnoverHtml.match(/>—</g)).toHaveLength(4);
  });

  it("puts the VAT number and the period in the record heading", () => {
    const { moneyHtml } = sections(returnData);
    expect(moneyHtml).toContain("VAT registration number 123456789");
    expect(moneyHtml).toContain("Period: <strong>1 Jul 2026 to 30 Sep 2026</strong>");
  });

  it("leaves out the VAT number line when there is none", () => {
    const { moneyHtml } = record.vatReturnRecordSections({ data: returnData, vatNumber: "", periodHtml: "x", declarationHtml: "y" });
    expect(moneyHtml).not.toContain("VAT registration number");
  });

  it("records the receipt as HMRC returned it, and says so when a reference is missing", () => {
    const html = record.vatReceiptRecordHtml({
      processingDateText: "30 September 2026 at 11:15",
      formBundleNumber: "256660290587",
      paymentIndicator: "DD",
    });
    expect(html).toContain("Form bundle number 256660290587");
    expect(html).toContain('<td class="label text-value">DD</td>');
    expect(html).toContain('<td class="label text-value">Not returned by HMRC</td>');
    expect(html).not.toContain("undefined");
  });

  it("escapes markup in values HMRC returned", () => {
    const html = record.vatReceiptRecordHtml({ processingDateText: "x", formBundleNumber: "<b>1</b>", paymentIndicator: "A&B" });
    expect(html).not.toContain("<b>1</b>");
    expect(html).toContain("A&amp;B");
  });

  describe("vatFillSourceText", () => {
    const period = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };

    it("names the spreadsheet for the spreadsheet route, never a DIYA-GL book", () => {
      const text = record.vatFillSourceText({ route: "spreadsheet", fileName: "Vatreturns.xlsx", ...period });
      expect(text).toBe("From your spreadsheet Vatreturns.xlsx, 2026-01-01 to 2026-03-31.");
      expect(text).not.toContain("DIYA-GL");
    });

    it("names the DIYA-GL book, the summary entry, the assistant's link, the person's own spreadsheet and typing", () => {
      expect(record.vatFillSourceText({ route: "diya-gl-book", fileName: "kestrel.zip", ...period })).toBe(
        "From your DIYA-GL book kestrel.zip, 2026-01-01 to 2026-03-31.",
      );
      expect(record.vatFillSourceText({ route: "summary-entry", ...period })).toBe(
        "From the quarter's totals you entered, 2026-01-01 to 2026-03-31.",
      );
      expect(record.vatFillSourceText({ route: "mcp-link", fileName: "kestrel.zip" })).toBe(
        "From your DIYA-GL book kestrel.zip, by your assistant's form link.",
      );
      expect(record.vatFillSourceText({ route: "own-spreadsheet", fileName: "my-vat.xlsx" })).toBe(
        "From your own spreadsheet my-vat.xlsx.",
      );
      expect(record.vatFillSourceText({ route: "typed" })).toBe("Typed on the form.");
    });

    it("says DIYA-GL book once when the book's own name says it", () => {
      const named = { fileName: "Holt Carpentry DIYA-GL book", ...period };
      expect(record.vatFillSourceText({ route: "diya-gl-book", ...named })).toBe(
        "From your Holt Carpentry DIYA-GL book, 2026-01-01 to 2026-03-31.",
      );
      expect(record.vatFillSourceText({ route: "mcp-link", ...named })).toBe(
        "From your Holt Carpentry DIYA-GL book, by your assistant's form link, 2026-01-01 to 2026-03-31.",
      );
      expect(record.vatFillSourceText({ route: "diya-gl-book", fileName: "Holt diya-gl book.zip" })).toBe(
        "From your Holt diya-gl book.zip.",
      );
      expect(record.vatFillSourceText({ route: "diya-gl-book", fileName: "llyfr DIYA-GL Holt" })).toBe("From your llyfr DIYA-GL Holt.");
      expect(record.vatFillSourceText({ route: "diya-gl-book", fileName: "holt.diya-gl.zip" })).toBe(
        "From your DIYA-GL book holt.diya-gl.zip.",
      );
    });

    it("writes the period with the reader's date format", () => {
      const text = record.vatFillSourceText({ route: "spreadsheet", fileName: "a.xlsx", ...period }, (iso) => `[${iso}]`);
      expect(text).toBe("From your spreadsheet a.xlsx, [2026-01-01] to [2026-03-31].");
    });

    it("says nothing for a receipt kept before the source was, or an unknown route", () => {
      expect(record.vatFillSourceText(undefined)).toBe("");
      expect(record.vatFillSourceText({ route: "pasted" })).toBe("");
    });

    it("puts what the person said of the days that the records do not hold on the receipt record", () => {
      const nothingOn = [{ from: "2026-04-01", to: "2026-04-30" }];
      const html = record.vatReceiptRecordHtml({
        processingDateText: "x",
        formBundleNumber: "1",
        fillSource: { route: "diya-gl-book", fileName: "a.zip", nothingOn, notRefunds: 2 },
        dateText: (iso) => `[${iso}]`,
      });
      expect(html).toContain("Days outside your records");
      expect(html).toContain("You said that the business sold and bought nothing on these days: [2026-04-01] to [2026-04-30].");
      expect(html).toContain("You said that none of the 2 entries on the side of a refund is a refund.");
      expect(record.vatNotRefundsText({ route: "diya-gl-book" })).toBe("");
      expect(record.vatDaysOutsideText({ route: "diya-gl-book" })).toBe("");
    });

    it("tells the three ways that the days outside the year are covered apart", () => {
      const days = { from: "2026-04-01", to: "2026-04-30" };
      const text = (more) => record.vatDaysOutsideText({ route: "diya-gl-book", ...more });
      expect(text({ allHeldOn: [{ ...days, lines: 2 }] })).toBe(
        "You said that the 2 lines in your records are all that the business sold or bought on these days: 2026-04-01 to 2026-04-30.",
      );
      expect(text({ otherFileOn: [{ ...days, lines: 12 }] })).toBe(
        "These figures hold 12 lines of another file for these days: 2026-04-01 to 2026-04-30.",
      );
      expect(text({ otherFileOn: [{ ...days, lines: 1 }] })).toContain("hold 1 line of another file");
      const both = text({ nothingOn: [{ from: "2026-02-01", to: "2026-02-28" }], otherFileOn: [{ ...days, lines: 0 }] });
      expect(both).toContain("sold and bought nothing on these days: 2026-02-01 to 2026-02-28. These figures hold 0 lines of another file");
    });

    it("puts the source and the file's SHA-256 on the receipt record, and nothing for a receipt without them", () => {
      const sha = "d".repeat(64);
      const html = record.vatReceiptRecordHtml({
        processingDateText: "x",
        formBundleNumber: "1",
        fillSource: { route: "spreadsheet", fileName: "Vatreturns.xlsx", fileSha256: sha },
      });
      expect(html).toContain('<td class="label text-value">From your spreadsheet Vatreturns.xlsx.</td>');
      expect(html).toContain(`<td class="label text-value">${sha}</td>`);
      const without = record.vatReceiptRecordHtml({ processingDateText: "x", formBundleNumber: "1" });
      expect(without).not.toContain("Figures from");
      expect(without).not.toContain("SHA-256");
    });
  });

  describe("vatReturnReceiptFor", () => {
    const VRN = "176540158";
    const receipt = { receiptKind: "vat-return", vrn: VRN, periodStart: "2026-07-01", periodEnd: "2026-09-30", formBundleNumber: "1" };

    it("finds the VAT return receipt for the VAT registration number and period", () => {
      expect(record.vatReturnReceiptFor([receipt], VRN, { periodStart: "2026-07-01", periodEnd: "2026-09-30" })).toBe(receipt);
    });

    it("matches on the end date when the receipt keeps no start", () => {
      const endOnly = { receiptKind: "vat-return", vrn: VRN, periodEnd: "2026-09-30" };
      expect(record.vatReturnReceiptFor([endOnly], VRN, { periodStart: "2026-07-01", periodEnd: "2026-09-30" })).toBe(endOnly);
    });

    it("finds none for another VAT registration number's return of the same period", () => {
      expect(record.vatReturnReceiptFor([receipt], "999999973", { periodStart: "2026-07-01", periodEnd: "2026-09-30" })).toBeNull();
    });

    it("finds none for a receipt that holds no VAT registration number", () => {
      const { vrn: _vrn, ...noVrn } = receipt;
      expect(record.vatReturnReceiptFor([noVrn], VRN, { periodStart: "2026-07-01", periodEnd: "2026-09-30" })).toBeNull();
      expect(
        record.vatReturnReceiptFor([{ ...receipt, vrn: null }], VRN, { periodStart: "2026-07-01", periodEnd: "2026-09-30" }),
      ).toBeNull();
    });

    it("finds none for another period, another kind of filing, no list, or no VAT registration number asked", () => {
      const period = { periodStart: "2026-07-01", periodEnd: "2026-09-30" };
      expect(record.vatReturnReceiptFor([{ ...receipt, periodEnd: "2026-06-30" }], VRN, period)).toBeNull();
      expect(record.vatReturnReceiptFor([{ ...receipt, periodStart: "2026-08-01" }], VRN, period)).toBeNull();
      expect(record.vatReturnReceiptFor([{ ...receipt, receiptKind: "itsa-update" }], VRN, period)).toBeNull();
      expect(record.vatReturnReceiptFor(undefined, VRN, period)).toBeNull();
      expect(record.vatReturnReceiptFor([receipt], VRN, { periodStart: "2026-07-01" })).toBeNull();
      expect(record.vatReturnReceiptFor([receipt], "", period)).toBeNull();
    });
  });
});
