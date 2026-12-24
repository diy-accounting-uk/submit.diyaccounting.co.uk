// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { pathToFileURL } from "node:url";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";

const LANDLORD_DIRECTORY = path.join(process.cwd(), "mcp/test/fixtures/landlord-uk-property");
const bundleUrl = pathToFileURL(path.join(process.cwd(), "web/public/lib/books-bundle.js")).href;

describe("books-bundle.js", () => {
  it("is built from the diya-gl version package.json pins", () => {
    const bundleText = fs.readFileSync(path.join(process.cwd(), "web/public/lib/books-bundle.js"), "utf8");
    const stamped = bundleText.match(/engineVersion:"([^"+]+)/)?.[1];
    const pinned = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")).dependencies["@diy-accounting-uk/diya-gl"];
    expect(stamped, "run npm run bundle:books after a diya-gl pin change").toBe(pinned);
  });

  it.each(["bst", "taxi", "se", "ltd"])("reports on a new %s book that states no tax rates, with its own year's", async (product) => {
    const bundle = await import(bundleUrl);
    const start = { product, businessName: "Harbour Bakery", yearEnd: product === "ltd" ? "2027-03-31" : "2027-04-05" };
    const book = buildNewBook(start);
    const withRates = buildNewBook(start, await loadTaxDataForBook(book));
    expect(book).not.toHaveProperty("tax");
    const report = await bundle.reportOfBook(book, [], product);
    expect(report.values).toEqual(bundle.buildFileReportDocument(withRates, [], product, bundle.productModule(product)).values);
    expect(book).not.toHaveProperty("tax");
  });

  it("keeps a rate that the book states", async () => {
    const bundle = await import(bundleUrl);
    const book = buildNewBook({ product: "se", businessName: "Harbour Bakery", yearEnd: "2027-04-05" });
    const [account] = Object.keys(book.accounts.sales);
    const sale = {
      entryNumber: "S1",
      postingDate: "2026-05-04",
      sourceJournalID: "sales",
      accountMainID: account,
      amount: 40000,
      amountCurrency: "GBP",
    };
    const valuesWith = async (tax) => (await bundle.reportOfBook({ ...book, ...tax }, [sale], "se")).values;
    expect(await valuesWith({ tax: { incomeTax: { basicRate: 0.5 } } })).not.toEqual(await valuesWith({}));
  });

  it("exposes the book reader, the register book builder, the book writers and the report builder, the five filing derivations, the CT600 figures and long period model, the two accounts derivations, the workbook cell reader and the finder of the VAT Flat Rate Scheme", async () => {
    const bundle = await import(bundleUrl);
    expect(Object.keys(bundle).sort()).toEqual([
      "RegisterBookError",
      "accountingPeriodsOf",
      "annualInvestmentAllowanceMaximum",
      "buildBookFromRegister",
      "buildFileReportDocument",
      "canonicalBookToml",
      "canonicalLinesJsonl",
      "ct600FiguresFromBook",
      "declaresFlatRateScheme",
      "deriveCt600FromFigures",
      "deriveItsaAnnualSubmission",
      "deriveItsaQuarterlyUpdate",
      "deriveLongPeriodReturns",
      "deriveUkPropertyAnnual",
      "deriveUkPropertyPeriod",
      "deriveVatReturn",
      "flatRateRecordsOfBook",
      "flatRateRefusal",
      "flatRateWorkbookOf",
      "ltdTaxData",
      "mapIxbrlAccounts",
      "microEntityAccountsFromBook",
      "productModule",
      "readBookSource",
      "readBookSources",
      "readWorkbookCells",
      "reportOfBook",
      "section455RateChangeDate",
      "smallCompanyAccountsFromBook",
      "splitLongPeriodFigures",
      "stampBook",
      "validateCt600Figures",
      "withFlatRateScheme",
      "writeBookJson",
      "writeDiyaGlZip",
    ]);
    for (const name of Object.keys(bundle)) {
      expect(typeof bundle[name]).toBe("function");
    }
  });

  it("reads a filed micro-entity accounts document as a book, and writes it as a JSON file the reader reads back", async () => {
    const bundle = await import(bundleUrl);
    const document = fs.readFileSync(
      path.join(process.cwd(), "app/unit-tests/fixtures/filed-accounts/builder-micro-entity-both-years.xhtml"),
    );
    const read = await bundle.readBookSource(new Uint8Array(document), "accounts.xhtml");
    expect(read.product).toBe("ltd");
    expect(read.lines.length).toBeGreaterThan(0);
    expect(Array.isArray(read.differences)).toBe(true);

    const json = bundle.writeBookJson(read.book, read.lines);
    const again = await bundle.readBookSource(new TextEncoder().encode(json), "book.json");
    expect(again.kind).toBe("json");
    expect(again.lines).toHaveLength(read.lines.length);
    expect(again.book.entityInformation).toEqual(bundle.stampBook(read.book).entityInformation);
  });

  it("writes a book as the book.toml and lines.jsonl text a book link carries", async () => {
    const bundle = await import(bundleUrl);
    const document = fs.readFileSync(
      path.join(process.cwd(), "app/unit-tests/fixtures/filed-accounts/builder-micro-entity-both-years.xhtml"),
    );
    const { book, lines } = await bundle.readBookSource(new Uint8Array(document), "accounts.xhtml");
    const stamped = bundle.stampBook(book);
    const toml = bundle.canonicalBookToml(stamped);
    const jsonl = bundle.canonicalLinesJsonl(lines, stamped);
    expect(toml).toContain("[entityInformation]");
    expect(jsonl.trim().split("\n")).toHaveLength(lines.length);
  });

  it("reads the cells of any workbook: its sheet names, and a number or text by reference", async () => {
    const bundle = await import(bundleUrl);
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    zip.file("xl/workbook.xml", '<workbook xmlns:r="r"><sheets><sheet name="A &amp; B" sheetId="1" r:id="rId1"/></sheets></workbook>');
    zip.file("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
    zip.file(
      "xl/worksheets/sheet1.xml",
      '<worksheet><sheetData><row r="2"><c r="C2"><v>12.5</v></c><c r="D2" t="inlineStr"><is><t>note</t></is></c></row></sheetData></worksheet>',
    );
    const workbook = await bundle.readWorkbookCells(await zip.generateAsync({ type: "uint8array" }));
    expect(workbook.sheetNames).toEqual(["A & B"]);
    expect(workbook.cell("A & B", "C2")).toBe(12.5);
    expect(workbook.cell("A & B", "D2")).toBe("note");
    expect(workbook.cell("A & B", "E2")).toBeNull();
  });

  it("rejects bytes that are not a book with the reader's own error", async () => {
    const { readBookSource } = await import(bundleUrl);
    await expect(readBookSource(new Uint8Array([1, 2, 3]), "notes.bin")).rejects.toThrow(/notes\.bin/);
  });

  it("reads a JSON book against the precompiled validators", async () => {
    const { readBookSource } = await import(bundleUrl);
    const document = { format: "diya-gl-json", version: 1, product: "bst", book: {}, lines: [] };
    const error = await readBookSource(new TextEncoder().encode(JSON.stringify(document)), "book.json").catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toMatch(/schemas could not be read|not available in the books bundle/);
  });

  async function landlordSource() {
    const { readBookSource } = await import(bundleUrl);
    const zip = new JSZip();
    zip.file("book.toml", fs.readFileSync(path.join(LANDLORD_DIRECTORY, "book.toml")));
    zip.file("lines.jsonl", fs.readFileSync(path.join(LANDLORD_DIRECTORY, "lines.jsonl")));
    return readBookSource(new Uint8Array(await zip.generateAsync({ type: "nodebuffer" })), "landlord.diya-gl.zip");
  }

  it("derives the UK property period's income and expenses from a landlord book", async () => {
    const { deriveUkPropertyPeriod } = await import(bundleUrl);
    const source = await landlordSource();
    const derived = await deriveUkPropertyPeriod(source.book, source.lines, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(derived.income).toEqual({ periodAmount: 2000, premiumsOfLeaseGrant: 500, otherIncome: 75.5 });
    expect(derived.expenses).toEqual({ repairsAndMaintenance: 450.25, professionalFees: 120, other: 15 });
    expect(derived.warnings).toEqual([]);
  });

  it("derives the UK property year's adjustments and allowances from a landlord book", async () => {
    const { deriveUkPropertyAnnual } = await import(bundleUrl);
    const source = await landlordSource();
    const derived = await deriveUkPropertyAnnual(source.book, source.lines, { taxYear: "2025-26" });
    expect(derived.adjustments).toEqual({ balancingCharge: 40, privateUseAdjustment: 120 });
    expect(derived.allowances).toEqual({ annualInvestmentAllowance: 1800, costOfReplacingDomesticItems: 640 });
  });
});

const BRICKWORK_DIRECTORY = path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat");

// The BrickWork Pro Ltd book with its format stated, each member's nominal value, and the fields v3
// adds: an account's class, summary concept and Welsh label, and the register of filings.
function bookWithVersion(formatVersion) {
  return (
    fs
      .readFileSync(path.join(BRICKWORK_DIRECTORY, "book.toml"), "utf8")
      .replace('defaultCurrency = "GBP"', `defaultCurrency = "GBP"\n"diya-gl:formatVersion" = "${formatVersion}"`)
      .replace("shares = 100\nacquiredDate", "shares = 100\nnominalValue = 1\nacquiredDate")
      .replace(
        '[accounts.sales."4000"]\n',
        '[accounts.sales."4000"]\n"diya-gl:accountClass" = "income"\n"diya-gl:summaryConcept" = "TurnoverRevenue"\n"diya-gl:labels" = { cy = "Gwerthiant" }\n',
      ) +
    '\n[["diya-gl:filings"]]\nkind = "vat"\nperiodStart = 2025-04-01\nperiodEnd = 2025-06-30\nfiledDate = 2025-08-01\nreference = "123456789012"\nfigures = { box1 = 5610, box5 = 1821 }\n'
  );
}

async function zippedBook(bookToml) {
  const { readBookSource } = await import(bundleUrl);
  const zip = new JSZip();
  zip.file("book.toml", bookToml);
  zip.file("lines.jsonl", fs.readFileSync(path.join(BRICKWORK_DIRECTORY, "lines.jsonl")));
  return readBookSource(new Uint8Array(await zip.generateAsync({ type: "nodebuffer" })), "brickwork.diya-gl.zip");
}

describe("books-bundle.js with a v3 book", () => {
  it("reads a v3 book's account class, summary concept, Welsh label and register of filings, as a diya-gl/4 book", async () => {
    const source = await zippedBook(bookWithVersion("diya-gl/3"));
    expect(source.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/4");
    expect({ ...source.book.accounts.sales["4000"] }).toEqual(
      expect.objectContaining({ "diya-gl:accountClass": "income", "diya-gl:summaryConcept": "TurnoverRevenue" }),
    );
    expect({ ...source.book.accounts.sales["4000"]["diya-gl:labels"] }).toEqual({ cy: "Gwerthiant" });
    const [filing] = source.book["diya-gl:filings"];
    expect(filing.kind).toBe("vat");
    expect(filing.reference).toBe("123456789012");
    expect({ ...filing.figures }).toEqual({ box1: 5610, box5: 1821 });
    expect(source.lines).toHaveLength(171);
  });

  it("derives the same VAT return from the v3 book as from the book without the v3 fields", async () => {
    const { deriveVatReturn } = await import(bundleUrl);
    const period = { periodStart: "2025-04-01", periodEnd: "2025-06-30" };
    const v3 = await zippedBook(bookWithVersion("diya-gl/3"));
    const v2 = await zippedBook(fs.readFileSync(path.join(BRICKWORK_DIRECTORY, "book.toml"), "utf8"));
    const derived = await deriveVatReturn(v3.book, v3.lines, period);
    expect(derived.boxes).toEqual(expect.objectContaining({ box1: 5610, box4: 3789, box5: 1821 }));
    expect(derived).toEqual(await deriveVatReturn(v2.book, v2.lines, period));
  });

  it("opens a book saved at diya-gl/4", async () => {
    const source = await zippedBook(bookWithVersion("diya-gl/4"));
    expect(source.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/4");
    expect(source.lines).toHaveLength(171);
  });

  it("refuses the v3 fields in a book that states v2", async () => {
    await expect(zippedBook(bookWithVersion("diya-gl/2"))).rejects.toThrow(
      /made with a newer version of DIYA-GL, or holds a field that no version knows/,
    );
  });
});
