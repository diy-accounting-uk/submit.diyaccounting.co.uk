// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/company-tax-differences.test.js
// Every reason that the diya-gl package gives for a figure that is not the Company workbook's has its text on the page:
// the books below make each one, and the text put together from its parts is the package's own sentence.

import { afterEach, describe, expect, test } from "vitest";
import { deriveCompanyTax } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { reasonInWords } from "../public/lib/company-tax-differences.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount) => ({
  ...{ entryNumber, sourceJournalID, postingDate, accountMainID, amount },
  ...{ documentType: "invoice", detailComment: "Example" },
});

function newBook({ yearEnd = "2027-03-31", from, sales = 90000, plant = 0 } = {}) {
  const book = buildNewBook({ product: "ltd", businessName: "Alder Joinery Ltd", yearEnd });
  if (from) book.documentInfo.periodCoveredStart = from;
  const lines = [line("S-1", "sales", "2026-09-01", "sales-product-a", sales), line("P-1", "purchases", "2026-09-02", "advertising", 100)];
  if (plant > 0) lines.push(line("P-2", "purchases", "2026-09-03", "fixed-asset-purchases", plant));
  return { book, lines };
}

const examples = {
  "assets sold and donations": () => loadDiyaGlData("fixtures/diya-gl/precision-code-ltd"),
  "deferred tax": () => loadDiyaGlData("fixtures/diya-gl/precision-code-ltd-provisions"),
  "a period of nine months": () => newBook({ from: "2026-07-01", plant: 1_500_000 }),
  "a period of fifteen months": () => newBook({ from: "2026-01-01", plant: 1_500_000 }),
  "more plant than the annual investment allowance": () => newBook({ plant: 1_500_000, sales: 2_000_000 }),
};
const answers = {
  "no answer": {},
  "losses, a claim and associated companies": { lossesBroughtForward: 4000, claimLossAgainstTotalProfits: true, associatedCompanies: 3 },
};

describe("the reasons of the package's Corporation Tax computation", () => {
  const cases = Object.keys(examples).flatMap((book) => Object.keys(answers).map((answer) => [book, answer]));

  test.each(cases)("%s, with %s: each reason has its text", async (book, answer) => {
    const { book: company, lines } = examples[book]();
    const { workbookDifferences } = await deriveCompanyTax(company, lines, answers[answer]);
    expect(workbookDifferences.length).toBeGreaterThan(0);
    for (const { reason, figure } of workbookDifferences) expect(reasonInWords(reason), figure).toBe(reason);
  });

  test("a sentence that the page does not know has no text", () => {
    expect(reasonInWords("The workbook is blue.")).toBeNull();
  });
});

describe("a reason on a page in Welsh", () => {
  afterEach(() => delete globalThis.siteText);

  test("takes the Welsh of the sentence and of each cause in it", () => {
    const welsh = {
      "ch.tax-difference.reason-trading-profit": "Mae’r elw masnachu yn dilyn {causes}.",
      "ch.tax-difference.cause-assets": "yr asedau a werthoch",
      "ch.tax-difference.cause-allowances": "eich lwfansau cyfalaf",
      "ch.tax-difference.list": "{first}, {last}",
    };
    globalThis.siteText = (id, _english, values = {}) => welsh[id].replace(/\{([a-z]+)\}/g, (_whole, name) => values[name]);
    expect(reasonInWords("The trading profit follows the assets you sold and your capital allowances.")).toBe(
      "Mae’r elw masnachu yn dilyn yr asedau a werthoch, eich lwfansau cyfalaf.",
    );
  });
});
